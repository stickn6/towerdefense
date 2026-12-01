import { RNG, hashString } from '../core/rng.js';
import { ENEMIES } from '../data/enemies.js';

/**
 * PROCEDURAL WAVES — endless mode, daily challenges and random maps.
 *
 *   generateWave(i, level, game)            endless: wave i (0-based) for a level with `endless: true`
 *   generateWaveSet(spec)                   a finite campaign-style wave list ending with a boss (daily / random maps)
 *   composeWave(n, ctx, rng)                the shared builder (n is 1-based)
 *
 * Waves are THEMED (Swarm, Armored Column, Sky Raid, Shadow Ambush, Blitz, Siege, Vanguard), sized by a
 * smooth exponential threat budget, may roll an ELITE modifier (Champions, Horde, Frenzy, Twin Assault,
 * Treasure) and every 10th wave is a boss wave cycling through `bossPool` (with escorts; two bosses later on).
 * Deterministic per (level id, wave, game.seed).
 *
 * Level fields read: enemyPool, bossPool, endlessDifficulty? (default 1 + world * 0.08), paths (lane count).
 */

/** threat value of an enemy def (used to budget generated waves); data may provide `threat` */
export function threatOf(def) {
  if (def.threat) return def.threat;
  let t = def.hp / 25;
  t *= 0.6 + def.speed * 0.4;
  t *= 1 + (def.armor || 0);
  if (def.shield) t *= 1 + def.shield / def.hp;
  if (def.flying) t *= 1.25;
  if (def.stealth) t *= 1.3;
  if (def.abilities?.length) t *= 1.15;
  return Math.max(0.3, t);
}

const DEFAULT_POOL = ['scuttler', 'runner', 'brute', 'swarmling', 'wisp', 'shieldbearer', 'shaman', 'splitter', 'phantom', 'ironclad'];

const hasAbility = (def, ids) => (def.abilities || []).some((a) => ids.includes(typeof a === 'string' ? a : a.id));

/** wave themes: filter picks the core enemies; min = first wave it may appear */
export const WAVE_THEMES = {
  mixed: { name: 'Vanguard', weight: 3, min: 1, filter: () => true },
  swarm: { name: 'Swarm', weight: 1.6, min: 2, filter: (d) => threatOf(d) <= 2.6, countMul: 1.15, interval: 0.55 },
  air: { name: 'Sky Raid', weight: 1.4, min: 3, filter: (d) => d.flying },
  rush: { name: 'Blitz', weight: 1.1, min: 4, filter: (d) => d.speed >= 1.3 && !d.flying, interval: 0.7 },
  armored: { name: 'Armored Column', weight: 1.4, min: 5, filter: (d) => (d.armor || 0) >= 0.3 || d.shield > 0 || hasAbility(d, ['shell', 'reflect']) },
  stealth: { name: 'Shadow Ambush', weight: 1, min: 6, filter: (d) => d.stealth || hasAbility(d, ['cloakAura', 'phase', 'burrow']) },
  siege: { name: 'Siege', weight: 0.9, min: 8, filter: (d) => threatOf(d) >= 9 && !d.flying, interval: 1.6 },
};

/** elite modifiers (rolled on some non-boss waves from wave 8) */
export const WAVE_ELITES = {
  champions: { name: 'Champions', desc: 'Fewer enemies, but every one of them is an elite.', countMul: 0.55, hpMul: 1.85, bonusMul: 1.5 },
  horde: { name: 'Horde', desc: 'A seething horde of weakened enemies.', countMul: 1.6, hpMul: 0.72, intervalMul: 0.6, bonusMul: 1.2 },
  frenzy: { name: 'Frenzy', desc: 'They come all at once!', intervalMul: 0.45, delayMul: 0.3, bonusMul: 1.25 },
  twin: { name: 'Twin Assault', desc: 'Every lane attacks at the same time.', twin: true, bonusMul: 1.25 },
  treasure: { name: 'Treasure Wave', desc: 'Gilded enemies — triple wave bonus!', hpMul: 1.1, bonusMul: 3 },
};

const BOSS_LINES = {
  boss_thornback: 'The Thornback Behemoth crashes through the canopy!',
  boss_sandwyrm: 'The ground trembles... a Dune Wyrm surfaces!',
  boss_rime: 'An icy wind howls. The Rime Colossus approaches!',
  boss_prism: 'Light fractures — the Prismatic Titan is here!',
  boss_herald: 'Reality tears. The Void Herald has come!',
  boss_hydra: 'The Abyssal Hydra rises from the deep!',
  boss_stormwing: 'Thunder rolls — the Stormwing Roc descends!',
};

/** candidate enemies (existing, not bosses, not summon-only) */
export function cleanPool(ids) {
  return (ids || DEFAULT_POOL).filter((id) => ENEMIES[id] && !ENEMIES[id].boss && !ENEMIES[id].summonOnly);
}

/** threat budget of wave n (1-based) */
export function waveBudget(n, difficulty = 1) {
  return difficulty * (9 + n * 6 + Math.pow(n, 1.75) * 0.55) * Math.pow(1.018, n);
}

/** hp multiplier applied to every enemy of wave n */
export function waveHpMul(n) {
  return 1 + Math.max(0, n - 12) * 0.03 + Math.max(0, n - 30) * 0.045 + Math.max(0, n - 60) * 0.06;
}

/** target boss hp for a boss wave n */
export function bossHpFor(n, difficulty = 1) {
  return 1700 * difficulty * Math.pow(n / 10, 1.55);
}

/**
 * Build wave n (1-based). ctx = { pool:[ids], bossPool:[ids], lanes, difficulty, final?, bossEvery? }
 * Returns a wave object understood by normalizeWave(): { g, name, message, bonus, hpMul, theme, elite }
 */
export function composeWave(n, ctx, rng) {
  const D = ctx.difficulty ?? 1;
  const lanes = Math.max(1, ctx.lanes || 1);
  const pool = cleanPool(ctx.pool);
  const bosses = (ctx.bossPool || []).filter((id) => ENEMIES[id]);
  const bossEvery = ctx.bossEvery ?? 10;
  const isBoss = bosses.length > 0 && (ctx.final || n % bossEvery === 0);
  let budget = waveBudget(n, D);
  const hpMul = waveHpMul(n);
  const groups = [];
  let name;
  let message;
  let bonus = Math.round(10 + n * 2.2);
  let elite = null;
  let theme = 'mixed';
  const avail = unlocked(pool, n, ctx);

  // ---- boss
  if (isBoss) {
    const k = Math.max(0, Math.floor(n / bossEvery) - 1);
    const count = n >= 40 && bosses.length > 1 ? 2 : 1;
    const names = [];
    for (let b = 0; b < count; b++) {
      const id = ctx.final && ctx.finalBoss && b === 0 ? ctx.finalBoss : bosses[(k + b) % bosses.length];
      const def = ENEMIES[id];
      const target = bossHpFor(n, D) * (ctx.final ? 1.15 : 1) * (count > 1 ? 0.7 : 1);
      const mul = Math.max(0.3, target / def.hp / hpMul);
      groups.push(`1 ${id} +${3 + b * 8} @${(b % lanes) | 0} *${mul.toFixed(2)}`);
      names.push(def.name);
      if (!message) message = BOSS_LINES[id] || `${def.name} approaches!`;
    }
    name = ctx.final ? 'Final Assault' : `Boss: ${names.join(' & ')}`;
    if (ctx.final) message = `The final assault! ${message}`;
    budget *= 0.45; // escorts
    bonus = Math.round(40 + n * 4);
  } else {
    // ---- theme
    const themes = Object.entries(WAVE_THEMES).filter(([, t]) => n >= t.min && avail.some(t.filter));
    const pick = rng.weighted(themes, ([, t]) => t.weight);
    theme = pick ? pick[0] : 'mixed';
    if (theme !== 'mixed') name = WAVE_THEMES[theme].name;
    // ---- elite modifier
    if (n >= 8 && rng.next() < 0.2 + Math.min(0.15, n * 0.003)) {
      const ids = Object.keys(WAVE_ELITES).filter((id) => id !== 'twin' || lanes > 1);
      elite = ids[Math.floor(rng.next() * ids.length)];
      const E = WAVE_ELITES[elite];
      name = name ? `${E.name} ${name}` : E.name;
      message = E.desc;
      bonus = Math.round(bonus * (E.bonusMul || 1));
    }
  }

  // ---- escorts / main body
  const E = elite ? WAVE_ELITES[elite] : {};
  const T = WAVE_THEMES[theme];
  let core = avail.filter(T.filter);
  if (!core.length) core = avail;
  const maxKinds = isBoss ? 2 : Math.min(3, 1 + Math.floor(n / 6));
  const kinds = Math.max(1, Math.min(core.length, 1 + Math.floor(rng.next() * maxKinds)));
  const chosen = rng.shuffle(core.slice()).slice(0, kinds);
  // themed waves get a little support from the general pool
  if (theme !== 'mixed' && !isBoss && n >= 6 && rng.next() < 0.6) {
    const extra = avail.filter((id) => !chosen.includes(id));
    if (extra.length) chosen.push(extra[Math.floor(rng.next() * extra.length)]);
  }
  const shares = chosen.map((id, i) => (i === chosen.length - 1 && chosen.length > 1 && theme !== 'mixed' ? 0.6 : 1));
  const shareSum = shares.reduce((a, b) => a + b, 0);
  let delay = isBoss ? 5 : 0;
  const twin = E.twin && lanes > 1;
  chosen.forEach((id, i) => {
    const def = ENEMIES[id];
    const th = threatOf(def);
    let count = Math.max(1, Math.round(((budget * shares[i]) / shareSum / th) * (T.countMul || 1) * (E.countMul || 1)));
    // keep crowds manageable: beyond the cap, surplus budget becomes extra health instead of extra bodies
    const cap = Math.round(Math.min(70, 28 + n * 0.6) * (E.countMul > 1 ? 1.3 : 1));
    let gMul = E.hpMul || 1;
    if (count > cap) {
      gMul *= Math.min(3, count / cap);
      count = cap;
    }
    let interval = Math.min(2.6, 0.28 + th * 0.07) * (T.interval || 1) * (E.intervalMul || 1);
    interval = Math.max(0.12, Math.min(interval, 22 / count));
    const hp = gMul !== 1 ? ` *${gMul.toFixed(2)}` : '';
    const d = (delay * (E.delayMul ?? 1)).toFixed(1);
    if (twin) {
      const per = Math.max(1, Math.round(count / lanes));
      for (let l = 0; l < lanes; l++) groups.push(`${per} ${id} /${interval.toFixed(2)} +${d} @${l}${hp}`);
    } else {
      const lane = lanes === 1 ? '@0' : rng.next() < 0.65 ? '@*' : `@${Math.floor(rng.next() * lanes)}`;
      groups.push(`${count} ${id} /${interval.toFixed(2)} +${d} ${lane}${hp}`);
    }
    delay += Math.min(9, count * interval * 0.45);
  });

  // ---- mid-cycle champion (every 10th wave offset by 5, from wave 15)
  if (!isBoss && n >= 15 && n % 10 === 5) {
    const heavy = avail.filter((id) => !ENEMIES[id].flying).sort((a, b) => threatOf(ENEMIES[b]) - threatOf(ENEMIES[a]))[0];
    if (heavy) {
      groups.push(`1 ${heavy} +${(delay + 2).toFixed(1)} @${Math.floor(rng.next() * lanes)} *${(2.5 + n * 0.02).toFixed(2)}`);
      if (!message) message = `A champion ${ENEMIES[heavy].name} leads the charge!`;
    }
  }

  return { g: groups, name, message, bonus, hpMul: +hpMul.toFixed(3), theme, elite, boss: isBoss };
}

/** enemies unlocked at wave n: cheap ones first, tougher ones join as the waves go on */
function unlocked(pool, n, ctx) {
  const cap = 2.6 + n * 0.95 + (ctx.unlockBonus ?? 0);
  const budget = waveBudget(n, ctx.difficulty ?? 1);
  let list = pool.filter((id) => {
    const t = threatOf(ENEMIES[id]);
    return t <= cap && t <= budget / 3;
  });
  if (!list.length) list = pool.slice().sort((a, b) => threatOf(ENEMIES[a]) - threatOf(ENEMIES[b])).slice(0, 2);
  return list;
}

/**
 * Endless mode: procedural wave i (0-based) for `level` (enemyPool / bossPool / endlessDifficulty).
 * Deterministic per (level id, wave, game.seed).
 */
export function generateWave(i, level, game) {
  const rng = new RNG(hashString(`${level.id}:wave:${i}:${game?.seed ?? 0}`));
  const lanes = game ? game.paths.length : (level.paths || [0]).length;
  return composeWave(
    i + 1,
    {
      pool: level.enemyPool,
      bossPool: level.bossPool,
      lanes,
      difficulty: level.endlessDifficulty ?? 1 + (level.world || 0) * 0.08,
      unlockBonus: level.unlockBonus ?? (level.world || 0) * 1.5,
    },
    rng,
  );
}

/**
 * A finite wave list (daily challenge / random map). The last wave is a boss wave (`finalBoss` or the
 * last entry of bossPool); boss waves also appear every `bossEvery` waves before that.
 * spec = { seed, count = 20, pool, bossPool, finalBoss?, lanes = 1, difficulty = 1, bossEvery = 10, unlockBonus }
 */
export function generateWaveSet(spec) {
  const count = spec.count ?? 20;
  const rng = new RNG(hashString(`waveset:${spec.seed}`));
  const ctx = {
    pool: spec.pool,
    bossPool: spec.bossPool,
    lanes: spec.lanes ?? 1,
    difficulty: spec.difficulty ?? 1,
    bossEvery: spec.bossEvery ?? 10,
    unlockBonus: spec.unlockBonus ?? 0,
    finalBoss: spec.finalBoss || (spec.bossPool || [])[spec.bossPool?.length - 1],
  };
  const waves = [];
  for (let n = 1; n <= count; n++) {
    const w = composeWave(n, { ...ctx, final: n === count }, rng);
    waves.push({ g: w.g, name: w.name, message: w.message, bonus: w.bonus, hpMul: w.hpMul });
  }
  return waves;
}
