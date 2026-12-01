import { FLY_HEIGHT, GROUND_HIT_HEIGHT } from '../sim/constants.js';
import { gravityPull } from './towers/vortex.js';

/**
 * Shared helpers for heroes (src/content/heroes.js) and player spells (src/content/spells.js).
 * Headless: no DOM / three.js; all randomness through game.rng.
 *
 * Conventions
 *  - Every persistent effect is a Game zone (so it pauses, speeds up and ends with the sim).
 *    Hero/spell zones use their own `visual.kind` names (rendered by src/view/fx/heroFx.js):
 *      tempest rubble emberWake firestorm blizzard voidMine volley meteorTarget crater
 *      barricade miasma sentinel blackHole timeWarp pushback goldRush none
 *    `visual.kind: 'none'` zones have radius 0 (invisible logic timers).
 *  - Spells deal damage through a per-game "spell source" object so kills/damage are tracked
 *    (source.kind === 'spell', source.type === spell id).
 */

export const TAU = Math.PI * 2;

/**
 * Zone visual spec: the generic zone renderer (disc + glowing rim) gets a DIMMED colour so big
 * hero/spell areas read as a subtle outline, while heroFx draws the real effect in `fx` (bright).
 */
export function zv(kind, color, extra = null, dim = 0.42) {
  const v = { kind, color: dimHex(color, dim), fx: color };
  return extra ? Object.assign(v, extra) : v;
}

/** scale a '#rrggbb' colour's brightness by k (0..1) */
export function dimHex(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) =>
    Math.round(Math.max(0, Math.min(255, v * k)))
      .toString(16)
      .padStart(2, '0');
  return '#' + c(Math.floor(n / 65536) % 256) + c(Math.floor(n / 256) % 256) + c(n % 256);
}

/** height a projectile / bolt should aim at for this enemy */
export function hitY(e) {
  return e.flying ? FLY_HEIGHT : GROUND_HIT_HEIGHT * Math.max(0.7, e.size || 1);
}

export function pos3(e) {
  return { x: e.x, y: hitY(e), z: e.z };
}

/** random float in [a, b) from the game's seeded rng */
export function rr(game, a, b) {
  return a + game.rng.next() * (b - a);
}

/** random point inside a disc (seeded) */
export function randomInDisc(game, x, z, r, out = { x: 0, z: 0 }) {
  const a = game.rng.next() * TAU;
  const d = Math.sqrt(game.rng.next()) * r;
  out.x = x + Math.cos(a) * d;
  out.z = z + Math.sin(a) * d;
  return out;
}

/** pick a random element (seeded) */
export function pick(game, list) {
  return list.length ? list[Math.floor(game.rng.next() * list.length)] : null;
}

// ------------------------------------------------------------------ spell damage sources
const sources = new WeakMap();
/** stable per-game damage source for a spell: { kind:'spell', type, name, damageDealt, kills } */
export function spellSource(game, def) {
  let m = sources.get(game);
  if (!m) sources.set(game, (m = Object.create(null)));
  return m[def.id] || (m[def.id] = { kind: 'spell', type: def.id, id: 'spell:' + def.id, name: def.name, damageDealt: 0, kills: 0 });
}

// ------------------------------------------------------------------ tower auras (hero passives)
/**
 * Keep a hero's tower aura alive: one timed global buff (game.addGlobalBuff) whose filter tests
 * the distance to the hero. The same buff object is refreshed every tick (no event spam).
 * spec: { id, damage?, range?, rate?, crit?, name?, icon? }. The buff carries `hero: true, hidden: true`
 * so UIs listing active global buffs can skip it.
 */
export function heroTowerAura(game, hero, spec, radius) {
  const st = hero.state;
  let b = st.auraBuff;
  if (!b || b.until < game.time || !game.globalBuffs.includes(b)) {
    const r2 = { v: radius * radius };
    b = game.addGlobalBuff(
      {
        ...spec,
        hero: true,
        hidden: true,
        filter: (t) => (t.x - hero.x) ** 2 + (t.z - hero.z) ** 2 <= r2.v,
      },
      0.5,
    );
    b._r2 = r2;
    st.auraBuff = b;
  }
  for (const k of ['damage', 'range', 'rate', 'crit']) if (spec[k] != null) b[k] = spec[k];
  b._r2.v = radius * radius;
  b.radius = radius;
  b.until = game.time + 0.5;
  return b;
}

/** towers currently inside a radius (view + describe helpers) */
export function towersInRadius(game, x, z, r) {
  const out = [];
  const r2 = r * r;
  for (const t of game.towers) if ((t.x - x) ** 2 + (t.z - z) ** 2 <= r2) out.push(t);
  return out;
}

// ------------------------------------------------------------------ path helpers
/**
 * Points ON the enemy roads near (x, z): for every ground path that passes within `radius`, returns
 * up to `count` points spaced `spacing` tiles apart around the closest point. Falls back to random
 * points in the disc when no road is near. Used by mines / barricades so they land on the road.
 */
export function roadPoints(game, x, z, radius, count, spacing = 0.7) {
  const cands = [];
  for (const p of game.paths) {
    const d0 = p.closestDist(x, z);
    const c = p.pointAt(d0);
    const off = Math.hypot(c.x - x, c.z - z);
    if (off > radius + 0.3) continue;
    cands.push({ p, d0, off });
  }
  const out = [];
  if (cands.length) {
    cands.sort((a, b) => a.off - b.off);
    // spread mines along the closest road(s); alternate sides around the closest point
    let k = 0;
    for (let i = 0; out.length < count && i < count * 3; i++) {
      const c = cands[i % cands.length];
      const j = Math.floor(i / cands.length);
      const step = j === 0 ? 0 : Math.ceil(j / 2) * (j % 2 ? 1 : -1);
      const d = c.d0 + step * spacing;
      if (d < 0.2 || d > c.p.length - 0.3) continue;
      const pt = c.p.pointAt(d);
      if (Math.hypot(pt.x - x, pt.z - z) > radius + 0.6) continue;
      out.push({ x: pt.x + rr(game, -0.12, 0.12), z: pt.z + rr(game, -0.12, 0.12) });
      k++;
    }
  }
  while (out.length < count) out.push(randomInDisc(game, x, z, radius * 0.8, { x: 0, z: 0 }));
  return out;
}

/** the Aether Core position (end of the first path) */
export function corePos(game) {
  return game.paths[0].end;
}

/**
 * Drag a ground enemy back along its road (shares the Gravity Well "gravity budget", so pulls
 * from spells/heroes/towers combined can never stall a lane forever). Returns tiles pulled.
 */
export function dragBack(e, amount, game) {
  return gravityPull(e, amount, game);
}

// ------------------------------------------------------------------ zones
/**
 * Invisible logic timer (zone with radius 0, kind 'none'): update(zone, dt, game) runs every tick
 * for `duration` seconds; onEnd(zone, game) afterwards. Paused/accelerated with the sim.
 */
export function timedEffect(game, spec) {
  const c = corePos(game);
  return game.addZone({
    x: c.x,
    z: c.z,
    radius: 0,
    interval: 999,
    visual: { kind: 'none', color: '#000000' },
    ...spec,
  });
}

/**
 * Chain lightning from `first`: hits it, then jumps to the closest un-hit enemy within `range`
 * up to `jumps` times; damage multiplied by `falloff` per jump. Returns the list of bolt points
 * (starting at `from`). hit: HitSpec shared by all jumps.
 */
export function chainHits(game, from, first, hit, jumps, range, falloff) {
  const points = [from];
  const seen = new Set();
  let cur = first;
  let mul = 1;
  for (let i = 0; cur && i <= jumps; i++) {
    seen.add(cur);
    points.push(pos3(cur));
    game.hitEnemy(cur, hit, mul);
    mul *= falloff;
    cur = game.findTarget(cur.x, cur.z, range, { mode: 'close', exclude: seen, includeHidden: true, air: hit.air !== false, ground: hit.ground !== false });
  }
  return points;
}

// ------------------------------------------------------------------ melee heroes: guard post
/**
 * Melee "rally point" behaviour. The hero's post is where the player last sent him (initially his
 * spawn point). While no player order is in progress he intercepts ground enemies that come within
 * `leash` tiles of the post, walks into melee range, and returns to the post when it is clear.
 * Call guardInit() from passive.init and guardUpdate() from passive.update (runs before movement).
 * View state: hero.state.post {x, z}, hero.state.engaging (bool).
 */
export function guardInit(game, hero) {
  const st = hero.state;
  st.post = { x: hero.x, z: hero.z };
  st.ordered = false;
  game.on('heroMove', ({ hero: h }) => {
    if (h !== hero) return;
    st.post.x = hero.moveX;
    st.post.z = hero.moveZ;
    st.ordered = true;
  });
}

export function guardUpdate(game, hero, leash) {
  const st = hero.state;
  if (!st.post || hero.stunned) return;
  if (st.ordered) {
    if (hero.moving) return;
    st.ordered = false;
  }
  const range = hero.stats.range;
  const t = game.findTarget(st.post.x, st.post.z, leash, { air: false, mode: 'first' });
  st.engaging = !!t;
  if (t) {
    const dx = t.x - hero.x;
    const dz = t.z - hero.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d > range * 0.9) {
      hero.moveX = t.x - (dx / d) * range * 0.55;
      hero.moveZ = t.z - (dz / d) * range * 0.55;
      hero.moving = true;
    } else hero.moving = false;
    return;
  }
  const d = Math.hypot(st.post.x - hero.x, st.post.z - hero.z);
  if (d > 0.05) {
    hero.moveX = st.post.x;
    hero.moveZ = st.post.z;
    hero.moving = true;
  } else hero.moving = false;
}

/** clamp a world point inside the map (heroes, dives) */
export function clampToMap(game, x, z, out = { x: 0, z: 0 }) {
  out.x = Math.max(0.3, Math.min(game.grid.w - 0.3, x));
  out.z = Math.max(0.3, Math.min(game.grid.h - 0.3, z));
  return out;
}
