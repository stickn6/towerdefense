import { ProjectileTypes, StatusTypes } from '../../sim/registry.js';
import { canHitAir, canHitGround } from '../../sim/towerHelpers.js';
import { FLY_HEIGHT, GROUND_HIT_HEIGHT } from '../../sim/constants.js';

/**
 * Shared helpers for the tower behaviour modules (src/content/towers/*).
 * Headless: no DOM / three.js. All randomness goes through game.rng.
 */

// ------------------------------------------------------------------ formatting (describe() lines)
export const pct = (v) => `${Math.round(v * 100)}%`;
export const num = (v) => {
  if (v == null || !Number.isFinite(v)) return '-';
  const a = Math.abs(v);
  if (a >= 100) return String(Math.round(v));
  if (a >= 10) return (Math.round(v * 10) / 10).toString();
  return (Math.round(v * 100) / 100).toString();
};
export const deg = (rad) => `${Math.round((rad * 360) / Math.PI)}°`; // full cone width for a half-angle

/** human-readable lines for a statuses list (tower stats.statuses) */
export function describeStatuses(list, out = []) {
  if (!list) return out;
  for (const s of list) {
    const ch = s.chance != null && s.chance < 1 ? `${pct(s.chance)} chance: ` : '';
    switch (s.id) {
      case 'slow':
        out.push(`${ch}Slows ${pct(s.power ?? 0.3)} for ${num(s.duration ?? 1.5)}s`);
        break;
      case 'stun':
        out.push(`${ch}Stuns for ${num(s.duration ?? 0.8)}s`);
        break;
      case 'freeze':
        out.push(`${ch}Freezes for ${num(s.duration ?? 1)}s (+25% physical dmg taken)`);
        break;
      case 'burn':
        out.push(`${ch}Burn: ${num(s.dps ?? 5)} dps for ${num(s.duration ?? 3)}s`);
        break;
      case 'poison':
        out.push(`${ch}Poison: ${num(s.dps ?? 3)} dps per stack (max ${s.maxStacks ?? 5})`);
        break;
      case 'shred':
        out.push(`${ch}Shreds armor -${pct(s.amount ?? 0.15)}`);
        break;
      case 'vulnerable':
        out.push(`${ch}Enemies take +${pct(s.amount ?? 0.15)} damage`);
        break;
      case 'plague':
        break; // described by the venom behaviour
      default:
        out.push(`${ch}${s.id}`);
    }
  }
  return out;
}

/** common hit modifiers shared by most attacking towers */
export function describeHitMods(s, out = []) {
  if (s.multishot > 1) out.push(`Multishot: ${s.multishot}${s.salvo ? ' (salvo)' : ''}`);
  if (s.crit > 0) out.push(`Crit: ${pct(s.crit)} for x${num(s.critMul || 2)}`);
  if (s.armorPierce > 0) out.push(`Armor pierce: ${pct(s.armorPierce)}`);
  if (s.splash > 0) out.push(`Splash radius: ${num(s.splash)}`);
  if (s.minRange > 0) out.push(`Min range: ${num(s.minRange)}`);
  if (s.execute > 0) out.push(`Executes non-boss enemies below ${pct(s.execute)} HP`);
  const b = s.bonus;
  if (b) {
    if (b.flying) out.push(`x${num(b.flying)} damage vs flying`);
    if (b.ground) out.push(`x${num(b.ground)} damage vs ground`);
    if (b.boss) out.push(`x${num(b.boss)} damage vs bosses`);
    if (b.armored) out.push(`x${num(b.armored)} damage vs armored`);
    if (b.shielded) out.push(`x${num(b.shielded)} damage vs shields`);
  }
  return out;
}

// ------------------------------------------------------------------ stat helpers
/**
 * Tower statuses with damage-over-time scaled by the tower's damage multiplier (beacons,
 * meta upgrades, power nodes) — tower.recompute() only scales `damage`/`dps`.
 * `extra(stats)` may append behaviour-specific marker statuses. Cached per tower.
 */
export function scaledStatuses(tower, extra = null) {
  const s = tower.stats;
  const src = s.statuses || null;
  const mul = s.damageMul ?? 1;
  const c = tower.state._sts || (tower.state._sts = { src: undefined, mul: -1, key: undefined, list: null });
  const key = extra ? extra.key(s) : null;
  if (c.src === src && Math.abs(c.mul - mul) < 1e-4 && c.key === key) return c.list;
  let list = null;
  if (src || key != null) {
    list = [];
    for (const st of src || []) {
      if (st.dps != null && mul !== 1) list.push({ ...st, dps: st.dps * mul });
      else list.push(st);
    }
    if (extra) extra.add(s, list, mul);
    if (!list.length) list = null;
  }
  c.src = src;
  c.mul = mul;
  c.key = key;
  c.list = list;
  return list;
}

/** world-space muzzle position (honours stats.muzzleHeight / stats.muzzleForward per tier) */
export function muzzle(tower, out, fwd = null) {
  const f = fwd ?? tower.stats.muzzleForward ?? tower.def.muzzleForward ?? 0.25;
  out.x = tower.x + Math.cos(tower.aim) * f;
  out.z = tower.z + Math.sin(tower.aim) * f;
  out.y = tower.stats.muzzleHeight ?? tower.def.muzzleHeight ?? 0.9;
  return out;
}

/** visual hit height of an enemy */
export function hitY(e) {
  return e.flying ? FLY_HEIGHT : GROUND_HIT_HEIGHT * Math.max(0.6, e.size);
}

export function inRange2(tower, e, r) {
  const dx = e.x - tower.x;
  const dz = e.z - tower.z;
  return dx * dx + dz * dz <= r * r;
}

/** can `tower` currently target `e` (alive, visible, air/ground ok)? (no range test) */
export function canTarget(tower, e, game) {
  if (!e || !e.isTargetable(game.time)) return false;
  return e.flying ? canHitAir(tower) : canHitGround(tower);
}

/** score an enemy for a targeting mode (higher is better) — mirrors Game's scorer */
export function targetScore(mode, e, x, z) {
  switch (mode) {
    case 'last':
      return e.remaining;
    case 'strong':
      return e.hp + e.shield + (e.boss ? 1e6 : 0);
    case 'weak':
      return -(e.hp + e.shield);
    case 'close':
      return -((e.x - x) ** 2 + (e.z - z) ** 2);
    default:
      return -e.remaining;
  }
}

/**
 * Best target in range by the tower's targeting mode, skipping enemies in `skip` (array, may be null).
 * Allocation free.
 */
export function bestTarget(tower, game, range, skip = null, skipCount = 0) {
  const r2 = range * range;
  const min = tower.stats.minRange || 0;
  const min2 = min * min;
  const air = canHitAir(tower);
  const ground = canHitGround(tower);
  const t = game.time;
  const mode = tower.targeting;
  let best = null;
  let bestS = -Infinity;
  const list = game.enemies;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!e.alive || e.untargetable) continue;
    if (e.flying ? !air : !ground) continue;
    if (e.stealth && t >= e.revealedUntil) continue;
    const dx = e.x - tower.x;
    const dz = e.z - tower.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > r2 || d2 < min2) continue;
    if (skip) {
      let found = false;
      for (let k = 0; k < skipCount; k++)
        if (skip[k] === e) {
          found = true;
          break;
        }
      if (found) continue;
    }
    const sc = targetScore(mode, e, tower.x, tower.z);
    if (sc > bestS) {
      bestS = sc;
      best = e;
    }
  }
  return best;
}

/** nearest alive, visible enemy to (x,z) within r not contained in `skip[0..skipCount)` */
export function nearestEnemy(game, x, z, r, air, ground, skip, skipCount) {
  let best = null;
  let bestD = r * r;
  const t = game.time;
  const list = game.enemies;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!e.alive || e.untargetable) continue;
    if (e.flying ? !air : !ground) continue;
    if (e.stealth && t >= e.revealedUntil) continue;
    const d2 = (e.x - x) ** 2 + (e.z - z) ** 2;
    if (d2 > bestD) continue;
    let found = false;
    for (let k = 0; k < skipCount; k++)
      if (skip[k] === e) {
        found = true;
        break;
      }
    if (found) continue;
    bestD = d2;
    best = e;
  }
  return best;
}

/**
 * Non-stacking buff from support towers: only the strongest source per `key` applies to a tower.
 * kind: 'damage' | 'rate' | 'range' (multipliers 1 + v) or 'crit' (additive).
 */
export function applyBestBuff(target, key, kind, v) {
  if (!(v > 0)) return;
  const b = target.buffs;
  const prev = b[key] || 0;
  if (v <= prev) return;
  if (kind === 'crit') b.crit += v - prev;
  else b[kind] *= (1 + v) / (1 + prev);
  b[key] = v;
  b.sources = (b.sources || 0) + 1;
}

/** towers that may receive buffs (not support/economy towers, not the source itself) */
export function buffable(t, source) {
  if (t === source) return false;
  const beh = t.def.behavior;
  return beh !== 'support' && beh !== 'economy';
}

// ------------------------------------------------------------------ deferred actions
/**
 * Run `fn(game, data)` after `delay` seconds of sim time. Implemented as an invisible projectile so
 * it ticks even if the tower that scheduled it is sold or disabled (visual model 'none').
 */
export function schedule(game, delay, fn, data = null) {
  return game.spawnProjectile({
    type: 'timer',
    x: data?.x ?? 0,
    y: -5,
    z: data?.z ?? 0,
    speed: 0,
    hit: TIMER_HIT,
    ttl: delay + 1,
    visual: NONE_VISUAL,
    data: { delay, fn, payload: data },
  });
}
const NONE_VISUAL = { model: 'none', color: '#000000', size: 1 };
const TIMER_HIT = { damage: 0, type: 'true', air: false, ground: false };

ProjectileTypes.timer = {
  update(p, dt, game) {
    if (p.age >= p.data.delay) {
      p.alive = false;
      p.data.fn(game, p.data.payload);
    }
  },
};

/**
 * 'bomb': an 'arc' lob that runs named impact handlers (IMPACTS) when it lands.
 * spec.data.impacts = ['cluster', 'napalm', ...], spec.data.tower = Tower
 */
export const IMPACTS = Object.create(null);
ProjectileTypes.bomb = {
  init(p, game) {
    ProjectileTypes.arc.init(p, game);
  },
  update(p, dt, game) {
    ProjectileTypes.arc.update(p, dt, game);
    if (!p.alive && p.data.impacts) {
      for (const id of p.data.impacts) IMPACTS[id]?.(p, game);
    }
  },
};

// ------------------------------------------------------------------ marker statuses
/**
 * 'inferno' marker (Inferno Core): enemies that die while marked explode, dealing fire damage around
 * them and igniting (and marking) survivors -> chain reactions. params { damage, radius, duration, burn }
 */
StatusTypes.inferno = {
  stack(e, st, p, source) {
    st.damage = Math.max(st.damage || 0, p.damage ?? 30);
    st.radius = Math.max(st.radius || 0, p.radius ?? 1.1);
    st.burn = p.burn || st.burn || null;
    st.source = source;
    st.time = Math.max(st.time || 0, p.duration ?? 3);
  },
  onDeath(e, st, game) {
    schedule(game, 0.12, infernoBlast, { x: e.x, z: e.z, flying: e.flying, damage: st.damage, radius: st.radius, burn: st.burn, source: st.source });
  },
};

function infernoBlast(game, d) {
  game.fx('explosion', { x: d.x, y: d.flying ? FLY_HEIGHT : 0.3, z: d.z, radius: d.radius, color: '#ff6d00' });
  game.fx('infernoBlast', { x: d.x, z: d.z, radius: d.radius });
  const list = game.enemiesInRadius(d.x, d.z, d.radius, { air: true, ground: true, includeHidden: true });
  const mark = { damage: d.damage, radius: d.radius, duration: d.burn?.duration ?? 3, burn: d.burn };
  for (const e of list) {
    game.damageEnemy(e, d.damage, 'fire', d.source, {});
    if (!e.alive) continue;
    if (d.burn) game.applyStatus(e, 'burn', d.burn, d.source);
    game.applyStatus(e, 'inferno', mark, d.source);
  }
}

/**
 * 'plague' marker (Plague Pit): poisoned enemies that die spread their poison stacks to enemies
 * within `radius` (and the plague with it). params { radius, duration, dps, maxStacks, poisonDuration }
 */
StatusTypes.plague = {
  stack(e, st, p, source) {
    st.radius = Math.max(st.radius || 0, p.radius ?? 1.5);
    st.dps = Math.max(st.dps || 0, p.dps ?? 5);
    st.maxStacks = Math.max(st.maxStacks || 0, p.maxStacks ?? 5);
    st.poisonDuration = p.poisonDuration ?? p.duration ?? 4;
    st.source = source;
    st.time = Math.max(st.time || 0, p.duration ?? 4);
  },
  onDeath(e, st, game) {
    const pz = e.statuses.poison;
    const stacks = Math.max(1, Math.min(4, Math.ceil((pz?.stacks ?? 1) * 0.6)));
    const poison = { id: 'poison', dps: st.dps, duration: st.poisonDuration, maxStacks: st.maxStacks, stacks };
    const mark = { radius: st.radius, dps: st.dps, maxStacks: st.maxStacks, poisonDuration: st.poisonDuration, duration: st.poisonDuration };
    const list = game.enemiesInRadius(e.x, e.z, st.radius, { air: true, ground: true, includeHidden: true, exclude: e });
    for (const o of list) {
      game.applyStatus(o, 'poison', poison, st.source);
      game.applyStatus(o, 'plague', mark, st.source);
    }
    game.fx('plague', { x: e.x, y: hitY(e), z: e.z, radius: st.radius, count: list.length });
  },
};
