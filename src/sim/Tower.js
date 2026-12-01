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

  /** merged raw stats for the current tier/branch (before mods/buffs) */
  baseStats() {
    const tierDef = this.def.tiers[this.tier - 1];
    const s = { ...tierDef.stats };
    if (this.branch) Object.assign(s, this.def.branches[this.branch].stats);
    return s;
  }

  recompute() {
    const g = this.game;
    const s = this.baseStats();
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
    if (s.damage != null) s.damage *= dmgMul;
    if (s.range != null) s.range *= rangeMul;
    if (s.rate != null) s.rate *= rateMul;
    if (s.dps != null) s.dps *= dmgMul;
    s.crit = (s.crit || 0) + this.buffs.crit;
    s.damageMul = dmgMul;
    s.rangeMul = rangeMul;
    s.rateMul = rateMul;
    this.stats = s;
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

export function modFor(map, type) {
  if (!map) return 1;
  return (map.all ?? 1) * (map[type] ?? 1);
}
