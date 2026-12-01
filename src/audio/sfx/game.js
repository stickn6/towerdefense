import { tone, noise, fm, filt, drive, lfo, crackle, at } from '../dsp.js';
import { brass, bell, glass, mallet, timpani, choir, pluck, kick, snare, swell, wood } from '../instruments.js';

/**
 * Game-flow SFX (waves, building, economy, results, enemy abilities) + UI sounds + spells/hero.
 * See combat.js for the sound-def format.
 */
export const GAME = {};
const S = GAME;

const chord = (v, notes, t, fnc, o) => notes.forEach((m, i) => fnc(v, { ...o, m, t: t + (o.strum || 0) * i }));

// ------------------------------------------------------------------ building & economy
S.build = {
  vol: 0.55, gap: 0.05, max: 3, prio: 2, vary: [0.03, 0.08], rev: 0.15,
  fn(v) {
    // two construction knocks + a settling thud + sparkle
    wood(v, { t: 0, f: 620, g: 0.25, d: 0.06 });
    wood(v, { t: 0.08, f: 760, g: 0.22, d: 0.06 });
    tone(v, { type: 'sine', f: 140, f2: 60, glide: 0.15, t: 0.14, a: 0.001, d: 0.22, g: 0.45 });
    noise(v, { color: 'brown', filter: 'lowpass', f: 900, t: 0.14, a: 0.001, d: 0.18, g: 0.3 });
    bell(v, { m: 84, t: 0.2, d: 0.6, g: 0.05, ratio: 2, index: 1 });
    bell(v, { m: 91, t: 0.26, d: 0.6, g: 0.04, ratio: 2, index: 1 });
  },
};

S.upgrade = {
  vol: 0.55, gap: 0.06, max: 2, prio: 2, vary: [0.01, 0.05], rev: 0.25,
  fn(v, o) {
    const base = 72 + ((o.level || 2) - 2) * 2;
    [0, 4, 7, 12].forEach((d, i) => bell(v, { m: base + d, t: i * 0.06, d: 0.7, g: 0.07, ratio: 2, index: 1.2 }));
    noise(v, { color: 'pink', filter: 'bandpass', f: 600, f2: 4000, glide: 0.3, q: 1.5, a: 0.25, d: 0.08, g: 0.1 });
    tone(v, { type: 'sine', f: 160, f2: 80, t: 0.28, a: 0.001, d: 0.2, g: 0.25 });
  },
};

S.branch = {
  vol: 0.65, gap: 0.1, max: 2, prio: 2, vary: [0, 0.03], rev: 0.35, duck: 0.25,
  fn(v) {
    swell(v, { t: 0, d: 0.45, f: 300, f2: 5000, g: 0.12 });
    timpani(v, { m: 38, t: 0.45, d: 1.0, g: 0.4 });
    chord(v, [60, 64, 67, 72], 0.45, brass, { d: 0.7, g: 0.07, a: 0.03, strum: 0.015 });
    [72, 76, 79, 84, 88].forEach((m, i) => bell(v, { m, t: 0.47 + i * 0.07, d: 1.2, g: 0.05, ratio: 3.5, index: 1.5 }));
  },
};

S.sell = {
  vol: 0.5, gap: 0.08, max: 2, prio: 2, vary: [0.02, 0.05], rev: 0.15,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 3000, f2: 500, glide: 0.25, q: 1.2, a: 0.01, d: 0.25, g: 0.12 });
    [1568, 1319, 1175].forEach((f, i) => {
      const lp = filt(v, { type: 'lowpass', f: 5000, t: 0.05 + i * 0.08 });
      tone(v, { type: 'square', f, t: 0.05 + i * 0.08, a: 0.001, h: 0.03, d: 0.18, g: 0.05, dest: lp });
    });
  },
};

S.coin = {
  vol: 0.4, gap: 0.05, max: 3, prio: 1, vary: [0.02, 0.1], rev: 0.12,
  fn(v) {
    const lp = filt(v, { type: 'lowpass', f: 5500 });
    tone(v, { type: 'square', f: 988, a: 0.001, h: 0.045, d: 0.03, g: 0.06, dest: lp });
    tone(v, { type: 'square', f: 1319, t: 0.06, a: 0.001, h: 0.05, d: 0.25, g: 0.06, dest: lp });
    fm(v, { f: 2637, ratio: 2, index: 0.5, t: 0.06, a: 0.001, d: 0.3, g: 0.03 });
  },
};

S.coinSmall = {
  vol: 0.25, gap: 0.06, max: 2, prio: 0, vary: [0.04, 0.15], rev: 0.08,
  fn(v) {
    fm(v, { f: 2349, ratio: 2, index: 0.6, a: 0.0006, d: 0.15, g: 0.08 });
    fm(v, { f: 3136, ratio: 2, index: 0.4, t: 0.04, a: 0.0006, d: 0.15, g: 0.06 });
  },
};

S.gold = {
  vol: 0.5, gap: 0.2, max: 2, prio: 2, vary: [0.01, 0.05], rev: 0.25,
  fn(v) {
    for (let i = 0; i < 6; i++) {
      const t = i * 0.045 + Math.random() * 0.02;
      fm(v, { f: 1900 + Math.random() * 1400, ratio: 2, index: 0.6, t, a: 0.0006, d: 0.25, g: 0.05 });
    }
    bell(v, { m: 88, t: 0.12, d: 0.9, g: 0.06, ratio: 2, index: 1 });
  },
};

S.stolen = {
  vol: 0.5, gap: 0.3, max: 1, prio: 2, vary: [0.02, 0.05], rev: 0.15,
  fn(v) {
    [1319, 1175, 988, 784].forEach((f, i) => {
      const lp = filt(v, { type: 'lowpass', f: 4000, t: i * 0.06 });
      tone(v, { type: 'square', f, t: i * 0.06, a: 0.001, h: 0.03, d: 0.1, g: 0.045, dest: lp });
    });
    tone(v, { type: 'sawtooth', f: 300, f2: 90, glide: 0.35, t: 0.15, a: 0.01, d: 0.3, g: 0.06 });
  },
};

// ------------------------------------------------------------------ waves & results
S.waveStart = {
  vol: 0.6, gap: 0.6, max: 1, prio: 2, vary: [0, 0.03], rev: 0.4, duck: 0.3,
  fn(v, o) {
    // war horn: perfect fifth swell, then the octave
    const r = o.boss ? 41 : 45; // F2 / A2
    brass(v, { m: r, t: 0, d: 0.55, a: 0.12, g: 0.16, cutoff: 1500, r: 0.25 });
    brass(v, { m: r + 7, t: 0, d: 0.55, a: 0.14, g: 0.1, cutoff: 1500, r: 0.25 });
    brass(v, { m: r + 12, t: 0.62, d: 0.9, a: 0.1, g: 0.16, cutoff: 1900, r: 0.6 });
    brass(v, { m: r + 19, t: 0.62, d: 0.9, a: 0.12, g: 0.08, cutoff: 1900, r: 0.6 });
    timpani(v, { m: r - 2 + 12, t: 0.62, d: 1.2, g: 0.32 });
  },
};

S.waveEarly = {
  ...S.waveStart,
  fn(v, o) {
    S.waveStart.fn(v, o);
    fm(v, { f: 1976, ratio: 2, index: 0.5, t: 0.05, a: 0.001, d: 0.3, g: 0.05 });
    fm(v, { f: 2637, ratio: 2, index: 0.5, t: 0.12, a: 0.001, d: 0.4, g: 0.05 });
  },
};

S.waveCleared = {
  vol: 0.5, gap: 0.6, max: 1, prio: 2, vary: [0, 0.03], rev: 0.45,
  fn(v) {
    [72, 76, 79, 84].forEach((m, i) => bell(v, { m, t: i * 0.11, d: 1.4, g: 0.07, ratio: 2, index: 1.1 }));
    chord(v, [60, 67, 72], 0.33, choir, { d: 0.6, a: 0.25, r: 1.2, g: 0.05 });
  },
};

S.victory = {
  vol: 0.75, gap: 2, max: 1, prio: 3, vary: [0, 0], rev: 0.4, duck: 0.8, duckTime: 4,
  fn(v) {
    // I - IV - V - I fanfare with timpani
    const seq = [
      [0, [60, 64, 67], 0.22],
      [0.25, [60, 64, 67], 0.12],
      [0.4, [65, 69, 72], 0.3],
      [0.75, [67, 71, 74], 0.3],
      [1.1, [72, 76, 79], 1.6],
    ];
    for (const [t, notes, d] of seq) chord(v, notes, t, brass, { d, g: 0.09, a: 0.025, cutoff: 2800 });
    [48, 53, 55, 48].forEach((m, i) => brass(v, { m, t: [0, 0.4, 0.75, 1.1][i], d: i === 3 ? 1.6 : 0.3, g: 0.12, cutoff: 1200 }));
    timpani(v, { m: 36, t: 0, d: 0.6, g: 0.35 });
    timpani(v, { m: 43, t: 0.75, d: 0.6, g: 0.3 });
    for (let i = 0; i < 6; i++) timpani(v, { m: 36, t: 0.9 + i * 0.035, d: 0.25, g: 0.12 + i * 0.03 });
    timpani(v, { m: 36, t: 1.1, d: 1.6, g: 0.45 });
    [84, 88, 91, 96].forEach((m, i) => bell(v, { m, t: 1.15 + i * 0.09, d: 1.8, g: 0.045, ratio: 3.5, index: 1.5 }));
    swell(v, { t: 0.5, d: 0.6, f: 500, f2: 6000, g: 0.05 });
  },
};

S.defeat = {
  vol: 0.7, gap: 2, max: 1, prio: 3, vary: [0, 0], rev: 0.5, duck: 0.85, duckTime: 4,
  fn(v) {
    // falling minor horn line over a low drone
    [[57, 0, 0.5], [55, 0.55, 0.5], [53, 1.1, 0.5], [52, 1.65, 1.6]].forEach(([m, t, d]) => brass(v, { m, t, d, g: 0.11, a: 0.08, cutoff: 1300, r: 0.6 }));
    [[45, 0, 1.0], [41, 1.1, 2.2]].forEach(([m, t, d]) => brass(v, { m, t, d, g: 0.09, a: 0.2, cutoff: 700, r: 1 }));
    timpani(v, { m: 33, t: 0, d: 1.4, g: 0.4 });
    timpani(v, { m: 31, t: 1.65, d: 2.0, g: 0.4 });
    chord(v, [52, 55, 59], 1.65, choir, { d: 1.4, a: 0.6, r: 1.8, g: 0.045 });
  },
};

S.leak = {
  vol: 0.6, gap: 0.25, max: 2, prio: 3, vary: [0, 0.05], rev: 0.25, duck: 0.2,
  fn(v) {
    // core hit: crystal crack + thud, then a two-tone warning
    tone(v, { type: 'sine', f: 110, f2: 45, glide: 0.2, a: 0.001, d: 0.35, g: 0.55 });
    crackle(v, { n: 5, span: 0.06, f: 5000, g: 0.18, q: 3, filter: 'highpass' });
    fm(v, { f: 1245, ratio: 2.76, index: 2, a: 0.001, d: 0.5, g: 0.07 });
    const lp = filt(v, { type: 'lowpass', f: 2400, q: 1 });
    tone(v, { type: 'square', f: 880, t: 0.12, a: 0.005, h: 0.1, d: 0.04, g: 0.07, dest: lp });
    tone(v, { type: 'square', f: 659, t: 0.27, a: 0.005, h: 0.14, d: 0.06, g: 0.07, dest: lp });
  },
};

S.lowLives = {
  vol: 0.55, gap: 6, max: 1, prio: 3, vary: [0, 0], rev: 0.2,
  fn(v) {
    const lp = filt(v, { type: 'lowpass', f: 2000, q: 2 });
    for (let i = 0; i < 3; i++) {
      tone(v, { type: 'sawtooth', f: 740, f2: 520, glide: 0.18, t: i * 0.24, a: 0.005, h: 0.06, d: 0.12, g: 0.09, dest: lp });
    }
  },
};

S.newEnemy = {
  vol: 0.55, gap: 1.5, max: 1, prio: 2, vary: [0, 0.03], rev: 0.4,
  fn(v) {
    // ominous minor-second sting
    timpani(v, { m: 36, t: 0, d: 0.8, g: 0.3 });
    brass(v, { m: 50, t: 0, d: 0.25, a: 0.02, g: 0.09, cutoff: 1400 });
    brass(v, { m: 51, t: 0.28, d: 0.6, a: 0.03, g: 0.1, cutoff: 1600, r: 0.5 });
    glass(v, { m: 87, t: 0.28, d: 1.2, g: 0.04 });
  },
};

S.tick = {
  vol: 0.4, gap: 0.3, max: 1, prio: 2, vary: [0, 0], rev: 0.1, ui: true,
  fn(v) {
    wood(v, { f: 1250, g: 0.22, d: 0.05 });
  },
};

S.tickFinal = {
  vol: 0.45, gap: 0.3, max: 1, prio: 2, vary: [0, 0], rev: 0.15, ui: true,
  fn(v) {
    wood(v, { f: 1660, g: 0.24, d: 0.06 });
    fm(v, { f: 1660, ratio: 2, index: 0.6, a: 0.001, d: 0.3, g: 0.04 });
  },
};

S.achievement = {
  vol: 0.6, gap: 0.8, max: 1, prio: 3, vary: [0, 0], rev: 0.4, ui: true, duck: 0.3,
  fn(v) {
    [79, 84, 88, 91, 96].forEach((m, i) => bell(v, { m, t: i * 0.075, d: 1.3, g: 0.06, ratio: 3.5, index: 1.4 }));
    chord(v, [72, 76, 79], 0.35, pluck, { d: 1.0, g: 0.06, cutoff: 4000, strum: 0.02 });
    swell(v, { t: 0, d: 0.32, f: 1000, f2: 8000, g: 0.04 });
  },
};

S.levelUp = {
  vol: 0.55, gap: 0.5, max: 1, prio: 2, vary: [0, 0], rev: 0.35,
  fn(v) {
    [67, 72, 76, 79, 84].forEach((m, i) => mallet(v, { m, t: i * 0.055, d: 0.5, g: 0.1 }));
    chord(v, [72, 76, 79, 84], 0.3, bell, { d: 1.2, g: 0.04, ratio: 2, index: 1 });
    swell(v, { t: 0, d: 0.3, f: 800, f2: 7000, g: 0.05 });
  },
};

// ------------------------------------------------------------------ enemy abilities & world
S.warning = {
  vol: 0.4, gap: 0.4, max: 2, prio: 1, vary: [0, 0.05], rev: 0.2,
  fn(v) {
    const lp = filt(v, { type: 'lowpass', f: 3000 });
    tone(v, { type: 'triangle', f: 988, t: 0, a: 0.002, h: 0.05, d: 0.06, g: 0.12, dest: lp });
    tone(v, { type: 'triangle', f: 1319, t: 0.1, a: 0.002, h: 0.05, d: 0.1, g: 0.12, dest: lp });
  },
};

S.bombDrop = {
  vol: 0.4, gap: 0.3, max: 2, prio: 1, vary: [0.05, 0.1], rev: 0.15,
  fn(v, o) {
    const d = Math.max(0.3, Math.min(1.5, o.dur ?? 0.8));
    tone(v, { type: 'sine', f: 2000, f2: 600, glide: d, a: 0.08, h: d - 0.1, d: 0.05, g: 0.06 });
  },
};

S.meteorFall = {
  vol: 0.55, gap: 0.3, max: 2, prio: 2, vary: [0.03, 0.05], rev: 0.3,
  fn(v, o) {
    const d = Math.max(0.3, Math.min(2, o.dur ?? 0.8));
    noise(v, { color: 'pink', filter: 'bandpass', f: 3000, f2: 400, glide: d, q: 1.3, a: d * 0.85, d: 0.05, g: 0.3 });
    tone(v, { type: 'sine', f: 1500, f2: 300, glide: d, a: d * 0.6, d: 0.1, g: 0.06 });
    noise(v, { color: 'brown', filter: 'lowpass', f: 400, a: d * 0.9, d: 0.05, g: 0.4 });
  },
};

S.thunder = {
  vol: 0.6, gap: 0.2, max: 2, prio: 1, vary: [0.05, 0.1], rev: 0.4, duck: 0.15,
  fn(v) {
    noise(v, { filter: 'highpass', f: 2000, a: 0.0005, d: 0.12, g: 0.45 });
    crackle(v, { n: 8, span: 0.12, f: 3500, g: 0.25, q: 2 });
    noise(v, { color: 'brown', filter: 'lowpass', f: 500, f2: 120, glide: 1.2, t: 0.04, a: 0.05, h: 0.1, d: 1.2, g: 0.8 });
  },
};

S.nova = {
  vol: 0.55, gap: 0.2, max: 2, prio: 1, vary: [0.04, 0.08], rev: 0.4,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 6000, f2: 800, glide: 0.6, q: 1.5, a: 0.01, d: 0.7, g: 0.3 });
    [2093, 2637, 3136].forEach((f, i) => fm(v, { f, ratio: 2.76, index: 1, t: i * 0.04, a: 0.001, d: 0.8, g: 0.04 }));
    tone(v, { type: 'sine', f: 180, f2: 60, glide: 0.4, a: 0.002, d: 0.4, g: 0.35 });
  },
};

S.emp = {
  vol: 0.5, gap: 0.3, max: 2, prio: 1, vary: [0.04, 0.08], rev: 0.2,
  fn(v) {
    const lp = filt(v, { type: 'lowpass', f: 3000, f2: 300, glide: 0.6, q: 3 });
    const osc = tone(v, { type: 'sawtooth', f: 800, f2: 60, glide: 0.6, a: 0.002, h: 0.1, d: 0.5, g: 0.2, dest: lp });
    lfo(v, osc.frequency, { type: 'square', rate: 30, rate2: 8, depth: 40, dur: 0.7 });
    crackle(v, { n: 6, span: 0.4, f: 4000, g: 0.12, q: 2 });
  },
};

S.towerDisabled = {
  vol: 0.35, gap: 0.25, max: 2, prio: 1, vary: [0.05, 0.1], rev: 0.15,
  fn(v) {
    tone(v, { type: 'triangle', f: 700, f2: 120, glide: 0.35, a: 0.002, d: 0.35, g: 0.12 });
    crackle(v, { n: 4, span: 0.25, f: 3500, g: 0.1, q: 2 });
  },
};

S.freezeBlast = {
  vol: 0.55, gap: 0.3, max: 2, prio: 1, vary: [0.03, 0.08], rev: 0.4,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 1200, f2: 7000, glide: 0.4, q: 1.2, a: 0.25, d: 0.4, g: 0.25 });
    crackle(v, { t: 0.3, n: 10, span: 0.25, f: 5500, g: 0.13, q: 4, filter: 'highpass' });
    glass(v, { m: 91, t: 0.3, d: 1.2, g: 0.05 });
  },
};

S.freeze = {
  vol: 0.3, gap: 0.12, max: 2, prio: 0, vary: [0.08, 0.15], rev: 0.25,
  fn(v) {
    crackle(v, { n: 5, span: 0.08, f: 5000, g: 0.12, q: 4, filter: 'highpass' });
    fm(v, { f: 2794, ratio: 2.76, index: 0.8, a: 0.0006, d: 0.25, g: 0.05 });
  },
};

S.shieldBreak = {
  vol: 0.4, gap: 0.1, max: 2, prio: 1, vary: [0.08, 0.12], rev: 0.25,
  fn(v) {
    crackle(v, { n: 8, span: 0.1, f: 5000, g: 0.16, q: 3, filter: 'highpass' });
    fm(v, { f: 1760, ratio: 1.41, index: 2, a: 0.001, d: 0.35, g: 0.07 });
    tone(v, { type: 'triangle', f: 1400, f2: 500, glide: 0.2, a: 0.001, d: 0.2, g: 0.05 });
  },
};

S.shieldUp = {
  vol: 0.35, gap: 0.2, max: 2, prio: 0, vary: [0.04, 0.1], rev: 0.3,
  fn(v, o) {
    tone(v, { type: 'sine', f: o.big ? 300 : 500, f2: o.big ? 900 : 1400, glide: 0.3, a: 0.05, d: 0.35, g: 0.12 });
    fm(v, { f: o.big ? 900 : 1400, ratio: 1.5, index: 1.2, t: 0.2, a: 0.01, d: 0.5, g: 0.05 });
  },
};

S.summon = {
  vol: 0.45, gap: 0.3, max: 2, prio: 1, vary: [0.05, 0.1], rev: 0.4,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 200, f2: 1600, glide: 0.5, q: 2.5, a: 0.3, d: 0.3, g: 0.2 });
    const osc = tone(v, { type: 'sine', f: 110, f2: 220, glide: 0.5, a: 0.2, d: 0.4, g: 0.25 });
    lfo(v, osc.detune, { type: 'sine', rate: 12, depth: 60, dur: 0.6 });
  },
};

S.heal = {
  vol: 0.3, gap: 0.6, max: 1, prio: 0, vary: [0.03, 0.1], rev: 0.35,
  fn(v) {
    [76, 81, 88].forEach((m, i) => bell(v, { m, t: i * 0.07, d: 0.6, g: 0.04, ratio: 2, index: 0.8 }));
  },
};

S.burrow = {
  vol: 0.45, gap: 0.2, max: 2, prio: 0, vary: [0.08, 0.1], rev: 0.1,
  fn(v) {
    noise(v, { color: 'brown', filter: 'lowpass', f: 600, f2: 200, glide: 0.4, a: 0.02, h: 0.1, d: 0.35, g: 0.6 });
    crackle(v, { n: 6, span: 0.35, f: 1100, g: 0.12, q: 1.5 });
  },
};

S.warcry = {
  vol: 0.5, gap: 0.5, max: 1, prio: 1, vary: [0.08, 0.1], rev: 0.3,
  fn(v, o) {
    GAME_COMBAT_HOOKS.bossRoar?.fn(v, { short: true, pitch0: o.boss ? 80 : 150 });
  },
};

S.revive = {
  vol: 0.4, gap: 0.3, max: 2, prio: 0, vary: [0.05, 0.1], rev: 0.4,
  fn(v, o) {
    if (o.stage === 'rise') {
      const osc = tone(v, { type: 'triangle', f: 200, f2: 600, glide: 0.5, a: 0.3, d: 0.3, g: 0.12 });
      lfo(v, osc.detune, { type: 'sine', rate: 7, depth: 50, dur: 0.6 });
      choir(v, { m: 62, d: 0.3, a: 0.3, r: 0.5, g: 0.04 });
    } else {
      tone(v, { type: 'triangle', f: 500, f2: 150, glide: 0.4, a: 0.01, d: 0.4, g: 0.1 });
    }
  },
};

S.split = {
  vol: 0.4, gap: 0.12, max: 2, prio: 0, vary: [0.1, 0.1], rev: 0.08,
  fn(v) {
    noise(v, { filter: 'bandpass', f: 700, f2: 1800, glide: 0.1, q: 3, a: 0.003, d: 0.15, g: 0.3 });
    tone(v, { type: 'sine', f: 260, f2: 520, glide: 0.1, a: 0.002, d: 0.12, g: 0.25 });
    tone(v, { type: 'sine', f: 330, f2: 700, glide: 0.1, t: 0.05, a: 0.002, d: 0.1, g: 0.2 });
  },
};

S.dash = {
  vol: 0.35, gap: 0.2, max: 2, prio: 0, vary: [0.08, 0.1], rev: 0.1,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 500, f2: 2500, glide: 0.18, q: 1.5, a: 0.03, d: 0.2, g: 0.3 });
  },
};

S.enrage = {
  vol: 0.55, gap: 1, max: 1, prio: 2, vary: [0.03, 0.05], rev: 0.35, duck: 0.3,
  fn(v) {
    GAME_COMBAT_HOOKS.bossRoar?.fn(v, { short: true, pitch0: 64 });
    const dr = drive(v, 4);
    tone(v, { type: 'sawtooth', f: 55, f2: 70, glide: 0.8, a: 0.05, h: 0.3, d: 0.4, g: 0.15, dest: dr });
  },
};

S.reflect = {
  vol: 0.35, gap: 0.15, max: 2, prio: 0, vary: [0.05, 0.1], rev: 0.25,
  fn(v) {
    fm(v, { f: 2200, ratio: 3.3, index: 3, index2: 0.2, a: 0.0006, d: 0.4, g: 0.08 });
    tone(v, { type: 'sine', f: 3000, f2: 1500, glide: 0.1, a: 0.001, d: 0.1, g: 0.05 });
  },
};

S.blink = {
  vol: 0.35, gap: 0.12, max: 2, prio: 0, vary: [0.08, 0.1], rev: 0.3,
  fn(v) {
    tone(v, { type: 'sine', f: 300, f2: 2400, glide: 0.08, a: 0.002, d: 0.08, g: 0.15 });
    tone(v, { type: 'sine', f: 2400, f2: 400, glide: 0.12, t: 0.08, a: 0.002, d: 0.12, g: 0.12 });
  },
};

S.phase = {
  vol: 0.3, gap: 0.2, max: 2, prio: 0, vary: [0.05, 0.1], rev: 0.35,
  fn(v, o) {
    tone(v, { type: 'sine', f: o.on ? 900 : 300, f2: o.on ? 300 : 900, glide: 0.25, a: 0.05, d: 0.25, g: 0.1, vib: [10, 40] });
  },
};

S.drop = {
  vol: 0.35, gap: 0.3, max: 2, prio: 0, vary: [0.05, 0.1], rev: 0.15,
  fn(v) {
    tone(v, { type: 'sine', f: 600, f2: 200, glide: 0.25, a: 0.002, d: 0.25, g: 0.1 });
    tone(v, { type: 'sine', f: 140, f2: 60, glide: 0.1, t: 0.25, a: 0.001, d: 0.15, g: 0.35 });
  },
};

S.cleanse = {
  vol: 0.3, gap: 0.3, max: 1, prio: 0, vary: [0.04, 0.1], rev: 0.4,
  fn(v) {
    noise(v, { filter: 'highpass', f: 5000, a: 0.05, d: 0.3, g: 0.07 });
    [81, 88].forEach((m, i) => bell(v, { m, t: i * 0.06, d: 0.5, g: 0.035, ratio: 2, index: 0.6 }));
  },
};

S.adapt = {
  vol: 0.3, gap: 0.3, max: 1, prio: 0, vary: [0.05, 0.1], rev: 0.3,
  fn(v) {
    fm(v, { f: 520, f2: 1040, ratio: 1.41, index: 3, index2: 0.5, a: 0.01, d: 0.4, g: 0.07 });
  },
};

S.buff = {
  vol: 0.4, gap: 0.4, max: 1, prio: 1, vary: [0.02, 0.05], rev: 0.4,
  fn(v) {
    swell(v, { t: 0, d: 0.35, f: 600, f2: 5000, g: 0.06 });
    [72, 79, 84].forEach((m, i) => bell(v, { m, t: 0.3 + i * 0.05, d: 0.8, g: 0.045, ratio: 2, index: 1 }));
  },
};

S.portal = {
  vol: 0.35, gap: 0.6, max: 1, prio: 0, vary: [0.05, 0.1], rev: 0.5,
  fn(v) {
    const osc = tone(v, { type: 'sine', f: 70, f2: 140, glide: 0.8, a: 0.3, h: 0.2, d: 0.5, g: 0.25 });
    lfo(v, osc.detune, { type: 'sine', rate: 5, depth: 70, dur: 1 });
    noise(v, { color: 'pink', filter: 'bandpass', f: 400, f2: 1800, glide: 0.8, q: 3, a: 0.4, d: 0.5, g: 0.12 });
  },
};

// ------------------------------------------------------------------ spells
const spellSwell = (v, f, f2, g = 0.12) => swell(v, { t: 0, d: 0.3, f, f2, g });

S.spell = {
  vol: 0.55, gap: 0.2, max: 2, prio: 2, vary: [0.02, 0.05], rev: 0.4,
  fn(v) {
    spellSwell(v, 600, 6000, 0.08);
    [72, 76, 79, 83, 86].forEach((m, i) => bell(v, { m, t: 0.2 + i * 0.04, d: 0.9, g: 0.04, ratio: 3.5, index: 1.2 }));
  },
};

S.spellFire = {
  vol: 0.6, gap: 0.2, max: 2, prio: 2, vary: [0.03, 0.05], rev: 0.35,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 250, f2: 2000, glide: 0.35, q: 0.8, a: 0.15, h: 0.15, d: 0.6, g: 0.45 });
    tone(v, { type: 'sine', f: 60, f2: 120, glide: 0.4, a: 0.2, d: 0.5, g: 0.35 });
    crackle(v, { t: 0.1, n: 10, span: 0.7, f: 2600, g: 0.06 });
  },
};

S.spellIce = {
  vol: 0.55, gap: 0.2, max: 2, prio: 2, vary: [0.03, 0.05], rev: 0.5,
  fn(v) {
    spellSwell(v, 1500, 9000, 0.1);
    [84, 88, 91, 95, 98].forEach((m, i) => glass(v, { m, t: 0.25 + i * 0.03, d: 1.3, g: 0.035 }));
    crackle(v, { t: 0.28, n: 8, span: 0.2, f: 6000, g: 0.1, q: 4, filter: 'highpass' });
  },
};

S.spellStorm = {
  vol: 0.6, gap: 0.2, max: 2, prio: 2, vary: [0.03, 0.05], rev: 0.4,
  fn(v) {
    const osc = tone(v, { type: 'sawtooth', f: 80, f2: 400, glide: 0.3, a: 0.25, d: 0.1, g: 0.12 });
    lfo(v, osc.frequency, { type: 'square', rate: 40, depth: 30, dur: 0.4 });
    S.thunder.fn(at(v, 0.3), {});
  },
};

S.spellArcane = {
  vol: 0.55, gap: 0.2, max: 2, prio: 2, vary: [0.03, 0.05], rev: 0.5,
  fn(v) {
    spellSwell(v, 400, 4000, 0.08);
    chord(v, [62, 69, 74, 78], 0.25, pluck, { d: 1.2, g: 0.06, cutoff: 3500, strum: 0.03 });
    fm(v, { f: 587, f2: 1175, ratio: 1.5, index: 2.5, t: 0.25, a: 0.01, d: 0.9, g: 0.06 });
  },
};

S.spellHoly = {
  vol: 0.55, gap: 0.2, max: 2, prio: 2, vary: [0.02, 0.05], rev: 0.55,
  fn(v) {
    chord(v, [60, 64, 67, 72], 0, choir, { d: 0.6, a: 0.2, r: 1.2, g: 0.045 });
    [84, 88, 91].forEach((m, i) => bell(v, { m, t: 0.2 + i * 0.08, d: 1.4, g: 0.04, ratio: 2, index: 0.8 }));
  },
};

S.spellNature = {
  vol: 0.55, gap: 0.2, max: 2, prio: 2, vary: [0.03, 0.05], rev: 0.35,
  fn(v) {
    [0, 0.07, 0.14, 0.21].forEach((t, i) => wood(v, { t, f: 500 + i * 150, g: 0.15 }));
    noise(v, { color: 'pink', filter: 'bandpass', f: 800, f2: 2500, glide: 0.5, q: 1, a: 0.2, d: 0.4, g: 0.12 });
    [79, 83, 86].forEach((m, i) => mallet(v, { m, t: 0.3 + i * 0.06, d: 0.5, g: 0.08 }));
  },
};

S.spellVoid = {
  vol: 0.6, gap: 0.2, max: 2, prio: 2, vary: [0.03, 0.05], rev: 0.5,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 3000, f2: 200, glide: 0.5, q: 2, a: 0.4, d: 0.1, g: 0.25 });
    const osc = tone(v, { type: 'sawtooth', f: 45, f2: 30, glide: 0.8, t: 0.4, a: 0.01, d: 0.7, g: 0.25 });
    lfo(v, osc.detune, { type: 'sine', rate: 18, depth: 80, t: 0.4, dur: 0.7 });
    tone(v, { type: 'sine', f: 70, f2: 28, glide: 0.6, t: 0.4, a: 0.002, d: 0.6, g: 0.45 });
  },
};

S.spellGold = {
  vol: 0.55, gap: 0.2, max: 2, prio: 2, vary: [0.02, 0.05], rev: 0.3,
  fn(v) {
    S.gold.fn(v, {});
    chord(v, [72, 76, 79], 0.15, bell, { d: 0.8, g: 0.04, ratio: 2, index: 1, strum: 0.04 });
  },
};

S.spellEarth = {
  vol: 0.6, gap: 0.2, max: 2, prio: 2, vary: [0.03, 0.05], rev: 0.3,
  fn(v) {
    noise(v, { color: 'brown', filter: 'lowpass', f: 400, f2: 150, glide: 1, a: 0.1, h: 0.3, d: 0.8, g: 0.8 });
    tone(v, { type: 'sine', f: 50, f2: 32, glide: 1, a: 0.05, h: 0.3, d: 0.8, g: 0.5 });
    crackle(v, { n: 10, span: 0.9, f: 1000, g: 0.12 });
  },
};

// ------------------------------------------------------------------ hero
S.heroAttack = {
  vol: 0.4, gap: 0.08, max: 2, prio: 1, vary: [0.08, 0.12], rev: 0.12,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 900, f2: 3000, glide: 0.08, q: 1.5, a: 0.01, d: 0.1, g: 0.3 });
    tone(v, { type: 'triangle', f: 600, f2: 900, glide: 0.06, a: 0.002, d: 0.08, g: 0.08 });
  },
};

S.heroZap = {
  vol: 0.4, gap: 0.08, max: 2, prio: 1, vary: [0.08, 0.12], rev: 0.15,
  fn(v) {
    crackle(v, { n: 5, span: 0.08, f: 4000, g: 0.18, q: 2.5 });
    tone(v, { type: 'square', f: 1800, f2: 600, glide: 0.08, a: 0.001, d: 0.09, g: 0.04 });
    fm(v, { f: 880, ratio: 1.5, index: 2, a: 0.001, d: 0.15, g: 0.05 });
  },
};

S.heroFire = {
  vol: 0.4, gap: 0.08, max: 2, prio: 1, vary: [0.08, 0.12], rev: 0.15,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 500, f2: 1800, glide: 0.1, q: 1, a: 0.01, d: 0.18, g: 0.35 });
    tone(v, { type: 'sine', f: 200, f2: 90, glide: 0.1, a: 0.002, d: 0.12, g: 0.2 });
  },
};

S.heroArcane = {
  vol: 0.4, gap: 0.08, max: 2, prio: 1, vary: [0.06, 0.12], rev: 0.25,
  fn(v) {
    fm(v, { f: 1175, f2: 1760, ratio: 1.5, index: 1.8, a: 0.002, d: 0.2, g: 0.08 });
    noise(v, { filter: 'highpass', f: 4000, a: 0.005, d: 0.08, g: 0.06 });
  },
};

S.heroIce = {
  vol: 0.4, gap: 0.08, max: 2, prio: 1, vary: [0.06, 0.12], rev: 0.25,
  fn(v) {
    fm(v, { f: 2349, ratio: 3.01, index: 1, a: 0.001, d: 0.25, g: 0.08 });
    noise(v, { filter: 'highpass', f: 6000, a: 0.005, d: 0.1, g: 0.08 });
  },
};

S.heroAbility = {
  vol: 0.6, gap: 0.3, max: 1, prio: 2, vary: [0.02, 0.05], rev: 0.4, duck: 0.15,
  fn(v) {
    swell(v, { t: 0, d: 0.35, f: 300, f2: 5000, g: 0.12 });
    tone(v, { type: 'sine', f: 90, f2: 35, glide: 0.4, t: 0.33, a: 0.002, d: 0.5, g: 0.5 });
    chord(v, [57, 64, 69], 0.33, brass, { d: 0.35, g: 0.08, a: 0.02, cutoff: 2800 });
    crackle(v, { t: 0.35, n: 6, span: 0.25, f: 3000, g: 0.1 });
  },
};

// ------------------------------------------------------------------ UI (unpanned, unaffected by game speed)
S.click = {
  vol: 0.4, gap: 0.03, max: 3, prio: 3, vary: [0.03, 0.05], rev: 0.02, ui: true,
  fn(v) {
    tone(v, { type: 'sine', f: 1500, f2: 1100, glide: 0.02, a: 0.0006, d: 0.035, g: 0.22 });
    noise(v, { filter: 'bandpass', f: 4000, q: 2, a: 0.0005, d: 0.012, g: 0.08 });
  },
};

S.hover = {
  vol: 0.18, gap: 0.04, max: 2, prio: 3, vary: [0.03, 0.08], rev: 0.02, ui: true,
  fn(v) {
    tone(v, { type: 'sine', f: 2200, a: 0.001, d: 0.025, g: 0.12 });
  },
};

S.open = {
  vol: 0.4, gap: 0.08, max: 2, prio: 3, vary: [0.01, 0.03], rev: 0.15, ui: true,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 500, f2: 2500, glide: 0.15, q: 1.2, a: 0.04, d: 0.12, g: 0.1 });
    mallet(v, { m: 79, t: 0.03, d: 0.25, g: 0.1 });
    mallet(v, { m: 86, t: 0.09, d: 0.3, g: 0.08 });
  },
};

S.close = {
  vol: 0.38, gap: 0.08, max: 2, prio: 3, vary: [0.01, 0.03], rev: 0.15, ui: true,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 2500, f2: 500, glide: 0.15, q: 1.2, a: 0.02, d: 0.12, g: 0.08 });
    mallet(v, { m: 84, t: 0.0, d: 0.2, g: 0.08 });
    mallet(v, { m: 77, t: 0.06, d: 0.25, g: 0.08 });
  },
};

S.error = {
  vol: 0.4, gap: 0.15, max: 1, prio: 3, vary: [0, 0.03], rev: 0.05, ui: true,
  fn(v) {
    const lp = filt(v, { type: 'lowpass', f: 1100, q: 1 });
    tone(v, { type: 'square', f: 196, a: 0.002, h: 0.06, d: 0.04, g: 0.14, dest: lp });
    tone(v, { type: 'square', f: 185, t: 0.11, a: 0.002, h: 0.09, d: 0.06, g: 0.14, dest: lp });
  },
};

S.buy = {
  vol: 0.5, gap: 0.1, max: 2, prio: 3, vary: [0, 0.03], rev: 0.2, ui: true,
  fn(v) {
    S.coin.fn(v, {});
    [76, 83, 88].forEach((m, i) => bell(v, { m, t: 0.12 + i * 0.05, d: 0.7, g: 0.045, ratio: 2, index: 1 }));
  },
};

S.confirm = {
  vol: 0.4, gap: 0.08, max: 2, prio: 3, vary: [0, 0.03], rev: 0.15, ui: true,
  fn(v) {
    mallet(v, { m: 76, d: 0.25, g: 0.11 });
    mallet(v, { m: 83, t: 0.07, d: 0.35, g: 0.11 });
  },
};

S.cancel = {
  vol: 0.35, gap: 0.08, max: 2, prio: 3, vary: [0, 0.03], rev: 0.1, ui: true,
  fn(v) {
    mallet(v, { m: 76, d: 0.2, g: 0.09 });
    mallet(v, { m: 71, t: 0.06, d: 0.25, g: 0.09 });
  },
};

S.select = {
  vol: 0.3, gap: 0.05, max: 2, prio: 3, vary: [0.02, 0.05], rev: 0.08, ui: true,
  fn(v) {
    mallet(v, { m: 81, d: 0.18, g: 0.1 });
  },
};

S.toggle = {
  vol: 0.3, gap: 0.04, max: 2, prio: 3, vary: [0.02, 0.05], rev: 0.03, ui: true,
  fn(v, o) {
    tone(v, { type: 'sine', f: o.on === false ? 900 : 1200, f2: o.on === false ? 700 : 1600, glide: 0.03, a: 0.001, d: 0.05, g: 0.18 });
  },
};

S.tab = {
  vol: 0.3, gap: 0.04, max: 2, prio: 3, vary: [0.02, 0.05], rev: 0.05, ui: true,
  fn(v) {
    wood(v, { f: 900, g: 0.16, d: 0.04 });
    noise(v, { color: 'pink', filter: 'bandpass', f: 1500, f2: 3000, glide: 0.06, q: 1, a: 0.01, d: 0.05, g: 0.05 });
  },
};

S.star = {
  vol: 0.5, gap: 0.1, max: 3, prio: 3, vary: [0, 0], rev: 0.4, ui: true,
  fn(v, o) {
    const n = o.index ?? 0; // pitch climbs with each star
    const m = [84, 88, 91, 96][Math.min(3, n)];
    bell(v, { m, d: 1.2, g: 0.08, ratio: 3.5, index: 1.4 });
    swell(v, { t: 0, d: 0.12, f: 2000, f2: 9000, g: 0.04 });
    tone(v, { type: 'sine', f: 140, f2: 70, glide: 0.1, a: 0.001, d: 0.15, g: 0.2 });
  },
};

S.unlock = {
  vol: 0.55, gap: 0.5, max: 1, prio: 3, vary: [0, 0], rev: 0.45, ui: true,
  fn(v) {
    swell(v, { t: 0, d: 0.4, f: 400, f2: 6000, g: 0.08 });
    chord(v, [67, 71, 74, 79], 0.38, bell, { d: 1.4, g: 0.05, ratio: 3.5, index: 1.4, strum: 0.04 });
    chord(v, [55, 62, 67], 0.38, choir, { d: 0.6, a: 0.1, r: 1.2, g: 0.04 });
  },
};

S.whoosh = {
  vol: 0.35, gap: 0.1, max: 2, prio: 3, vary: [0.05, 0.05], rev: 0.15, ui: true,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 300, f2: 2500, glide: 0.2, q: 1.2, a: 0.1, d: 0.2, g: 0.2 });
  },
};

S.notify = {
  vol: 0.35, gap: 0.2, max: 1, prio: 3, vary: [0, 0], rev: 0.25, ui: true,
  fn(v) {
    bell(v, { m: 88, d: 0.6, g: 0.06, ratio: 2, index: 1 });
    bell(v, { m: 84, t: 0.1, d: 0.8, g: 0.05, ratio: 2, index: 1 });
  },
};

S.place = {
  vol: 0.35, gap: 0.05, max: 2, prio: 3, vary: [0.02, 0.05], rev: 0.06, ui: true,
  fn(v) {
    wood(v, { f: 700, g: 0.18, d: 0.05 });
  },
};

S.pause = {
  vol: 0.35, gap: 0.15, max: 1, prio: 3, vary: [0, 0], rev: 0.2, ui: true,
  fn(v, o) {
    const up = o.on === false;
    mallet(v, { m: up ? 72 : 79, d: 0.2, g: 0.08 });
    mallet(v, { m: up ? 79 : 72, t: 0.08, d: 0.3, g: 0.08 });
  },
};

// ------------------------------------------------------------------ world ambience (routed to the ambience bus)
S.ambBird = {
  vol: 0.22, gap: 1, max: 1, prio: 0, vary: [0.12, 0.3], rev: 0.4, amb: true,
  fn(v) {
    const n = 2 + Math.floor(Math.random() * 3);
    const f = 2600 + Math.random() * 1400;
    for (let i = 0; i < n; i++) {
      const t = i * (0.09 + Math.random() * 0.05);
      tone(v, { type: 'sine', f: f * (1 + (i % 2) * 0.12), f2: f * 1.35, glide: 0.05, t, a: 0.005, d: 0.06, g: 0.12, vib: [38, 120] });
    }
  },
};

S.ambGust = {
  vol: 0.3, gap: 2, max: 1, prio: 0, vary: [0.1, 0.3], rev: 0.2, amb: true,
  fn(v) {
    noise(v, { color: 'pink', filter: 'bandpass', f: 250, f2: 900, glide: 1.4, q: 1.4, a: 1.2, h: 0.3, d: 1.4, g: 0.35 });
    noise(v, { filter: 'highpass', f: 5000, a: 1.0, h: 0.2, d: 1.0, g: 0.04 });
  },
};

S.ambCreak = {
  vol: 0.22, gap: 2, max: 1, prio: 0, vary: [0.15, 0.3], rev: 0.5, amb: true,
  fn(v) {
    const lp = filt(v, { type: 'bandpass', f: 900, q: 3 });
    const osc = tone(v, { type: 'sawtooth', f: 38, f2: 30, glide: 0.8, a: 0.1, h: 0.3, d: 0.4, g: 0.25, dest: lp });
    lfo(v, osc.frequency, { type: 'square', rate: 18, rate2: 9, depth: 8, dur: 0.8 });
    if (Math.random() < 0.5) fm(v, { f: 3136 + Math.random() * 800, ratio: 2.76, index: 1, t: 0.6, a: 0.001, d: 0.5, g: 0.03 });
  },
};

S.ambChime = {
  vol: 0.18, gap: 1.5, max: 2, prio: 0, vary: [0, 0.3], rev: 0.7, amb: true,
  fn(v) {
    const notes = [78, 81, 85, 88, 90, 93];
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) glass(v, { m: notes[Math.floor(Math.random() * notes.length)], t: i * 0.18, d: 2.2, g: 0.06 });
  },
};

S.ambRumble = {
  vol: 0.3, gap: 3, max: 1, prio: 0, vary: [0.1, 0.3], rev: 0.5, amb: true,
  fn(v) {
    noise(v, { color: 'brown', filter: 'lowpass', f: 160, f2: 90, glide: 2.5, a: 1.2, h: 0.5, d: 1.5, g: 0.6 });
    const osc = tone(v, { type: 'sine', f: 196, f2: 185, glide: 2, t: 0.6, a: 0.8, d: 1.2, g: 0.04 });
    lfo(v, osc.detune, { type: 'sine', rate: 3, depth: 25, t: 0.6, dur: 2 });
  },
};

/** filled in by sfx/index.js so the game sounds can reuse combat sounds without a circular import */
export const GAME_COMBAT_HOOKS = {};
