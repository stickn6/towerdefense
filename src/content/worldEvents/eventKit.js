/**
 * Small shared helpers for the late-world events (crystal.js, void.js). Headless & deterministic.
 *
 * Conventions shared with the other worlds' events:
 *   - plain game event 'worldEvent' { id, phase: 'warn'|'start'|'end', title?, text?, color? } for UI / audio,
 *   - the first occurrence of an event is announced with the 'bossMessage' fx (DOM banner, no shake when
 *     no position is given); later ones with floating 'text' over the map,
 *   - fx 'weather' { type, active, intensity, duration? } drives ambient visuals,
 *   - optional game mod `eventRate` (number, > 1 = more often) scales every event's idle time.
 */

import { T } from '../../sim/constants.js';

/** optional modSpec number `eventRate` (default 1) */
export function eventRate(game) {
  const r = game.mods.eventRate;
  return typeof r === 'number' && r > 0 ? r : 1;
}

/** a wave is being fought: enemies on the field or about to spawn */
export function inCombat(game) {
  return game.state === 'playing' && (game.enemies.length > 0 || game.waves.spawners.length > 0);
}

/** announce a world event (see header) */
export function announce(game, id, phase, title, text, color, banner = false) {
  game.emit('worldEvent', { id, phase, title, text, color });
  if (banner) game.fx('bossMessage', { name: title, text, color, phase: 0, worldEvent: id });
  else if (text) game.fx('text', { x: game.grid.w / 2, y: 2.1, z: game.grid.h / 2, text, color, size: 20 });
}

/**
 * Periodic cycle idle -> warn -> active -> idle stored on `p._cyc`. Time only advances while the game is
 * playing and a new cycle never starts on an empty battlefield.
 *   p: { first, every, jitter, warn, duration }   hooks: { warn?(n), start?(n), tick?(dt), end?(n) }
 * Returns the current phase.
 */
export function tickCycle(game, p, dt, hooks) {
  let c = p._cyc;
  if (!c) c = p._cyc = { phase: 'idle', t: (p.first ?? p.every) / eventRate(game), n: 0 };
  if (game.state !== 'playing') return c.phase;
  c.t -= dt;
  if (c.phase === 'active') hooks.tick?.(dt);
  if (c.t > 0) return c.phase;
  if (c.phase === 'idle') {
    if (!inCombat(game)) {
      c.t = 1;
      return c.phase;
    }
    if ((p.warn ?? 0) > 0) {
      c.phase = 'warn';
      c.t = p.warn;
      hooks.warn?.(c.n);
      return c.phase;
    }
  }
  if (c.phase === 'idle' || c.phase === 'warn') {
    c.phase = 'active';
    c.t = p.duration ?? 0.01;
    hooks.start?.(c.n);
    return c.phase;
  }
  // active -> idle
  c.phase = 'idle';
  c.t = (p.every + (p.jitter ?? 0) * (game.rng.next() * 2 - 1)) / eventRate(game);
  hooks.end?.(c.n);
  c.n++;
  return c.phase;
}

/** tile-centre positions of every power node on the map */
export function powerNodes(game) {
  const out = [];
  const g = game.grid;
  for (let z = 0; z < g.h; z++) for (let x = 0; x < g.w; x++) if (g.get(x, z) === T.NODE) out.push({ x: x + 0.5, z: z + 0.5 });
  return out;
}
