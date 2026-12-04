import { DEFAULT_SELL_RATIO, DIFFICULTIES } from './constants.js';

/**
 * Game modifiers: the single place where difficulty, meta upgrades (star upgrades),
 * challenge modifiers and daily-challenge mutators affect the simulation.
 * Maps keyed by tower id with an `all` entry multiply together (see modFor in Tower.js).
 */
export function defaultMods() {
  return {
    difficulty: 'normal',
    // economy
    startGold: 0, // flat bonus
    startGoldMul: 1,
    lives: 0, // flat bonus
    livesMul: 1,
    livesCap: Infinity, // hard upper limit on starting lives (challenges: "Only 5 lives"), applied last
    bounty: 1, // kill gold multiplier
    interest: 0, // fraction of banked gold paid at each wave clear (0.02 = 2%)
    waveBonus: 1, // multiplier for wave-clear bonus gold
    earlyCall: 1, // multiplier for early call bonus
    sellRatio: DEFAULT_SELL_RATIO,
    // enemies
    enemyHp: 1,
    enemySpeed: 1,
    // towers  (map: { all: 1, ballista: 1.1, ... })
    towerDamage: { all: 1 },
    towerRange: { all: 1 },
    towerRate: { all: 1 },
    towerCost: { all: 1 },
    // spells & hero
    spellCooldown: 1,
    spellPower: 1,
    heroXp: 1,
    heroDamage: 1,
    heroStartLevel: 0, // flat: hero starts each battle this many levels above 1 (star upgrade)
    mineIncome: 1, // Aether Mine income multiplier
    eventRate: 1, // world events recur this many times as often (see worldEvents/eventCycle.js)
    // restrictions (challenges)
    bannedTowers: [], // tower ids that cannot be built
    maxTowers: Infinity,
    noSell: false,
  };
}

export function applyDifficulty(mods, difficultyId) {
  const d = DIFFICULTIES[difficultyId] || DIFFICULTIES.normal;
  mods.difficulty = d.id;
  mods.enemyHp *= d.enemyHp;
  mods.enemySpeed *= d.enemySpeed;
  mods.startGoldMul *= d.startGold;
  mods.livesMul *= d.lives;
  mods.bounty *= d.bounty;
  return mods;
}

/**
 * Starting (= max) lives for a level under the given mods. The single formula used by the Game and by
 * every UI that previews it: base lives x multiplier (difficulty) + flat bonus (star upgrades, mutators),
 * then the challenge cap (`livesCap`) so "Only 5 lives" means at most 5 whatever the difficulty or upgrades.
 */
export function computeMaxLives(level, mods) {
  const raw = Math.round((level?.lives ?? 20) * (mods?.livesMul ?? 1) + (mods?.lives ?? 0));
  return Math.max(1, Math.min(mods?.livesCap ?? Infinity, raw));
}

/** multiply/assign helper for map-style mods */
export function mulMap(map, key, v) {
  map[key] = (map[key] ?? 1) * v;
}

/**
 * Apply a plain-object modifier spec (used by level challenges, daily mutators, world events):
 *   { enemyHp: 1.2, towerDamage: { all: 0.9 }, bannedTowers: ['mine'], lives: -10, ... }
 * Numbers named in ADDITIVE are added; caps in MIN keep the lowest value; other numbers multiply;
 * arrays concat; objects multiply per key.
 */
const ADDITIVE = new Set(['startGold', 'lives', 'interest', 'maxTowers', 'heroStartLevel']);
const ASSIGN = new Set(['noSell', 'sellRatio', 'maxTowers']);
const MIN = new Set(['livesCap']);
export function applyModSpec(mods, spec) {
  if (!spec) return mods;
  for (const [k, v] of Object.entries(spec)) {
    if (MIN.has(k)) {
      if (typeof v === 'number') mods[k] = Math.min(mods[k] ?? Infinity, v);
    } else if (ASSIGN.has(k)) mods[k] = v;
    else if (Array.isArray(v)) mods[k] = [...(mods[k] || []), ...v];
    else if (typeof v === 'object' && v) {
      mods[k] = mods[k] || {};
      for (const [kk, vv] of Object.entries(v)) mulMap(mods[k], kk, vv);
    } else if (typeof v === 'number') {
      if (ADDITIVE.has(k)) mods[k] = (mods[k] || 0) + v;
      else mods[k] = (mods[k] ?? 1) * v;
    } else mods[k] = v;
  }
  return mods;
}
