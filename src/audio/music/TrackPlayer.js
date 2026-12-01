import { Voice } from '../dsp.js';
import { INSTRUMENTS } from '../instruments.js';
import { SCALES, buildChord } from './theory.js';
import { PARTS } from './parts.js';

/**
 * Plays one generative track (see tracks.js) on a 16th-note grid.
 * Works on realtime and offline contexts: the owner calls schedule(untilTime) from a lookahead timer
 * (or once, for an OfflineAudioContext render).
 *
 *   const tp = new TrackPlayer(ctx, def, { dry, wet });
 *   tp.start(when, fadeIn); tp.setIntensity(0|1|2); tp.schedule(ctx.currentTime + lookahead); tp.stop(fadeOut)
 *
 * Graph: note voices -> part.in (level) -> part.fader (intensity layer) -> out (track fade) -> dry
 *                                                     \-> part.rev ------> wet (track fade) -> wet bus (reverb)
 *                                                     \-> part.dly ------> echo (tempo-synced, feedback) -> out
 */
export class TrackPlayer {
  constructor(ctx, def, buses) {
    this.ctx = ctx;
    this.def = def;
    this.scale = SCALES[def.scale] || SCALES.ionian;
    this.root = def.root ?? 60;
    this.sps = 60 / (def.bpm || 90) / 4;
    this.swing = def.swing || 0;
    this.barsPerChord = def.barsPerChord || 1;
    this.intensity = 0;
    this.voices = new Set();
    this.notes = 0;
    this.stopped = false;
    this.silent = false;

    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(buses.dry);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0;
    this.wet.connect(buses.wet);
    this._nodes = [this.out, this.wet];

    // tempo-synced echo (dotted eighth by default)
    this.echoIn = ctx.createGain();
    const delay = ctx.createDelay(2);
    delay.delayTime.value = Math.min(1.9, def.echo ?? this.sps * 3);
    const fb = ctx.createGain();
    fb.gain.value = def.echoFeedback ?? 0.32;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    this.echoIn.connect(delay);
    delay.connect(lp);
    lp.connect(fb);
    fb.connect(delay);
    lp.connect(this.out);
    lp.connect(this.wet);
    this._nodes.push(this.echoIn, delay, fb, lp);

    this.parts = def.parts.map((pd) => {
      const part = { ...pd, state: {}, on: false, offAt: -1 };
      part.in = ctx.createGain();
      part.in.gain.value = pd.level ?? 1;
      part.fader = ctx.createGain();
      const [lo, hi] = pd.layers || [0, 2];
      part.lo = lo;
      part.hi = hi;
      part.on = lo <= 0 && hi >= 0;
      part.fader.gain.value = part.on ? 1 : 0;
      part.in.connect(part.fader);
      part.fader.connect(this.out);
      this._nodes.push(part.in, part.fader);
      if (pd.rev) {
        const g = ctx.createGain();
        g.gain.value = pd.rev;
        part.fader.connect(g);
        g.connect(this.wet);
        this._nodes.push(g);
      }
      if (pd.dly) {
        const g = ctx.createGain();
        g.gain.value = pd.dly;
        part.fader.connect(g);
        g.connect(this.echoIn);
        this._nodes.push(g);
      }
      return part;
    });

    this.step = 0;
    this.time = 0;
    this.chord = null;
    this.chordIndex = -1;
    this.k = { step: 0, s: 0, bar: 0, phraseBar: 0, t: 0, sps: this.sps, chord: null, chordStart: false, chordSteps: 16, intensity: 0 };
  }

  start(when, fadeIn = 2) {
    this.time = when;
    const g = this.def.gain ?? 1;
    for (const p of [this.out.gain, this.wet.gain]) {
      p.cancelScheduledValues(when);
      p.setValueAtTime(0.0001, when);
      p.linearRampToValueAtTime(g, when + Math.max(0.01, fadeIn));
    }
  }

  /** fade out, then stop every voice and disconnect (returns the time it is fully gone) */
  stop(fadeOut = 2) {
    if (this.stopped) return 0;
    this.stopped = true;
    const t = this.ctx.currentTime;
    for (const p of [this.out.gain, this.wet.gain]) {
      p.cancelScheduledValues(t);
      p.setValueAtTime(p.value, t);
      p.linearRampToValueAtTime(0, t + Math.max(0.02, fadeOut));
    }
    return t + fadeOut;
  }

  /** hard teardown (after the fade) */
  dispose() {
    const t = this.ctx.currentTime;
    for (const v of this.voices) {
      v.stopAll(t);
      v.dispose();
    }
    this.voices.clear();
    for (const n of this._nodes) {
      try {
        n.disconnect();
      } catch {
        /* ignore */
      }
    }
    this._nodes.length = 0;
  }

  /** 0 calm, 1 wave active, 2 boss. Faders glide; notes of silent parts are not scheduled. */
  setIntensity(level, fast = false) {
    this.intensity = level;
    const t = this.ctx.currentTime;
    for (const part of this.parts) {
      const on = level >= part.lo && level <= part.hi;
      if (on === part.on) continue;
      part.on = on;
      const tau = on ? (fast ? 0.35 : 0.9) : 1.2;
      part.fader.gain.cancelScheduledValues(t);
      part.fader.gain.setTargetAtTime(on ? 1 : 0, t, tau);
      if (!on) part.offAt = t + tau * 5;
      else if (part.state) part.state.pi = -1;
    }
  }

  /** schedule all 16th steps that start before `until` (catchUp=false for offline renders) */
  schedule(until, catchUp = true) {
    if (this.stopped) return;
    // fell far behind (tab throttled / long GC): skip ahead instead of bursting notes
    if (catchUp && until - this.time > 2) {
      const skip = Math.floor((until - this.time - 0.2) / this.sps);
      this.step += skip;
      this.time += skip * this.sps;
    }
    while (this.time < until) {
      this._step(this.time + (this.step % 2 ? this.swing * this.sps : 0));
      this.time += this.sps;
      this.step++;
    }
  }

  _progression() {
    const d = this.def;
    if (this.intensity >= 2 && d.bossProgression) return d.bossProgression;
    const list = d.progressions || [d.progression];
    const bars = list[0].length * this.barsPerChord;
    return list[Math.floor(this.step / 16 / bars) % list.length];
  }

  _step(t) {
    const k = this.k;
    const s = this.step % 16;
    const bar = Math.floor(this.step / 16);
    k.step = this.step;
    k.s = s;
    k.bar = bar;
    k.phraseBar = bar % (this.def.phrase || 4);
    k.t = t;
    k.intensity = this.intensity;
    k.chordStart = false;
    k.chordSteps = 16 * this.barsPerChord;
    if (s === 0 && bar % this.barsPerChord === 0) {
      const prog = this._progression();
      const ci = Math.floor(bar / this.barsPerChord) % prog.length;
      this.chord = buildChord(this.scale, this.root, prog[ci]);
      this.chordIndex = ci;
      k.chordStart = true;
    }
    if (!this.chord) this.chord = buildChord(this.scale, this.root, this._progression()[0]);
    k.chord = this.chord;
    if (this.silent) return;
    const now = this.ctx.currentTime;
    for (const part of this.parts) {
      if (!part.on && now > part.offAt) continue;
      const fn = PARTS[part.type];
      if (fn) fn(this, part, part.state, k);
    }
  }

  /** play one instrument note into a part (called by part players) */
  note(part, inst, o, t) {
    const fn = INSTRUMENTS[inst];
    if (!fn) return;
    const ctx = this.ctx;
    const v = new Voice(ctx, part.in, Math.max(t, ctx.currentTime), 1);
    fn(v, o);
    if (!v.last) {
      v.dispose();
      return;
    }
    this.notes++;
    this.voices.add(v);
    v.last.onended = () => {
      v.dispose();
      this.voices.delete(v);
    };
  }
}
