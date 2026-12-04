/**
 * Generative music tracks, one per world theme.music id + 'menu'.
 *
 * Track: { id, name, scale, root (midi of the tonic), bpm, swing?, barsPerChord, phrase (bars),
 *          progression | progressions: [[entry...]...] (cycled per phrase), bossProgression?,
 *          gain, echo?, parts: [...] }
 * Progression entry: scale degree (0-based triad) or { d, size: 4 (7th), add9 }.
 * Part: { type: pad|drone|arp|bass|drums|stab|sparkle|swell|melody, inst, o (instrument params),
 *         oct, g, level, rev (reverb send), dly (echo send), layers: [minIntensity, maxIntensity] }
 * Intensity: 0 calm (between waves / menus), 1 wave active, 2 boss on the field.
 * Motif notes: [step 0..15, scale degree (relative to the chord root unless follow:false), length in steps].
 */

const CALM = [0, 0];
const ACTIVE = [1, 2];
const BOSS = [2, 2];
const ALL = [0, 2];

export const TRACKS = {
  // ---------------------------------------------------------------- menu: hopeful, airy (D lydian)
  menu: {
    id: 'menu',
    name: 'Aether Dawn',
    scale: 'lydian',
    root: 50,
    bpm: 72,
    barsPerChord: 2,
    phrase: 8,
    gain: 1.0,
    progression: [{ d: 0, size: 4 }, { d: 1, add9: true }, { d: 5, size: 4 }, { d: 4, add9: true }],
    parts: [
      { type: 'pad', inst: 'pad', oct: 1, voices: 4, g: 0.085, o: { cutoff: 1500, a: 1.8, r: 2.6, det: 8 }, rev: 0.55, layers: ALL },
      { type: 'drone', inst: 'pad', follow: true, oct: -1, g: 0.08, o: { type: 'triangle', cutoff: 700, a: 1.5, r: 2.2, det: 4 }, rev: 0.3, layers: ALL },
      {
        type: 'arp', inst: 'pluck', oct: 1, g: 0.06, o: { d: 1.3, cutoff: 2600 }, dly: 0.25, rev: 0.4, layers: ALL, pick: 'random',
        patterns: ['0.1.2.3.4...2...', '0...2.3.4.3.2...', '2.1.0.1.2...4...', '0.2.4.-.3.1.2.-.'],
      },
      {
        type: 'melody', inst: 'bell', oct: 2, g: 0.05, o: { d: 2.2, ratio: 3.5, index: 1.5 }, rev: 0.6, dly: 0.3, layers: ALL,
        phrase: 'A...B..a',
        motifs: [
          [[0, 4, 4], [4, 2, 4], [8, 1, 4], [12, 0, 4]],
          [[0, 0, 2], [2, 2, 2], [4, 4, 6], [10, 5, 2], [12, 4, 4]],
        ],
      },
      { type: 'sparkle', inst: 'glass', oct: 3, density: 0.05, every: 2, g: 0.03, degrees: [0, 2, 3, 4, 6], rev: 0.7, layers: ALL },
    ],
  },

  // ---------------------------------------------------------------- verdant: pastoral, cheerful (G major)
  verdant: {
    id: 'verdant',
    name: 'Verdant Vale',
    scale: 'ionian',
    root: 55,
    bpm: 100,
    swing: 0.1,
    barsPerChord: 1,
    phrase: 4,
    gain: 1.0,
    progressions: [[0, 4, 5, 3], [3, 4, 0, 5]],
    bossProgression: [5, 1, 3, 4],
    parts: [
      { type: 'pad', inst: 'pad', oct: 1, voices: 3, g: 0.065, o: { cutoff: 1600, a: 0.6, r: 1.3, det: 6 }, rev: 0.4, layers: ALL },
      { type: 'arp', inst: 'pluck', oct: 1, g: 0.075, o: { d: 1.0, cutoff: 3000 }, dly: 0.2, rev: 0.35, layers: CALM, patterns: ['0...2...3...2...', '0...1...2...4...'] },
      {
        type: 'arp', inst: 'pluck', oct: 1, g: 0.065, o: { d: 0.6, cutoff: 3600 }, dly: 0.15, rev: 0.3, layers: ACTIVE,
        patterns: ['0.1.2.3.2.1.2.3.', '0.2.1.3.2.4.3.5.', '0.1.2.3.4.3.2.1.'],
      },
      { type: 'bass', inst: 'bass', oct: -1, g: 0.17, layers: ACTIVE, patterns: ['R.....R.F...R...', 'R...R...F...O...'] },
      {
        type: 'melody', inst: 'lead', oct: 2, g: 0.065, rev: 0.35, dly: 0.2, layers: ACTIVE, phrase: 'A.aBA.b.',
        motifs: [
          [[0, 4, 2], [2, 5, 2], [4, 4, 2], [6, 2, 2], [8, 0, 6]],
          [[0, 2, 3], [3, 4, 1], [4, 5, 4], [8, 4, 2], [10, 2, 2], [12, 1, 4]],
        ],
      },
      {
        type: 'melody', inst: 'bell', oct: 2, g: 0.045, o: { d: 1.6, ratio: 2, index: 1.2 }, rev: 0.5, dly: 0.25, layers: CALM, phrase: 'A...B...',
        motifs: [[[0, 4, 4], [4, 2, 4], [8, 0, 8]], [[0, 2, 4], [4, 1, 4], [8, 2, 8]]],
      },
      {
        type: 'drums', layers: ACTIVE, phrase: 4,
        kits: [{ shaker: 'x.o.x.o.x.o.x.o.', kickSoft: 'x.......x.......' }, { shaker: 'x.o.x.o.x.oox.o.', kickSoft: 'x.......x...x...' }],
        fill: { shaker: 'x.o.x.o.xoxoxoxo', kickSoft: 'x.......x.......', tom: '........x.x.x...', tomLo: '..............x.' },
      },
      {
        type: 'drums', layers: BOSS, g: 0.75, phrase: 4,
        kits: [{ kick: 'x.......x.x.....', snare: '....x.......x...', hat: '..x...x...x...x.' }],
        fill: { kick: 'x.......x.......', snare: '....x...x.x.xxxx', hat: '..x...x.........' },
      },
      { type: 'stab', inst: 'brass', oct: 1, g: 0.045, voices: 3, len: 2, rev: 0.3, layers: BOSS, patterns: ['X.....x.....x...', 'X.....x...x.....'] },
    ],
  },

  // ---------------------------------------------------------------- dunes: exotic, rhythmic (D phrygian dominant)
  dunes: {
    id: 'dunes',
    name: 'Sunscorch Dunes',
    scale: 'phrygianDom',
    root: 50,
    bpm: 96,
    barsPerChord: 2,
    phrase: 4,
    gain: 1.0,
    progression: [0, 1, 0, 6],
    bossProgression: [3, 1, 6, 0],
    parts: [
      { type: 'drone', inst: 'pad', every: 4, oct: -1, fifth: true, g: 0.065, o: { cutoff: 700, a: 2, r: 2.2, det: 5 }, rev: 0.3, layers: ALL },
      { type: 'pad', inst: 'choir', oct: 1, voices: 3, g: 0.055, o: { a: 1.5, r: 2 }, rev: 0.5, layers: ALL },
      {
        type: 'melody', inst: 'oud', oct: 1, g: 0.08, grace: 0.4, follow: false, dly: 0.2, rev: 0.35, layers: CALM, phrase: 'A..B',
        motifs: [
          [[0, 0, 2], [2, 1, 2], [4, 2, 4], [8, 1, 2], [10, 0, 6]],
          [[0, 4, 2], [2, 3, 1], [3, 2, 1], [4, 1, 4], [8, 0, 8]],
        ],
      },
      {
        type: 'melody', inst: 'oud', oct: 1, g: 0.075, grace: 0.3, follow: false, dly: 0.15, rev: 0.3, layers: ACTIVE, phrase: 'AaBb',
        motifs: [
          [[0, 0, 1], [1, 1, 1], [2, 2, 2], [4, 4, 2], [6, 3, 1], [7, 2, 1], [8, 1, 2], [10, 2, 2], [12, 0, 4]],
          [[0, 4, 2], [2, 5, 2], [4, 4, 1], [5, 3, 1], [6, 2, 2], [8, 1, 2], [10, 0, 2], [12, -1, 2], [14, 0, 2]],
        ],
      },
      { type: 'bass', inst: 'bass', oct: -1, g: 0.16, layers: ACTIVE, patterns: ['R..R..R.R...F...', 'R..R..R.R.F.O...'] },
      {
        type: 'drums', layers: ACTIVE, phrase: 4,
        kits: [{ doum: 'x.....x...x.....', tek: '...x.....x...x.x', tamb: '..o...o...o...o.' }],
        fill: { doum: 'x.....x...x.x.x.', tek: '...x.x.xx.xx.xxx', tamb: '..o...o...o...o.' },
      },
      { type: 'drums', layers: BOSS, g: 0.75, kits: [{ tomLo: 'x..x..x.x..x..x.', tamb: 'x.x.x.x.x.x.x.x.' }] },
      { type: 'stab', inst: 'brass', oct: 0, g: 0.05, voices: 3, len: 2, rev: 0.35, layers: BOSS, patterns: ['x..x..x.........'] },
    ],
  },

  // ---------------------------------------------------------------- frost: glassy, wistful (E minor)
  frost: {
    id: 'frost',
    name: 'Frostpeak Reach',
    scale: 'aeolian',
    root: 52,
    bpm: 84,
    barsPerChord: 1,
    phrase: 4,
    gain: 1.0,
    progressions: [[{ d: 0, size: 4 }, 5, 2, 6], [3, { d: 0, size: 4 }, 5, 6]],
    bossProgression: [0, 5, 3, 4],
    parts: [
      { type: 'pad', inst: 'pad', oct: 1, voices: 4, g: 0.06, o: { wave: 'hollow', cutoff: 2000, a: 1.2, r: 2, det: 9 }, rev: 0.6, layers: ALL },
      { type: 'arp', inst: 'mallet', oct: 2, g: 0.065, o: { d: 0.8 }, dly: 0.3, rev: 0.5, layers: CALM, patterns: ['0...1...2...3...', '2...1...0...1...'] },
      {
        type: 'arp', inst: 'bell', oct: 2, g: 0.035, o: { d: 1.0, ratio: 3.5, index: 1.2 }, dly: 0.2, rev: 0.45, layers: ACTIVE,
        patterns: ['0.1.2.1.3.1.2.1.', '0.2.3.2.1.2.3.4.'],
      },
      {
        type: 'melody', inst: 'glass', oct: 2, g: 0.04, rev: 0.6, layers: ALL, phrase: 'A...B...',
        motifs: [[[0, 4, 4], [4, 3, 4], [8, 2, 8]], [[0, 2, 4], [4, 4, 4], [8, 5, 8]]],
      },
      { type: 'bass', inst: 'bass', oct: -1, g: 0.16, layers: [1, 1], patterns: ['R.......R...F...', 'R.......F...R...'] },
      { type: 'bass', inst: 'bass', oct: -1, g: 0.14, gate: 0.6, o: { cutoff: 650 }, layers: BOSS, patterns: ['R.R.R.R.R.R.R.R.'] },
      { type: 'drums', layers: ACTIVE, g: 0.85, kits: [{ shaker: 'x.x.x.x.x.x.x.x.', kickSoft: 'x...........x...' }] },
      {
        type: 'drums', layers: BOSS, g: 0.75, phrase: 4,
        kits: [{ timp: 'x.......x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' }],
        fill: { timp: 'x.......x.xxxxxx', snare: '....x.......x...' },
      },
      {
        type: 'melody', inst: 'brass', oct: 1, g: 0.045, o: { cutoff: 1800 }, rev: 0.4, layers: BOSS, phrase: 'A.B.',
        motifs: [[[0, 0, 4], [4, 2, 4], [8, 4, 6], [14, 3, 2]], [[0, 4, 4], [4, 3, 2], [6, 2, 2], [8, 1, 8]]],
      },
    ],
  },

  // ---------------------------------------------------------------- crystal: shimmering, mysterious (F# dorian)
  crystal: {
    id: 'crystal',
    name: 'Crystal Hollows',
    scale: 'dorian',
    root: 54,
    bpm: 108,
    barsPerChord: 1,
    phrase: 4,
    gain: 1.0,
    progressions: [[0, 3, 0, 6], [2, 3, 0, 6]],
    bossProgression: [0, 1, 3, 6],
    parts: [
      { type: 'pad', inst: 'pad', oct: 1, voices: 3, g: 0.055, o: { wave: 'hollow', cutoff: 1700, a: 0.8, r: 1.6, det: 12 }, rev: 0.55, layers: ALL },
      { type: 'arp', inst: 'glass', oct: 2, g: 0.032, o: { d: 1.6 }, dly: 0.35, rev: 0.5, layers: CALM, patterns: ['0..2..4.......2.', '1..3..5.........'] },
      { type: 'arp', inst: 'glass', oct: 2, g: 0.026, o: { d: 0.9 }, dly: 0.3, rev: 0.4, layers: ACTIVE, patterns: ['0.2.4.2.1.3.5.3.', '0.4.2.5.1.4.3.6.'] },
      { type: 'bass', inst: 'bass', oct: -1, g: 0.15, o: { cutoff: 1100, wave: 'sawtooth' }, layers: ACTIVE, patterns: ['R..R..R.R..F..O.', 'R..R..F.R..O..F.'] },
      {
        type: 'drums', layers: ACTIVE,
        kits: [
          { hat: '..x...x...x...x.', woodHi: 'x.....x.....x...', kickSoft: 'x.....x...x.....' },
          { hat: '..x...x.o.x...x.', woodHi: 'x..x..x.....x...', kickSoft: 'x.....x...x.....' },
        ],
      },
      {
        type: 'drums', layers: BOSS, g: 0.75, phrase: 4,
        kits: [{ kick: 'x.....x...x.....', clap: '....x.......x...', hat: 'xxo.xxo.xxo.xxo.' }],
        fill: { kick: 'x.....x...x.x.x.', clap: '....x.......xxxx', hat: 'xxo.xxo.........' },
      },
      { type: 'stab', inst: 'pluck', oct: 1, g: 0.04, voices: 3, o: { wave: 'sawtooth', cutoff: 2400, d: 0.3 }, dly: 0.2, rev: 0.3, layers: BOSS, patterns: ['x..x..x...x..x..'] },
      { type: 'sparkle', inst: 'glass', oct: 3, density: 0.06, every: 1, g: 0.022, rev: 0.7, layers: ALL },
      {
        type: 'melody', inst: 'bell', oct: 2, g: 0.04, o: { d: 1.6, ratio: 3.5, index: 1.4 }, rev: 0.5, dly: 0.25, layers: ALL, phrase: 'A..B',
        motifs: [[[0, 4, 3], [3, 2, 3], [6, 4, 2], [8, 6, 8]], [[0, 2, 2], [2, 4, 2], [4, 5, 4], [8, 4, 8]]],
      },
    ],
  },

  // ---------------------------------------------------------------- void: dark, eerie, spacious (C# phrygian)
  void: {
    id: 'void',
    name: 'The Shattered Void',
    scale: 'phrygian',
    root: 49,
    bpm: 66,
    barsPerChord: 2,
    phrase: 4,
    gain: 1.0,
    progression: [0, 1, 5, 0],
    bossProgression: [0, 1, 0, 6],
    parts: [
      { type: 'pad', inst: 'choir', oct: 1, voices: 3, g: 0.06, o: { a: 2, r: 2.5, f1: 500, f2: 900 }, rev: 0.7, layers: ALL },
      { type: 'drone', inst: 'pad', every: 4, oct: -1, g: 0.075, o: { cutoff: 420, a: 3, r: 3, sub: 0.6, det: 12 }, rev: 0.3, layers: ALL },
      {
        type: 'melody', inst: 'bell', oct: 2, g: 0.04, follow: false, o: { d: 3, ratio: 1.41, index: 2.5 }, rev: 0.7, dly: 0.35, layers: ALL, phrase: 'A...B...',
        motifs: [[[0, 0, 4], [4, 1, 4], [8, 0, 8]], [[0, 4, 4], [4, 3, 4], [8, 1, 8]]],
      },
      { type: 'drums', layers: ACTIVE, kits: [{ heart: 'x...............' }] },
      { type: 'bass', inst: 'bass', oct: -1, g: 0.11, gate: 0.5, o: { cutoff: 500, wave: 'sawtooth' }, layers: ACTIVE, patterns: ['R.R.R.R.R.R.R.R.'] },
      { type: 'swell', every: 2, len: 12, g: 0.045, rev: 0.6, layers: ACTIVE },
      { type: 'drums', layers: BOSS, g: 0.75, kits: [{ tomLo: 'x..x..x.x..x..x.', timp: 'x.......x.......', hat: '..x...x...x...x.' }] },
      { type: 'stab', inst: 'brass', oct: 0, g: 0.05, voices: 3, len: 3, rev: 0.4, layers: BOSS, patterns: ['X.......x.x.....'] },
      { type: 'sparkle', inst: 'glass', oct: 3, density: 0.03, degrees: [0, 1, 4], g: 0.025, rev: 0.8, layers: ALL },
    ],
  },
};

export const TRACK_IDS = Object.keys(TRACKS);
