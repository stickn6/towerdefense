import { EnemyAbilities } from '../../sim/registry.js';
import { FLY_HEIGHT } from '../../sim/constants.js';
import { ensureInit, hpMulOf, spawnChild, towersInRadius, yOf } from './util.js';

/**
 * Death / leak triggered enemy abilities: splitting, EMP bursts, gold theft and dropped cargo.
 */

// ------------------------------------------------------------------ split
/** On death splits into `count` x `into` at its position (children inherit wave hp scaling). */
EnemyAbilities.split = {
  onDeath(e, game, ab) {
    const n = ab.count ?? 2;
    const hpMul = hpMulOf(e) * (ab.hpMul ?? 1);
    for (let i = 0; i < n; i++) {
      const off = Math.max(-0.38, Math.min(0.38, e.offset + (game.rng.next() * 2 - 1) * (ab.spread ?? 0.3)));
      spawnChild(game, e, ab.into, { dist: e.dist + (i - (n - 1) / 2) * 0.32, offset: off, hpMul });
    }
    game.fx('split', { x: e.x, y: yOf(e), z: e.z, color: e.def.color, count: n, size: e.size });
  },
};

// ------------------------------------------------------------------ empOnDeath
/** On death disables every tower within `radius` for `duration` s. */
EnemyAbilities.empOnDeath = {
  init(e, ab) {
    ab.radius ??= 1.8;
    ab.duration ??= 3;
    e.state.empRadius = ab.radius;
  },
  onDeath(e, game, ab) {
    ensureInit(e, ab, game);
    const towers = towersInRadius(game, e.x, e.z, ab.radius);
    for (const t of towers) game.disableTower(t, ab.duration);
    game.fx('emp', {
      x: e.x,
      z: e.z,
      radius: ab.radius,
      duration: ab.duration,
      towers: towers.map((t) => ({ x: t.x, z: t.z, id: t.id })),
    });
  },
};

// ------------------------------------------------------------------ stealGold
/** On reaching the core steals up to `amount` gold (on top of the life cost). */
EnemyAbilities.stealGold = {
  onLeak(e, game, ab) {
    const n = Math.min(Math.max(0, Math.floor(game.gold)), Math.round(ab.amount ?? 25));
    if (n <= 0) return;
    game.gold -= n;
    game.emit('goldChanged', { gold: game.gold, delta: -n, reason: 'stolen', from: e });
    game.fx('stealGold', { x: e.x, y: yOf(e), z: e.z, amount: n });
  },
};

// ------------------------------------------------------------------ dropPods
/**
 * Sky Carrier: drops `count` x `enemy` onto the ground path each time it loses `every` of its
 * max hp, and `death` more when destroyed. Drops belong to the carrier's wave.
 */
EnemyAbilities.dropPods = {
  init(e, ab) {
    ab.enemy ??= 'scuttler';
    ab.count ??= 2;
    ab.every ??= 0.25;
    ab.death ??= 3;
    ab.next = 1 - ab.every;
    e.state.pods = Math.round(1 / ab.every) - 1;
  },
  update(e, dt, game, ab) {
    const frac = e.hp / e.maxHp;
    let n = 0;
    while (ab.next > 0.01 && frac <= ab.next) {
      ab.next -= ab.every;
      n += ab.count;
      e.state.pods = Math.max(0, e.state.pods - 1);
    }
    if (n) drop(e, game, ab, n);
  },
  onDeath(e, game, ab) {
    ensureInit(e, ab, game);
    drop(e, game, ab, ab.death);
  },
};

function drop(e, game, ab, n) {
  const hpMul = hpMulOf(e);
  let dropped = 0;
  for (let i = 0; i < n; i++) {
    const c = spawnChild(game, e, ab.enemy, { offset: (game.rng.next() * 2 - 1) * 0.3, hpMul, bountyMul: ab.bountyMul ?? 0.75 });
    if (!c) continue;
    // scatter the drops a little along the path so they do not stack perfectly
    c.dist = Math.max(0, Math.min(c.path.length - 0.2, c.dist + (game.rng.next() - 0.5) * 0.6));
    c.updatePosition();
    dropped++;
  }
  if (dropped) game.fx('drop', { x: e.x, y: e.flying ? FLY_HEIGHT : yOf(e), z: e.z, count: dropped, color: e.def.color });
}
