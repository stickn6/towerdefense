/**
 * Low-level WebAudio synthesis helpers shared by the SFX library and the music instruments.
 * Everything here works on any BaseAudioContext (realtime or OfflineAudioContext); per-context
 * resources (noise buffers, impulse responses, periodic waves) are cached in WeakMaps.
 *
 * A `Voice` collects every node a sound creates so the owner can disconnect them all once the
 * last scheduled source has ended (no node leaks). Primitives take times RELATIVE to voice.t:
 *
 *   tone(v,  { type, f, f2, glide, t, a, h, d, g, det, dest, vib:[rateHz, cents, delay], curve })
 *   noise(v, { color, t, a, h, d, g, filter, f, f2, glide, q, dest, rate })
 *   fm(v,    { f, f2, ratio, index, index2, t, a, h, d, g, type, mtype, dest })
 *   filt(v,  { type, f, f2, t, glide, q, dest })  -> BiquadFilterNode (connect sources into it)
 *   drive(v, amount, dest) -> WaveShaperNode
 *   gainNode(v, value, dest) -> GainNode
 *
 * Envelopes: linear attack `a` to peak `g`, hold `h`, exponential decay over `d`.
 * Frequencies are multiplied by voice.pitch.
 */

export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

const EPS = 0.0001;

// ------------------------------------------------------------------ cached resources
const noiseCache = new WeakMap();

/** 2-second mono noise buffer: 'white' | 'pink' | 'brown' (cached per context) */
export function noiseBuffer(ctx, color = 'white') {
  let c = noiseCache.get(ctx);
  if (!c) noiseCache.set(ctx, (c = {}));
  if (c[color]) return c[color];
  const len = Math.floor(ctx.sampleRate * 2);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  if (color === 'pink') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else if (color === 'brown') {
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    }
  } else {
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  // short crossfade at the loop point so looping is click-free
  const fade = Math.min(2000, len >> 4);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    d[len - fade + i] = d[len - fade + i] * (1 - k) + d[i] * k;
  }
  c[color] = buf;
  return buf;
}

const irCache = new WeakMap();

/**
 * Stereo reverb impulse response (decaying noise that darkens over time).
 * key = seconds:decay:bright, cached per context.
 */
export function impulseResponse(ctx, seconds = 2.5, decay = 2.5, bright = 0.5) {
  let c = irCache.get(ctx);
  if (!c) irCache.set(ctx, (c = {}));
  const key = `${seconds}:${decay}:${bright}`;
  if (c[key]) return c[key];
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * seconds));
  const buf = ctx.createBuffer(2, len, sr);
  const pre = Math.floor(sr * 0.012);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const tt = i / len;
      // one-pole lowpass whose cutoff falls over time: bright early reflections, dark tail
      const coef = Math.min(0.98, 0.15 + (1 - bright) * 0.5 + tt * 0.6);
      lp = lp * coef + (Math.random() * 2 - 1) * (1 - coef);
      const env = i < pre ? i / pre : Math.pow(1 - tt, decay);
      d[i] = lp * env * (2.2 - coef);
    }
  }
  c[key] = buf;
  return buf;
}

const curveCache = new Map();

/** soft-clip waveshaper curve (cached by amount) */
export function driveCurve(amount = 2) {
  const key = Math.round(amount * 10);
  let c = curveCache.get(key);
  if (c) return c;
  const n = 1024;
  c = new Float32Array(n);
  const k = amount;
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(k * x) / norm;
  }
  curveCache.set(key, c);
  return c;
}

const waveCache = new WeakMap();

/** named PeriodicWaves for richer timbres (cached per context) */
export function periodicWave(ctx, name) {
  let c = waveCache.get(ctx);
  if (!c) waveCache.set(ctx, (c = {}));
  if (c[name]) return c[name];
  const H = WAVES[name] || WAVES.organ;
  const real = new Float32Array(H.length + 1);
  const imag = new Float32Array(H.length + 1);
  for (let i = 0; i < H.length; i++) imag[i + 1] = H[i];
  c[name] = ctx.createPeriodicWave(real, imag);
  return c[name];
}

const WAVES = {
  organ: [1, 0.5, 0.3, 0.12, 0.05, 0.08, 0.02, 0.04],
  flute: [1, 0.22, 0.08, 0.03, 0.012],
  reed: [1, 0.7, 0.55, 0.35, 0.3, 0.2, 0.15, 0.1, 0.08, 0.05],
  brass: [1, 0.85, 0.7, 0.55, 0.42, 0.32, 0.24, 0.18, 0.13, 0.1, 0.07, 0.05],
  hollow: [1, 0, 0.33, 0, 0.18, 0, 0.1, 0, 0.05],
  glass: [1, 0, 0, 0.4, 0, 0, 0.18, 0, 0, 0.08],
  choir: [1, 0.6, 0.15, 0.32, 0.25, 0.06, 0.08, 0.02],
};

// ------------------------------------------------------------------ voice
export class Voice {
  constructor(ctx, out, t, pitch = 1) {
    this.ctx = ctx;
    this.out = out;
    this.t = t;
    this.pitch = pitch;
    this.nodes = [];
    this.end = t;
    this.last = null;
  }

  /** register a scheduled source */
  src(node, start, stop, offset) {
    if (offset != null) node.start(start, offset);
    else node.start(start);
    node.stop(stop);
    this.nodes.push(node);
    if (stop >= this.end || !this.last) {
      this.end = Math.max(this.end, stop);
      this.last = node;
    }
    return node;
  }

  add(node) {
    this.nodes.push(node);
    return node;
  }

  /** disconnect every node (call after the last source ended) */
  dispose() {
    const n = this.nodes;
    for (let i = 0; i < n.length; i++) {
      try {
        n[i].disconnect();
      } catch {
        /* already disconnected */
      }
    }
    n.length = 0;
    this.last = null;
  }

  /** stop every source early (fast fade handled by the owner) */
  stopAll(when) {
    const n = this.nodes;
    for (let i = 0; i < n.length; i++) {
      const node = n[i];
      if (node.stop) {
        try {
          node.stop(when);
        } catch {
          /* not started / already stopped */
        }
      }
    }
  }
}

/** a view of voice `v` whose start time is shifted by dt (for reusing a sound inside another) */
export function at(v, dt) {
  return {
    ctx: v.ctx,
    out: v.out,
    pitch: v.pitch,
    t: v.t + dt,
    nodes: v.nodes,
    src: (n, s, e, off) => v.src(n, s, e, off),
    add: (n) => v.add(n),
  };
}

/** attach an AHD envelope to a GainNode param, returns the end time */
export function envelope(param, t0, a, h, d, peak, curve = 'exp') {
  param.setValueAtTime(0, t0);
  if (a > 0) param.linearRampToValueAtTime(peak, t0 + a);
  else param.setValueAtTime(peak, t0);
  const tp = t0 + a + h;
  if (h > 0) param.setValueAtTime(peak, tp);
  if (curve === 'lin') param.linearRampToValueAtTime(0, tp + d);
  else {
    param.exponentialRampToValueAtTime(Math.max(EPS, peak * 0.0005), tp + d);
    param.setValueAtTime(0, tp + d + 0.001);
  }
  return tp + d;
}

function ramp(param, t0, v0, v1, dur, exp = true) {
  param.setValueAtTime(v0, t0);
  if (exp && v0 > 0 && v1 > 0) param.exponentialRampToValueAtTime(v1, t0 + Math.max(0.001, dur));
  else param.linearRampToValueAtTime(v1, t0 + Math.max(0.001, dur));
}

/** oscillator with pitch glide and AHD envelope */
export function tone(v, o) {
  const ctx = v.ctx;
  const t0 = v.t + (o.t || 0);
  const a = o.a ?? 0.003;
  const h = o.h ?? 0;
  const d = o.d ?? 0.2;
  const osc = ctx.createOscillator();
  if (o.wave) osc.setPeriodicWave(periodicWave(ctx, o.wave));
  else osc.type = o.type || 'sine';
  const f = Math.max(1, o.f * v.pitch);
  if (o.f2) ramp(osc.frequency, t0, f, Math.max(1, o.f2 * v.pitch), o.glide ?? a + h + d, o.lin !== true);
  else osc.frequency.setValueAtTime(f, t0);
  if (o.det) osc.detune.setValueAtTime(o.det, t0);
  const g = ctx.createGain();
  const end = envelope(g.gain, t0, a, h, d, o.g ?? 0.3, o.curve);
  osc.connect(g);
  g.connect(o.dest || v.out);
  v.add(g);
  v.src(osc, t0, end + 0.02);
  if (o.vib) {
    const [rate, cents, delay = 0] = o.vib;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = rate;
    const lg = ctx.createGain();
    lg.gain.setValueAtTime(0, t0);
    lg.gain.linearRampToValueAtTime(cents, t0 + delay + 0.05);
    lfo.connect(lg);
    lg.connect(osc.detune);
    v.add(lg);
    v.src(lfo, t0, end + 0.02);
  }
  return osc;
}

/** filtered noise burst */
export function noise(v, o) {
  const ctx = v.ctx;
  const t0 = v.t + (o.t || 0);
  const a = o.a ?? 0.002;
  const h = o.h ?? 0;
  const d = o.d ?? 0.2;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, o.color || 'white');
  src.loop = true;
  if (o.rate) src.playbackRate.setValueAtTime(o.rate, t0);
  let head = src;
  if (o.filter !== 'none') {
    const fl = ctx.createBiquadFilter();
    fl.type = o.filter || 'bandpass';
    const f = (o.f ?? 1200) * (o.fp === false ? 1 : v.pitch);
    if (o.f2) ramp(fl.frequency, t0, f, o.f2 * (o.fp === false ? 1 : v.pitch), o.glide ?? a + h + d);
    else fl.frequency.setValueAtTime(f, t0);
    fl.Q.value = o.q ?? 1;
    src.connect(fl);
    head = fl;
    v.add(fl);
  }
  const g = ctx.createGain();
  const end = envelope(g.gain, t0, a, h, d, o.g ?? 0.3, o.curve);
  head.connect(g);
  g.connect(o.dest || v.out);
  v.add(g);
  // random offset into the (looping) buffer so repeated bursts differ
  v.src(src, t0, end + 0.02, Math.random() * 1.8);
  return src;
}

/** 2-operator FM (bells, metallic pings, growls) */
export function fm(v, o) {
  const ctx = v.ctx;
  const t0 = v.t + (o.t || 0);
  const a = o.a ?? 0.002;
  const h = o.h ?? 0;
  const d = o.d ?? 0.6;
  const f = Math.max(1, o.f * v.pitch);
  const car = ctx.createOscillator();
  car.type = o.type || 'sine';
  const mod = ctx.createOscillator();
  mod.type = o.mtype || 'sine';
  const ratio = o.ratio ?? 2;
  if (o.f2) {
    ramp(car.frequency, t0, f, Math.max(1, o.f2 * v.pitch), o.glide ?? a + h + d);
    ramp(mod.frequency, t0, f * ratio, Math.max(1, o.f2 * v.pitch * ratio), o.glide ?? a + h + d);
  } else {
    car.frequency.setValueAtTime(f, t0);
    mod.frequency.setValueAtTime(f * ratio, t0);
  }
  const mg = ctx.createGain();
  const i0 = (o.index ?? 3) * f;
  const i1 = (o.index2 ?? (o.index ?? 3) * 0.15) * f;
  ramp(mg.gain, t0, Math.max(0.01, i0), Math.max(0.01, i1), o.iglide ?? a + h + d);
  mod.connect(mg);
  mg.connect(car.frequency);
  const g = ctx.createGain();
  const end = envelope(g.gain, t0, a, h, d, o.g ?? 0.3, o.curve);
  car.connect(g);
  g.connect(o.dest || v.out);
  v.add(mg);
  v.add(g);
  v.src(mod, t0, end + 0.02);
  v.src(car, t0, end + 0.02);
  return car;
}

/** biquad filter connected to dest (or the voice output) with optional sweep */
export function filt(v, o) {
  const ctx = v.ctx;
  const t0 = v.t + (o.t || 0);
  const fl = ctx.createBiquadFilter();
  fl.type = o.type || 'lowpass';
  const f = o.f ?? 1000;
  if (o.f2) ramp(fl.frequency, t0, f, o.f2, o.glide ?? 0.3, o.lin !== true);
  else fl.frequency.setValueAtTime(f, t0);
  fl.Q.value = o.q ?? 0.7;
  if (o.gain != null) fl.gain.value = o.gain;
  fl.connect(o.dest || v.out);
  return v.add(fl);
}

/**
 * LFO modulating an AudioParam: adds `depth * wave(rate)` around the param's own value.
 * o: { type, rate, rate2?, depth, depth2?, t, dur }
 */
export function lfo(v, param, o) {
  const ctx = v.ctx;
  const t0 = v.t + (o.t || 0);
  const dur = o.dur ?? 0.5;
  const osc = ctx.createOscillator();
  osc.type = o.type || 'sine';
  if (o.rate2) ramp(osc.frequency, t0, o.rate, o.rate2, dur);
  else osc.frequency.setValueAtTime(o.rate ?? 5, t0);
  const g = ctx.createGain();
  if (o.depth2 != null) ramp(g.gain, t0, o.depth, o.depth2, dur, false);
  else g.gain.setValueAtTime(o.depth ?? 10, t0);
  osc.connect(g);
  g.connect(param);
  v.add(g);
  v.src(osc, t0, t0 + dur + 0.02);
  return osc;
}

export function drive(v, amount = 2, dest = null) {
  const ws = v.ctx.createWaveShaper();
  ws.curve = driveCurve(amount);
  ws.oversample = 'none';
  ws.connect(dest || v.out);
  return v.add(ws);
}

export function gainNode(v, value = 1, dest = null) {
  const g = v.ctx.createGain();
  g.gain.value = value;
  g.connect(dest || v.out);
  return v.add(g);
}

/** short random crackle: n tiny noise ticks spread over `span` seconds */
export function crackle(v, o) {
  const n = o.n ?? 6;
  for (let i = 0; i < n; i++) {
    noise(v, {
      t: (o.t || 0) + Math.random() * (o.span ?? 0.2),
      a: 0.001,
      d: o.d ?? 0.02 + Math.random() * 0.03,
      g: (o.g ?? 0.2) * (0.5 + Math.random() * 0.5),
      filter: o.filter || 'bandpass',
      f: (o.f ?? 3000) * (0.6 + Math.random() * 0.9),
      q: o.q ?? 2,
      dest: o.dest,
    });
  }
}
