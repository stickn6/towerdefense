import { EnemyAbilities } from '../../sim/registry.js';
import { FLY_HEIGHT } from '../../sim/constants.js';
import { bossMessage, canAct, enemyText, ensureInit, hpMulOf, spawnAround, spawnChild, tick, towersInRadius, yOf } from './util.js';
import { summonColor } from './support.js';

/**
 * Tower-attacking and boss abilities. Everything that hurts the player's towers is TELEGRAPHED:
 * a warning fx (with `delay` = seconds until impact) is emitted first, the effect lands afterwards.
 */

/** pick the tower whose surroundings hold the most towers (ties -> closest to x,z) */
function bestCluster(game, x, z, reach, radius) {
  let best = null;
  let bestScore = -1;
  const reach2 = reach * reach;
  const r2 = radius * radius;
  for (const t of game.towers) {
    const d2 = (t.x - x) ** 2 + (t.z - z) ** 2;
    if (d2 > reach2) continue;
    let n = 0;
    for (const o of game.towers) if ((o.x - t.x) ** 2 + (o.z - t.z) ** 2 <= r2) n += o.disabled ? 0.3 : 1 + o.level * 0.15;
    const score = n - d2 * 0.01;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

const towerPos = (t) => ({ x: t.x, z: t.z, id: t.id });

// ------------------------------------------------------------------ freezeTowers
/**
 * Rime Colossus: every `interval` s picks the densest tower cluster within `reach`, marks it with a
 * frost circle for `windup` s (the boss halts and inhales), then freezes every tower within
 * `radius` for `duration` s.
 * fx 'freezeTowers' { x, z, radius, warn: true, delay, from } then { x, z, radius, duration, towers, from }.
 */
EnemyAbilities.freezeTowers = {
  init(e, ab) {
    ab.interval ??= 9;
    ab.radius ??= 1.6;
    ab.duration ??= 3.5;
    ab.windup ??= 1.6;
    ab.reach ??= 4.5;
    ab.t = ab.interval * 0.5;
    ab.pt = 0;
    e.state.breath = 0;
  },
  update(e, dt, game, ab) {
    if (ab.pt > 0) {
      e.speedMul *= 0.15;
      ab.pt -= dt;
      e.state.breath = 1 - Math.max(0, ab.pt) / ab.windup;
      if (ab.pt > 0) return;
      e.state.breath = 0;
      e.state.breathT = game.time;
      const towers = towersInRadius(game, ab.tx, ab.tz, ab.radius);
      for (const t of towers) game.disableTower(t, ab.duration);
      game.fx('freezeTowers', {
        x: ab.tx,
        z: ab.tz,
        radius: ab.radius,
        duration: ab.duration,
        towers: towers.map(towerPos),
        from: { x: e.x, y: yOf(e) + e.size * 0.3, z: e.z },
      });
      if (towers.length >= 3) game.fx('shake', { amount: 0.35 });
      return;
    }
    if (!tick(ab, dt, e)) return;
    if (!canAct(e)) {
      ab.t = 0.4;
      return;
    }
    const t = bestCluster(game, e.x, e.z, ab.reach, ab.radius);
    if (!t) {
      ab.t = 1;
      return;
    }
    ab.t = ab.interval;
    ab.pt = ab.windup;
    ab.tx = t.x;
    ab.tz = t.z;
    e.state.breath = 0.001;
    game.fx('freezeTowers', { x: t.x, z: t.z, radius: ab.radius, warn: true, delay: ab.windup, from: { x: e.x, y: yOf(e) + e.size * 0.3, z: e.z }, enemy: e });
    enemyText(game, e, 'breath', 'Frost Breath!', '#b3e5fc', 2, 16);
  },
};

// ------------------------------------------------------------------ bombTowers
/**
 * Bombardier (flyer): every `interval` s, if a tower is within `reach` of its ground shadow, drops
 * a bomb (falls for `windup` s, target circle shown) disabling towers within `radius` for `duration` s.
 * fx 'bomb' { x, y, z, tx, tz, radius, delay } then fx 'explosion' at the target.
 */
EnemyAbilities.bombTowers = {
  init(e, ab, game) {
    ab.interval ??= 3.5;
    ab.radius ??= 0.9;
    ab.duration ??= 2;
    ab.windup ??= 0.8;
    ab.reach ??= 1.5;
    ab.t = ab.interval * (0.3 + game.rng.next() * 0.4);
    ab.pt = 0;
  },
  update(e, dt, game, ab) {
    if (ab.pt > 0) {
      ab.pt -= dt;
      if (ab.pt > 0) return;
      const towers = towersInRadius(game, ab.tx, ab.tz, ab.radius);
      for (const t of towers) game.disableTower(t, ab.duration);
      game.fx('explosion', { x: ab.tx, y: 0.4, z: ab.tz, radius: ab.radius, color: '#ff8a3c' });
      if (towers.length) game.fx('emp', { x: ab.tx, z: ab.tz, radius: 0, duration: ab.duration, towers: towers.map(towerPos), quiet: true, color: '#ffb74d' });
      return;
    }
    if (!tick(ab, dt, e)) return;
    if (!canAct(e)) {
      ab.t = 0.3;
      return;
    }
    let best = null;
    let bd = ab.reach * ab.reach;
    for (const t of game.towers) {
      const d2 = (t.x - e.x) ** 2 + (t.z - e.z) ** 2;
      if (d2 < bd && !t.disabled) {
        bd = d2;
        best = t;
      }
    }
    if (!best) {
      ab.t = 0.25;
      return;
    }
    ab.t = ab.interval;
    ab.pt = ab.windup;
    ab.tx = best.x;
    ab.tz = best.z;
    e.state.bombT = game.time;
    game.fx('bomb', { x: e.x, y: (e.flying ? FLY_HEIGHT : 0.6) - 0.2, z: e.z, tx: best.x, tz: best.z, radius: ab.radius, delay: ab.windup });
  },
};

// ------------------------------------------------------------------ stormStrike
/**
 * Stormwing Roc: every `interval` s brands up to `count` towers (highest level first, within `reach`)
 * with storm sigils for `windup` s, then lightning disables towers within `radius` of each for `duration` s.
 * fx 'stormMark' { x, z, radius, delay } per target, then fx 'lightning' { x, z, radius, color }.
 */
EnemyAbilities.stormStrike = {
  init(e, ab) {
    ab.interval ??= 7;
    ab.count ??= 2;
    ab.radius ??= 0.8;
    ab.duration ??= 3;
    ab.windup ??= 1.4;
    ab.reach ??= 5;
    ab.t = ab.interval * 0.6;
    ab.pt = 0;
    ab.targets = [];
  },
  update(e, dt, game, ab) {
    if (ab.pt > 0) {
      ab.pt -= dt;
      e.state.storm = 1 - Math.max(0, ab.pt) / ab.windup;
      if (ab.pt > 0) return;
      e.state.storm = 0;
      for (const p of ab.targets) {
        for (const t of towersInRadius(game, p.x, p.z, ab.radius)) game.disableTower(t, ab.duration);
        game.fx('lightning', { x: p.x, z: p.z, radius: ab.radius, color: '#bbdefb' });
      }
      game.fx('shake', { amount: 0.25 });
      return;
    }
    if (!tick(ab, dt, e)) return;
    if (!e.alive || e.stunned) {
      ab.t = 0.4;
      return;
    }
    const cands = game.towers.filter((t) => !t.disabled && (t.x - e.x) ** 2 + (t.z - e.z) ** 2 <= ab.reach * ab.reach);
    if (!cands.length) {
      ab.t = 1;
      return;
    }
    // prefer valuable towers, with a little randomness
    cands.sort((a, b) => b.level + game.rng.next() * 1.5 - (a.level + game.rng.next() * 1.5));
    const n = Math.min(cands.length, Math.round(ab.count * (e.state.enraged ? 1.5 : 1)));
    ab.targets.length = 0;
    for (let i = 0; i < n; i++) {
      ab.targets.push({ x: cands[i].x, z: cands[i].z });
      game.fx('stormMark', { x: cands[i].x, z: cands[i].z, radius: ab.radius, delay: ab.windup, color: '#90caf9' });
    }
    ab.t = ab.interval;
    ab.pt = ab.windup;
    e.state.storm = 0.001;
  },
};

// ------------------------------------------------------------------ hydraHeads
/**
 * Abyssal Hydra: at each hp fraction in `at` a head is severed and crawls on as a `head` enemy;
 * on death `death` more heads burst out. e.state.heads = heads still attached (for the model).
 */
EnemyAbilities.hydraHeads = {
  init(e, ab) {
    ab.head ??= 'hydra_head';
    ab.at ??= [0.75, 0.5, 0.25];
    ab.death ??= 2;
    ab.i = 0;
    e.state.heads = ab.at.length + ab.death;
  },
  update(e, dt, game, ab) {
    const frac = e.hp / e.maxHp;
    while (ab.i < ab.at.length && frac <= ab.at[ab.i]) {
      ab.i++;
      e.state.heads = Math.max(1, e.state.heads - 1);
      sever(e, game, ab, 1);
      if (ab.i === 1) bossMessage(game, e, 'A head is severed — and it crawls on!', '#80cbc4');
    }
  },
  onDeath(e, game, ab) {
    ensureInit(e, ab, game);
    sever(e, game, ab, ab.death);
  },
};

function sever(e, game, ab, n) {
  const hpMul = hpMulOf(e);
  for (let i = 0; i < n; i++) {
    const off = Math.max(-0.35, Math.min(0.35, (game.rng.next() * 2 - 1) * 0.3));
    spawnChild(game, e, ab.head, { dist: e.dist + 0.2 - i * 0.45, offset: off, hpMul, bountyMul: 1 });
  }
  game.fx('hydraHead', { x: e.x, y: yOf(e), z: e.z, count: n, color: '#4db6ac' });
  game.fx('shake', { amount: 0.3 });
}

// ------------------------------------------------------------------ phases
/**
 * Multi-phase boss script. params: { intro?: string, list: [{ at, message, color?, speed?, rate?,
 *   shield? (x maxHp), heal? (x maxHp), summon?: {enemy, count}, haste?: {radius, power, duration} }] }
 * Phases trigger when hp drops to `at` (fraction). e.state.phase = number of phases reached.
 * Emits fx 'bossMessage' + game event 'bossPhase' { enemy, phase, text } and fx 'bossPhase'.
 */
EnemyAbilities.phases = {
  init(e, ab, game) {
    ab.list = (ab.list || []).slice().sort((a, b) => b.at - a.at);
    ab.i = 0;
    ab.speed = 1;
    e.state.phase = 0;
    if (ab.intro) bossMessage(game, e, ab.intro, '#ffd54f', 0, { intro: true });
  },
  update(e, dt, game, ab) {
    const frac = e.hp / e.maxHp;
    while (ab.i < ab.list.length && frac <= ab.list[ab.i].at) {
      const p = ab.list[ab.i++];
      e.state.phase = ab.i;
      e.state.phaseT = game.time;
      enterPhase(e, game, ab, p);
    }
    if (ab.speed !== 1) e.speedMul *= ab.speed;
  },
};

function enterPhase(e, game, ab, p) {
  if (p.speed) ab.speed *= p.speed;
  if (p.rate) e.state.abilityRate = (e.state.abilityRate || 1) * p.rate;
  if (p.heal) game.healEnemy(e, e.maxHp * p.heal);
  if (p.shield) {
    e.shield = Math.max(e.shield, Math.round(e.maxHp * p.shield));
    e.maxShield = Math.max(e.maxShield, e.shield);
    game.fx('shieldUp', { enemy: e, x: e.x, y: yOf(e), z: e.z, color: '#b3e5fc', size: e.size, big: true });
  }
  if (p.haste) {
    for (const o of game.enemiesInRadius(e.x, e.z, p.haste.radius ?? 3, { includeHidden: true }))
      game.applyStatus(o, 'haste', { power: p.haste.power ?? 0.4, duration: p.haste.duration ?? 3 });
    game.fx('warcry', { x: e.x, z: e.z, radius: p.haste.radius ?? 3, color: '#ff7043', boss: true, enemy: e });
  }
  if (p.summon) {
    const kids = spawnAround(game, e, p.summon.enemy, p.summon.count ?? 3, { behind: 0.35, spread: 0.4, bountyMul: 0.5 });
    if (kids.length) game.fx('summon', { x: e.x, z: e.z, color: summonColor(p.summon.enemy), radius: 1.2, count: kids.length, enemy: e });
  }
  game.fx('bossPhase', { enemy: e, x: e.x, z: e.z, phase: e.state.phase, color: p.color || '#ffd54f', size: e.size });
  if (p.message) bossMessage(game, e, p.message, p.color || '#ffab40', e.state.phase);
}
