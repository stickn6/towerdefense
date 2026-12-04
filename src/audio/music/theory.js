/** Tiny music-theory helpers for the generative score. */

export const SCALES = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  phrygianDom: [0, 1, 4, 5, 7, 8, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
};

/** midi note of scale degree `deg` (any integer; wraps octaves) above `root` */
export function degMidi(scale, root, deg) {
  const n = scale.length;
  const o = Math.floor(deg / n);
  const i = ((deg % n) + n) % n;
  return root + o * 12 + scale[i];
}

/**
 * Chord from a progression entry: number (scale degree, triad) or { d, size?: 3|4, add9? }.
 * Returns { deg, tones: [midi...] (root position, from `root`) }.
 */
export function buildChord(scale, root, entry) {
  const spec = typeof entry === 'number' ? { d: entry } : entry;
  const size = spec.size || 3;
  const tones = [];
  for (let k = 0; k < size; k++) tones.push(degMidi(scale, root, spec.d + k * 2));
  if (spec.add9) tones.push(degMidi(scale, root, spec.d + 8));
  return { deg: spec.d, tones, rootMidi: tones[0] };
}

/** close voicing: put each chord tone's pitch class in the octave nearest `center`, sorted */
export function voiceChord(tones, center, count = tones.length) {
  const out = [];
  for (let i = 0; i < Math.min(count, tones.length); i++) {
    let m = tones[i];
    while (m < center - 6) m += 12;
    while (m > center + 6) m -= 12;
    out.push(m);
  }
  out.sort((a, b) => a - b);
  return out;
}

/** is midi note m (any octave) one of the chord's pitch classes */
export function inChord(tones, m) {
  const pc = ((m % 12) + 12) % 12;
  for (const t of tones) if (((t % 12) + 12) % 12 === pc) return true;
  return false;
}
