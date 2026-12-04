import { uid } from '../core/util.js';
import { FLY_HEIGHT, GROUND_HIT_HEIGHT } from './constants.js';
import { ProjectileTypes } from './registry.js';

/**
 * Runtime projectile, created through game.spawnProjectile(spec):
 * {
 *   type: 'bullet' | 'arc' | 'missile' | <custom ProjectileTypes key>,
 *   x, y, z,              // origin (tile units, y = height)
 *   target?: Enemy,       // homing target (bullet/missile) or aim target (arc)
 *   tx?, tz?,             // explicit ground target point (arc), defaults to target position
 *   speed: number,        // tiles / second
 *   hit: HitSpec,         // see combat.js dealHit()
 *   visual: { model: 'arrow'|'orb'|'shell'|'missile'|..., color: '#hex', size: 1, trail?: bool },
 *   source?: Tower|Hero,
 *   pierce?: number,      // bullet only: extra enemies passed through
 *   ttl?: number,         // seconds; Game increments p.age before calling update() and kills at ttl
 * }
 */
export class Projectile {
  constructor(game, spec) {
    this.id = uid();
    this.kind = 'projectile';
    this.type = spec.type || 'bullet';
    this.x = spec.x;
    this.y = spec.y ?? 1;
    this.z = spec.z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.target = spec.target || null;
    const tp = targetPoint(spec.target);
    this.tx = spec.tx ?? tp.x;
    this.ty = spec.ty ?? tp.y;
    this.tz = spec.tz ?? tp.z;
    this.speed = spec.speed ?? 10;
    this.hit = spec.hit;
    this.visual = spec.visual || { model: 'orb', color: '#ffffff', size: 1 };
    this.source = spec.source || spec.hit?.source || null;
    this.pierce = spec.pierce ?? 0;
    this.hitIds = null;
    this.ttl = spec.ttl ?? 8;
    this.age = 0;
    this.alive = true;
    this.data = spec.data || {};
  }
}

export function targetPoint(e, out = { x: 0, y: 0, z: 0 }) {
  if (!e) return out;
  out.x = e.x;
  out.z = e.z;
  out.y = e.flying ? FLY_HEIGHT : GROUND_HIT_HEIGHT * Math.max(0.6, e.size);
  return out;
}

const _tp = { x: 0, y: 0, z: 0 };

/** Straight-line homing shot. Hits its target (or the last known target position). */
ProjectileTypes.bullet = {
  update(p, dt, game) {
    if (p.target && p.target.alive && !p.target.untargetable) {
      targetPoint(p.target, _tp);
      p.tx = _tp.x;
      p.ty = _tp.y;
      p.tz = _tp.z;
    } else {
      p.target = null;
    }
    const dx = p.tx - p.x;
    const dy = p.ty - p.y;
    const dz = p.tz - p.z;
    const d = Math.hypot(dx, dy, dz);
    const step = p.speed * dt;
    if (d <= step + 0.15) {
      p.x = p.tx;
      p.y = p.ty;
      p.z = p.tz;
      game.dealHit(p.hit, p.x, p.z, p.target);
      game.emit('projectileHit', { projectile: p, x: p.x, y: p.y, z: p.z, target: p.target });
      p.alive = false;
      return;
    }
    p.vx = (dx / d) * p.speed;
    p.vy = (dy / d) * p.speed;
    p.vz = (dz / d) * p.speed;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
  },
};

/** Ballistic lob to a ground point (leads moving targets). Splash on landing. */
ProjectileTypes.arc = {
  init(p, game) {
    const dxz = Math.hypot(p.tx - p.x, p.tz - p.z);
    const flight = Math.max(0.55, dxz / p.speed);
    if (p.target && p.target.alive && !p.data.noLead) {
      const pred = game.predictEnemyPos(p.target, flight);
      p.tx = pred.x;
      p.tz = pred.z;
    }
    p.ty = p.target?.flying ? FLY_HEIGHT : 0;
    p.flight = flight;
    p.sx = p.x;
    p.sy = p.y;
    p.sz = p.z;
    p.apex = p.data.apex ?? Math.max(1.5, dxz * 0.45);
    p.ttl = Math.max(p.ttl, flight + 1);
  },
  update(p, dt, game) {
    const t = Math.min(1, p.age / p.flight);
    const px = p.x;
    const py = p.y;
    const pz = p.z;
    p.x = p.sx + (p.tx - p.sx) * t;
    p.z = p.sz + (p.tz - p.sz) * t;
    p.y = p.sy + (p.ty - p.sy) * t + p.apex * 4 * t * (1 - t);
    if (dt > 0) {
      p.vx = (p.x - px) / dt;
      p.vy = (p.y - py) / dt;
      p.vz = (p.z - pz) / dt;
    }
    if (t >= 1) {
      game.dealHit(p.hit, p.tx, p.tz, null);
      game.emit('projectileHit', { projectile: p, x: p.tx, y: p.ty, z: p.tz, target: null });
      p.alive = false;
    }
  },
};

/** Homing missile with limited turn rate; retargets if its target dies. */
ProjectileTypes.missile = {
  init(p, game) {
    const a = p.data.launchAngle ?? game.rng.next() * Math.PI * 2;
    p.vx = Math.cos(a) * p.speed * 0.4;
    p.vz = Math.sin(a) * p.speed * 0.4;
    p.vy = p.speed * 0.6;
    p.turn = p.data.turn ?? 6;
  },
  update(p, dt, game) {
    if (!p.target || !p.target.alive || p.target.untargetable) {
      p.target = game.findTarget(p.x, p.z, 4, { air: p.hit.air !== false, ground: p.hit.ground !== false, mode: 'close' });
    }
    if (p.target) {
      targetPoint(p.target, _tp);
      p.tx = _tp.x;
      p.ty = _tp.y;
      p.tz = _tp.z;
    }
    const dx = p.tx - p.x;
    const dy = p.ty - p.y;
    const dz = p.tz - p.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    const sp = p.speed * Math.min(1.6, 0.6 + p.age * 1.5);
    const k = Math.min(1, p.turn * dt);
    p.vx += ((dx / d) * sp - p.vx) * k;
    p.vy += ((dy / d) * sp - p.vy) * k;
    p.vz += ((dz / d) * sp - p.vz) * k;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    if (d < 0.3 || p.y <= 0.05 || p.age >= p.ttl - 0.05) {
      game.dealHit(p.hit, p.x, p.z, p.target && d < 0.6 ? p.target : null);
      game.emit('projectileHit', { projectile: p, x: p.x, y: p.y, z: p.z, target: p.target });
      p.alive = false;
    }
  },
};
