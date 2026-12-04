import { angleDiff, turnToward } from '../core/util.js';
import { TowerBehaviors } from './registry.js';

/**
 * Helpers shared by tower behaviours (src/content/towers/*).
 */

/** can this tower hit air / ground units? (def.targets, overridable per stats) */
export function canHitAir(tower) {
  return tower.stats.air ?? tower.def.targets?.air ?? true;
}
export function canHitGround(tower) {
  return tower.stats.ground ?? tower.def.targets?.ground ?? true;
}

/**
 * Build a HitSpec from tower stats. Recognised stats:
 *   damage, splash, splashFalloff, crit, critMul, armorPierce, statuses, bonus, execute
 */
export function makeHit(tower, overrides = null) {
  const s = tower.stats;
  const hit = {
    damage: s.damage ?? 0,
    type: s.damageType || tower.def.damageType || 'physical',
    splash: s.splash || 0,
    splashFalloff: s.splashFalloff ?? 0.5,
    crit: s.crit || 0,
    critMul: s.critMul || 2,
    armorPierce: s.armorPierce || 0,
    statuses: s.statuses || null,
    bonus: s.bonus || null,
    execute: s.execute || 0,
    air: canHitAir(tower),
    ground: canHitGround(tower),
    source: tower,
  };
  return overrides ? Object.assign(hit, overrides) : hit;
}

/** world-space muzzle position (tile units) */
export function muzzlePos(tower, out = { x: 0, y: 0, z: 0 }) {
  const fwd = tower.def.muzzleForward ?? 0.25;
  out.x = tower.x + Math.cos(tower.aim) * fwd;
  out.z = tower.z + Math.sin(tower.aim) * fwd;
  out.y = tower.def.muzzleHeight ?? 0.9;
  return out;
}

/** is enemy a valid target for this tower within `range` (and outside stats.minRange)? */
export function validTarget(tower, e, game, range = tower.stats.range) {
  if (!e || !e.isTargetable(game.time)) return false;
  if (e.flying ? !canHitAir(tower) : !canHitGround(tower)) return false;
  const dx = e.x - tower.x;
  const dz = e.z - tower.z;
  const d2 = dx * dx + dz * dz;
  const min = tower.stats.minRange || 0;
  return d2 <= range * range && d2 >= min * min;
}

/**
 * Acquire (or keep) a target according to the tower's targeting mode.
 * Re-evaluates when the current target becomes invalid or when `force` is set
 * (behaviours typically force a re-evaluation right before firing).
 */
export function acquireTarget(tower, game, force = false) {
  if (!force && validTarget(tower, tower.target, game)) return tower.target;
  tower.target = game.findTarget(tower.x, tower.z, tower.stats.range, {
    air: canHitAir(tower),
    ground: canHitGround(tower),
    mode: tower.targeting,
    minRange: tower.stats.minRange || 0,
  });
  return tower.target;
}

/** turn turret toward target; returns true when roughly aligned */
export function aimAt(tower, target, dt, turnRate = tower.def.turnRate ?? 12) {
  if (!target) return false;
  const want = Math.atan2(target.z - tower.z, target.x - tower.x);
  tower.aim = turnToward(tower.aim, want, turnRate * dt);
  return Math.abs(angleDiff(tower.aim, want)) < 0.35;
}

/** projectile visual for current level: stats.visual > branch.visual > def.visual.projectile */
export function projectileVisual(tower) {
  return (
    tower.stats.visual ||
    (tower.branch && tower.def.branches[tower.branch].visual) ||
    tower.def.visual?.projectile || { model: 'orb', color: '#ffffff', size: 1 }
  );
}

/**
 * Core behaviour "projectile": fires `stats.projectile` ('bullet' | 'arc' | 'missile' | custom)
 * at up to `stats.multishot` targets every 1/rate seconds.
 * Stats used: damage, range, rate, projectile, projectileSpeed, multishot, pierce, minRange,
 *             splash, crit, statuses, ... (see makeHit)
 */
TowerBehaviors.projectile = {
  update(tower, dt, game) {
    const s = tower.stats;
    if (!s.damage) return;
    tower.cooldown -= dt;
    const ready = tower.cooldown <= 0;
    const target = acquireTarget(tower, game, ready);
    if (!target) return;
    const aligned = aimAt(tower, target, dt);
    if (!ready || !aligned) return;
    tower.cooldown = 1 / Math.max(0.05, s.rate);
    fireAt(tower, target, game);
    const extra = (s.multishot || 1) - 1;
    if (extra > 0) {
      const others = game.findTargets(tower.x, tower.z, s.range, {
        air: canHitAir(tower),
        ground: canHitGround(tower),
        mode: tower.targeting,
        minRange: s.minRange || 0,
        exclude: target,
        count: extra,
      });
      for (const o of others) fireAt(tower, o, game);
    }
    game.emit('towerFired', { tower, target });
  },
};

const _m = { x: 0, y: 0, z: 0 };
export function fireAt(tower, target, game, hitOverrides = null, specOverrides = null) {
  const s = tower.stats;
  muzzlePos(tower, _m);
  const spec = {
    type: s.projectile || 'bullet',
    x: _m.x,
    y: _m.y,
    z: _m.z,
    target,
    speed: s.projectileSpeed || 12,
    pierce: s.pierce || 0,
    hit: makeHit(tower, hitOverrides),
    visual: projectileVisual(tower),
    source: tower,
  };
  if (specOverrides) Object.assign(spec, specOverrides);
  return game.spawnProjectile(spec);
}

/** fallback for unknown behaviour names */
export function getBehavior(name) {
  return TowerBehaviors[name] || TowerBehaviors.projectile;
}
