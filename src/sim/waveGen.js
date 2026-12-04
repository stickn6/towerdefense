import { RNG, hashString } from '../core/rng.js';
import { ENEMIES } from '../data/enemies.js';
import { TOWERS } from '../data/towers.js';
import { WORLDS } from '../data/worlds.js';

/**
 * PROCEDURAL WAVES — endless mode, daily challenges and random maps.
 *
 *   generateWave(i, level, game)   endless: wave i (0-based) for a level with `endless: true`
 *   generateWaveSet(spec)          a finite campaign-style wave list ending with a boss (daily / random maps)
 *   composeWave(n, ctx, rng)       the shared builder (n is 1-based)
 *
 * Waves are THEMED (Vanguard, Swarm, Sky Raid, Blitz, Armored Column, Shadow Ambush, Siege), sized by a
 * smooth exponential threat budget, may roll an ELITE modifier (Champions, Horde, Frenzy, Twin Assault,
 * Treasure); every 10th wave is a BOSS wave cycling through the boss pool (two bosses from wave 40) and
 * every x5 wave from 15 brings a CHAMPION (a heavy enemy with boosted health). Flyers join from wave 3,
 * stealth from wave 5, stealthy flyers from wave 8 — and flyers (incl. flying bosses) only when the
 * available towers can hit air. Deterministic per (level id, wave, game.seed).
 *
 * Level fields read (endless): enemyPool / bossPool (else the world's pools), latePool + latePoolWave
 * (extra enemies joining from that wave, default 20), endlessDifficulty (default 1 + world * 0.05),
 * endlessHp (health multiplier reached at wave 30, default 1), unlockBonus (default world * 0.6),
 * towers / game.availableTowers (anti-air check), paths (lane count).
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
  air: { name: 'Sky Raid', weight: 1.4, min: 5, filter: (d) => d.flying },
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
  treasure: { name: 'Treasure', desc: 'Gilded enemies — triple wave bonus!', hpMul: 1.1, bonusMul: 3 },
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

/** do these tower ids include anything that can shoot flyers? (undefined -> assume yes) */
export function hasAntiAir(towerIds) {
  if (!towerIds) return true;
  return towerIds.some((id) => TOWERS[id]?.targets?.air);
}

/** candidate enemies (existing, not bosses, not summon-only) */
export function cleanPool(ids) {
  return (ids || DEFAULT_POOL).filter((id) => ENEMIES[id] && !ENEMIES[id].boss && !ENEMIES[id].summonOnly);
}

/** threat budget of wave n (1-based) */
export function waveBudget(n, difficulty = 1) {
  return difficulty * (9 + n * 6 + Math.pow(n, 1.75) * 0.55) * Math.pow(1.02, n);
}

/** hp multiplier applied to every enemy of wave n */
export function waveHpMul(n) {
  return (1 + Math.max(0, n - 12) * 0.03 + Math.max(0, n - 30) * 0.08) * Math.pow(1.04, Math.max(0, n - 35));
}

/** target boss hp for a boss wave n */
export function bossHpFor(n, difficulty = 1) {
  return 1700 * difficulty * Math.pow(n / 10, 1.55) * Math.pow(1.04, Math.max(0, n - 35));
}

/**
 * Support / disruptor abilities: [base, waves per +1]. An enemy with any of them is capped at
 * base + floor(n / per) per group, so healers, cloakers, EMP gremlins or bombers never make up a whole wave.
 * Stealthy flyers are capped the same way (2 + n / 5).
 */
const SUPPORT_CAPS = {
  healAura: [2, 8],
  cloakAura: [1, 10],
  cleanse: [1, 8],
  empOnDeath: [2, 6],
  bombTowers: [2, 6],
  summon: [1, 8],
  dropPods: [1, 8],
  warcry: [1, 8],
  reflect: [2, 5],
  stealGold: [4, 4],
};

function supportCap(def, n) {
  // invisible flyers need detection AND anti-air in the same place: always a small group
  let cap = def.flying && def.stealth ? 2 + Math.floor(n / 5) : Infinity;
  for (const a of def.abilities || []) {
    const c = SUPPORT_CAPS[typeof a === 'string' ? a : a.id];
    if (c) cap = Math.min(cap, c[0] + Math.floor(n / c[1]));
  }
  return cap;
}

/** enemy available at wave n given its traits (flyers / stealth join later; no flyers without anti-air) */
function traitsAllowed(def, n, ctx) {
  if (def.flying && (ctx.antiAir === false || n < 3)) return false;
  if (def.stealth && n < (def.flying ? 8 : 5)) return false;
  return true;
}

/**
 * Build wave n (1-based). ctx = { pool:[ids], latePool?, latePoolWave?, bossPool:[ids], lanes, difficulty,
 *   unlockBonus?, antiAir?, final?, finalBoss?, bossEvery? }
 * Returns a wave object understood by normalizeWave(): { g, name, message, bonus, hpMul, theme, elite, boss }
 */
export function composeWave(n, ctx, rng) {
  const D = ctx.difficulty ?? 1;
  const lanes = Math.max(1, ctx.lanes || 1);
  let pool = cleanPool(ctx.pool);
  if (ctx.latePool && n >= (ctx.latePoolWave ?? 20)) pool = pool.concat(cleanPool(ctx.latePool).filter((id) => !pool.includes(id)));
  const bosses = (ctx.bossPool || []).filter((id) => ENEMIES[id] && (!ENEMIES[id].flying || ctx.antiAir !== false));
  const bossEvery = ctx.bossEvery ?? 10;
  const isBoss = bosses.length > 0 && (ctx.final || n % bossEvery === 0);
  // multi-lane maps split the player's defenses: each extra lane trims the budget a little
  // the first waves ramp in gently (the player is still building)
  let budget = (waveBudget(n, D) / (1 + 0.12 * (lanes - 1))) * Math.min(1, 0.7 + n * 0.03);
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
      const id = ctx.final && ctx.finalBoss && b === 0 && bosses.includes(ctx.finalBoss) ? ctx.finalBoss : bosses[(k + b) % bosses.length];
      const def = ENEMIES[id];
      const target = bossHpFor(n, D) * (ctx.final ? 1.15 : 1) * (count > 1 ? 0.7 : 1);
      const mul = Math.max(0.15, target / def.hp / hpMul);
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
    const themes = Object.entries(WAVE_THEMES).filter(([, t]) => n >= t.min && avail.some((id) => t.filter(ENEMIES[id])));
    const pick = rng.weighted(themes, ([, t]) => t.weight);
    theme = pick ? pick[0] : 'mixed';
    if (theme !== 'mixed') name = WAVE_THEMES[theme].name;
    // ---- elite modifier
    if (n >= 8 && rng.next() < 0.2 + Math.min(0.15, n * 0.003)) {
      const ids = Object.keys(WAVE_ELITES).filter((id) => id !== 'twin' || lanes > 1);
      elite = ids[Math.floor(rng.next() * ids.length)];
      const E = WAVE_ELITES[elite];
      name = name ? `${E.name}: ${name}` : E.name;
      message = E.desc;
      bonus = Math.round(bonus * (E.bonusMul || 1));
    }
  }

  // ---- escorts / main body
  const E = elite ? WAVE_ELITES[elite] : {};
  const T = WAVE_THEMES[theme];
  let core = avail.filter((id) => T.filter(ENEMIES[id]));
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
  const parts = chosen.map((id, i) => ({ id, budget: (budget * shares[i]) / shareSum }));
  // support / disruptor enemies (healers, cloakers, EMP, bombers...) stay a minority: their surplus budget
  // goes to a regular enemy of the wave (or a filler picked from the pool)
  let surplus = 0;
  for (const part of parts) {
    let cap = supportCap(ENEMIES[part.id], n);
    // outside a Shadow Ambush, invisible enemies come in small groups
    if (ENEMIES[part.id].stealth && theme !== 'stealth') cap = Math.min(cap, 3 + Math.floor(n / 3));
    if (cap === Infinity) continue;
    const th = threatOf(ENEMIES[part.id]);
    const keep = Math.min(part.budget, cap * th);
    surplus += part.budget - keep;
    part.budget = keep;
  }
  if (surplus > 0) {
    const regularId = (id) => supportCap(ENEMIES[id], n) === Infinity && (!ENEMIES[id].stealth || theme === 'stealth');
    let filler = parts.find((pt) => regularId(pt.id));
    if (!filler) {
      const regular = avail.filter(regularId);
      const themed = regular.filter((id) => T.filter(ENEMIES[id]));
      const from = themed.length ? themed : regular;
      if (from.length) parts.push((filler = { id: from[Math.floor(rng.next() * from.length)], budget: 0 }));
    }
    if (filler) filler.budget += surplus;
  }
  let delay = isBoss ? 5 : 0;
  const twin = E.twin && lanes > 1;
  const cap = Math.round(Math.min(70, 28 + n * 0.6) * (E.countMul > 1 ? 1.3 : 1));
  // a crowd of small fry only gets so much tougher: whatever budget they cannot hold arrives as the heaviest
  // regular enemy of the same kind (flyers stay flyers), unless they already are the heaviest
  const overflow = [0, 0]; // [ground, air]
  const heaviest = (air) =>
    avail
      .filter((id) => !!ENEMIES[id].flying === air && supportCap(ENEMIES[id], n) === Infinity && !ENEMIES[id].stealth)
      .sort((a, b) => threatOf(ENEMIES[b]) - threatOf(ENEMIES[a]))[0];
  const addHeavies = () => {
    for (let k = 0; k < 2; k++) {
      if (overflow[k] <= 0) continue;
      const heavy = heaviest(k === 1);
      if (heavy && !parts.some((pt) => pt.id === heavy && pt.heavy)) parts.push({ id: heavy, budget: overflow[k], heavy: true });
      overflow[k] = 0;
    }
  };
  for (let pi = 0; pi < parts.length; pi++) {
    const { id, budget: b } = parts[pi];
    const def = ENEMIES[id];
    const th = threatOf(def);
    const mulC = (T.countMul || 1) * (E.countMul || 1);
    let count = Math.max(1, Math.round((b / th) * mulC));
    // keep crowds manageable: beyond the cap, surplus budget becomes extra health instead of extra bodies
    let gMul = E.hpMul || 1;
    if (count > cap) {
      let inflate = count / cap;
      const maxInflate = th < 2 ? 2.5 : th < 5 ? 4 : Infinity;
      if (inflate > maxInflate && !parts[pi].heavy && heaviest(!!def.flying) !== id) {
        overflow[def.flying ? 1 : 0] += ((inflate - maxInflate) * cap * th) / mulC;
        inflate = maxInflate;
      }
      gMul *= inflate;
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
    if (pi === parts.length - 1) addHeavies();
  }

  // ---- champion (every x5 wave from wave 15)
  if (!isBoss && n >= 15 && n % 10 === 5) {
    const heavy = avail.filter((id) => !ENEMIES[id].flying).sort((a, b) => threatOf(ENEMIES[b]) - threatOf(ENEMIES[a]))[0];
    if (heavy) {
      groups.push(`1 ${heavy} +${(delay + 2).toFixed(1)} @${Math.floor(rng.next() * lanes)} *${(2.5 + n * 0.02).toFixed(2)}`);
      if (!message) message = `A champion ${ENEMIES[heavy].name} leads the charge!`;
      if (!name) name = 'Champion';
    }
  }

  return { g: groups, name, message, bonus, hpMul: +hpMul.toFixed(3), theme, elite, boss: isBoss };
}

/** enemies unlocked at wave n: cheap ones first, tougher ones join as the waves go on */
function unlocked(pool, n, ctx) {
  const cap = 2.6 + n * 0.95 + (ctx.unlockBonus ?? 0);
  const budget = waveBudget(n, ctx.difficulty ?? 1);
  const ok = pool.filter((id) => traitsAllowed(ENEMIES[id], n, ctx));
  let list = ok.filter((id) => {
    const t = threatOf(ENEMIES[id]);
    return t <= cap && t <= budget / 3;
  });
  if (!list.length) list = (ok.length ? ok : pool).slice().sort((a, b) => threatOf(ENEMIES[a]) - threatOf(ENEMIES[b])).slice(0, 2);
  return list;
}

/** enemy / boss pools of a level: its own (endless & generated maps) or its world's */
export function levelPools(level) {
  const world = WORLDS[level.world] || WORLDS[0];
  return {
    pool: level.enemyPool || world.enemyPool || DEFAULT_POOL,
    bossPool: level.bossPool || world.bossPool || [],
    latePool: level.latePool || null,
    latePoolWave: level.latePoolWave ?? 20,
  };
}

/**
 * Endless mode: procedural wave i (0-based) for `level`. Deterministic per (level id, wave, game.seed).
 */
export function generateWave(i, level, game) {
  const rng = new RNG(hashString(`${level.id}:wave:${i}:${game?.seed ?? 0}`));
  const lanes = game ? game.paths.length : (level.paths || [0]).length;
  const world = level.world || 0;
  const wave = composeWave(
    i + 1,
    {
      ...levelPools(level),
      lanes,
      antiAir: hasAntiAir(game ? game.availableTowers : level.towers),
      difficulty: level.endlessDifficulty ?? 1 + world * 0.05,
      unlockBonus: level.unlockBonus ?? world * 0.6,
    },
    rng,
  );
  // endlessHp: extra health (bosses included) that ramps in over the first 30 waves, so the opening stays
  // gentle while the map's wall moves earlier (health adds no bounty, unlike endlessDifficulty's bigger waves)
  const k = 1 + ((level.endlessHp ?? 1) - 1) * Math.min(1, (i + 1) / 30);
  if (k !== 1) wave.hpMul = +(wave.hpMul * k).toFixed(3);
  return wave;
}

/**
 * A finite wave list (daily challenge / random map). The last wave is a boss wave (`finalBoss` or the
 * last entry of bossPool); boss waves also appear every `bossEvery` waves before that.
 * spec = { seed, count = 20, pool, latePool?, latePoolWave?, bossPool, finalBoss?, lanes = 1, difficulty = 1,
 *          hpScale = 1 (extra health without extra bodies, so no extra bounty), bossEvery = 10, unlockBonus = 0,
 *          towers? (anti-air check) }
 */
export function generateWaveSet(spec) {
  const count = spec.count ?? 20;
  const hpScale = spec.hpScale ?? 1;
  const rng = new RNG(hashString(`waveset:${spec.seed}`));
  const antiAir = spec.antiAir ?? hasAntiAir(spec.towers);
  const bossPool = (spec.bossPool || []).filter((id) => ENEMIES[id] && (antiAir || !ENEMIES[id].flying));
  const ctx = {
    pool: spec.pool,
    latePool: spec.latePool,
    latePoolWave: spec.latePoolWave,
    bossPool,
    lanes: spec.lanes ?? 1,
    antiAir,
    difficulty: spec.difficulty ?? 1,
    bossEvery: spec.bossEvery ?? 10,
    unlockBonus: spec.unlockBonus ?? 0,
    finalBoss: spec.finalBoss && bossPool.includes(spec.finalBoss) ? spec.finalBoss : bossPool[bossPool.length - 1],
  };
  const waves = [];
  for (let n = 1; n <= count; n++) {
    const w = composeWave(n, { ...ctx, final: n === count }, rng);
    waves.push({ g: w.g, name: w.name, message: w.message, bonus: w.bonus, hpMul: +(w.hpMul * hpScale).toFixed(3) });
  }
  return waves;
}
