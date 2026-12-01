import { StatusTypes } from './registry.js';

/**
 * Core status effects. Each status lives in enemy.statuses[id] = st, where st.time is the remaining
 * duration (seconds). Modifiers (enemy.speedMul, enemy.dmgTakenMul, enemy.armorMod, enemy.stunned)
 * are reset by the Game every tick before statuses update, so update() simply multiplies/adds.
 *
 * Application params (from tower stats / hits):
 *   slow       { power: 0..1, duration }
 *   stun       { duration }
 *   freeze     { duration }                 stun + physical damage taken x1.25 ("brittle")
 *   burn       { dps, duration }            fire damage over time (strongest dps wins, refresh)
 *   poison     { dps, duration, maxStacks } stacking poison damage (dps per stack)
 *   shred      { amount, duration }         reduces armor by amount (strongest wins)
 *   vulnerable { amount, duration }         +amount damage taken from all sources (strongest wins)
 *   reveal     { duration }                 makes stealth enemies targetable
 *   haste      { power, duration }          enemy buff: +power speed
 *   regen      { hps, duration }            enemy buff: heals hps per second
 *
 * Crowd control is reduced by enemy.def.ccResist (0..1; bosses ~0.5) and blocked entirely by
 * enemy.def.immune: ['slow', 'stun', ...]. Stuns on enemies with ccResist >= 0.5 grant a short
 * stun immunity window afterwards to prevent stun-locking bosses.
 */

const ccScale = (e) => 1 - (e.def.ccResist || 0);

StatusTypes.slow = {
  stack(e, st, p) {
    const power = Math.min(0.85, (p.power ?? 0.3) * ccScale(e));
    if (power >= (st.power || 0) - 1e-6) {
      st.power = power;
      st.time = Math.max(st.time || 0, p.duration ?? 1.5);
    } else {
      st.time = Math.max(st.time || 0, Math.min(p.duration ?? 1.5, st.time || 0));
    }
  },
  update(e, st) {
    e.speedMul *= 1 - st.power;
  },
};

function stunStack(e, st, p, source, game) {
  if (e.stunImmuneUntil && game.time < e.stunImmuneUntil) {
    st.time = Math.max(st.time || 0, 0);
    return;
  }
  const d = (p.duration ?? 0.8) * ccScale(e);
  st.time = Math.max(st.time || 0, d);
  if ((e.def.ccResist || 0) >= 0.5) e.stunImmuneUntil = game.time + st.time + 2.5;
}

StatusTypes.stun = {
  stack: stunStack,
  update(e) {
    e.stunned = true;
  },
};

StatusTypes.freeze = {
  stack: stunStack,
  update(e) {
    e.stunned = true;
    e.brittle = true;
  },
};

StatusTypes.burn = {
  stack(e, st, p, source) {
    const dps = p.dps ?? 5;
    if (dps >= (st.dps || 0)) {
      st.dps = dps;
      st.source = source;
    }
    st.time = Math.max(st.time || 0, p.duration ?? 3);
    st.tick = st.tick ?? 0;
  },
  update(e, st, dt, game) {
    st.tick += dt;
    while (st.tick >= 0.25) {
      st.tick -= 0.25;
      game.damageEnemy(e, st.dps * 0.25, 'fire', st.source, { dot: true });
      if (!e.alive) return;
    }
  },
};

StatusTypes.poison = {
  stack(e, st, p, source) {
    const max = p.maxStacks ?? 5;
    st.maxStacks = Math.max(st.maxStacks || 0, max);
    st.stacks = Math.min(st.maxStacks, (st.stacks || 0) + (p.stacks ?? 1));
    st.dps = Math.max(st.dps || 0, p.dps ?? 3);
    st.time = Math.max(st.time || 0, p.duration ?? 4);
    st.source = source;
    st.tick = st.tick ?? 0;
  },
  update(e, st, dt, game) {
    st.tick += dt;
    while (st.tick >= 0.5) {
      st.tick -= 0.5;
      game.damageEnemy(e, st.dps * st.stacks * 0.5, 'poison', st.source, { dot: true });
      if (!e.alive) return;
    }
  },
};

StatusTypes.shred = {
  stack(e, st, p) {
    st.amount = Math.max(st.amount || 0, p.amount ?? 0.15);
    st.time = Math.max(st.time || 0, p.duration ?? 4);
  },
  update(e, st) {
    e.armorMod -= st.amount;
  },
};

StatusTypes.vulnerable = {
  stack(e, st, p) {
    st.amount = Math.max(st.amount || 0, p.amount ?? 0.15);
    st.time = Math.max(st.time || 0, p.duration ?? 4);
  },
  update(e, st) {
    e.dmgTakenMul *= 1 + st.amount;
  },
};

StatusTypes.reveal = {
  stack(e, st, p) {
    st.time = Math.max(st.time || 0, p.duration ?? 2);
  },
  update(e, st, dt, game) {
    e.revealedUntil = Math.max(e.revealedUntil, game.time + 0.05);
  },
};

StatusTypes.haste = {
  stack(e, st, p) {
    st.power = Math.max(st.power || 0, p.power ?? 0.3);
    st.time = Math.max(st.time || 0, p.duration ?? 3);
  },
  update(e, st) {
    e.speedMul *= 1 + st.power;
  },
};

StatusTypes.regen = {
  stack(e, st, p) {
    st.hps = Math.max(st.hps || 0, p.hps ?? 5);
    st.time = Math.max(st.time || 0, p.duration ?? 3);
  },
  update(e, st, dt, game) {
    game.healEnemy(e, st.hps * dt);
  },
};

/** statuses considered "debuffs" (UI / cleanse abilities) */
export const DEBUFFS = ['slow', 'stun', 'freeze', 'burn', 'poison', 'shred', 'vulnerable'];
