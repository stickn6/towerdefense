#!/usr/bin/env node
/**
 * Bloom bright-pass regression check (browser). The firefly limits in the bloom bright-pass (SAFE_HIGH_PASS_FS in
 * src/view/Renderer.js) must keep real glow and still stop a sparse field of huge garbage values from washing the frame
 * out. Mean canvas luminance cannot see the first (the sky dominates it), so this measures the bright-pass energy (sum of
 * the bright target's luminance) on the same frame with and without the limits (the NO_BLOOM_LIMITS define):
 *   kept     clean frame: energy with limits / without                                       must be >= 0.97
 *   garbage  the same frame with 0.5 % of the scene pixels set to +60000 right before the bloom: the energy the garbage
 *            adds with limits / without                                                       must be <= 0.05
 * for Medium and High (Medium's bright target is a quarter of the drawing buffer, where thin emissives are easiest to cut)
 * on two attract-mode scenes: w1l3 (the title backdrop) and w5l3 (dark world, emissive runes and portals).
 *
 * Usage: node tools/bloom-check.mjs [--port 5173] [--size 1280x720] [--dpr 1.5] [--seconds 25]
 * Prints a table; exit 1 when a check fails or the page logged errors, 2 on driver errors.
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
const port = parseInt(opt('port', '5173'), 10);
const [vw, vh] = opt('size', '1280x720').split('x').map(Number);
const dpr = parseFloat(opt('dpr', '1.5'));
const seconds = parseFloat(opt('seconds', '25'));
const KEPT_MIN = 0.97;
const GARBAGE_MAX = 0.05;
const SCENES = ['w1l3', 'w5l3'];
const QUALITIES = ['medium', 'high'];

/** in the page: settle an attract-mode game on `levelId`, then measure one quality (everything in one task: no frame
 * runs in between, so all renders show the same state) */
async function measure({ levelId, quality, seconds }) {
  const app = window.__app;
  const { SIM_DT } = await import('/src/sim/constants.js');
  app.setSetting('quality', quality);
  const R = app.renderer;
  R.selfCheck.enabled = false;
  app.startBackdrop(levelId);
  const b = app.backdrop;
  const n = Math.round(seconds / SIM_DT);
  for (let i = 1; i <= n; i++) {
    b.game.update(SIM_DT);
    b.bot.update(SIM_DT);
    if (i % 4 === 0) b.view.update(4 * SIM_DT, 4 * SIM_DT);
  }
  const gl = R.renderer.getContext();
  const bloom = R.bloom;
  if (!bloom) return { error: 'no bloom pass at ' + R.quality };
  // garbage: 0.5 % of the scene target's pixels, written into it right before the bright-pass reads it
  const { width: w, height: h } = R.composer.renderTarget2;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const pts = [];
  for (let k = Math.round(w * h * 0.005); k > 0; k--) pts.push([Math.floor(rnd() * w), Math.floor(rnd() * h)]);
  let poison = false;
  bloom.render = function (renderer, writeBuffer, readBuffer, dt, mask) {
    if (poison) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, renderer.properties.get(readBuffer).__webglFramebuffer);
      gl.enable(gl.SCISSOR_TEST);
      for (const [x, y] of pts) {
        gl.scissor(x, y, 1, 1);
        gl.clearBufferfv(gl.COLOR, 0, [6e4, 6e4, 6e4, 1]);
      }
      gl.disable(gl.SCISSOR_TEST);
      renderer.resetState();
    }
    return Object.getPrototypeOf(this).render.call(this, renderer, writeBuffer, readBuffer, dt, mask);
  };
  const energy = () => {
    const t = bloom.renderTargetBright;
    const buf = new Float32Array(t.width * t.height * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, R.renderer.properties.get(t).__webglFramebuffer);
    gl.readPixels(0, 0, t.width, t.height, gl.RGBA, gl.FLOAT, buf);
    R.renderer.resetState();
    let sum = 0;
    for (let i = 0; i < buf.length; i += 4) {
      const l = 0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2];
      if (Number.isFinite(l)) sum += l;
    }
    return sum;
  };
  const m = bloom.materialHighPassFilter;
  const run = (limits, garbage) => {
    if (('NO_BLOOM_LIMITS' in m.defines) === limits) {
      if (limits) delete m.defines.NO_BLOOM_LIMITS;
      else m.defines.NO_BLOOM_LIMITS = '';
      m.needsUpdate = true;
    }
    poison = garbage;
    R.render(); // (re)compiles after a define change
    R.render();
    return energy();
  };
  const e = { clean: run(true, false), cleanOff: run(false, false), dirty: run(true, true), dirtyOff: run(false, true) };
  delete m.defines.NO_BLOOM_LIMITS;
  m.needsUpdate = true;
  delete bloom.render;
  return {
    quality: R.quality,
    bright: [bloom.renderTargetBright.width, bloom.renderTargetBright.height],
    towers: b.game.towers.length,
    enemies: b.game.enemies.length,
    garbagePx: pts.length,
    ...e,
    kept: e.clean / Math.max(e.cleanOff, 1e-6),
    garbage: (e.dirty - e.clean) / Math.max(e.dirtyOff - e.cleanOff, 1e-6),
  };
}

const server = await createServer({ root, server: { port, strictPort: false, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: dpr })).newPage();
const errors = [];
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('console.error: ' + m.text());
});
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

let code = 0;
try {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app && window.__app.backdrop, null, { timeout: 60000 });
  console.log(`viewport ${vw}x${vh} @${dpr} · kept >= ${KEPT_MIN} · garbage <= ${GARBAGE_MAX}`);
  for (const quality of QUALITIES)
    for (const levelId of SCENES) {
      const r = await page.evaluate(measure, { levelId, quality, seconds });
      if (r.error) throw new Error(r.error);
      const ok = r.kept >= KEPT_MIN && r.garbage <= GARBAGE_MAX && r.quality === quality;
      if (!ok) code = 1;
      console.log(
        `${ok ? 'ok  ' : 'FAIL'} ${quality.padEnd(6)} ${levelId} bright ${r.bright.join('x')} towers ${r.towers} enemies ${r.enemies} | ` +
          `kept ${r.kept.toFixed(4)} (${r.clean.toFixed(1)} / ${r.cleanOff.toFixed(1)}) | garbage ${r.garbage.toFixed(4)} ` +
          `(+${(r.dirty - r.clean).toFixed(1)} / +${(r.dirtyOff - r.cleanOff).toFixed(1)}, ${r.garbagePx} px)`,
      );
    }
} catch (err) {
  console.error('driver error:', err.message);
  code = 2;
}
if (errors.length) {
  console.log('\n=== PAGE ERRORS ===');
  for (const e of errors) console.log(e);
  code = code || 1;
}
console.log(code ? 'BLOOM CHECK FAILED' : 'BLOOM OK');
await browser.close();
await server.close();
process.exit(code);
