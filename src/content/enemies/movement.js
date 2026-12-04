import { EnemyAbilities } from '../../sim/registry.js';
import { bossMessage, canAct, pos3, spawnAround, tick, yOf } from './util.js';
import { summonColor } from './support.js';

/**
 * Movement enemy abilities: burrowing, dashing, blinking, frenzy and enrage.
 */

const DIG = 0.4;
const EMERGE = 0.4;

// ------------------------------------------------------------------ burrow
/**
 * Every `interval` s digs underground for `duration` s: untargetable and immune to everything,
 * moving at x`speedMul`. e.state.burrowDepth (0..1) drives the view (sinking / hidden).
 * Optional surfaceSummon: { enemy, count } spawned when it bursts back out (Dune Wyrm).
 */
EnemyAbilities.burrow = {
  init(e, ab, game) {
    ab.interval ??= 5;
    ab.duration ??= 2;
    ab.speedMul ??= 1.4;
    ab.t = ab.interval * (0.5 + game.rng.next() * 0.4);
    ab.phase = 0; // 0 surface, 1 digging, 2 underground, 3 emerging
    ab.pt = 0;
    e.state.burrowDepth = 0;
  },
  update(e, dt, game, ab) {
    switch (ab.phase) {
      case 0:
        if (!tick(ab, dt, e)) return;
        if (!canAct(e)) {
          ab.t = 0.3;
          return;
        }
        ab.phase = 1;
        ab.pt = 0;
        e.untargetable = true;
        e.state.burrowDepth = 0;
        game.fx('burrow', { x: e.x, z: e.z, up: false, size: e.size, boss: e.boss });
        return;
      case 1:
        ab.pt += dt;
        e.speedMul *= 0.6;
        e.state.burrowDepth = Math.min(1, ab.pt / DIG);
        if (ab.pt >= DIG) {
          ab.phase = 2;
          ab.pt = ab.duration;
          e.state.burrowDepth = 1;
        }
        return;
      case 2:
        e.speedMul *= ab.speedMul;
        ab.pt -= dt;
        if (ab.pt <= 0) {
          ab.phase = 3;
          ab.pt = 0;
          game.fx('burrow', { x: e.x, z: e.z, up: true, size: e.size, boss: e.boss });
          if (ab.surfaceSummon) {
            const s = ab.surfaceSummon;
            const kids = spawnAround(game, e, s.enemy, s.count ?? 3, { behind: 0.25, ahead: 0.1, spread: 0.4, bountyMul: s.bountyMul ?? 0.5 });
            if (kids.length) game.fx('summon', { x: e.x, z: e.z, color: summonColor(s.enemy), radius: 0.6 + e.size * 0.3, count: kids.length, enemy: e });
          }
        }
        return;
      case 3:
      default:
        ab.pt += dt;
        e.state.burrowDepth = Math.max(0, 1 - ab.pt / EMERGE);
        if (ab.pt >= EMERGE) {
          ab.phase = 0;
          ab.t = ab.interval;
          e.untargetable = false;
          e.state.burrowDepth = 0;
        }
    }
  },
};

// ------------------------------------------------------------------ dash
/**
 * Every `interval` s: paws the ground for `windup` s (slowed, telegraph), then charges at
 * x(1 + power) speed for `duration` s.  e.state.dash: 0 idle, 1 windup, 2 charging.
 */
EnemyAbilities.dash = {
  init(e, ab, game) {
    ab.interval ??= 4;
    ab.duration ??= 1;
    ab.power ??= 1.8;
    ab.windup ??= 0.5;
    ab.t = ab.interval * (0.4 + game.rng.next() * 0.6);
    ab.phase = 0;
    e.state.dash = 0;
  },
  update(e, dt, game, ab) {
    if (ab.phase === 0) {
      if (!tick(ab, dt, e)) return;
      if (!canAct(e)) {
        ab.t = 0.3;
        return;
      }
      ab.phase = 1;
      ab.pt = ab.windup;
      e.state.dash = 1;
      return;
    }
    if (e.stunned) {
      // a stun breaks the charge
      ab.phase = 0;
      ab.t = ab.interval * 0.5;
      e.state.dash = 0;
      return;
    }
    ab.pt -= dt;
    if (ab.phase === 1) {
      e.speedMul *= 0.2;
      if (ab.pt <= 0) {
        ab.phase = 2;
        ab.pt = ab.duration;
        e.state.dash = 2;
        game.fx('dash', { enemy: e, x: e.x, y: yOf(e), z: e.z, angle: e.angle, size: e.size, flying: e.flying, color: e.def.color });
      }
      return;
    }
    e.speedMul *= 1 + ab.power;
    if (ab.pt <= 0) {
      ab.phase = 0;
      ab.t = ab.interval;
      e.state.dash = 0;
    }
  },
};

// ------------------------------------------------------------------ blink
/** Every `interval` s charges briefly then teleports `distance` tiles forward along its path. */
EnemyAbilities.blink = {
  init(e, ab, game) {
    ab.interval ??= 4;
    ab.distance ??= 1.6;
    ab.charge ??= 0.4;
    ab.t = ab.interval * (0.5 + game.rng.next() * 0.5);
    ab.pt = 0;
    e.state.blink = 0;
  },
  update(e, dt, game, ab) {
    if (ab.pt > 0) {
      e.speedMul *= 0.3;
      ab.pt -= dt;
      e.state.blink = 1 - Math.max(0, ab.pt) / ab.charge;
      if (ab.pt > 0) return;
      e.state.blink = 0;
      if (!canAct(e)) {
        ab.t = 0.5;
        return;
      }
      const from = pos3(e);
      e.dist = Math.min(e.path.length - 0.6, Math.max(e.dist, e.dist + ab.distance));
      e.updatePosition();
      e.state.blinkT = game.time;
      game.fx('blink', { enemy: e, from, to: pos3(e), color: e.boss ? '#e040fb' : '#b388ff', size: e.size });
      return;
    }
    if (!tick(ab, dt, e)) return;
    if (!canAct(e) || e.dist >= e.path.length - 1) {
      ab.t = 0.4;
      return;
    }
    ab.t = ab.interval;
    ab.pt = ab.charge;
    e.state.blink = 0.001;
  },
};

// ------------------------------------------------------------------ frenzy
/** Clockwork Golem: speed x(1 + (1 - hpFrac) * power) — the weaker, the faster. */
EnemyAbilities.frenzy = {
  init(e, ab) {
    ab.power ??= 1.5;
  },
  update(e, dt, game, ab) {
    const lost = Math.max(0, 1 - e.hp / e.maxHp);
    e.state.frenzy = lost;
    e.speedMul *= 1 + lost * ab.power;
  },
};

// ------------------------------------------------------------------ enrage
/**
 * Below `threshold` hp: permanently x`speed` faster, abilities recharge x`rate` faster, model tinted.
 * Bosses announce it with a boss message.
 */
EnemyAbilities.enrage = {
  init(e, ab) {
    ab.threshold ??= 0.4;
    ab.speed ??= 1.5;
    ab.rate ??= 1.4;
    ab.on = false;
  },
  update(e, dt, game, ab) {
    if (!ab.on && e.hp / e.maxHp <= ab.threshold) {
      ab.on = true;
      e.state.enraged = 1;
      e.state.abilityRate = (e.state.abilityRate || 1) * ab.rate;
      game.fx('enrage', { enemy: e, x: e.x, y: yOf(e), z: e.z, size: e.size, color: '#ff1744' });
      if (e.boss) bossMessage(game, e, ab.message || `${e.def.name} is enraged!`, '#ff5252');
    }
    if (ab.on) e.speedMul *= ab.speed;
  },
};
