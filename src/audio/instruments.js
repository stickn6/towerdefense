import { mtof, tone, noise, fm, filt, drive, lfo, crackle } from './dsp.js';

/**
 * Pitched & percussive instruments shared by the music tracks and the SFX stingers.
 * Signature: inst(voice, o) where o = { m: midi note, t: start offset (s), d: length (s), g: peak gain,
 * dest?: node, ...instrument params }. All times are relative to voice.t.
 */

/** warm detuned pad: 2 oscillators -> slowly opening lowpass */
export function pad(v, o) {
  const a = o.a ?? 0.9;
  const r = o.r ?? 1.6;
  const d = o.d ?? 2;
  const g = o.g ?? 0.1;
  const cut = o.cutoff ?? 1400;
  const hold = Math.max(0.05, d - a * 0.6); // release starts near the end of the chord
  const lp = filt(v, { type: 'lowpass', f: cut * 0.45, f2: cut, glide: a + d * 0.5, q: o.q ?? 0.5, t: o.t, dest: o.dest });
  const f = mtof(o.m);
  const det = o.det ?? 7;
  const spec = o.wave ? { wave: o.wave } : { type: o.type || 'sawtooth' };
  tone(v, { ...spec, f, det: -det, t: o.t, a, h: hold, d: r, g: g * 0.5, dest: lp });
  tone(v, { ...spec, f, det: det, t: o.t, a: a * 1.1, h: hold, d: r, g: g * 0.5, dest: lp });
  if (o.sub) tone(v, { type: 'sine', f: f * 0.5, t: o.t, a, h: hold, d: r, g: g * o.sub, dest: lp });
}

/** airy formant "choir" pad */
export function choir(v, o) {
  const a = o.a ?? 1.2;
  const r = o.r ?? 1.8;
  const d = o.d ?? 2;
  const g = o.g ?? 0.08;
  const hold = Math.max(0.05, d - a * 0.6);
  const f = mtof(o.m);
  const out = filt(v, { type: 'lowpass', f: o.cutoff ?? 2600, q: 0.3, t: o.t, dest: o.dest });
  const f1 = filt(v, { type: 'bandpass', f: o.f1 ?? 650, q: 3, t: o.t, dest: out });
  const f2 = filt(v, { type: 'bandpass', f: o.f2 ?? 1150, q: 4, t: o.t, dest: out });
  for (const [det, dest] of [[-6, f1], [5, f2], [0, f1]]) {
    tone(v, { wave: 'choir', f, det, t: o.t, a, h: hold, d: r, g: g * 0.9, dest, vib: [4.8 + Math.random(), 9, a * 0.7] });
  }
}

/** plucked string / harp: bright attack, filter closes */
export function pluck(v, o) {
  const d = o.d ?? 0.6;
  const g = o.g ?? 0.15;
  const cut = o.cutoff ?? 3200;
  const lp = filt(v, { type: 'lowpass', f: cut, f2: Math.max(180, cut * 0.12), glide: d * 0.7, q: o.q ?? 1.2, t: o.t, dest: o.dest });
  const f = mtof(o.m);
  tone(v, { type: o.wave || 'triangle', f, t: o.t, a: 0.002, d, g, dest: lp });
  if (o.body !== false) tone(v, { type: 'sine', f: f * 2, t: o.t, a: 0.001, d: d * 0.35, g: g * 0.35, dest: lp });
}

/** oud / sitar-like nasal pluck (sawtooth through a resonant bandpass) */
export function oud(v, o) {
  const d = o.d ?? 0.5;
  const g = o.g ?? 0.12;
  const f = mtof(o.m);
  const bp = filt(v, { type: 'bandpass', f: f * 3, f2: f * 1.5, glide: d * 0.5, q: 2.2, t: o.t, dest: o.dest });
  tone(v, { type: 'sawtooth', f: f * 1.006, f2: f, glide: 0.03, t: o.t, a: 0.002, d, g, dest: bp });
  tone(v, { type: 'triangle', f, t: o.t, a: 0.002, d: d * 0.8, g: g * 0.6, dest: o.dest || v.out });
}

/** FM bell / celesta */
export function bell(v, o) {
  const d = o.d ?? 1.6;
  const g = o.g ?? 0.1;
  const f = mtof(o.m);
  fm(v, { f, ratio: o.ratio ?? 3.5, index: o.index ?? 2.2, index2: 0.05, t: o.t, a: 0.002, d, g, dest: o.dest });
  if (o.shimmer !== false) fm(v, { f: f * 2.01, ratio: 1.41, index: 0.6, t: o.t, a: 0.002, d: d * 0.45, g: g * 0.25, dest: o.dest });
}

/** glassy crystal bell (inharmonic, very bright, long) */
export function glass(v, o) {
  const d = o.d ?? 2.2;
  const g = o.g ?? 0.08;
  const f = mtof(o.m);
  fm(v, { f, ratio: 2.76, index: 1.4, index2: 0.02, t: o.t, a: 0.001, d, g, dest: o.dest });
  tone(v, { wave: 'glass', f: f * 2, t: o.t, a: 0.001, d: d * 0.6, g: g * 0.35, dest: o.dest });
}

/** marimba / music box mallet */
export function mallet(v, o) {
  const d = o.d ?? 0.45;
  const g = o.g ?? 0.14;
  const f = mtof(o.m);
  tone(v, { type: 'sine', f, t: o.t, a: 0.001, d, g, dest: o.dest });
  tone(v, { type: 'sine', f: f * 3.98, t: o.t, a: 0.001, d: d * 0.18, g: g * 0.35, dest: o.dest });
  tone(v, { type: 'sine', f: f * 10.1, t: o.t, a: 0.0005, d: 0.02, g: g * 0.12, dest: o.dest });
}

/** soft round bass */
export function bass(v, o) {
  const d = o.d ?? 0.5;
  const g = o.g ?? 0.22;
  const f = mtof(o.m);
  const lp = filt(v, { type: 'lowpass', f: o.cutoff ?? 900, f2: (o.cutoff ?? 900) * 0.5, glide: d, q: o.q ?? 1, t: o.t, dest: o.dest });
  tone(v, { type: o.wave || 'triangle', f, t: o.t, a: 0.008, h: d * 0.55, d: d * 0.6, g: g * 0.7, dest: lp });
  tone(v, { type: 'sine', f, t: o.t, a: 0.006, h: d * 0.55, d: d * 0.6, g: g * 0.6, dest: lp });
}

/** flute / ocarina lead with delayed vibrato and breath */
export function lead(v, o) {
  const d = o.d ?? 0.5;
  const g = o.g ?? 0.1;
  const f = mtof(o.m);
  const lp = filt(v, { type: 'lowpass', f: o.cutoff ?? 3800, q: 0.5, t: o.t, dest: o.dest });
  tone(v, { wave: o.wave || 'flute', f, t: o.t, a: o.a ?? 0.05, h: d, d: o.r ?? 0.25, g, dest: lp, vib: [5.2, o.vibCents ?? 14, 0.18] });
  if (o.breath !== false) noise(v, { filter: 'bandpass', f: f * 2, q: 3, t: o.t, a: 0.04, h: d * 0.3, d: 0.15, g: g * 0.22, dest: lp });
}

/** brass section stab / swell (horns, fanfares) */
export function brass(v, o) {
  const d = o.d ?? 0.6;
  const g = o.g ?? 0.14;
  const a = o.a ?? 0.05;
  const f = mtof(o.m);
  const cut = o.cutoff ?? 2400;
  const lp = filt(v, { type: 'lowpass', f: 300, f2: cut, glide: a + 0.06, q: 1.2, t: o.t, dest: o.dest });
  // filter closes a bit after the swell
  lp.frequency.setTargetAtTime(cut * 0.55, v.t + (o.t || 0) + a + 0.1, d * 0.5);
  tone(v, { wave: 'brass', f, det: -6, t: o.t, a, h: d, d: o.r ?? 0.3, g: g * 0.55, dest: lp, vib: [5.5, 8, 0.25] });
  tone(v, { wave: 'brass', f, det: 7, t: o.t, a: a * 1.2, h: d, d: o.r ?? 0.3, g: g * 0.55, dest: lp });
}

// ------------------------------------------------------------------ percussion
export function kick(v, o) {
  const g = o.g ?? 0.5;
  tone(v, { type: 'sine', f: o.f ?? 150, f2: o.f2 ?? 45, glide: 0.11, t: o.t, a: 0.001, d: o.d ?? 0.32, g, dest: o.dest });
  noise(v, { filter: 'lowpass', f: 2500, t: o.t, a: 0.0005, d: 0.012, g: g * 0.25, dest: o.dest });
}

export function snare(v, o) {
  const g = o.g ?? 0.25;
  noise(v, { filter: 'bandpass', f: o.f ?? 2200, q: 0.8, t: o.t, a: 0.001, d: o.d ?? 0.14, g, dest: o.dest });
  tone(v, { type: 'triangle', f: 200, f2: 160, t: o.t, a: 0.001, d: 0.07, g: g * 0.6, dest: o.dest });
}

export function clap(v, o) {
  const g = o.g ?? 0.22;
  for (let i = 0; i < 3; i++) noise(v, { filter: 'bandpass', f: 1400, q: 1.4, t: (o.t || 0) + i * 0.011, a: 0.001, d: 0.012, g: g * 0.8, dest: o.dest });
  noise(v, { filter: 'bandpass', f: 1300, q: 1.1, t: (o.t || 0) + 0.033, a: 0.001, d: 0.13, g, dest: o.dest });
}

export function hat(v, o) {
  noise(v, { filter: 'highpass', f: o.f ?? 7500, q: 0.8, t: o.t, a: 0.001, d: o.d ?? 0.035, g: o.g ?? 0.08, dest: o.dest, fp: false });
}

export function shaker(v, o) {
  noise(v, { filter: 'bandpass', f: o.f ?? 6500, q: 1.4, t: o.t, a: o.a ?? 0.012, d: o.d ?? 0.06, g: o.g ?? 0.06, dest: o.dest, fp: false });
}

export function tamb(v, o) {
  const g = o.g ?? 0.06;
  noise(v, { filter: 'highpass', f: 8500, t: o.t, a: 0.001, d: 0.09, g, dest: o.dest, fp: false });
  fm(v, { f: 4200, ratio: 1.37, index: 3, t: o.t, a: 0.001, d: 0.08, g: g * 0.35, dest: o.dest });
}

export function tom(v, o) {
  const g = o.g ?? 0.3;
  const f = o.f ?? 140;
  tone(v, { type: 'sine', f, f2: f * 0.6, glide: 0.2, t: o.t, a: 0.001, d: o.d ?? 0.35, g, dest: o.dest });
  noise(v, { filter: 'lowpass', f: 900, t: o.t, a: 0.001, d: 0.04, g: g * 0.3, dest: o.dest });
}

/** frame drum: 'doum' (low) when o.low, otherwise 'tek' (rim) */
export function frame(v, o) {
  const g = o.g ?? 0.3;
  if (o.low) {
    tone(v, { type: 'sine', f: 95, f2: 62, glide: 0.2, t: o.t, a: 0.002, d: 0.45, g, dest: o.dest });
    noise(v, { color: 'brown', filter: 'lowpass', f: 400, t: o.t, a: 0.002, d: 0.12, g: g * 0.4, dest: o.dest });
  } else {
    tone(v, { type: 'triangle', f: 420, f2: 360, t: o.t, a: 0.001, d: 0.06, g: g * 0.5, dest: o.dest });
    noise(v, { filter: 'bandpass', f: 2600, q: 1.2, t: o.t, a: 0.001, d: 0.05, g: g * 0.5, dest: o.dest, fp: false });
  }
}

/** woodblock / rim tick */
export function wood(v, o) {
  const g = o.g ?? 0.12;
  const f = o.f ?? 1150;
  tone(v, { type: 'sine', f, t: o.t, a: 0.0005, d: o.d ?? 0.045, g, dest: o.dest });
  noise(v, { filter: 'bandpass', f: f * 1.8, q: 4, t: o.t, a: 0.0005, d: 0.02, g: g * 0.5, dest: o.dest });
}

/** reverse-swell (noise rising into a cut) */
export function swell(v, o) {
  const d = o.d ?? 1.2;
  noise(v, { color: 'pink', filter: 'bandpass', f: o.f ?? 400, f2: o.f2 ?? 3000, glide: d, q: 1.5, t: o.t, a: d, d: 0.04, g: o.g ?? 0.06, dest: o.dest });
}

/** timpani-like roll/hit */
export function timpani(v, o) {
  const g = o.g ?? 0.35;
  const f = mtof(o.m ?? 38);
  tone(v, { type: 'sine', f: f * 1.15, f2: f, glide: 0.08, t: o.t, a: 0.002, d: o.d ?? 0.9, g, dest: o.dest });
  tone(v, { type: 'sine', f: f * 1.5, t: o.t, a: 0.002, d: (o.d ?? 0.9) * 0.4, g: g * 0.3, dest: o.dest });
  noise(v, { color: 'brown', filter: 'lowpass', f: 500, t: o.t, a: 0.002, d: 0.15, g: g * 0.5, dest: o.dest });
}

/** heartbeat double-thump (void) */
export function heartbeat(v, o) {
  kick(v, { t: o.t, f: 90, f2: 40, d: 0.25, g: (o.g ?? 0.35), dest: o.dest });
  kick(v, { t: (o.t || 0) + 0.22, f: 80, f2: 38, d: 0.3, g: (o.g ?? 0.35) * 0.7, dest: o.dest });
}

export { drive, lfo, crackle };

export const INSTRUMENTS = {
  pad,
  choir,
  pluck,
  oud,
  bell,
  glass,
  mallet,
  bass,
  lead,
  brass,
  kick,
  snare,
  clap,
  hat,
  shaker,
  tamb,
  tom,
  frame,
  wood,
  swell,
  timpani,
  heartbeat,
};
