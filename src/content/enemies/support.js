import { EnemyAbilities, StatusTypes } from '../../sim/registry.js';
import { ENEMIES } from '../../data/enemies.js';
import { canAct, cleanseDebuffs, spawnAround, tick, yOf } from './util.js';

/**
 * Support enemy abilities: healing, war cries, summoning, cloaking and cleansing.
 */

// ------------------------------------------------------------------ healAura
/** Mender: every `interval` s heals allies within `radius` by `amount` x their maxHp (bosses 25%). */
EnemyAbilities.healAura = {
  init(e, ab, game) {
    ab.radius ??= 2.2;
    ab.amount ??= 0.12;
    ab.interval ??= 3;
    ab.t = ab.interval * (0.5 + game.rng.next() * 0.5);
  },
  update(e, dt, game, ab) {
    if (!tick(ab, dt, e)) return;
    if (!canAct(e)) {
      ab.t = 0.3;
      return;
    }
    ab.t = ab.interval;
    const list = game.enemiesInRadius(e.x, e.z, ab.radius, { includeHidden: true });
    let healed = 0;
    for (const o of list) {
      if (o.hp >= o.maxHp) continue;
      const amt = o.maxHp * ab.amount * (o.boss ? 0.25 : 1);
      healed += game.healEnemy(o, Math.min(amt, 600));
    }
    e.state.healT = game.time;
    if (healed > 0) game.fx('heal', { x: e.x, z: e.z, radius: ab.radius, color: '#7dff8a', amount: healed });
  },
};

// ------------------------------------------------------------------ warcry
/** Roars (telegraphed) every `interval` s, hasting allies within `radius` by `power` for `duration` s. */
EnemyAbilities.warcry = {
  init(e, ab) {
    ab.interval ??= 10;
    ab.radius ??= 3;
    ab.power ??= 0.4;
    ab.duration ??= 3;
    ab.windup ??= 0.7;
    ab.t = ab.interval * 0.6;
    ab.pt = 0;
    e.state.roar = 0;
  },
  update(e, dt, game, ab) {
    if (ab.pt > 0) {
      e.speedMul *= 0.35;
      ab.pt -= dt;
      e.state.roar = 1 - ab.pt / ab.windup;
      if (ab.pt <= 0) {
        e.state.roar = 0;
        e.state.roarT = game.time;
        for (const o of game.enemiesInRadius(e.x, e.z, ab.radius, { includeHidden: true })) {
          game.applyStatus(o, 'haste', { power: ab.power, duration: ab.duration });
        }
        game.fx('warcry', { x: e.x, z: e.z, radius: ab.radius, color: '#ff7043', boss: e.boss, enemy: e });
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
    e.state.roar = 0.001;
  },
};

// ------------------------------------------------------------------ summon
/**
 * Spawns `count` x `enemy` behind itself every `interval` s (at most `max` alive at once).
 * Summons belong to the summoner's wave and give `bountyMul` (default 50%) of their bounty.
 */
EnemyAbilities.summon = {
  init(e, ab) {
    ab.count ??= 3;
    ab.interval ??= 5;
    ab.max ??= e.boss ? 16 : 10;
    ab.bountyMul ??= 0.5;
    ab.t = ab.first ?? ab.interval * 0.7;
    ab.kids = [];
  },
  update(e, dt, game, ab) {
    if (!tick(ab, dt, e)) return;
    if (!canAct(e)) {
      ab.t = 0.4;
      return;
    }
    ab.t = ab.interval;
    let j = 0;
    for (let i = 0; i < ab.kids.length; i++) if (ab.kids[i].alive) ab.kids[j++] = ab.kids[i];
    ab.kids.length = j;
    const n = Math.min(ab.count, ab.max - j);
    if (n <= 0) return;
    const kids = spawnAround(game, e, ab.enemy, n, { behind: 0.3 * Math.max(1, e.size * 0.6), bountyMul: ab.bountyMul, spread: 0.35 });
    for (const k of kids) ab.kids.push(k);
    if (kids.length) {
      e.state.summonT = game.time;
      game.fx('summon', { x: e.x, z: e.z, color: summonColor(ab.enemy), radius: 0.5 + e.size * 0.25, count: kids.length, enemy: e });
    }
  },
};

export function summonColor(id) {
  return ENEMIES[id]?.color || '#b388ff';
}

// ------------------------------------------------------------------ cloakAura (+ 'cloak' status)
/**
 * Status 'cloak' { duration }: the enemy counts as stealthed (invisible to towers unless revealed)
 * while it lasts. Applied continuously by Lantern Bearers.
 */
StatusTypes.cloak = {
  stack(e, st, p) {
    st.time = Math.max(st.time || 0, p.duration ?? 0.5);
  },
  update(e) {
    e.stealth = true;
  },
  end(e) {
    e.stealth = !!e.def.stealth;
  },
};

/** Lantern Bearer: allies within `radius` (not bosses, not other bearers) are cloaked. */
EnemyAbilities.cloakAura = {
  init(e, ab, game) {
    ab.radius ??= 1.8;
    ab.every ??= 0.25;
    ab.t = game.rng.next() * ab.every;
  },
  update(e, dt, game, ab) {
    ab.t -= dt;
    if (ab.t > 0) return;
    ab.t = ab.every;
    if (e.stunned || e.untargetable) return;
    let n = 0;
    for (const o of game.enemiesInRadius(e.x, e.z, ab.radius, { includeHidden: true })) {
      if (o === e || o.boss || o.def.stealth || o.abilities.some(isCloaker)) continue;
      game.applyStatus(o, 'cloak', { duration: ab.every + 0.2 });
      n++;
    }
    e.state.cloaking = n;
  },
};
const isCloaker = (a) => a.id === 'cloakAura';

// ------------------------------------------------------------------ cleanse
/** Censer Monk: every `interval` s removes all debuffs from allies within `radius` (incl. itself). */
EnemyAbilities.cleanse = {
  init(e, ab, game) {
    ab.radius ??= 2.1;
    ab.interval ??= 4;
    ab.t = ab.interval * (0.5 + game.rng.next() * 0.5);
  },
  update(e, dt, game, ab) {
    if (!tick(ab, dt, e)) return;
    if (e.untargetable) {
      ab.t = 0.3;
      return;
    }
    // the censer keeps swinging even while stunned: cleansing frees the monk too
    ab.t = ab.interval;
    let n = 0;
    for (const o of game.enemiesInRadius(e.x, e.z, ab.radius, { includeHidden: true })) n += cleanseDebuffs(o, game);
    e.state.cleanseT = game.time;
    game.fx('cleanse', { x: e.x, y: yOf(e), z: e.z, radius: ab.radius, count: n, color: '#fff3c4' });
  },
};
