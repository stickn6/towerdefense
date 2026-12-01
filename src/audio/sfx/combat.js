import { tone, noise, fm, filt, drive, lfo, crackle } from '../dsp.js';

/**
 * Combat SFX: tower fire sounds, impacts / explosions, enemy deaths.
 * Sound def: { fn(voice, opts), vol, gap (min s between plays), max (concurrent voices), prio (0 spam .. 3 critical),
 *              vary: [pitchVariation, volumeVariation], rev (reverb send), duck? (momentary music duck) }
 * opts commonly carries: level (tower level 1..4), branch, size, radius.
 */
export const COMBAT = {};
const S = COMBAT;

// ------------------------------------------------------------------ tower fire
S.ballista = {
  vol: 0.55, gap: 0.045, max: 5, prio: 0, vary: [0.07, 0.15], rev: 0.06,
  fn(v, o) {
    const heavy = (o.level || 1) >= 3;
    const lp = filt(v, { type: 'lowpass', f: 3400, f2: 420, glide: 0.16, q: 5 });
    tone(v, { type: 'sawtooth', f: heavy ? 150 : 195, f2: heavy ? 118 : 160, glide: 0.2, a: 0.001, d: 0.2, g: 0.24, dest: lp });
    tone(v, { type: 'triangle', f: heavy ? 300 : 390, f2: 290, a: 0.001, d: 0.11, g: 0.12, dest: lp });
    noise(v, { filter: 'bandpass', f: 2200, f2: 5600, glide: 0.08, a: 0.002, d: 0.08, g: 0.2, q: 1.6 });
    tone(v, { type: 'sine', f: 540, f2: 250, a: 0.0008, d: 0.045, g: 0.28 });
  },
};

S.cannon = {
  vol: 0.6, gap: 0.07, max: 4, prio: 0, vary: [0.06, 0.12], rev: 0.12,
  fn(v, o) {
    const s = 1 + ((o.level || 1) - 1) * 0.12;
    tone(v, { type: 'sine', f: 150 / s, f2: 42, glide: 0.22, a: 0.002, d: 0.3 * s, g: 0.62 });
    const dr = drive(v, 3);
    noise(v, { color: 'brown', filter: 'lowpass', f: 2000, f2: 220, glide: 0.25, a: 0.001, d: 0.32 * s, g: 0.75, dest: dr, q: 0.7 });
    noise(v, { filter: 'bandpass', f: 3200, a: 0.0005, d: 0.03, g: 0.32, q: 0.8 });
  },
};

S.frost = {
  vol: 0.45, gap: 0.06, max: 4, prio: 0, vary: [0.05, 0.15], rev: 0.25,
  fn(v) {
    const base = Math.random() < 0.5 ? 1568 : 1760;
    fm(v, { f: base, ratio: 3.01, index: 1.3, index2: 0.1, a: 0.002, d: 0.5, g: 0.12 });
    fm(v, { f: base * 1.5, ratio: 2.0, index: 0.7, t: 0.035, a: 0.002, d: 0.35, g: 0.06 });
    noise(v, { filter: 'highpass', f: 6500, a: 0.006, d: 0.22, g: 0.07 });
    tone(v, { type: 'sine', f: 1100, f2: 2600, glide: 0.07, a: 0.001, d: 0.08, g: 0.05 });
  },
};

S.frostAura = {
  vol: 0.4, gap: 0.25, max: 2, prio: 0, vary: [0.04, 0.1], rev: 0.35,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 2500, f2: 6000, glide: 0.4, q: 2, a: 0.08, d: 0.4, g: 0.1 });
    fm(v, { f: 2093, ratio: 1.5, index: 0.8, t: 0.05, a: 0.002, d: 0.6, g: 0.05 });
  },
};

S.tesla = {
  vol: 0.5, gap: 0.05, max: 4, prio: 0, vary: [0.1, 0.15], rev: 0.1,
  fn(v, o) {
    const bp = filt(v, { type: 'bandpass', f: 1900, q: 1.1 });
    const osc = tone(v, { type: 'sawtooth', f: 95 + Math.random() * 50, a: 0.001, h: 0.04, d: 0.14, g: 0.36, dest: bp });
    lfo(v, osc.frequency, { type: 'square', rate: 47 + Math.random() * 30, depth: 70, dur: 0.2 });
    crackle(v, { n: 7 + ((o.level || 1) > 2 ? 3 : 0), span: 0.16, f: 4200, g: 0.22, q: 3 });
    noise(v, { filter: 'highpass', f: 5200, a: 0.0008, d: 0.05, g: 0.18 });
  },
};

S.flame = {
  vol: 0.5, gap: 0.18, max: 3, prio: 0, vary: [0.08, 0.15], rev: 0.08,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 380, f2: 1500, glide: 0.25, a: 0.07, h: 0.08, d: 0.42, g: 0.4, q: 0.9 });
    noise(v, { color: 'brown', filter: 'lowpass', f: 520, a: 0.05, h: 0.1, d: 0.45, g: 0.4 });
    crackle(v, { n: 5, span: 0.5, f: 2600, g: 0.07, q: 1 });
  },
};

S.mortar = {
  vol: 0.6, gap: 0.1, max: 3, prio: 0, vary: [0.05, 0.1], rev: 0.18,
  fn(v) {
    tone(v, { type: 'sine', f: 115, f2: 38, glide: 0.2, a: 0.002, d: 0.42, g: 0.65 });
    noise(v, { color: 'brown', filter: 'lowpass', f: 950, f2: 150, glide: 0.3, a: 0.002, d: 0.45, g: 0.6 });
    noise(v, { filter: 'bandpass', f: 1300, a: 0.0008, d: 0.05, g: 0.28 });
    // the shell's falling whistle
    tone(v, { type: 'sine', f: 2200, f2: 950, glide: 0.75, t: 0.32, a: 0.18, h: 0.22, d: 0.35, g: 0.035, vib: [7, 14] });
  },
};

S.prism = {
  vol: 0.45, gap: 0.12, max: 3, prio: 0, vary: [0.04, 0.1], rev: 0.25,
  fn(v) {
    const lp = filt(v, { type: 'lowpass', f: 900, f2: 3200, glide: 0.25, q: 6 });
    tone(v, { type: 'sawtooth', f: 220, f2: 440, glide: 0.22, a: 0.02, h: 0.05, d: 0.3, g: 0.12, dest: lp });
    tone(v, { type: 'sine', f: 880, f2: 1760, glide: 0.22, a: 0.02, d: 0.35, g: 0.07 });
    fm(v, { f: 1320, ratio: 1.5, index: 2, a: 0.04, d: 0.4, g: 0.04 });
  },
};

S.venom = {
  vol: 0.5, gap: 0.05, max: 4, prio: 0, vary: [0.1, 0.15], rev: 0.06,
  fn(v) {
    tone(v, { type: 'sine', f: 540, f2: 140, glide: 0.08, a: 0.002, d: 0.12, g: 0.36 });
    noise(v, { filter: 'bandpass', f: 1500, f2: 480, glide: 0.1, a: 0.002, d: 0.12, g: 0.24, q: 2.5 });
    tone(v, { type: 'sine', f: 900, f2: 1600, glide: 0.04, t: 0.05, a: 0.002, d: 0.05, g: 0.1 });
  },
};

S.missile = {
  vol: 0.5, gap: 0.05, max: 4, prio: 0, vary: [0.08, 0.15], rev: 0.1,
  fn(v, o) {
    const big = o.branch === 'b';
    noise(v, { filter: 'bandpass', f: big ? 220 : 400, f2: big ? 1800 : 2900, glide: big ? 0.6 : 0.35, a: 0.01, h: 0.05, d: big ? 0.7 : 0.35, g: 0.32, q: 1.2 });
    noise(v, { filter: 'lowpass', f: 1300, a: 0.001, d: 0.06, g: 0.35 });
    tone(v, { type: 'sawtooth', f: 170, f2: 640, glide: 0.3, a: 0.01, d: 0.3, g: 0.045 });
    if (big) tone(v, { type: 'sine', f: 90, f2: 40, a: 0.005, d: 0.6, g: 0.5 });
  },
};

S.railCharge = {
  vol: 0.4, gap: 0.08, max: 3, prio: 0, vary: [0.03, 0.1], rev: 0.1,
  fn(v, o) {
    const d = Math.max(0.15, Math.min(1.2, o.dur ?? 0.45));
    tone(v, { type: 'sine', f: 280, f2: 2500, glide: d, a: d * 0.85, d: 0.05, g: 0.1, vib: [22, 35] });
    tone(v, { type: 'sawtooth', f: 140, f2: 1250, glide: d, a: d * 0.9, d: 0.04, g: 0.03 });
  },
};

S.railgun = {
  vol: 0.6, gap: 0.08, max: 3, prio: 1, vary: [0.04, 0.1], rev: 0.22,
  fn(v) {
    noise(v, { filter: 'highpass', f: 2600, a: 0.0004, d: 0.08, g: 0.6 });
    tone(v, { type: 'square', f: 2700, f2: 880, glide: 0.25, a: 0.0005, d: 0.28, g: 0.07 });
    tone(v, { type: 'sine', f: 95, f2: 34, glide: 0.2, a: 0.001, d: 0.35, g: 0.55 });
    fm(v, { f: 330, ratio: 3.7, index: 6, index2: 0.2, a: 0.001, d: 0.5, g: 0.11 });
  },
};

S.vortex = {
  vol: 0.55, gap: 0.15, max: 3, prio: 0, vary: [0.05, 0.1], rev: 0.3,
  fn(v, o) {
    const lp = filt(v, { type: 'lowpass', f: 420, q: 9 });
    lfo(v, lp.frequency, { type: 'sine', rate: 7, rate2: 4, depth: 330, dur: 0.8 });
    const f = o.branch === 'a' ? 44 : 55;
    tone(v, { type: 'sawtooth', f, f2: f * 0.75, glide: 0.7, a: 0.04, h: 0.25, d: 0.4, g: 0.36, dest: lp });
    tone(v, { type: 'sine', f, f2: f * 0.75, glide: 0.7, a: 0.04, h: 0.25, d: 0.4, g: 0.3 });
    noise(v, { color: 'pink', filter: 'bandpass', f: 2400, f2: 300, glide: 0.5, q: 2, a: 0.3, d: 0.15, g: 0.08 });
  },
};

S.beaconPulse = {
  vol: 0.35, gap: 0.3, max: 2, prio: 0, vary: [0.02, 0.1], rev: 0.4,
  fn(v) {
    fm(v, { f: 660, ratio: 2, index: 1, a: 0.02, d: 0.7, g: 0.07 });
    fm(v, { f: 990, ratio: 2, index: 0.7, t: 0.05, a: 0.02, d: 0.6, g: 0.05 });
  },
};

// ------------------------------------------------------------------ impacts
S.hitThunk = {
  vol: 0.35, gap: 0.035, max: 4, prio: 0, vary: [0.12, 0.2], rev: 0.02,
  fn(v) {
    noise(v, { filter: 'lowpass', f: 1600, a: 0.0006, d: 0.035, g: 0.4 });
    tone(v, { type: 'sine', f: 190, f2: 90, glide: 0.04, a: 0.0006, d: 0.05, g: 0.3 });
  },
};

S.hitIce = {
  vol: 0.3, gap: 0.04, max: 3, prio: 0, vary: [0.1, 0.2], rev: 0.15,
  fn(v) {
    fm(v, { f: 2637, ratio: 2.3, index: 1.2, a: 0.0006, d: 0.12, g: 0.1 });
    noise(v, { filter: 'highpass', f: 5000, a: 0.0006, d: 0.05, g: 0.12 });
  },
};

S.hitPoison = {
  vol: 0.3, gap: 0.04, max: 3, prio: 0, vary: [0.12, 0.2], rev: 0.03,
  fn(v) {
    noise(v, { filter: 'bandpass', f: 900, f2: 400, glide: 0.06, q: 3, a: 0.001, d: 0.07, g: 0.3 });
    tone(v, { type: 'sine', f: 380, f2: 180, glide: 0.05, a: 0.001, d: 0.06, g: 0.2 });
  },
};

S.hitFire = {
  vol: 0.3, gap: 0.05, max: 3, prio: 0, vary: [0.1, 0.2], rev: 0.03,
  fn(v) {
    noise(v, { filter: 'highpass', f: 2500, a: 0.002, d: 0.12, g: 0.18 });
    noise(v, { color: 'brown', filter: 'lowpass', f: 700, a: 0.001, d: 0.08, g: 0.3 });
  },
};

S.hitArcane = {
  vol: 0.28, gap: 0.05, max: 3, prio: 0, vary: [0.06, 0.2], rev: 0.2,
  fn(v) {
    fm(v, { f: 1480, ratio: 1.5, index: 1.5, a: 0.001, d: 0.15, g: 0.09 });
    tone(v, { type: 'sine', f: 740, f2: 1100, glide: 0.05, a: 0.001, d: 0.08, g: 0.08 });
  },
};

S.hitShock = {
  vol: 0.28, gap: 0.05, max: 3, prio: 0, vary: [0.1, 0.2], rev: 0.05,
  fn(v) {
    crackle(v, { n: 4, span: 0.06, f: 4500, g: 0.2, q: 3 });
  },
};

S.boomSmall = {
  vol: 0.5, gap: 0.05, max: 4, prio: 0, vary: [0.08, 0.15], rev: 0.1,
  fn(v) {
    tone(v, { type: 'sine', f: 130, f2: 48, glide: 0.15, a: 0.001, d: 0.2, g: 0.5 });
    noise(v, { color: 'pink', filter: 'lowpass', f: 2600, f2: 320, glide: 0.2, a: 0.001, d: 0.25, g: 0.45 });
  },
};

S.boom = {
  vol: 0.6, gap: 0.07, max: 4, prio: 1, vary: [0.07, 0.12], rev: 0.2,
  fn(v) {
    tone(v, { type: 'sine', f: 95, f2: 34, glide: 0.3, a: 0.002, d: 0.42, g: 0.62 });
    const dr = drive(v, 2.5);
    noise(v, { color: 'brown', filter: 'lowpass', f: 1800, f2: 200, glide: 0.4, a: 0.001, d: 0.5, g: 0.8, dest: dr });
    noise(v, { filter: 'bandpass', f: 2400, a: 0.0005, d: 0.04, g: 0.3 });
    crackle(v, { t: 0.05, n: 5, span: 0.35, f: 2200, g: 0.08, q: 1.2 });
  },
};

S.boomLarge = {
  vol: 0.7, gap: 0.12, max: 3, prio: 1, vary: [0.05, 0.1], rev: 0.32, duck: 0.15,
  fn(v) {
    tone(v, { type: 'sine', f: 75, f2: 26, glide: 0.6, a: 0.003, d: 0.9, g: 0.7 });
    const dr = drive(v, 3);
    noise(v, { color: 'brown', filter: 'lowpass', f: 1500, f2: 110, glide: 0.8, a: 0.002, d: 1.1, g: 0.9, dest: dr });
    noise(v, { filter: 'bandpass', f: 1800, a: 0.0005, d: 0.06, g: 0.35 });
    crackle(v, { t: 0.08, n: 10, span: 0.8, f: 1800, g: 0.07, q: 1.2 });
  },
};

S.iceShatter = {
  vol: 0.4, gap: 0.06, max: 3, prio: 0, vary: [0.08, 0.15], rev: 0.25,
  fn(v) {
    crackle(v, { n: 6, span: 0.12, f: 6000, g: 0.14, q: 4, filter: 'highpass' });
    fm(v, { f: 2093, ratio: 2.76, index: 1, a: 0.001, d: 0.3, g: 0.08 });
    fm(v, { f: 3136, ratio: 2.1, index: 0.8, t: 0.03, a: 0.001, d: 0.2, g: 0.05 });
  },
};

S.acidSplash = {
  vol: 0.4, gap: 0.06, max: 3, prio: 0, vary: [0.1, 0.15], rev: 0.06,
  fn(v) {
    noise(v, { filter: 'bandpass', f: 1300, f2: 300, glide: 0.18, q: 2, a: 0.002, d: 0.22, g: 0.35 });
    tone(v, { type: 'sine', f: 420, f2: 120, glide: 0.15, a: 0.001, d: 0.15, g: 0.3 });
    for (let i = 0; i < 3; i++) tone(v, { type: 'sine', f: 700 + Math.random() * 900, f2: 1600, t: 0.05 + i * 0.05, a: 0.001, d: 0.04, g: 0.06 });
  },
};

S.fireBurst = {
  vol: 0.55, gap: 0.08, max: 3, prio: 1, vary: [0.08, 0.12], rev: 0.18,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 300, f2: 1800, glide: 0.15, q: 0.8, a: 0.01, d: 0.6, g: 0.5 });
    tone(v, { type: 'sine', f: 110, f2: 40, glide: 0.3, a: 0.002, d: 0.4, g: 0.45 });
    crackle(v, { t: 0.05, n: 8, span: 0.6, f: 2800, g: 0.07, q: 1 });
  },
};

S.quake = {
  vol: 0.6, gap: 0.2, max: 2, prio: 1, vary: [0.05, 0.1], rev: 0.25,
  fn(v) {
    noise(v, { color: 'brown', filter: 'lowpass', f: 260, f2: 90, glide: 0.9, a: 0.02, h: 0.2, d: 0.9, g: 0.9 });
    tone(v, { type: 'sine', f: 52, f2: 30, glide: 1, a: 0.01, h: 0.2, d: 0.9, g: 0.5 });
    crackle(v, { t: 0.05, n: 8, span: 0.7, f: 900, g: 0.12, q: 1.5 });
  },
};

S.chainZap = {
  vol: 0.35, gap: 0.08, max: 2, prio: 0, vary: [0.1, 0.15], rev: 0.08,
  fn(v) {
    crackle(v, { n: 6, span: 0.12, f: 3500, g: 0.15, q: 2.5 });
    tone(v, { type: 'square', f: 1400, f2: 300, glide: 0.1, a: 0.001, d: 0.1, g: 0.03 });
  },
};

S.plague = {
  vol: 0.4, gap: 0.12, max: 2, prio: 0, vary: [0.1, 0.15], rev: 0.15,
  fn(v) {
    for (let i = 0; i < 4; i++) tone(v, { type: 'sine', f: 300 + Math.random() * 300, f2: 700 + Math.random() * 600, glide: 0.06, t: i * 0.06, a: 0.002, d: 0.06, g: 0.12 });
    noise(v, { filter: 'bandpass', f: 600, q: 2, a: 0.05, d: 0.3, g: 0.12 });
  },
};

S.goldBurst = {
  vol: 0.4, gap: 0.08, max: 3, prio: 1, vary: [0.03, 0.1], rev: 0.15,
  fn(v, o) {
    const n = o.small ? 1 : 3;
    for (let i = 0; i < n; i++) {
      const t = i * 0.07;
      const lp = filt(v, { type: 'lowpass', f: 5200, t });
      tone(v, { type: 'square', f: 988, t, a: 0.001, h: 0.04, d: 0.03, g: 0.05, dest: lp });
      tone(v, { type: 'square', f: 1319, t: t + 0.05, a: 0.001, h: 0.04, d: 0.2, g: 0.05, dest: lp });
    }
    fm(v, { f: 2637, ratio: 2, index: 0.5, t: 0.05, a: 0.001, d: 0.35, g: 0.035 });
  },
};

// ------------------------------------------------------------------ enemy deaths
S.popTiny = {
  vol: 0.35, gap: 0.03, max: 4, prio: 0, vary: [0.15, 0.2], rev: 0.03,
  fn(v) {
    tone(v, { type: 'sine', f: 1000, f2: 320, glide: 0.04, a: 0.0008, d: 0.05, g: 0.3 });
    noise(v, { filter: 'bandpass', f: 2500, q: 1.5, a: 0.0005, d: 0.025, g: 0.15 });
  },
};

S.pop = {
  vol: 0.4, gap: 0.04, max: 4, prio: 0, vary: [0.12, 0.2], rev: 0.04,
  fn(v) {
    tone(v, { type: 'sine', f: 640, f2: 150, glide: 0.07, a: 0.001, d: 0.09, g: 0.36 });
    noise(v, { filter: 'bandpass', f: 1700, f2: 600, glide: 0.06, q: 1.8, a: 0.001, d: 0.07, g: 0.22 });
  },
};

S.crunch = {
  vol: 0.45, gap: 0.05, max: 4, prio: 0, vary: [0.1, 0.15], rev: 0.06,
  fn(v) {
    crackle(v, { n: 5, span: 0.06, f: 1300, g: 0.22, q: 1.4 });
    noise(v, { filter: 'bandpass', f: 900, f2: 350, glide: 0.12, q: 1.2, a: 0.001, d: 0.14, g: 0.3 });
    tone(v, { type: 'sine', f: 210, f2: 60, glide: 0.12, a: 0.001, d: 0.16, g: 0.38 });
  },
};

S.crunchBig = {
  vol: 0.55, gap: 0.08, max: 3, prio: 1, vary: [0.08, 0.12], rev: 0.12,
  fn(v) {
    crackle(v, { n: 8, span: 0.12, f: 1000, g: 0.25, q: 1.2 });
    noise(v, { color: 'brown', filter: 'lowpass', f: 1100, f2: 160, glide: 0.3, a: 0.001, d: 0.35, g: 0.6 });
    tone(v, { type: 'sine', f: 120, f2: 38, glide: 0.25, a: 0.002, d: 0.35, g: 0.5 });
    const lp = filt(v, { type: 'lowpass', f: 700, q: 2 });
    tone(v, { type: 'sawtooth', f: 130, f2: 55, glide: 0.4, t: 0.02, a: 0.02, d: 0.4, g: 0.12, dest: lp });
  },
};

S.flyerDown = {
  vol: 0.4, gap: 0.05, max: 3, prio: 0, vary: [0.1, 0.15], rev: 0.08,
  fn(v) {
    tone(v, { type: 'sine', f: 760, f2: 180, glide: 0.06, a: 0.001, d: 0.08, g: 0.3 });
    noise(v, { filter: 'bandpass', f: 2600, f2: 500, glide: 0.25, q: 2, a: 0.002, d: 0.25, g: 0.12 });
    tone(v, { type: 'triangle', f: 1300, f2: 400, glide: 0.3, t: 0.03, a: 0.01, d: 0.25, g: 0.04 });
  },
};

S.shatter = {
  vol: 0.4, gap: 0.04, max: 4, prio: 0, vary: [0.1, 0.15], rev: 0.25,
  fn(v, o) {
    const big = (o.size || 1) > 1.1;
    crackle(v, { n: big ? 10 : 6, span: big ? 0.18 : 0.1, f: 5200, g: 0.15, q: 4, filter: 'highpass' });
    fm(v, { f: big ? 1568 : 2349, ratio: 2.76, index: 1.2, a: 0.001, d: big ? 0.5 : 0.3, g: 0.08 });
    fm(v, { f: big ? 2093 : 3136, ratio: 1.41, index: 0.8, t: 0.025, a: 0.001, d: 0.25, g: 0.05 });
    if (big) tone(v, { type: 'sine', f: 160, f2: 55, glide: 0.2, a: 0.001, d: 0.25, g: 0.35 });
  },
};

S.voidPop = {
  vol: 0.4, gap: 0.04, max: 4, prio: 0, vary: [0.12, 0.15], rev: 0.3,
  fn(v, o) {
    const big = (o.size || 1) > 1.1;
    noise(v, { color: 'pink', filter: 'bandpass', f: 300, f2: 2400, glide: 0.12, q: 3, a: 0.11, d: 0.03, g: 0.2 });
    const osc = tone(v, { type: 'sine', f: big ? 330 : 520, f2: big ? 70 : 120, glide: 0.25, t: 0.1, a: 0.001, d: 0.25, g: 0.3 });
    lfo(v, osc.detune, { type: 'sine', rate: 28, depth: 90, t: 0.1, dur: 0.25 });
  },
};

S.bossDeath = {
  vol: 0.85, gap: 0.5, max: 2, prio: 3, vary: [0.02, 0.05], rev: 0.4, duck: 0.6,
  fn(v) {
    // huge boom
    tone(v, { type: 'sine', f: 70, f2: 24, glide: 1.4, a: 0.004, d: 2.2, g: 0.75 });
    const dr = drive(v, 3.5);
    noise(v, { color: 'brown', filter: 'lowpass', f: 1500, f2: 90, glide: 1.6, a: 0.003, d: 2.4, g: 0.9, dest: dr });
    noise(v, { filter: 'bandpass', f: 1600, a: 0.0006, d: 0.1, g: 0.4 });
    // falling death-roar
    const bp = filt(v, { type: 'bandpass', f: 700, f2: 260, glide: 1.6, q: 3 });
    const r = tone(v, { type: 'sawtooth', f: 120, f2: 30, glide: 1.8, a: 0.05, h: 0.4, d: 1.4, g: 0.4, dest: bp });
    lfo(v, r.detune, { type: 'sine', rate: 9, rate2: 4, depth: 60, dur: 1.8 });
    crackle(v, { t: 0.1, n: 16, span: 1.6, f: 1600, g: 0.08, q: 1.2 });
    // release shimmer: aether flowing back
    for (let i = 0; i < 5; i++) fm(v, { f: [1047, 1319, 1568, 2093, 2637][i], ratio: 2, index: 0.6, t: 1.0 + i * 0.12, a: 0.01, d: 1.4, g: 0.04 });
  },
};

S.bossRoar = {
  vol: 0.75, gap: 1.2, max: 2, prio: 3, vary: [0.05, 0.05], rev: 0.35, duck: 0.45,
  fn(v, o) {
    const len = o.short ? 0.8 : 1.5;
    const out = filt(v, { type: 'lowpass', f: 2600, q: 0.6 });
    const dr = drive(v, 2.5, out);
    const f1 = filt(v, { type: 'bandpass', f: 650, f2: 420, glide: len, q: 4, dest: dr });
    const f2 = filt(v, { type: 'bandpass', f: 1150, f2: 820, glide: len, q: 5, dest: dr });
    const base = o.pitch0 ?? 72;
    for (const [det, dest, type] of [[-12, f1, 'sawtooth'], [9, f2, 'sawtooth'], [0, f1, 'square']]) {
      const osc = tone(v, { type, f: base * (type === 'square' ? 0.5 : 1), f2: base * 0.72, glide: len, det, a: 0.12, h: len * 0.5, d: len * 0.6, g: 0.42, dest });
      lfo(v, osc.detune, { type: 'sine', rate: 6.5, depth: 40, dur: len + 0.3 });
    }
    noise(v, { color: 'pink', filter: 'bandpass', f: 900, f2: 500, glide: len, q: 1.2, a: 0.1, h: len * 0.4, d: len * 0.6, g: 0.25, dest: dr });
    tone(v, { type: 'sine', f: 55, f2: 38, glide: len, a: 0.1, h: len * 0.4, d: len * 0.7, g: 0.4 });
  },
};

S.hydraRoar = {
  ...S.bossRoar,
  vol: 0.55,
  gap: 0.6,
  fn(v, o) {
    S.bossRoar.fn(v, { ...o, short: true, pitch0: 105 });
  },
};
