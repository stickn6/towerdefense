import { RNG, hashString } from '../core/rng.js';
import { ENEMIES } from '../data/enemies.js';

/** threat value of an enemy def (used to budget generated waves) */
export function threatOf(def) {
  if (def.threat) return def.threat;
  let t = def.hp / 25;
  t *= 0.6 + def.speed * 0.4;
  t *= 1 + (def.armor || 0);
  if (def.flying) t *= 1.25;
  if (def.stealth) t *= 1.3;
  return Math.max(0.3, t);
}

const DEFAULT_POOL = ['scuttler', 'runner', 'brute', 'swarmling', 'wisp', 'shieldbearer', 'shaman', 'splitter', 'phantom', 'ironclad'];

/**
 * Procedural wave for endless mode (and for any level with `endless: true`).
 * level.enemyPool: enemy ids allowed; level.bossPool: boss ids for every 10th wave.
 * Returns a wave definition in the object format understood by normalizeWave().
 */
export function generateWave(i, level, game) {
  const rng = new RNG(hashString(`${level.id}:wave:${i}:${game?.seed ?? 0}`));
  const n = i + 1;
  const pool = (level.enemyPool || DEFAULT_POOL).filter((id) => ENEMIES[id] && !ENEMIES[id].boss);
  const lanes = game ? game.paths.length : (level.paths || [0]).length;
  const laneTok = lanes > 1 ? '@*' : '@0';

  // budget grows steadily; hp scaling kicks in for deep runs
  const budget = 10 + n * 5.5 + Math.pow(n, 1.55) * 0.9;
  const hpMul = 1 + Math.max(0, n - 15) * 0.045 + Math.max(0, n - 40) * 0.05;
  const groups = [];

  if (n % 10 === 0 && (level.bossPool || []).length) {
    const boss = level.bossPool[Math.floor(n / 10 - 1) % level.bossPool.length];
    groups.push(`1 ${boss} +4 @0 *${(1 + (n / 10 - 1) * 0.35).toFixed(2)}`);
  }

  // pick 1-3 types, unlocking variety as waves go on
  const unlocked = pool.slice(0, Math.min(pool.length, 2 + Math.floor(n / 3)));
  const kinds = Math.min(unlocked.length, 1 + Math.floor(rng.next() * Math.min(3, 1 + n / 6)));
  const chosen = rng.shuffle(unlocked.slice()).slice(0, kinds);
  let delay = 0;
  for (const id of chosen) {
    const def = ENEMIES[id];
    const share = budget / chosen.length;
    const count = Math.max(1, Math.round(share / threatOf(def)));
    const interval = Math.max(0.25, Math.min(1.6, 0.9 / Math.sqrt(def.speed) * (def.hp > 150 ? 1.8 : 1)));
    groups.push(`${count} ${id} /${interval.toFixed(2)} +${delay.toFixed(1)} ${laneTok}`);
    delay += Math.min(8, count * interval * 0.5);
  }
  return {
    g: groups,
    hpMul,
    bonus: Math.round(10 + n * 2),
    name: n % 10 === 0 ? 'Boss Wave' : undefined,
  };
}
