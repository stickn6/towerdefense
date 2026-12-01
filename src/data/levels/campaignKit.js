/**
 * Small helpers shared by the hand-crafted campaign level files (worlds 1-3).
 *
 * `campaign(world, levels)` finalises a list of level definitions:
 *   - fills in `world` / `index` from the list position when omitted,
 *   - applies the optional tuning knob `hpRamp: [first, last, curve=1]`: every wave's hpMul is
 *     multiplied by first + (last - first) * t^curve, t = 0 at wave 1 .. 1 at the final wave
 *     (curve > 1 keeps the middle gentle and saves the steepest climb for the end); the knob is removed,
 *     so the resulting level only contains standard fields (see ARCHITECTURE.md "Level"),
 *   - resolves enemy ids that are missing from the roster to a close cousin (FALLBACK), so a level
 *     never references an unknown enemy even if the enemy roster is trimmed or not yet merged.
 */
import { ENEMIES } from '../enemies.js';

/** enemy -> stand-in used only when the enemy does not exist in ENEMIES */
const FALLBACK = {
  ghoul: 'shaman',
  lantern: 'phantom',
  shellback: 'ironclad',
  carrier: 'gargoyle',
  purifier: 'shaman',
};

function resolveGroup(g) {
  if (typeof g === 'string') {
    return g.replace(/^(\s*\d+\s+)?([A-Za-z_]\w*)/, (m, count = '', id) => {
      const real = ENEMIES[id] ? id : FALLBACK[id] && ENEMIES[FALLBACK[id]] ? FALLBACK[id] : id;
      return count + real;
    });
  }
  if (g && g.enemy && !ENEMIES[g.enemy] && FALLBACK[g.enemy]) return { ...g, enemy: FALLBACK[g.enemy] };
  return g;
}

function resolveWave(w) {
  if (Array.isArray(w)) return w.map(resolveGroup);
  const out = { ...w };
  if (w.g) out.g = w.g.map(resolveGroup);
  if (w.groups) out.groups = w.groups.map(resolveGroup);
  return out;
}

function ramp(waves, hpRamp) {
  if (!hpRamp) return waves;
  const [a, b, curve = 1] = hpRamp;
  const n = Math.max(1, waves.length - 1);
  return waves.map((w, i) => {
    const k = Math.round((a + (b - a) * Math.pow(i / n, curve)) * 1000) / 1000;
    if (k === 1) return w;
    const o = Array.isArray(w) ? { g: w } : { ...w };
    o.hpMul = Math.round((o.hpMul ?? 1) * k * 1000) / 1000;
    return o;
  });
}

export function campaign(world, levels) {
  return levels.map((l, i) => {
    const { hpRamp, ...rest } = l;
    return { world, index: i, ...rest, waves: ramp((l.waves || []).map(resolveWave), hpRamp) };
  });
}
