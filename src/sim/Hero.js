import { uid, turnToward } from '../core/util.js';
import { FLY_HEIGHT } from './constants.js';

/**
 * The player's hero: a mobile unit that auto-attacks, gains XP and levels up during a level,
 * and has an active ability. Defined in src/content/heroes.js (HeroDefs registry):
 * {
 *   id, name, title, desc, color, icon, model,
 *   speed,                       // tiles / second
 *   damage, range, rate,         // level-1 attack stats
 *   damageType, air, ground,     // what it can hit
 *   splash?, statuses?,          // extra hit fields
 *   attack: 'projectile' | 'instant' | function(hero, target, game),
 *   projectile?: { type, speed, visual },
 *   growth: { damage: 0.12, range: 0.02, rate: 0.03 }, // per level (multiplicative-additive)
 *   maxLevel: 10,
 *   ability: { name, desc, icon, cooldown, targeting: 'point'|'self', radius, cast(game, hero, x, z) },
 *   passive?: { name, desc, init?(game, hero), update?(game, hero, dt) },
 *   unlock?: { stars: number } | { level: 'w2l3' }
 * }
 */
export class Hero {
  constructor(game, def, x, z) {
    this.id = uid();
    this.kind = 'hero';
    this.def = def;
    this.type = def.id;
    this.game = game;
    this.x = x;
    this.z = z;
    this.y = def.flying ? FLY_HEIGHT * 0.6 : 0;
    this.moveX = x;
    this.moveZ = z;
    this.moving = false;
    this.facing = 0;
    this.aim = 0;
    this.level = 1;
    this.xp = 0;
    this.cooldown = 0;
    this.abilityCooldown = (def.ability?.cooldown ?? 20) * 0.3;
    this.target = null;
    this.kills = 0;
    this.damageDealt = 0;
    this.stunnedUntil = 0;
    this.state = {};
    this.stats = {};
    this.alive = true;
    // meta upgrade (Seasoned Veteran): start a few levels up
    const startBonus = Math.floor(game.mods.heroStartLevel || 0);
    if (startBonus > 0) this.level = Math.max(1, Math.min(this.maxLevel, 1 + startBonus));
    this.recompute();
    def.passive?.init?.(game, this);
  }

  get maxLevel() {
    return this.def.maxLevel ?? 10;
  }

  get xpToNext() {
    return Math.round(30 * Math.pow(this.level, 1.45));
  }

  get stunned() {
    return this.game.time < this.stunnedUntil;
  }

  recompute() {
    const d = this.def;
    const gr = d.growth || {};
    const l = this.level - 1;
    const g = this.game;
    this.stats = {
      damage: d.damage * (1 + (gr.damage ?? 0.12) * l) * (g.mods.heroDamage ?? 1),
      range: d.range * (1 + (gr.range ?? 0.02) * l) * g.rangeMul,
      rate: d.rate * (1 + (gr.rate ?? 0.03) * l),
      speed: d.speed * (1 + (gr.speed ?? 0) * l),
      splash: d.splash ? d.splash * (1 + (gr.splash ?? 0) * l) : 0,
      abilityPower: 1 + (gr.ability ?? 0.1) * l,
    };
  }

  /** walk to (x, z); a destination off the island (void) is moved to the nearest ground */
  moveTo(x, z) {
    const to = this.game.grid.nearestGround(x, z, 0.3);
    this.moveX = to.x;
    this.moveZ = to.z;
    this.moving = true;
  }

  gainXp(amount) {
    if (this.level >= this.maxLevel) return;
    this.xp += amount * (this.game.mods.heroXp ?? 1);
    while (this.level < this.maxLevel && this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level++;
      this.recompute();
      this.game.emit('heroLevelUp', { hero: this, level: this.level });
    }
    if (this.level >= this.maxLevel) this.xp = 0;
  }

  get abilityReady() {
    return this.abilityCooldown <= 0 && !this.stunned;
  }

  castAbility(x, z) {
    const ab = this.def.ability;
    if (!ab || !this.abilityReady) return false;
    if (ab.targeting === 'self' || x == null) {
      x = this.x;
      z = this.z;
    }
    const ok = ab.cast(this.game, this, x, z);
    if (ok === false) return false;
    this.abilityCooldown = ab.cooldown * (this.game.mods.spellCooldown ?? 1);
    this.game.emit('heroAbility', { hero: this, x, z });
    return true;
  }

  update(dt) {
    const g = this.game;
    this.recompute();
    this.abilityCooldown = Math.max(0, this.abilityCooldown - dt);
    this.def.passive?.update?.(g, this, dt);
    if (this.stunned) return;

    if (this.moving) {
      const dx = this.moveX - this.x;
      const dz = this.moveZ - this.z;
      const d = Math.hypot(dx, dz);
      const step = this.stats.speed * dt;
      if (d <= step) {
        this.x = this.moveX;
        this.z = this.moveZ;
        this.moving = false;
      } else {
        this.x += (dx / d) * step;
        this.z += (dz / d) * step;
        this.facing = Math.atan2(dz, dx);
      }
      if (!this.def.attackWhileMoving) return;
    }

    this.cooldown -= dt;
    const s = this.stats;
    const t = this.target;
    const valid =
      t && t.isTargetable(g.time) && (t.flying ? this.def.air !== false : this.def.ground !== false) && (t.x - this.x) ** 2 + (t.z - this.z) ** 2 <= s.range * s.range;
    if (!valid) {
      this.target = g.findTarget(this.x, this.z, s.range, {
        air: this.def.air !== false,
        ground: this.def.ground !== false,
        mode: 'first',
      });
    }
    if (!this.target) return;
    const want = Math.atan2(this.target.z - this.z, this.target.x - this.x);
    this.aim = turnToward(this.aim, want, 14 * dt);
    this.facing = this.aim;
    if (this.cooldown > 0) return;
    this.cooldown = 1 / s.rate;
    this.attack(this.target);
  }

  makeHit() {
    const d = this.def;
    return {
      damage: this.stats.damage,
      type: d.damageType || 'physical',
      splash: this.stats.splash || 0,
      splashFalloff: 0.6,
      statuses: d.statuses || null,
      crit: d.crit || 0,
      critMul: d.critMul || 2,
      air: d.air !== false,
      ground: d.ground !== false,
      source: this,
    };
  }

  attack(target) {
    const g = this.game;
    const d = this.def;
    if (typeof d.attack === 'function') {
      d.attack(this, target, g);
    } else if (d.attack === 'instant' || d.attack === 'melee') {
      g.dealHit(this.makeHit(), target.x, target.z, target);
      g.fx('heroStrike', { hero: this, x: target.x, y: target.y, z: target.z, color: d.color });
    } else {
      const pr = d.projectile || {};
      g.spawnProjectile({
        type: pr.type || 'bullet',
        x: this.x,
        y: this.y + (d.muzzleHeight ?? 0.8),
        z: this.z,
        target,
        speed: pr.speed || 12,
        hit: this.makeHit(),
        visual: pr.visual || { model: 'orb', color: d.color || '#fff', size: 0.8 },
        source: this,
      });
    }
    g.emit('heroAttack', { hero: this, target });
  }
}
