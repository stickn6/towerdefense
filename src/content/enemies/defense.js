import { EnemyAbilities } from '../../sim/registry.js';
import { DAMAGE_TYPES } from '../../sim/constants.js';
import { canAct, cleanseDebuffs, enemyText, ensureInit, pos3, tick, yOf } from './util.js';

/**
 * Defensive enemy abilities: shields, regeneration, phasing, adaptation, reflection,
 * shell withdrawal and reviving.
 */

// ------------------------------------------------------------------ shieldRegen
/** Bulwark: the shield recharges `rate` x maxShield per second after `delay` seconds without being hit. */
EnemyAbilities.shieldRegen = {
  init(e, ab) {
    ab.delay ??= 4;
    ab.rate ??= 0.1;
    ab.last = -99;
    ab.broken = false;
  },
  onDamage(e, dmg, type, source, game, ab) {
    ensureInit(e, ab, game);
    ab.last = game.time;
    return dmg;
  },
  update(e, dt, game, ab) {
    if (e.maxShield <= 0) return;
    if (e.shield <= 0) ab.broken = true;
    const charging = game.time - ab.last >= ab.delay && e.shield < e.maxShield && !e.untargetable;
    e.state.shieldCharging = charging ? 1 : 0;
    if (!charging) return;
    e.shield = Math.min(e.maxShield, e.shield + e.maxShield * ab.rate * dt);
    if (ab.broken && e.shield >= e.maxShield * 0.3) {
      ab.broken = false;
      game.fx('shieldUp', { enemy: e, x: e.x, y: yOf(e), z: e.z, color: '#7fdcff', size: e.size });
    }
  },
};

// ------------------------------------------------------------------ regen
/**
 * Regenerates `rate` x maxHp per second once `delay` seconds passed since the last hit.
 * Burning suppresses regeneration entirely ("fire stops it").
 */
EnemyAbilities.regen = {
  init(e, ab) {
    ab.rate ??= 0.03;
    ab.delay ??= 1.5;
    ab.last = -99;
    ab.wasBurning = false;
  },
  onDamage(e, dmg, type, source, game, ab) {
    ensureInit(e, ab, game);
    ab.last = game.time;
    return dmg;
  },
  update(e, dt, game, ab) {
    const burning = !!e.statuses.burn;
    if (burning) {
      e.state.regenerating = 0;
      e.state.regenBlocked = 1;
      if (!ab.wasBurning) enemyText(game, e, 'regen', 'Regen blocked!', '#ff9e57', 4, 12);
      ab.wasBurning = true;
      return;
    }
    ab.wasBurning = false;
    e.state.regenBlocked = 0;
    if (e.hp >= e.maxHp || game.time - ab.last < ab.delay || e.untargetable) {
      e.state.regenerating = 0;
      return;
    }
    game.healEnemy(e, e.maxHp * ab.rate * dt);
    e.state.regenerating = 1;
  },
};

// ------------------------------------------------------------------ phase
/** Wraith: every `interval` s phases out for `duration` s, ignoring physical damage. */
EnemyAbilities.phase = {
  init(e, ab, game) {
    ab.interval ??= 5;
    ab.duration ??= 1.8;
    ab.t = ab.interval * (0.4 + game.rng.next() * 0.6);
    ab.on = false;
    e.state.phased = 0;
  },
  update(e, dt, game, ab) {
    if (!ab.on) {
      if (!tick(ab, dt, e)) return;
      if (!canAct(e)) {
        ab.t = 0.3;
        return;
      }
      ab.on = true;
      ab.pt = ab.duration;
      e.state.phased = 1;
      game.fx('phase', { enemy: e, x: e.x, y: yOf(e), z: e.z, on: true, color: e.def.color });
      return;
    }
    e.speedMul *= 1.2;
    ab.pt -= dt;
    if (ab.pt <= 0) {
      ab.on = false;
      ab.t = ab.interval;
      e.state.phased = 0;
      game.fx('phase', { enemy: e, x: e.x, y: yOf(e), z: e.z, on: false, color: e.def.color });
    }
  },
  onDamage(e, dmg, type, source, game, ab, flags) {
    ensureInit(e, ab, game);
    if (ab.on && type === 'physical') {
      if (!flags?.dot) enemyText(game, e, 'phase', 'Immune', '#d1c4e9', 1.2, 12);
      return 0;
    }
    return dmg;
  },
};

// ------------------------------------------------------------------ adapt
const ADAPT_TYPES = DAMAGE_TYPES.filter((t) => t !== 'true');
/**
 * Gains resistance to the damage type it last took (up to +amount, armor for physical) while
 * resistances to every other type decay back to their base values.
 */
EnemyAbilities.adapt = {
  init(e, ab) {
    ab.amount ??= 0.5;
    ab.rate ??= 0.9; // resistance gained per second towards the target
    ab.decay ??= 0.3; // resistance lost per second on other types
    ab.base = { ...e.resist };
    ab.baseArmor = e.armor;
    ab.cur = null;
    ab.lastFx = -9;
    e.state.adaptType = null;
    e.state.adaptLevel = 0;
  },
  onDamage(e, dmg, type, source, game, ab) {
    ensureInit(e, ab, game);
    if (type === 'true' || !ADAPT_TYPES.includes(type)) return dmg;
    if (type !== ab.cur) {
      ab.cur = type;
      e.state.adaptType = type;
      if (game.time - ab.lastFx > 0.6) {
        ab.lastFx = game.time;
        game.fx('adapt', { enemy: e, x: e.x, y: yOf(e), z: e.z, type, size: e.size });
      }
    }
    return dmg;
  },
  update(e, dt, game, ab) {
    let level = 0;
    for (const type of ADAPT_TYPES) {
      const isCur = type === ab.cur;
      if (type === 'physical') {
        const target = isCur ? Math.min(0.85, ab.baseArmor + ab.amount * 0.75) : ab.baseArmor;
        e.armor = approach(e.armor, target, (isCur ? ab.rate * 0.75 : ab.decay) * dt);
        if (isCur) level = (e.armor - ab.baseArmor) / Math.max(0.01, ab.amount * 0.75);
      } else {
        const base = ab.base[type] ?? 0;
        const target = isCur ? Math.min(0.9, base + ab.amount) : base;
        const cur = e.resist[type] ?? base;
        const next = approach(cur, target, (isCur ? ab.rate : ab.decay) * dt);
        if (next !== cur) e.resist[type] = next;
        if (isCur) level = (next - base) / Math.max(0.01, ab.amount);
      }
    }
    e.state.adaptLevel = level;
  },
};

function approach(v, target, step) {
  if (v < target) return Math.min(target, v + step);
  if (v > target) return Math.max(target, v - step);
  return v;
}

// ------------------------------------------------------------------ crystalShield
/** Boss: every `interval` s raises a crystal shield worth `amount` x maxHp (telegraphed by a short channel). */
EnemyAbilities.crystalShield = {
  init(e, ab) {
    ab.interval ??= 12;
    ab.amount ??= 0.15;
    ab.windup ??= 1.0;
    ab.t = ab.interval * 0.5;
    ab.pt = 0;
  },
  update(e, dt, game, ab) {
    if (ab.pt > 0) {
      e.speedMul *= 0.4;
      ab.pt -= dt;
      if (ab.pt <= 0) {
        e.state.channel = 0;
        const amt = Math.round(e.maxHp * ab.amount);
        e.shield = Math.max(e.shield, amt);
        e.maxShield = Math.max(e.maxShield, e.shield);
        game.fx('shieldUp', { enemy: e, x: e.x, y: yOf(e), z: e.z, color: '#f3c6ff', size: e.size, big: true });
        enemyText(game, e, 'cshield', 'Crystal Shield!', '#f3c6ff', 1, 16);
      }
      return;
    }
    if (!tick(ab, dt, e)) return;
    if (!canAct(e)) {
      ab.t = 0.4;
      return;
    }
    ab.t = ab.interval;
    ab.pt = ab.windup;
    e.state.channel = 1;
    game.fx('telegraph', { x: e.x, z: e.z, radius: e.size * 0.7, color: '#f3c6ff', duration: ab.windup, follow: e });
  },
};

// ------------------------------------------------------------------ reflect
/**
 * Mirror Knight: the first direct tower hit every `cooldown` s is fully reflected — the
 * attacking tower is stunned for `stun` s. Damage over time is never reflected.
 */
EnemyAbilities.reflect = {
  init(e, ab) {
    ab.cooldown ??= 4;
    ab.stun ??= 1.5;
    ab.readyAt = 0;
    e.state.reflectReady = 1;
  },
  update(e, dt, game, ab) {
    e.state.reflectReady = game.time >= ab.readyAt ? 1 : 0;
  },
  onDamage(e, dmg, type, source, game, ab, flags) {
    ensureInit(e, ab, game);
    if (flags?.dot || !source || source.kind !== 'tower' || game.time < ab.readyAt || e.stunned) return dmg;
    ab.readyAt = game.time + ab.cooldown;
    e.state.reflectReady = 0;
    e.state.reflectT = game.time;
    game.disableTower(source, ab.stun);
    game.fx('reflect', { enemy: e, from: pos3(e), to: { x: source.x, y: 0.8, z: source.z }, color: '#e3f2fd', tower: source });
    enemyText(game, e, 'reflect', 'Reflected!', '#e3f2fd', 0.8, 13);
    return 0;
  },
};

// ------------------------------------------------------------------ shell
/**
 * Shellback: taking more than `threshold` x maxHp within about a second makes it withdraw into its
 * shell for `duration` s: it stops and takes `reduction` less damage.
 */
EnemyAbilities.shell = {
  init(e, ab) {
    ab.threshold ??= 0.12;
    ab.duration ??= 2.5;
    ab.reduction ??= 0.8;
    ab.cooldown ??= 1.5;
    ab.acc = 0;
    ab.pt = 0;
    ab.readyAt = 0;
    e.state.shell = 0;
  },
  onDamage(e, dmg, type, source, game, ab) {
    ensureInit(e, ab, game);
    if (ab.pt > 0) return dmg * (1 - ab.reduction);
    ab.acc += dmg;
    if (ab.acc >= e.maxHp * ab.threshold && game.time >= ab.readyAt && e.hp > dmg) {
      ab.pt = ab.duration;
      ab.acc = 0;
      e.state.shell = 1;
      game.fx('shell', { enemy: e, x: e.x, y: yOf(e), z: e.z, size: e.size });
      enemyText(game, e, 'shell', 'Hides!', '#ffe0b2', 1, 12);
    }
    return dmg;
  },
  update(e, dt, game, ab) {
    ab.acc = Math.max(0, ab.acc - e.maxHp * ab.threshold * dt);
    if (ab.pt > 0) {
      e.speedMul *= 0;
      ab.pt -= dt;
      if (ab.pt <= 0) {
        e.state.shell = 0;
        ab.readyAt = game.time + ab.cooldown;
      }
    }
  },
};

// ------------------------------------------------------------------ revive
/**
 * Grave Ghoul: the first lethal blow is ignored — it collapses (untargetable) for `delay` s,
 * shrugs off all ailments and rises again with `hp` x maxHp.
 */
EnemyAbilities.revive = {
  init(e, ab) {
    ab.delay ??= 1.6;
    ab.hp ??= 0.5;
    ab.used = false;
    ab.pt = 0;
    e.state.reviving = 0;
  },
  onDamage(e, dmg, type, source, game, ab) {
    ensureInit(e, ab, game);
    if (ab.used || dmg < e.hp) return dmg;
    ab.used = true;
    ab.pt = ab.delay;
    e.hp = 1;
    e.untargetable = true;
    e.state.burrowDepth = 0; // stays visible above ground while "dead"
    e.state.reviving = 1;
    cleanseDebuffs(e, game);
    game.fx('revive', { enemy: e, x: e.x, y: yOf(e), z: e.z, stage: 'fall', color: '#b9f6ca' });
    return 0;
  },
  update(e, dt, game, ab) {
    if (ab.pt <= 0) return;
    e.speedMul *= 0;
    ab.pt -= dt;
    e.state.reviving = Math.max(0.001, ab.pt / ab.delay);
    if (ab.pt <= 0) {
      e.untargetable = false;
      e.state.reviving = 0;
      e.hp = Math.max(1, e.maxHp * ab.hp);
      game.fx('revive', { enemy: e, x: e.x, y: yOf(e), z: e.z, stage: 'rise', color: '#b9f6ca' });
      enemyText(game, e, 'revive', 'Risen!', '#b9f6ca', 1, 14);
    }
  },
};
