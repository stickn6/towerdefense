import { Voice, impulseResponse } from './dsp.js';
import { SOUNDS, SOUND_NAMES } from './sfx/index.js';
import { TRACKS, TRACK_IDS } from './music/tracks.js';
import { TrackPlayer } from './music/TrackPlayer.js';
import { GameAudio } from './GameAudio.js';
import { WORLDS } from '../data/worlds.js';

/**
 * Procedural audio (WebAudio, no asset files): SFX synth library + generative adaptive music.
 *
 * Public API (constructed by App as `new AudioEngine(app)`):
 *   audio.unlock()                         // from a user gesture (also auto-hooked on first pointerdown/keydown)
 *   audio.play(name, opts?) -> boolean      // one-shot SFX. opts: { volume, pitch, pan, delay, x, y, z (world pos ->
 *                                           //   stereo pan + off-screen/zoom attenuation), ...sound-specific }
 *   audio.playMusic(id | null)             // 'menu' | world theme.music id ('verdant','dunes','frost','crystal','void'); null stops
 *   audio.setIntensity(0|1|2)              // music layers: calm / wave / boss (driven automatically in levels)
 *   audio.setDuck(key, on)                 // duck the music while any key is on (UI menus/overlays: 'menu')
 *   audio.applySettings()                  // reads app.settings (called on every 'settingsChanged')
 *   audio.setVolumes({ master, music, sfx, muted }?) // test/debug override on top of app.settings; the next
 *                                          //   settings change clears it
 *   audio.soundNames()  audio.trackIds()  audio.stats()  audio.renderOffline(name, opts)  audio.renderTrackOffline(id, opts)
 *
 * Signal graph:
 *   voices -> [panner] -> sfxBus ----------------------------\
 *          \-> send -> sfxReverb (convolver) -> sfxBus       |
 *   UI voices -> uiBus  (unpanned, no game attenuation) -----+-> master -> limiter -> destination
 *   loops/ambience -> ambBus --------------------------------|
 *   TrackPlayer -> musicIn (+ musicReverb) -> side-duck -> duck -> musicVol -/
 *
 * Everything no-ops before unlock() or when WebAudio is unavailable; nothing throws.
 */

const MAX_VOICES = 44; // concurrent SFX voices (music has its own budget)
const LOOKAHEAD = 0.3; // music scheduling horizon (s)
const TICK_MS = 50;
const BUDGET_RATE = 26; // low-priority SFX starts per (wall-clock) second
const BUDGET_MAX = 12;

const vcurve = (v) => {
  const x = Math.max(0, Math.min(1, Number(v) || 0));
  return x * x;
};

export class AudioEngine {
  constructor(app) {
    this.app = app;
    this.ctx = null;
    this.master = null;
    this.sfxGain = null; // alias of sfxBus (kept for compatibility)
    this.musicGain = null; // alias of musicVol
    this.ready = false;
    this.failed = false;
    this.wantTrack = 'menu';
    this.track = null;
    this.trackId = null;
    this.intensity = 0;
    this.ducks = new Set();
    this.voices = [];
    this.soundState = Object.create(null);
    this.tokens = BUDGET_MAX;
    this.tokenTime = 0;
    this.gameAudio = null;
    this.timer = null;
    this.autoSuspended = false;
    this._scr = { x: 0, y: 0 };
    this._sp = { gain: 1, pan: 0 };
    this.counters = { played: 0, dropped: 0, stolen: 0, peakVoices: 0, errors: 0 };
    this._vol = null;
    this._lastTick = 0;

    if (typeof window === 'undefined') return;
    const gesture = () => {
      if (!this.ctx) this.unlock();
      else if (this.ctx.state === 'suspended' && !this.autoSuspended) this._resume();
    };
    window.addEventListener('pointerdown', gesture, true);
    window.addEventListener('keydown', gesture, true);
    window.addEventListener('touchend', gesture, true);
    document.addEventListener('visibilitychange', () => this._onVisibility());

    const bus = app.bus;
    bus.on('levelStarted', ({ game }) => this._onLevelStarted(game));
    bus.on('levelExited', () => this._onLevelExited());
    // a settings change always wins over a test/debug setVolumes() override
    bus.on('settingsChanged', () => {
      this._override = null;
      this.applySettings();
    });
    bus.on('pauseChanged', ({ paused }) => this.setDuck('pause', !!paused));
    // a lost graphics context holds the battle (App.loop): duck the music like a pause until it is back
    bus.on('gfxContext', ({ state }) => this.setDuck('gfx', state !== 'restored'));
    bus.on('gameResult', () => {
      this.setDuck('result', true);
      this.setIntensity(0);
    });
    // the 'achievement' jingle is played by the UI when each (queued) popup appears
  }

  // ------------------------------------------------------------------ lifecycle
  unlock() {
    if (this.failed) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.autoSuspended) this._resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) {
        this.failed = true;
        return;
      }
      this.ctx = new AC({ latencyHint: 'interactive' });
      this._buildGraph();
      this.ready = true;
      this.applySettings();
      if (this.ctx.state === 'suspended') this._resume();
      this.timer = setInterval(() => this._tick(), TICK_MS);
      this._lastTick = performance.now();
      if (this.wantTrack) this._switchTrack(this.wantTrack, 1.5);
    } catch (err) {
      console.warn('[audio] WebAudio unavailable:', err?.message || err);
      this.failed = true;
      this.ctx = null;
      this.ready = false;
    }
  }

  _resume() {
    try {
      const p = this.ctx.resume();
      if (p && p.catch) p.catch(() => {});
    } catch {
      /* ignore */
    }
  }

  _onVisibility() {
    if (!this.ctx) return;
    try {
      if (document.hidden) {
        if (this.ctx.state === 'running') {
          this.autoSuspended = true;
          const p = this.ctx.suspend();
          if (p && p.catch) p.catch(() => {});
        }
      } else if (this.autoSuspended) {
        this.autoSuspended = false;
        this._resume();
      }
    } catch {
      /* ignore */
    }
  }

  _buildGraph() {
    const ctx = this.ctx;
    const gain = (v = 1, dest = null) => {
      const g = ctx.createGain();
      g.gain.value = v;
      if (dest) g.connect(dest);
      return g;
    };
    // master chain: gentle bus compression into a brickwall-ish limiter
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -9;
    lim.knee.value = 4;
    lim.ratio.value = 14;
    lim.attack.value = 0.002;
    lim.release.value = 0.22;
    lim.connect(ctx.destination);
    this.limiter = lim;
    this.master = gain(0.8, lim);

    // sfx
    this.sfxBus = gain(0.7, this.master);
    this.sfxGain = this.sfxBus;
    this.uiBus = gain(0.7, this.master);
    this.ambBus = gain(0.7, this.master);
    this.sfxRevIn = gain(1);
    const srev = ctx.createConvolver();
    srev.buffer = impulseResponse(ctx, 1.6, 3.2, 0.55);
    this.sfxRevIn.connect(srev);
    const srevOut = gain(0.55, this.sfxBus);
    srev.connect(srevOut);

    // music
    this.musicVol = gain(0.4, this.master);
    this.musicGain = this.musicVol;
    this.musicDuck = gain(1, this.musicVol);
    this.musicSide = gain(1, this.musicDuck);
    this.musicIn = gain(1, this.musicSide);
    this.musicRevIn = gain(1);
    const mrev = ctx.createConvolver();
    mrev.buffer = impulseResponse(ctx, 3.4, 2.6, 0.45);
    this.musicRevIn.connect(mrev);
    mrev.connect(gain(0.8, this.musicIn));
  }

  // ------------------------------------------------------------------ settings
  applySettings() {
    const s = this.app.settings || {};
    this._vol = {
      master: s.masterVolume ?? 0.8,
      music: s.musicVolume ?? 0.5,
      sfx: s.sfxVolume ?? 0.8,
      muted: !!s.muted,
      ...this._override,
    };
    if (!this.ready) return;
    const v = this._vol;
    const t = this.ctx.currentTime;
    const set = (param, value) => {
      param.cancelScheduledValues(t);
      param.setTargetAtTime(value, t, 0.05);
    };
    set(this.master.gain, v.muted ? 0 : vcurve(v.master) * 1.1);
    const sfx = vcurve(v.sfx);
    set(this.sfxBus.gain, sfx);
    set(this.uiBus.gain, sfx);
    set(this.ambBus.gain, sfx);
    // music sits under the SFX: x^1.5 law, default slider (0.5) ~ -27 dBFS RMS at wave intensity
    set(this.musicVol.gain, Math.pow(Math.max(0, Math.min(1, Number(v.music) || 0)), 1.5) * 2.2);
    if (this.track) this.track.silent = this._musicSilent();
  }

  /**
   * optional overrides { master, music, sfx, muted } on top of app.settings (omit to just re-apply settings).
   * For tests/debugging only: the UI changes volumes through app.setSetting, and any settings change drops the override.
   */
  setVolumes(v = null) {
    if (v && typeof v === 'object') {
      this._override = {};
      for (const k of ['master', 'music', 'sfx', 'muted']) if (v[k] !== undefined) this._override[k] = v[k];
    }
    this.applySettings();
  }

  _musicSilent() {
    const v = this._vol;
    return !v || v.muted || v.master <= 0 || v.music <= 0;
  }

  _sfxSilent() {
    const v = this._vol;
    return !v || v.muted || v.master <= 0 || v.sfx <= 0;
  }

  // ------------------------------------------------------------------ SFX
  soundNames() {
    return SOUND_NAMES.slice();
  }

  trackIds() {
    return TRACK_IDS.slice();
  }

  /** stereo pan + gain for a world position (exposed for GameAudio loops) */
  spatial(x, y, z) {
    const out = this._sp;
    out.gain = 1;
    out.pan = 0;
    const view = this.app.view;
    const r = this.app.renderer;
    if (!view || typeof view.toScreen !== 'function' || !r) return out;
    let p = null;
    try {
      p = view.toScreen(x, y, z, this._scr);
    } catch {
      return out;
    }
    if (!p) {
      out.gain = 0.35;
      return out;
    }
    const w = r.width || 1;
    const h = r.height || 1;
    const nx = (p.x / w) * 2 - 1;
    const ny = (p.y / h) * 2 - 1;
    const ox = Math.max(0, Math.abs(nx) - 1);
    const oy = Math.max(0, Math.abs(ny) - 1);
    if (ox > 0 || oy > 0) out.gain *= Math.max(0.12, 1 - (ox + oy) * 1.3);
    const cam = view.cameraController;
    if (cam && cam.maxDist > cam.minDist) {
      const zf = Math.max(0, Math.min(1, (cam.distance - cam.minDist) / (cam.maxDist - cam.minDist)));
      out.gain *= 1.12 - 0.42 * zf;
    }
    out.pan = Math.max(-1, Math.min(1, nx)) * 0.7;
    return out;
  }

  play(name, opts) {
    const ctx = this.ctx;
    if (!this.ready || !ctx || ctx.state !== 'running') return false;
    const def = SOUNDS[name];
    if (!def) return false;
    if (this._sfxSilent()) return false;
    const o = opts || EMPTY;
    const now = ctx.currentTime;
    const st = this.soundState[name] || (this.soundState[name] = { last: -10, active: 0 });

    // rate limiting (wall clock; thinner at 2x/3x so fast-forward doesn't become noise)
    const speed = def.ui ? 1 : Math.max(1, this.app.speed || 1);
    const gap = def.gap * (1 + (speed - 1) * 0.35);
    if (now - st.last < gap || st.active >= def.max) {
      this.counters.dropped++;
      return false;
    }
    if (def.prio <= 1) {
      this.tokens = Math.min(BUDGET_MAX, this.tokens + (now - this.tokenTime) * BUDGET_RATE);
      this.tokenTime = now;
      if (this.tokens < 1) {
        this.counters.dropped++;
        return false;
      }
    }

    let vol = def.vol * (o.volume ?? 1);
    let pan = o.pan ?? 0;
    if (o.x != null && o.z != null && !def.ui) {
      const sp = this.spatial(o.x, o.y ?? 0.4, o.z);
      vol *= sp.gain;
      pan = sp.pan;
    }
    if (vol < 0.015) {
      this.counters.dropped++;
      return false;
    }
    if (this._activeCount() >= MAX_VOICES && !this._steal(def.prio, now)) {
      this.counters.dropped++;
      return false;
    }
    if (def.prio <= 1) this.tokens -= 1;

    const [pv, vv] = def.vary;
    const pitch = (o.pitch ?? 1) * (1 + (Math.random() * 2 - 1) * pv);
    vol *= 1 - Math.random() * vv;
    const t = now + 0.004 + Math.max(0, o.delay || 0);

    const out = ctx.createGain();
    out.gain.value = vol;
    let head = out;
    let panner = null;
    if (pan && ctx.createStereoPanner) {
      panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      out.connect(panner);
      head = panner;
    }
    head.connect(def.amb ? this.ambBus : def.ui ? this.uiBus : this.sfxBus);
    let send = null;
    if (def.rev > 0) {
      send = ctx.createGain();
      send.gain.value = def.rev;
      head.connect(send);
      send.connect(this.sfxRevIn);
    }
    const v = new Voice(ctx, out, t, pitch);
    try {
      def.fn(v, o);
    } catch (err) {
      this.counters.errors++;
      if (this.counters.errors < 5) console.warn(`[audio] sound "${name}" failed:`, err?.message || err);
      v.stopAll(now);
      v.dispose();
      for (const n of [out, panner, send]) n?.disconnect();
      return false;
    }
    v.add(out);
    if (panner) v.add(panner);
    if (send) v.add(send);
    if (!v.last) {
      v.dispose();
      return false;
    }
    const rec = { v, def, st, start: t, end: v.end, out, stolen: false, done: false };
    st.active++;
    st.last = now;
    this.voices.push(rec);
    this.counters.played++;
    const n = this._activeCount();
    if (n > this.counters.peakVoices) this.counters.peakVoices = n;
    v.last.onended = () => this._release(rec);
    if (def.duck) this._sideDuck(def.duck, def.duckTime ?? 1.2, t);
    return true;
  }

  _activeCount() {
    let n = 0;
    const list = this.voices;
    for (let i = 0; i < list.length; i++) if (!list[i].stolen) n++;
    return n;
  }

  /** fade out the oldest lowest-priority voice below `prio`; true if one was stolen */
  _steal(prio, now) {
    let best = null;
    for (const r of this.voices) {
      if (r.stolen || r.def.prio >= prio) continue;
      if (!best || r.def.prio < best.def.prio || (r.def.prio === best.def.prio && r.start < best.start)) best = r;
    }
    if (!best) return false;
    best.stolen = true;
    this.counters.stolen++;
    try {
      best.out.gain.cancelScheduledValues(now);
      best.out.gain.setTargetAtTime(0, now, 0.012);
      best.v.stopAll(now + 0.06);
    } catch {
      /* ignore */
    }
    return true;
  }

  _release(rec) {
    if (rec.done) return;
    rec.done = true;
    rec.st.active = Math.max(0, rec.st.active - 1);
    rec.v.dispose();
    const i = this.voices.indexOf(rec);
    if (i >= 0) {
      this.voices[i] = this.voices[this.voices.length - 1];
      this.voices.pop();
    }
  }

  /** momentary music duck under big moments (boss roar, fanfares) */
  _sideDuck(amount, hold, t) {
    const p = this.musicSide.gain;
    const now = this.ctx.currentTime;
    const target = Math.max(0.1, 1 - amount);
    p.cancelScheduledValues(now);
    p.setValueAtTime(p.value, now);
    p.setTargetAtTime(target, Math.max(now, t - 0.02), 0.06);
    p.setTargetAtTime(1, t + hold, hold * 0.35 + 0.2);
  }

  // ------------------------------------------------------------------ music
  playMusic(id) {
    this.wantTrack = id || null;
    if (!this.ready) return;
    this._switchTrack(this.wantTrack, 2.5);
  }

  _switchTrack(id, fade = 2.5) {
    if (id && !TRACKS[id]) id = 'menu';
    if (this.track && this.trackId === id && !this.track.stopped) return;
    const ctx = this.ctx;
    if (this.track) {
      const old = this.track;
      const end = old.stop(fade);
      setTimeout(() => old.dispose(), Math.max(0, (end - ctx.currentTime) * 1000) + 400);
    }
    this.track = null;
    this.trackId = id;
    if (!id) return;
    try {
      const tp = new TrackPlayer(ctx, TRACKS[id], { dry: this.musicIn, wet: this.musicRevIn });
      tp.silent = this._musicSilent();
      tp.start(ctx.currentTime + 0.15, fade);
      if (this.intensity) tp.setIntensity(this.intensity, true);
      this.track = tp;
    } catch (err) {
      console.warn('[audio] music track failed:', err?.message || err);
      this.track = null;
    }
  }

  /** 0 calm, 1 wave active, 2 boss */
  setIntensity(level) {
    level = Math.max(0, Math.min(2, level | 0));
    if (level === this.intensity) return;
    this.intensity = level;
    if (this.track) this.track.setIntensity(level, level === 2);
  }

  /** duck the music while any key is set (pause, result screen, lost graphics context 'gfx', UI menus) */
  setDuck(key, on) {
    if (on) this.ducks.add(key);
    else this.ducks.delete(key);
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const p = this.musicDuck.gain;
    const target = this.ducks.has('result') ? 0.4 : this.ducks.size ? 0.5 : 1;
    p.cancelScheduledValues(t);
    p.setTargetAtTime(target, t, 0.35);
  }

  // ------------------------------------------------------------------ level hooks
  _onLevelStarted(game) {
    this.gameAudio?.dispose();
    this.gameAudio = null;
    this.ducks.delete('pause');
    this.ducks.delete('result');
    this.setDuck('pause', false);
    this.intensity = -1;
    this.setIntensity(0);
    try {
      this.gameAudio = new GameAudio(this, game);
    } catch (err) {
      console.warn('[audio] game hooks failed:', err?.message || err);
    }
    const world = WORLDS[game.level?.world] || WORLDS[0];
    this.playMusic(world?.theme?.music || 'verdant');
  }

  _onLevelExited() {
    this.gameAudio?.dispose();
    this.gameAudio = null;
    this.ducks.delete('pause');
    this.ducks.delete('result');
    this.setDuck('pause', false);
    this.setIntensity(0);
    this.playMusic('menu');
  }

  // ------------------------------------------------------------------ scheduler tick (~20 Hz)
  _tick() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const nowMs = performance.now();
    const dt = Math.min(0.5, (nowMs - this._lastTick) / 1000);
    this._lastTick = nowMs;
    try {
      if (this.track) this.track.schedule(ctx.currentTime + LOOKAHEAD);
      // held, not just paused: the flame / beam loops follow sim state, which stands still while the context is lost
      if (this.gameAudio && this.app.game === this.gameAudio.game) this.gameAudio.tick(dt, !!this.app.held);
      this._reap(ctx.currentTime);
    } catch (err) {
      this.counters.errors++;
      if (this.counters.errors < 5) console.warn('[audio] tick failed:', err?.message || err);
    }
  }

  /** safety net: release voices whose onended never fired */
  _reap(now) {
    const list = this.voices;
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i];
      if (now > r.end + 2) {
        r.v.stopAll(now);
        this._release(r);
      }
    }
  }

  // ------------------------------------------------------------------ diagnostics / tests
  stats() {
    return {
      state: this.ctx ? this.ctx.state : 'locked',
      ready: this.ready,
      voices: this._activeCount(),
      voicesTotal: this.voices.length,
      peakVoices: this.counters.peakVoices,
      played: this.counters.played,
      dropped: this.counters.dropped,
      stolen: this.counters.stolen,
      errors: this.counters.errors,
      track: this.trackId,
      musicVoices: this.track ? this.track.voices.size : 0,
      musicNotes: this.track ? this.track.notes : 0,
      intensity: this.intensity,
      ducks: [...this.ducks],
    };
  }

  /** render one SFX into an OfflineAudioContext -> { peak, rms, seconds } (for automated level checks) */
  async renderOffline(name, { seconds = 2, opts = {} } = {}) {
    const def = SOUNDS[name];
    if (!def) throw new Error('unknown sound ' + name);
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const sr = 44100;
    const ctx = new OAC(2, Math.ceil(sr * seconds), sr);
    const out = ctx.createGain();
    out.gain.value = def.vol;
    out.connect(ctx.destination);
    const v = new Voice(ctx, out, 0.01, 1);
    def.fn(v, opts);
    const buf = await ctx.startRendering();
    return { ...measure(buf, v.end), end: v.end };
  }

  /** render `seconds` of a music track at an intensity -> { peak, rms, notes } */
  async renderTrackOffline(id, { seconds = 8, intensity = 1 } = {}) {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const sr = 44100;
    const ctx = new OAC(2, Math.ceil(sr * seconds), sr);
    const rev = ctx.createConvolver();
    rev.buffer = impulseResponse(ctx, 3.4, 2.6, 0.45);
    const revOut = ctx.createGain();
    revOut.gain.value = 0.8;
    rev.connect(revOut);
    revOut.connect(ctx.destination);
    const tp = new TrackPlayer(ctx, TRACKS[id], { dry: ctx.destination, wet: rev });
    tp.start(0, 0.01);
    tp.setIntensity(intensity, true);
    tp.schedule(seconds, false);
    const buf = await ctx.startRendering();
    return { ...measure(buf), notes: tp.notes };
  }
}

const EMPTY = Object.freeze({});

/** peak + RMS (RMS over the first `active` seconds when given, i.e. while the sound is sounding) */
function measure(buf, active = 0) {
  let peak = 0;
  let sum = 0;
  let n = 0;
  const len = active > 0 ? Math.min(buf.length, Math.ceil(active * buf.sampleRate)) : buf.length;
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > peak) peak = a;
      if (i < len) sum += d[i] * d[i];
    }
    n += len;
  }
  const rms = Math.sqrt(sum / Math.max(1, n));
  return { peak, rms, peakDb: 20 * Math.log10(peak + 1e-9), rmsDb: 20 * Math.log10(rms + 1e-9), seconds: buf.length / buf.sampleRate };
}
