import { uid } from '../core/util.js';
import { FLY_HEIGHT } from './constants.js';

/**
 * Runtime enemy. Created only through game.spawnEnemy(defId, opts).
 * Movement: `dist` along `path` (a Path); position derived each tick (+ a lateral `offset`).
 */
export class Enemy {
  constructor(game, def, path, opts = {}) {
    this.id = uid();
    this.kind = 'enemy';
    this.def = def;
    this.type = def.id;
    this.game = game;

    const hpMul = (opts.hpMul ?? 1) * game.mods.enemyHp;
    this.maxHp = Math.max(1, Math.round(def.hp * hpMul));
    this.hp = this.maxHp;
    this.maxShield = def.shield ? Math.round(def.shield * hpMul) : 0;
    this.shield = this.maxShield;

    this.baseSpeed = def.speed * game.mods.enemySpeed;
    this.armor = def.armor ?? 0;
    this.resist = { ...(def.resist || {}) };
    this.flying = !!def.flying;
    this.stealth = !!def.stealth;
    this.boss = !!def.boss;
    this.size = def.size ?? 1;
    this.bounty = Math.round((def.bounty ?? 1) * game.mods.bounty);
    this.lifeCost = def.lifeCost ?? 1;

    this.lane = opts.lane ?? 0;
    this.path = path;
    this.dist = opts.dist ?? 0;
    const spread = this.boss ? 0.05 : this.size > 1.3 ? 0.12 : 0.28;
    this.offset = opts.offset ?? (game.rng.next() * 2 - 1) * spread;
    this.x = 0;
    this.z = 0;
    this.y = this.flying ? FLY_HEIGHT : 0;
    this.angle = 0;

    /**
     * Active status effects by id (read freely: `e.statuses.slow`). Add / remove them only through
     * game.applyStatus / game.removeStatus, which keep `statusList` (the same objects, in application
     * order, iterated by the per-tick update without allocating) in sync with this bag.
     */
    this.statuses = Object.create(null);
    this.statusList = [];
    // per-tick modifiers (reset by Game each tick, then set by statuses / abilities)
    this.speedMul = 1;
    this.dmgTakenMul = 1;
    this.armorMod = 0;
    this.stunned = false;
    this.brittle = false;
    // persistent flags
    this.untargetable = false; // e.g. burrowed: cannot be targeted OR damaged
    this.revealedUntil = 0; // stealth enemies are targetable while game.time < revealedUntil
    this.stunImmuneUntil = 0;

    this.alive = true;
    this.leaked = false;
    this.age = 0;
    this.lastHitTime = -999;
    this.hitFlash = 0;
    this.spawnTime = game.time;

    /** ability instances: [{ id, ...params }] — state may be stored on the instance object */
    this.abilities = (def.abilities || []).map((a) => (typeof a === 'string' ? { id: a } : { ...a }));
    /** free-form state bag for abilities/view */
    this.state = {};
    /** id of the wave that spawned this enemy (-1 for summons with unknown origin) */
    this.wave = opts.wave ?? -1;
    this.parentId = opts.parentId ?? null;

    this.updatePosition();
  }

  get remaining() {
    return this.path.length - this.dist;
  }

  get progress() {
    return this.dist / this.path.length;
  }

  get hpFrac() {
    return this.hp / this.maxHp;
  }

  /** can a tower/hero acquire this enemy as a target right now? */
  isTargetable(time) {
    return this.alive && !this.untargetable && (!this.stealth || time < this.revealedUntil);
  }

  get speed() {
    return this.stunned ? 0 : this.baseSpeed * Math.max(0.05, this.speedMul);
  }

  updatePosition() {
    const p = this.path.pointAt(this.dist, _p);
    const d = this.path.dirAt(this.dist, _d);
    this.x = p.x - d.z * this.offset;
    this.z = p.z + d.x * this.offset;
    this.angle = Math.atan2(d.z, d.x);
  }
}

const _p = { x: 0, z: 0 };
const _d = { x: 1, z: 0 };
