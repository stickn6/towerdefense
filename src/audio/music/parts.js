import { degMidi, voiceChord, inChord } from './theory.js';

/**
 * Part players for the generative score. Each is called once per 16th-note step:
 *   PARTS[type](player, part, st, k)
 *   player: TrackPlayer (note(), scale, root)   part: the part definition from tracks.js
 *   st:     per-part mutable state               k: step info (reused object):
 *     { step, s (0..15 in bar), bar, phraseBar, t (AudioContext time), sps (sec/step), chord, chordStart, chordSteps, intensity }
 *
 * Pattern strings are 16 chars (one per 16th). Common part fields:
 *   inst, o (instrument params), oct (octave offset from track root), g (note gain), layers [min,max] intensity
 */

const accent = (s) => (s % 8 === 0 ? 1.15 : s % 4 === 0 ? 1 : s % 2 === 0 ? 0.85 : 0.72);
const human = () => (Math.random() - 0.5) * 0.012;

function pick(list, st, mode, key = 'pi') {
  if (!Array.isArray(list)) return list;
  if (list.length === 1) return list[0];
  if (mode === 'random') return list[Math.floor(Math.random() * list.length)];
  st[key] = ((st[key] ?? -1) + 1) % list.length;
  return list[st[key]];
}

export const PARTS = {
  /** sustained chord voicing at each chord change */
  pad(p, part, st, k) {
    if (!k.chordStart) return;
    const center = p.root + 12 * (part.oct ?? 1) + (part.center ?? 0);
    const notes = voiceChord(k.chord.tones, center, part.voices ?? 4);
    const d = k.chordSteps * k.sps * (part.hold ?? 0.92);
    for (let i = 0; i < notes.length; i++) p.note(part, part.inst || 'pad', { ...part.o, m: notes[i], d, g: part.g ?? 0.1 }, k.t + i * (part.strum ?? 0));
  },

  /** root (+fifth) drone, retriggered every `every` bars or on chord change when follow=true */
  drone(p, part, st, k) {
    const every = part.every ?? 4;
    const go = part.follow ? k.chordStart : k.s === 0 && k.bar % every === 0;
    if (!go) return;
    const base = part.follow ? k.chord.rootMidi : p.root;
    const m = base + 12 * (part.oct ?? -1);
    const len = (part.follow ? k.chordSteps : every * 16) * k.sps;
    p.note(part, part.inst || 'pad', { ...part.o, m, d: len * 0.9, g: part.g ?? 0.08 }, k.t);
    if (part.fifth) p.note(part, part.inst || 'pad', { ...part.o, m: m + 7, d: len * 0.9, g: (part.g ?? 0.08) * 0.6 }, k.t);
  },

  /** arpeggio over the current chord: digits index the chord tones ascending from part.oct */
  arp(p, part, st, k) {
    if (k.s === 0) st.pat = pick(part.patterns, st, part.pick);
    const pat = st.pat || part.patterns[0];
    const ch = pat[k.s];
    if (!ch || ch === '.' || ch === '-') return;
    const idx = parseInt(ch, 36);
    const tones = k.chord.tones;
    const n = tones.length;
    const m = tones[idx % n] + 12 * (Math.floor(idx / n) + (part.oct ?? 1));
    // '-' after a note holds it
    let len = 1;
    while (len < 8 && pat[(k.s + len) % 16] === '-') len++;
    const g = (part.g ?? 0.1) * accent(k.s) * (0.9 + Math.random() * 0.2);
    const d = len > 1 ? len * k.sps * 1.4 : part.o?.d ?? 0.5;
    p.note(part, part.inst || 'pluck', { ...part.o, m, d, g }, k.t + human());
  },

  /** bassline: R root, F fifth, O octave, T third, L low fifth, '-' hold, '.' rest */
  bass(p, part, st, k) {
    if (k.s === 0) st.pat = pick(part.patterns, st, part.pick);
    const pat = st.pat || part.patterns[0];
    const ch = pat[k.s];
    if (!ch || ch === '.' || ch === '-') return;
    const r = k.chord.rootMidi + 12 * (part.oct ?? -1);
    const tones = k.chord.tones;
    let m = r;
    if (ch === 'F') m = r + (tones[2] - tones[0]);
    else if (ch === 'O') m = r + 12;
    else if (ch === 'T') m = r + (tones[1] - tones[0]);
    else if (ch === 'L') m = r + (tones[2] - tones[0]) - 12;
    let len = 1;
    while (len < 16 && pat[(k.s + len) % 16] === '-') len++;
    const g = (part.g ?? 0.2) * accent(k.s);
    p.note(part, part.inst || 'bass', { ...part.o, m, d: len * k.sps * (part.gate ?? 0.9), g }, k.t + human() * 0.5);
  },

  /** drum kit: part.kits = [{ kick:'x...', hat:'..x.' ... }], part.fill = kit for the phrase's last bar */
  drums(p, part, st, k) {
    if (k.s === 0) {
      const last = part.fill && k.phraseBar === (part.phrase ?? 4) - 1;
      st.kit = last ? part.fill : pick(part.kits, st, part.pick);
    }
    const kit = st.kit || part.kits[0];
    for (const name in kit) {
      const ch = kit[name][k.s];
      if (!ch || ch === '.') continue;
      const vel = ch === 'X' ? 1.3 : ch === 'o' ? 0.45 : 1;
      if (part.prob != null && ch === 'o' && Math.random() > part.prob) continue;
      const d = DRUMS[name] || DRUMS.hat;
      p.note(part, d.inst, { ...d.o, ...(part.o?.[name] || null), g: (d.o.g ?? 0.2) * vel * (part.g ?? 1) }, k.t + human() * 0.4);
    }
  },

  /** chord stabs on a rhythm pattern ('x' hit, 'X' accent) */
  stab(p, part, st, k) {
    if (k.s === 0) st.pat = pick(part.patterns, st, part.pick);
    const ch = (st.pat || part.patterns[0])[k.s];
    if (!ch || ch === '.' || ch === '-') return;
    const center = p.root + 12 * (part.oct ?? 1);
    const notes = voiceChord(k.chord.tones, center, part.voices ?? 3);
    const g = (part.g ?? 0.06) * (ch === 'X' ? 1.25 : 1);
    for (const m of notes) p.note(part, part.inst || 'brass', { ...part.o, m, d: (part.len ?? 2) * k.sps, g }, k.t);
  },

  /** random sparkles from the scale (or part.degrees) at `density` probability per step */
  sparkle(p, part, st, k) {
    if (k.s % (part.every ?? 2) !== 0) return;
    if (Math.random() > (part.density ?? 0.08)) return;
    const degs = part.degrees || [0, 1, 2, 4, 5];
    const deg = degs[Math.floor(Math.random() * degs.length)] + (part.followChord ? k.chord.deg : 0);
    const m = degMidi(p.scale, p.root + 12 * (part.oct ?? 2), deg);
    p.note(part, part.inst || 'glass', { ...part.o, m, g: (part.g ?? 0.05) * (0.6 + Math.random() * 0.4) }, k.t + human());
  },

  /** noise swell leading into every `every`-bar boundary */
  swell(p, part, st, k) {
    const every = part.every ?? 4;
    const len = part.len ?? 8; // steps
    if ((k.bar % every) !== every - 1 || k.s !== 16 - len) return;
    p.note(part, 'swell', { ...part.o, d: len * k.sps, g: part.g ?? 0.05 }, k.t);
  },

  /**
   * Motif-based melody. part.motifs: [[ [step, degree, lenSteps], ... ], ...]
   * part.phrase: string, one char per bar: 'A'..'D' motif, lowercase = varied motif, '.' rest, '?' random.
   * Degrees are relative to the current chord root (part.follow !== false) on the track scale.
   */
  melody(p, part, st, k) {
    if (k.s === 0) {
      const phrase = part.phrase || 'A.a.';
      const ch = phrase[k.bar % phrase.length];
      st.notes = null;
      if (ch !== '.' && !(part.prob != null && Math.random() > part.prob)) {
        let c = ch === '?' ? 'ABab'[Math.floor(Math.random() * 4)] : ch;
        const idx = (c.toUpperCase().charCodeAt(0) - 65) % part.motifs.length;
        const motif = part.motifs[idx];
        st.notes = c === c.toLowerCase() ? vary(motif, part) : motif;
        st.ni = 0;
      }
    }
    const notes = st.notes;
    if (!notes) return;
    while (st.ni < notes.length && notes[st.ni][0] < k.s) st.ni++;
    while (st.ni < notes.length && notes[st.ni][0] === k.s) {
      const [, deg, len] = notes[st.ni++];
      const base = part.follow === false ? 0 : k.chord.deg;
      let m = degMidi(p.scale, p.root + 12 * (part.oct ?? 1), base + deg);
      // long notes on strong beats should agree with the harmony
      if (len >= 4 && k.s % 4 === 0 && !inChord(k.chord.tones, m)) m = degMidi(p.scale, p.root + 12 * (part.oct ?? 1), base + deg + 1);
      const g = (part.g ?? 0.1) * accent(k.s);
      if (part.grace && len >= 3 && Math.random() < part.grace) {
        const gm = degMidi(p.scale, p.root + 12 * (part.oct ?? 1), base + deg + 1);
        p.note(part, part.inst || 'lead', { ...part.o, m: gm, d: k.sps * 0.4, g: g * 0.7, r: 0.05 }, k.t - k.sps * 0.3);
      }
      p.note(part, part.inst || 'lead', { ...part.o, m, d: len * k.sps * 0.92, g }, k.t + human());
    }
  },
};

/** motif variation: transpose a third, invert the contour, or displace the tail */
function vary(motif, part) {
  const r = Math.random();
  if (r < 0.35) return motif.map(([s, d, l]) => [s, d + 2, l]);
  if (r < 0.6) {
    const d0 = motif[0][1];
    return motif.map(([s, d, l]) => [s, d0 - (d - d0), l]);
  }
  if (r < 0.8) return motif.map(([s, d, l], i) => (i === motif.length - 1 ? [s, d - 1, l] : [s, d, l]));
  // rhythmic: second half answered a step higher
  return motif.map(([s, d, l]) => (s >= 8 ? [s, d + 1, l] : [s, d, l]));
}

/** drum voices: name -> { inst, o } */
export const DRUMS = {
  kick: { inst: 'kick', o: { g: 0.42 } },
  kickSoft: { inst: 'kick', o: { g: 0.28, f: 120, d: 0.25 } },
  snare: { inst: 'snare', o: { g: 0.16 } },
  clap: { inst: 'clap', o: { g: 0.14 } },
  hat: { inst: 'hat', o: { g: 0.05 } },
  ohat: { inst: 'hat', o: { g: 0.045, d: 0.18 } },
  shaker: { inst: 'shaker', o: { g: 0.05 } },
  tamb: { inst: 'tamb', o: { g: 0.045 } },
  tom: { inst: 'tom', o: { g: 0.25, f: 150 } },
  tomLo: { inst: 'tom', o: { g: 0.28, f: 95 } },
  doum: { inst: 'frame', o: { g: 0.3, low: true } },
  tek: { inst: 'frame', o: { g: 0.22 } },
  wood: { inst: 'wood', o: { g: 0.07 } },
  woodHi: { inst: 'wood', o: { g: 0.05, f: 1700 } },
  heart: { inst: 'heartbeat', o: { g: 0.3 } },
  timp: { inst: 'timpani', o: { g: 0.25 } },
};
