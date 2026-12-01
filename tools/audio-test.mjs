#!/usr/bin/env node
/**
 * Audio system test driver (you can't hear in CI, so we measure):
 *   1. boots the game in headless Chromium with --autoplay-policy=no-user-gesture-required
 *   2. unlocks audio, asserts the AudioContext is 'running' and the menu track schedules notes
 *   3. renders every SFX in an OfflineAudioContext: not silent, not clipping
 *   4. renders every music track at intensity 0/1/2: sane RMS, no clipping
 *   5. plays every sound + every track in realtime
 *   6. runs a level at 3x with lots of towers + a boss: bounded voices, intensity follows the action
 *   7. fails on any console error / page error
 *
 * Usage: node tools/audio-test.mjs [--port 5230] [--quick] [--verbose] [--only sfx,music,realtime,level]
 */
import { createServer } from 'vite';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : def;
};
const flag = (name) => args.includes('--' + name);
const port = parseInt(opt('port', '5230'), 10);
const quick = flag('quick');
const verbose = flag('verbose');
const only = opt('only', '');
const want = (k) => !only || only.split(',').includes(k);

const server = await createServer({ root, server: { port, strictPort: false, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errors = [];
const warnings = [];
page.on('console', (m) => {
  const t = m.type();
  if (t === 'error') errors.push('console.error: ' + m.text());
  else if (t === 'warning' && /\[audio\]/.test(m.text())) warnings.push(m.text());
  else if (t === 'log' && m.text().startsWith('[test]')) console.log(m.text());
});
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

const fails = [];
const check = (cond, msg) => {
  if (!cond) fails.push(msg);
  console.log(`${cond ? '  ok ' : 'FAIL '} ${msg}`);
};
const wait = (ms) => page.waitForTimeout(ms);
const ev = (fn, arg) => page.evaluate(fn, arg);

try {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app, null, { timeout: 20000 });
  await wait(500);

  // ---------------------------------------------------------------- 1. unlock + menu music
  console.log('\n[1] unlock + menu music');
  const pre = await ev(() => window.__app.audio.stats());
  check(pre.state === 'locked', `audio is silent before unlock (state=${pre.state})`);
  check((await ev(() => window.__app.audio.play('click'))) === false, 'play() no-ops before unlock');
  await ev(() => window.__app.audio.unlock());
  await wait(1800);
  let st = await ev(() => window.__app.audio.stats());
  check(st.state === 'running', `AudioContext running (state=${st.state})`);
  check(st.track === 'menu', `menu track playing at boot (track=${st.track})`);
  check(st.musicNotes > 0, `menu track scheduled notes (${st.musicNotes})`);

  const names = await ev(() => window.__app.audio.soundNames());
  const tracks = await ev(() => window.__app.audio.trackIds());
  console.log(`    ${names.length} sounds, ${tracks.length} tracks: ${tracks.join(', ')}`);

  // ---------------------------------------------------------------- 2. offline SFX levels
  if (want('sfx')) {
  console.log('\n[2] offline render of every SFX');
  const levels = await ev(async (list) => {
    const out = {};
    for (const n of list) {
      try {
        const r = await window.__app.audio.renderOffline(n, { seconds: 3.2, opts: { level: 3, size: 1, dur: 0.8 } });
        out[n] = { peak: r.peak, rmsDb: r.rmsDb, peakDb: r.peakDb, end: r.end };
      } catch (err) {
        out[n] = { error: String(err) };
      }
    }
    return out;
  }, names);
  const silent = [];
  const clipping = [];
  const broken = [];
  for (const [n, r] of Object.entries(levels)) {
    if (r.error) broken.push(`${n}: ${r.error}`);
    else if (r.peak < 0.004) silent.push(`${n} (${r.peakDb.toFixed(1)} dB)`);
    else if (r.peak > 0.99) clipping.push(`${n} (${r.peakDb.toFixed(1)} dB)`);
    if (verbose && !r.error) console.log(`    ${n.padEnd(14)} peak ${r.peakDb.toFixed(1).padStart(6)} dB  rms ${r.rmsDb.toFixed(1).padStart(6)} dB  len ${r.end.toFixed(2)}s`);
  }
  check(broken.length === 0, `all sounds render (${broken.join('; ') || 'none broken'})`);
  check(silent.length === 0, `no silent sounds (${silent.join(', ') || 'none'})`);
  check(clipping.length === 0, `no clipping sounds (${clipping.join(', ') || 'none'})`);
  const peaks = Object.entries(levels).filter(([, r]) => !r.error).sort((a, b) => b[1].peak - a[1].peak);
  console.log(`    loudest: ${peaks.slice(0, 4).map(([n, r]) => `${n} ${r.peakDb.toFixed(1)}dB`).join(', ')}`);
  console.log(`    quietest: ${peaks.slice(-4).map(([n, r]) => `${n} ${r.peakDb.toFixed(1)}dB`).join(', ')}`);
  }

  // ---------------------------------------------------------------- 3. offline music levels
  if (want('music')) {
  console.log('\n[3] offline render of every music track');
  const secs = quick ? 6 : 12;
  for (const id of tracks) {
    const res = await ev(
      async ({ id, secs }) => {
        const a = window.__app.audio;
        const out = [];
        for (const intensity of id === 'menu' ? [0] : [0, 1, 2]) out.push({ intensity, ...(await a.renderTrackOffline(id, { seconds: secs, intensity })) });
        return out;
      },
      { id, secs },
    );
    for (const r of res) {
      const ok = r.peak < 0.99 && r.rmsDb > -48 && r.rmsDb < -10 && r.notes > 4;
      check(ok, `${id.padEnd(8)} i${r.intensity}: rms ${r.rmsDb.toFixed(1)} dB, peak ${r.peakDb.toFixed(1)} dB, ${r.notes} notes`);
    }
  }
  }

  // ---------------------------------------------------------------- 4. realtime: every sound + track
  if (want('realtime')) {
  console.log('\n[4] realtime playback of every sound and track');
  const played = await ev(async (list) => {
    const a = window.__app.audio;
    const failed = [];
    for (const n of list) {
      if (!a.play(n, { pan: 0 })) failed.push(n);
      await new Promise((r) => setTimeout(r, 70));
    }
    return failed;
  }, names);
  check(played.length === 0, `every sound plays in realtime (rejected: ${played.join(', ') || 'none'})`);
  await wait(1500);
  st = await ev(() => window.__app.audio.stats());
  check(st.voices <= 44, `voice count bounded after the burst (${st.voices}, peak ${st.peakVoices})`);
  for (const id of tracks) {
    await ev((id) => window.__app.audio.playMusic(id), id);
    await wait(quick ? 1500 : 2500);
    st = await ev(() => window.__app.audio.stats());
    check(st.track === id && st.musicVoices > 0, `track ${id} plays (${st.musicVoices} live music voices)`);
  }
  }

  // ---------------------------------------------------------------- 5. a level at 3x
  if (want('level')) {
  console.log('\n[5] level at 3x: voices bounded, adaptive intensity');
  await ev(() => {
    const app = window.__app;
    app.startLevel('w1l1');
    const g = app.game;
    g.gold = 999999;
    const types = g.availableTowers;
    let n = 0;
    for (let z = 0; z < g.grid.h && n < 40; z++)
      for (let x = 0; x < g.grid.w && n < 40; x++) {
        if (!g.canBuild(types[n % types.length], x, z).ok) continue;
        const t = g.build(types[n % types.length], x, z);
        if (t) {
          g.upgrade(t);
          g.upgrade(t);
          n++;
        }
      }
    g.callNextWave();
    app.setSpeed(3);
  });
  await wait(800);
  st = await ev(() => window.__app.audio.stats());
  check(st.track === 'verdant', `world track for w1 (track=${st.track})`);
  let maxVoices = 0;
  let maxMusic = 0;
  let sawIntensity1 = false;
  const dur = quick ? 8 : 18;
  for (let i = 0; i < dur * 2; i++) {
    await ev(() => {
      const g = window.__app.game;
      if (g && g.waves.countdown != null) g.callNextWave();
    });
    await wait(500);
    st = await ev(() => window.__app.audio.stats());
    maxVoices = Math.max(maxVoices, st.voicesTotal);
    maxMusic = Math.max(maxMusic, st.musicVoices);
    if (st.intensity === 1) sawIntensity1 = true;
  }
  st = await ev(() => window.__app.audio.stats());
  console.log(`    played ${st.played}, dropped ${st.dropped}, stolen ${st.stolen}, peak voices ${st.peakVoices}`);
  check(maxVoices <= 50, `SFX voices bounded at 3x (max ${maxVoices})`);
  check(maxMusic < 160, `music voices bounded (max ${maxMusic})`);
  check(sawIntensity1, 'music intensity rose to 1 during waves');
  check(st.errors === 0, `no audio errors (${st.errors})`);

  await ev(() => {
    const g = window.__app.game;
    window.__boss = g.spawnEnemy('boss_thornback', { lane: 0 });
  });
  await wait(900);
  st = await ev(() => window.__app.audio.stats());
  check(st.intensity === 2, `boss on the field -> intensity 2 (got ${st.intensity})`);
  await ev(() => window.__app.game.killEnemy(window.__boss));
  await wait(1200);
  st = await ev(() => window.__app.audio.stats());
  check(st.intensity < 2, `boss dead -> intensity drops (got ${st.intensity})`);

  await ev(() => window.__app.setPaused(true));
  await wait(300);
  st = await ev(() => window.__app.audio.stats());
  check(st.ducks.includes('pause'), 'music ducked while paused');
  await ev(() => window.__app.setPaused(false));

  await ev(() => window.__app.game.forceFinish(true));
  await wait(1500);
  st = await ev(() => window.__app.audio.stats());
  check(st.ducks.includes('result') && st.intensity === 0, 'victory: result duck + calm music');

  await ev(() => window.__app.exitLevel());
  await wait(800);
  st = await ev(() => window.__app.audio.stats());
  check(st.track === 'menu' && st.ducks.length === 0, `back to menu track, unducked (track=${st.track})`);

  // restart cycles: no voice / node leaks across level changes
  for (const id of ['w2l1', 'w3l1', 'w4l1', 'w5l1']) {
    const ok = await ev((id) => {
      try {
        window.__app.startLevel(id);
        window.__app.game.callNextWave();
        window.__app.setSpeed(3);
        return true;
      } catch {
        return false;
      }
    }, id);
    if (!ok) continue;
    await wait(1500);
    st = await ev(() => window.__app.audio.stats());
    console.log(`    ${id}: track ${st.track}, sfx voices ${st.voicesTotal}, music voices ${st.musicVoices}`);
  }
  await ev(() => window.__app.exitLevel());
  await wait(3500);
  st = await ev(() => window.__app.audio.stats());
  check(st.voicesTotal < 12, `voices released after leaving levels (${st.voicesTotal})`);
  check(st.state === 'running', 'context still running at the end');
  }
} catch (err) {
  fails.push('driver error: ' + err.message);
  console.error('driver error:', err);
}

if (warnings.length) console.log('\n[audio warnings]\n' + warnings.join('\n'));
if (errors.length) {
  console.log('\n=== PAGE ERRORS ===');
  for (const e of errors) console.log(e);
}
await browser.close();
await server.close();
const ok = !fails.length && !errors.length;
console.log(ok ? '\nAUDIO OK' : `\nAUDIO FAILED (${fails.length} checks, ${errors.length} page errors)`);
process.exit(ok ? 0 : 1);
