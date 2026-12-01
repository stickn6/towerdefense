/**
 * Shared helpers for periodic world events (verdant / dunes / frost).
 *
 * A cycle runs: idle (interval) -> warn (warning seconds) -> active (duration) -> idle ...
 * State lives on the per-game event instance (`ev`, a copy of the level's event spec made by Game),
 * so nothing leaks between games. Timing only advances while the game is 'playing', and a cycle
 * never *starts* while the battlefield is empty (no point in a sandstorm with nobody to shoot).
 * Jitter uses game.rng, so everything stays deterministic for a given seed.
 * The optional mod `game.mods.eventRate` (> 1 = more often) scales every cycle's idle time.
 */

/**
 * Build a WorldEvents entry for a periodic event. `config(ev)` returns the cycle timing and
 * `hooks(game, ev)` the phase callbacks; both are created once per game (cached on the event
 * instance), so ticking an event allocates nothing.
 *   WorldEvents.foo = cycleEvent((ev) => ({ interval: num(ev, 'interval', 30), duration: 5 }), (game, ev) => ({ start() {...} }));
 */
export function cycleEvent(config, hooks, extra = {}) {
  return {
    ...extra,
    update(game, dt, ev) {
      if (!ev._cfg) {
        ev._cfg = config(ev);
        ev._hooks = hooks(game, ev);
      }
      runCycle(game, ev, dt, ev._cfg, ev._hooks);
    },
  };
}

/**
 * @param {object} game
 * @param {object} ev      per-game event instance (state is stored on ev._cycle)
 * @param {number} dt
 * @param {{first?:number, interval:number, jitter?:number, warn?:number, duration:number}} cfg
 * @param {{warn?(c), start?(c), tick?(c, dt), end?(c)}} hooks
 * @returns {{phase:'idle'|'warn'|'active', t:number, n:number}}
 */
export function runCycle(game, ev, dt, cfg, hooks) {
  let c = ev._cycle;
  if (!c) c = ev._cycle = { phase: 'idle', t: (cfg.first ?? cfg.interval) / eventRate(game), n: 0, age: 0 };
  if (game.state !== 'playing') return c;
  c.t -= dt;
  if (c.phase === 'active') {
    c.age += dt;
    hooks.tick?.(c, dt);
  }
  if (c.t > 0) return c;
  if (c.phase === 'idle') {
    if (!battleActive(game)) {
      c.t = 1.5; // wait for enemies
      return c;
    }
    if ((cfg.warn ?? 0) > 0) {
      c.phase = 'warn';
      c.t = cfg.warn;
      hooks.warn?.(c);
    } else begin(c, cfg, hooks);
  } else if (c.phase === 'warn') {
    begin(c, cfg, hooks);
  } else {
    c.phase = 'idle';
    c.t = (cfg.interval + (cfg.jitter ?? 0) * (game.rng.next() * 2 - 1)) / eventRate(game);
    hooks.end?.(c);
    c.n++;
  }
  return c;
}

function begin(c, cfg, hooks) {
  c.phase = 'active';
  c.t = cfg.duration;
  c.age = 0;
  hooks.start?.(c);
}

/**
 * Optional game mod `eventRate` (modSpec number, multiplies; default 1): world events recur that many
 * times as often. Used by Heroic challenges such as "Endless Storm".
 */
export function eventRate(game) {
  const r = game.mods.eventRate;
  return typeof r === 'number' && r > 0 ? r : 1;
}

/** are there enemies on the field (or about to spawn)? */
export function battleActive(game) {
  return game.enemies.length > 0 || game.waves.spawners.length > 0;
}

/** numeric param with default */
export const num = (ev, key, d) => (typeof ev[key] === 'number' ? ev[key] : d);

/**
 * Announce an event: a banner (handled by the 'bossMessage' fx — banner + no camera shake when no
 * position is given) the first time, floating text over the map centre afterwards, and a plain game
 * event 'worldEvent' { id, phase, text } that UI / audio may listen to.
 */
export function announce(game, ev, phase, title, text, color, { banner = false } = {}) {
  game.emit('worldEvent', { id: ev.id, phase, title, text, color });
  if (banner) game.fx('bossMessage', { name: title, text, color, phase: 0, worldEvent: ev.id });
  else game.fx('text', { x: game.grid.w / 2, y: 1.6, z: game.grid.h / 2, text, color, size: 20 });
}

/** a point at fraction `f` (0..1) along a random ground lane, returned as { x, z, lane, dist } */
export function pointOnLane(game, f, lane = null) {
  const li = lane ?? Math.floor(game.rng.next() * game.paths.length);
  const p = game.paths[li];
  const dist = p.length * f;
  const pt = p.pointAt(dist);
  return { x: pt.x, z: pt.z, lane: li, dist };
}

/** the (non-boss) ground enemy with the most other enemies around it, or null */
export function densestEnemy(game, radius = 1.6, filter = null) {
  let best = null;
  let bestN = 0;
  const r2 = radius * radius;
  const list = game.enemies;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!e.alive || e.flying || e.untargetable || (filter && !filter(e))) continue;
    let n = 0;
    for (let j = 0; j < list.length; j++) {
      const o = list[j];
      if (o.alive && !o.flying && (o.x - e.x) ** 2 + (o.z - e.z) ** 2 <= r2) n++;
    }
    if (n > bestN) {
      bestN = n;
      best = e;
    }
  }
  return best;
}
