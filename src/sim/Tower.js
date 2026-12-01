import { uid } from '../core/util.js';
import { NODE_BONUS, T } from './constants.js';

/**
 * Runtime tower. Level progression: tier 1 -> 2 -> 3 -> branch 'a' | 'b' (level 4).
 * `stats` is recomputed every tick from: tier/branch stats -> meta mods -> node bonus -> buffs.
 */
export class Tower {
  constructor(game, def, tx, tz, paid) {
    this.id = uid();
    this.kind = 'tower';
    this.def = def;
    this.type = def.id;
    this.game = game;
    this.tx = tx;
    this.tz = tz;
    this.x = tx + 0.5;
    this.z = tz + 0.5;
    this.tier = 1;
    this.branch = null;
    this.totalSpent = paid;
    this.targeting = def.defaultTargeting || 'first';
    this.cooldown = 0;
    this.target = null;
    this.aim = -Math.PI / 2; // yaw (atan2(dz, dx)) the turret faces
    this.kills = 0;
    this.damageDealt = 0;
    this.goldEarned = 0;
    this.onNode = game.grid.get(tx, tz) === T.NODE;
    this.disabledUntil = 0;
    this.builtAt = game.time;
    this.state = {};
    this.buffs = freshBuffs();
    this.stats = {};
    this.recompute();
  }

  /** 1..4 */
  get level() {
    return this.branch ? 4 : this.tier;
  }

  get disabled() {
    return this.game.time < this.disabledUntil;
  }

  /** merged raw stats for the current tier/branch (before mods/buffs). Returns a fresh copy. */
  baseStats() {
    return { ...mergedBase(this.def, this.tier, this.branch).stats };
  }

  /**
   * Rebuild `stats` = base (tier/branch) x meta mods x node bonus x buffs. Runs every tick for every tower, so
   * it allocates nothing: the merged base is cached per def/tier/branch and `stats` is one object per tower,
   * refilled in place (replaced by a new object only when tier or branch changes, so no stale keys survive) and
   * only when a multiplier changed. `stats` belongs to recompute(): everything else only reads it.
   */
  recompute() {
    const g = this.game;
    const m = g.mods;
    const type = this.type;
    let dmgMul = modFor(m.towerDamage, type) * this.buffs.damage;
    let rangeMul = modFor(m.towerRange, type) * this.buffs.range;
    const rateMul = modFor(m.towerRate, type) * this.buffs.rate;
    if (this.onNode) {
      dmgMul *= NODE_BONUS.damage;
      rangeMul *= NODE_BONUS.range;
    }
    rangeMul *= g.rangeMul; // world effects (sandstorm, darkness, ...)
    let base = this._base;
    let s = this.stats;
    if (!base || this._baseTier !== this.tier || this._baseBranch !== this.branch) {
      base = this._base = mergedBase(this.def, this.tier, this.branch);
      this._baseTier = this.tier;
      this._baseBranch = this.branch;
      s = this.stats = {};
    }
    const src = base.stats;
    const crit = (src.crit || 0) + this.buffs.crit;
    // stats is a pure function of (base, multipliers, crit): nothing to do when none of them changed
    if (s.damageMul === dmgMul && s.rangeMul === rangeMul && s.rateMul === rateMul && s.crit === crit) return;
    const keys = base.keys;
    for (let i = 0; i < keys.length; i++) s[keys[i]] = src[keys[i]];
    if (s.damage != null) s.damage *= dmgMul;
    if (s.range != null) s.range *= rangeMul;
    if (s.rate != null) s.rate *= rateMul;
    if (s.dps != null) s.dps *= dmgMul;
    s.crit = crit;
    s.damageMul = dmgMul;
    s.rangeMul = rangeMul;
    s.rateMul = rateMul;
  }

  /** cost of next linear upgrade, or of a branch ('a'|'b'); null if not available */
  upgradeCost(branch = null) {
    const mul = modFor(this.game.mods.towerCost, this.type);
    if (this.tier < this.def.tiers.length) return Math.round(this.def.tiers[this.tier].cost * mul);
    if (!this.branch && this.def.branches) {
      if (!branch) return null;
      const b = this.def.branches[branch];
      return b ? Math.round(b.cost * mul) : null;
    }
    return null;
  }

  canUpgrade() {
    return this.tier < this.def.tiers.length || (!this.branch && !!this.def.branches);
  }

  /** true when the next upgrade is a branch choice */
  get needsBranch() {
    return this.tier >= this.def.tiers.length && !this.branch && !!this.def.branches;
  }

  sellValue() {
    return Math.floor(this.totalSpent * this.game.mods.sellRatio);
  }

  /** display name for the current level */
  get displayName() {
    if (this.branch) return this.def.branches[this.branch].name;
    return this.def.tiers[this.tier - 1].name || this.def.name;
  }
}

export function freshBuffs() {
  return { damage: 1, range: 1, rate: 1, crit: 0, sources: 0 };
}

/**
 * Reset a tower's buffs in place at the start of a tick (no allocation). Per-source keys written by support
 * towers (applyBestBuff: beaconDmg, timeRate, ...) go back to 0, which reads the same as "not set".
 */
export function resetBuffs(b) {
  for (const k in b) b[k] = 0;
  b.damage = 1;
  b.range = 1;
  b.rate = 1;
  return b;
}

/** merged tier (+ branch) stats per tower def, cached: { stats (frozen), keys } */
const BASE_CACHE = new WeakMap();
function mergedBase(def, tier, branch) {
  let per = BASE_CACHE.get(def);
  if (!per) BASE_CACHE.set(def, (per = { tiers: [], branches: Object.create(null) }));
  const row = branch ? (per.branches[branch] ??= []) : per.tiers;
  let base = row[tier];
  if (!base) {
    const stats = { ...def.tiers[tier - 1].stats };
    if (branch) Object.assign(stats, def.branches[branch].stats);
    base = row[tier] = { stats: Object.freeze(stats), keys: Object.keys(stats) };
  }
  return base;
}

export function modFor(map, type) {
  if (!map) return 1;
  return (map.all ?? 1) * (map[type] ?? 1);
}
