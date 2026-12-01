import { mulMap } from '../sim/mods.js';

/**
 * STAR UPGRADES — permanent meta progression bought with stars (see Profile.buyUpgrade).
 *
 *   { id, name, desc, icon, category, maxRank, cost: [stars per rank], requires?: [ids],
 *     tower?: towerId,            // per-tower specialization (UI can show the tower icon / filter)
 *     towers?: [towerIds],        // doctrine: towers affected
 *     capstone?: true,            // single-rank keystone at the end of a column
 *     effect(rank) -> string,     // cumulative effect at `rank` ("+8% damage, +6% fire rate")
 *     apply(mods, rank) }         // mutate a mods object (src/sim/mods.js); called once per game
 *
 * `requires`: every listed upgrade must have at least rank 1.
 * Balance: a fully bought tree costs ~200 stars while the campaign + achievements give ~140, so players
 * have to choose. Every stat line tops out around +25-30% (e.g. Cannon damage: Honed Arsenal 8% x
 * Black Powder 12% x Siege Doctrine 6% = +28%).
 */

const pct = (v) => `${Math.round(v * 1000) / 10}%`;
const signed = (v) => (v >= 0 ? '+' : '−') + pct(Math.abs(v));

/** per-rank effect lines for tower specs / doctrines: { dmg, rate, range, cost, income } (fractions per rank) */
function towerEffect(fx, rank) {
  const parts = [];
  if (fx.dmg) parts.push(`${signed(fx.dmg * rank)} damage`);
  if (fx.rate) parts.push(`${signed(fx.rate * rank)} attack speed`);
  if (fx.range) parts.push(`${signed(fx.range * rank)} range`);
  if (fx.income) parts.push(`${signed(fx.income * rank)} mine income`);
  if (fx.cost) parts.push(`${signed(-fx.cost * rank)} cost`);
  return parts.join(', ');
}

function applyTower(mods, ids, fx, rank) {
  for (const id of ids) {
    if (fx.dmg) mulMap(mods.towerDamage, id, 1 + fx.dmg * rank);
    if (fx.rate) mulMap(mods.towerRate, id, 1 + fx.rate * rank);
    if (fx.range) mulMap(mods.towerRange, id, 1 + fx.range * rank);
    if (fx.cost) mulMap(mods.towerCost, id, 1 - fx.cost * rank);
  }
  if (fx.income) mods.mineIncome = (mods.mineIncome ?? 1) * (1 + fx.income * rank);
}

/** per-tower specialization: 3 ranks */
function spec(tower, name, icon, fx, flavor) {
  return {
    id: 'spec_' + tower,
    name,
    icon,
    category: 'towers',
    tower,
    maxRank: 3,
    cost: [1, 1, 2],
    desc: `${flavor} Per rank: ${towerEffect(fx, 1)}.`,
    effect: (rank) => towerEffect(fx, rank),
    apply: (mods, rank) => applyTower(mods, [tower], fx, rank),
  };
}

/** doctrine: a family of towers, 2 ranks */
function doctrine(id, name, icon, towers, fx, flavor) {
  return {
    id,
    name,
    icon,
    category: 'towers',
    towers,
    maxRank: 2,
    cost: [2, 2],
    requires: ['honedArsenal'],
    desc: `${flavor} Per rank: ${towerEffect(fx, 1)}.`,
    effect: (rank) => towerEffect(fx, rank),
    apply: (mods, rank) => applyTower(mods, towers, fx, rank),
  };
}

export const UPGRADE_CATEGORIES = [
  { id: 'economy', name: 'Economy', icon: '💰', desc: 'Gold, bounties and interest.' },
  { id: 'defense', name: 'Defense', icon: '🛡️', desc: 'Lives and arsenal-wide tower power.' },
  { id: 'towers', name: 'Towers', icon: '🏰', desc: 'Specialize in your favourite towers.' },
  { id: 'spells', name: 'Spells', icon: '✨', desc: 'Stronger, faster spells.' },
  { id: 'hero', name: 'Hero', icon: '⚔️', desc: 'Train your champion.' },
];

export const UPGRADES = [
  // ================================================================== ECONOMY
  {
    id: 'startGold', // (kept from v1 saves)
    name: 'War Chest',
    desc: 'Begin every battle with +20 gold per rank.',
    icon: '💼',
    category: 'economy',
    maxRank: 5,
    cost: [1, 1, 1, 2, 2],
    effect: (r) => `+${20 * r} starting gold`,
    apply(mods, rank) {
      mods.startGold += 20 * rank;
    },
  },
  {
    id: 'bountyHunter',
    name: 'Bounty Hunter',
    desc: 'Enemies drop +3% more gold per rank.',
    icon: '🪙',
    category: 'economy',
    maxRank: 4,
    cost: [1, 2, 2, 3],
    effect: (r) => `+${3 * r}% kill gold`,
    apply(mods, rank) {
      mods.bounty *= 1 + 0.03 * rank;
    },
  },
  {
    id: 'spoilsOfWar',
    name: 'Spoils of War',
    desc: 'Wave-clear bonuses pay +10% per rank.',
    icon: '🎁',
    category: 'economy',
    maxRank: 3,
    cost: [1, 1, 2],
    effect: (r) => `+${10 * r}% wave bonus gold`,
    apply(mods, rank) {
      mods.waveBonus *= 1 + 0.1 * rank;
    },
  },
  {
    id: 'daringCommander',
    name: 'Daring Commander',
    desc: 'Calling a wave early pays +20% bonus gold per rank.',
    icon: '📯',
    category: 'economy',
    maxRank: 3,
    cost: [1, 1, 2],
    effect: (r) => `+${20 * r}% early-call gold`,
    apply(mods, rank) {
      mods.earlyCall *= 1 + 0.2 * rank;
    },
  },
  {
    id: 'salvageCrews',
    name: 'Salvage Crews',
    desc: 'Selling a tower refunds +4% more of its value per rank.',
    icon: '♻️',
    category: 'economy',
    maxRank: 3,
    cost: [1, 1, 2],
    effect: (r) => `+${4 * r}% sell refund`,
    apply(mods, rank) {
      mods.sellRatio = Math.min(0.95, mods.sellRatio + 0.04 * rank);
    },
  },
  {
    id: 'aetherDividends',
    name: 'Aether Dividends',
    desc: 'Each cleared wave pays 1% interest per rank on your banked gold.',
    icon: '🏦',
    category: 'economy',
    maxRank: 3,
    cost: [2, 2, 3],
    requires: ['startGold'],
    effect: (r) => `${r}% interest per cleared wave`,
    apply(mods, rank) {
      mods.interest += 0.01 * rank;
    },
  },
  {
    id: 'masonsGuild',
    name: "Masons' Guild",
    desc: 'All towers and tower upgrades cost 2% less per rank.',
    icon: '🧱',
    category: 'economy',
    maxRank: 3,
    cost: [2, 2, 3],
    requires: ['salvageCrews'],
    effect: (r) => `−${2 * r}% tower costs`,
    apply(mods, rank) {
      mulMap(mods.towerCost, 'all', 1 - 0.02 * rank);
    },
  },
  {
    id: 'royalTreasury',
    name: 'Royal Treasury',
    desc: 'Keystone: +40 starting gold and +5% kill gold.',
    icon: '👑',
    category: 'economy',
    capstone: true,
    maxRank: 1,
    cost: [3],
    requires: ['aetherDividends', 'bountyHunter'],
    effect: () => '+40 starting gold, +5% kill gold',
    apply(mods) {
      mods.startGold += 40;
      mods.bounty *= 1.05;
    },
  },

  // ================================================================== DEFENSE
  {
    id: 'coreBulwark',
    name: 'Core Bulwark',
    desc: 'The Aether Core can absorb +1 extra leak per rank.',
    icon: '💎',
    category: 'defense',
    maxRank: 4,
    cost: [1, 1, 2, 2],
    effect: (r) => `+${r} lives`,
    apply(mods, rank) {
      mods.lives += rank;
    },
  },
  {
    id: 'honedArsenal',
    name: 'Honed Arsenal',
    desc: 'Every tower deals +2% damage per rank.',
    icon: '⚔️',
    category: 'defense',
    maxRank: 4,
    cost: [2, 2, 2, 3],
    effect: (r) => `+${2 * r}% tower damage`,
    apply(mods, rank) {
      mulMap(mods.towerDamage, 'all', 1 + 0.02 * rank);
    },
  },
  {
    id: 'eagleEye',
    name: 'Eagle Eye',
    desc: 'Every tower gains +2% range per rank.',
    icon: '🦅',
    category: 'defense',
    maxRank: 3,
    cost: [2, 2, 3],
    effect: (r) => `+${2 * r}% tower range`,
    apply(mods, rank) {
      mulMap(mods.towerRange, 'all', 1 + 0.02 * rank);
    },
  },
  {
    id: 'clockworkGears',
    name: 'Clockwork Gears',
    desc: 'Every tower attacks +2% faster per rank.',
    icon: '⚙️',
    category: 'defense',
    maxRank: 3,
    cost: [2, 3, 3],
    requires: ['honedArsenal'],
    effect: (r) => `+${2 * r}% attack speed`,
    apply(mods, rank) {
      mulMap(mods.towerRate, 'all', 1 + 0.02 * rank);
    },
  },
  {
    id: 'hinderingGlyphs',
    name: 'Hindering Glyphs',
    desc: 'Runes carved into the roads slow every enemy by 2% per rank.',
    icon: '⛓️',
    category: 'defense',
    maxRank: 2,
    cost: [3, 4],
    requires: ['coreBulwark'],
    effect: (r) => `−${2 * r}% enemy speed`,
    apply(mods, rank) {
      mods.enemySpeed *= 1 - 0.02 * rank;
    },
  },
  {
    id: 'witheringWard',
    name: 'Withering Ward',
    desc: 'The Core’s aura saps the swarm: enemies spawn with 2% less health per rank.',
    icon: '🥀',
    category: 'defense',
    maxRank: 2,
    cost: [3, 4],
    requires: ['honedArsenal'],
    effect: (r) => `−${2 * r}% enemy health`,
    apply(mods, rank) {
      mods.enemyHp *= 1 - 0.02 * rank;
    },
  },
  {
    id: 'aegis',
    name: 'Aegis of the Core',
    desc: 'Keystone: +2 lives, and enemies move a further 1% slower.',
    icon: '🔰',
    category: 'defense',
    capstone: true,
    maxRank: 1,
    cost: [4],
    requires: ['coreBulwark', 'hinderingGlyphs'],
    effect: () => '+2 lives, −1% enemy speed',
    apply(mods) {
      mods.lives += 2;
      mods.enemySpeed *= 0.99;
    },
  },

  // ================================================================== TOWERS (one specialization per tower)
  spec('ballista', 'Tempered Bolts', '🏹', { dmg: 0.04, rate: 0.03 }, 'Steel-tipped bolts and oiled winches for your Ballistae.'),
  spec('cannon', 'Black Powder', '💣', { dmg: 0.04, range: 0.03 }, 'A hotter powder mix: Cannons hit harder and lob further.'),
  spec('frost', 'Deep Chill', '❄️', { dmg: 0.04, range: 0.03, cost: 0.03 }, 'Frost Spires draw cold from deeper below.'),
  spec('tesla', 'Superconductors', '⚡', { dmg: 0.04, rate: 0.03 }, 'Silver-wound coils for your Tesla Coils.'),
  spec('flame', 'Dragonfire Oil', '🔥', { dmg: 0.045, range: 0.02 }, 'Flame Braziers burn hotter and reach further.'),
  spec('mortar', 'Siege Engineers', '🎯', { dmg: 0.04, rate: 0.03 }, 'Veteran crews reload your Mortars faster.'),
  spec('prism', 'Polished Lenses', '🔆', { dmg: 0.04, range: 0.03 }, 'Flawless crystal lenses for your Prism Lenses.'),
  spec('venom', 'Virulent Strains', '🧪', { dmg: 0.045, range: 0.02 }, 'Venom Hives brew deadlier poison.'),
  spec('mine', 'Aether Veins', '💰', { income: 0.06, cost: 0.03 }, 'Aether Mines tap richer veins.'),
  spec('beacon', 'Resonant Crystals', '🔮', { range: 0.05, cost: 0.03 }, 'Arcane Beacons project their aura further.'),
  spec('railgun', 'Magnetic Rails', '🔫', { dmg: 0.04, rate: 0.03 }, 'Superconducting rails for your Railguns.'),
  spec('vortex', 'Event Horizon', '🌀', { range: 0.04, rate: 0.03, cost: 0.03 }, 'Gravity Wells pull from further away, more often.'),
  spec('missile', 'Guidance Systems', '🚀', { dmg: 0.04, range: 0.03 }, 'Skyhammer missiles lock on from further out.'),
  doctrine('siegeDoctrine', 'Siege Doctrine', '🏯', ['ballista', 'cannon', 'mortar', 'missile'], { dmg: 0.03, range: 0.02 }, 'Drill Ballistae, Cannons, Mortars and Skyhammers as one great battery.'),
  doctrine('elementalDoctrine', 'Elemental Doctrine', '🌋', ['frost', 'flame', 'tesla', 'venom'], { dmg: 0.03, range: 0.02 }, 'Attune Frost Spires, Flame Braziers, Tesla Coils and Venom Hives to the elements.'),
  doctrine('aetherDoctrine', 'Aether Doctrine', '🔭', ['prism', 'railgun', 'vortex', 'beacon'], { dmg: 0.03, range: 0.02 }, 'Refine the aether cores of Prism Lenses, Railguns, Gravity Wells and Beacons.'),

  // ================================================================== SPELLS
  {
    id: 'arcaneFocus',
    name: 'Arcane Focus',
    desc: 'Spells and hero abilities recharge 4% faster per rank.',
    icon: '⏳',
    category: 'spells',
    maxRank: 4,
    cost: [1, 2, 2, 3],
    effect: (r) => `−${4 * r}% cooldowns`,
    apply(mods, rank) {
      mods.spellCooldown *= 1 - 0.04 * rank;
    },
  },
  {
    id: 'spellweaving',
    name: 'Spellweaving',
    desc: 'Spells are 5% more powerful per rank.',
    icon: '✨',
    category: 'spells',
    maxRank: 4,
    cost: [1, 2, 2, 3],
    effect: (r) => `+${5 * r}% spell power`,
    apply(mods, rank) {
      mods.spellPower *= 1 + 0.05 * rank;
    },
  },
  {
    id: 'leylineAttunement',
    name: 'Leyline Attunement',
    desc: 'Keystone: +5% spell power and 5% faster cooldowns.',
    icon: '🌌',
    category: 'spells',
    capstone: true,
    maxRank: 1,
    cost: [4],
    requires: ['arcaneFocus', 'spellweaving'],
    effect: () => '+5% spell power, −5% cooldowns',
    apply(mods) {
      mods.spellPower *= 1.05;
      mods.spellCooldown *= 0.95;
    },
  },

  // ================================================================== HERO
  {
    id: 'battleDrills',
    name: 'Battle Drills',
    desc: 'Your hero gains +8% experience per rank.',
    icon: '📜',
    category: 'hero',
    maxRank: 3,
    cost: [1, 1, 2],
    effect: (r) => `+${8 * r}% hero XP`,
    apply(mods, rank) {
      mods.heroXp *= 1 + 0.08 * rank;
    },
  },
  {
    id: 'heroicMight',
    name: 'Heroic Might',
    desc: 'Your hero deals +5% damage per rank.',
    icon: '🗡️',
    category: 'hero',
    maxRank: 4,
    cost: [1, 2, 2, 3],
    effect: (r) => `+${5 * r}% hero damage`,
    apply(mods, rank) {
      mods.heroDamage *= 1 + 0.05 * rank;
    },
  },
  {
    id: 'seasonedVeteran',
    name: 'Seasoned Veteran',
    desc: 'Your hero starts every battle 1 level higher per rank.',
    icon: '🎖️',
    category: 'hero',
    maxRank: 2,
    cost: [3, 3],
    requires: ['battleDrills'],
    effect: (r) => `hero starts at level ${1 + r}`,
    apply(mods, rank) {
      mods.heroStartLevel = (mods.heroStartLevel || 0) + rank;
    },
  },
  {
    id: 'legendsMantle',
    name: "Legend's Mantle",
    desc: 'Keystone: +5% hero damage and +5% hero experience.',
    icon: '🦸',
    category: 'hero',
    capstone: true,
    maxRank: 1,
    cost: [4],
    requires: ['heroicMight', 'battleDrills'],
    effect: () => '+5% hero damage, +5% hero XP',
    apply(mods) {
      mods.heroDamage *= 1.05;
      mods.heroXp *= 1.05;
    },
  },
];

export const UPGRADES_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

/** upgrade ids renamed between save versions (old -> new), used by Profile migrations */
export const RENAMED_UPGRADES = { ballistaDmg: 'spec_ballista' };

export function getUpgrade(id) {
  return UPGRADES_BY_ID[id] || null;
}

/** stars needed to buy rank `rank + 1` (rank = current rank) */
export function rankCost(u, rank) {
  return u.cost[rank] ?? u.cost[u.cost.length - 1];
}

/** total stars spent to reach `rank` */
export function costToRank(u, rank) {
  let n = 0;
  for (let r = 0; r < Math.min(rank, u.maxRank); r++) n += rankCost(u, r);
  return n;
}

/** stars needed to max out every upgrade */
export function totalTreeCost() {
  return UPGRADES.reduce((n, u) => n + costToRank(u, u.maxRank), 0);
}

/** human readable effect at `rank` ('' at rank 0) */
export function upgradeEffect(u, rank) {
  if (!u || !(rank > 0)) return '';
  try {
    return u.effect ? String(u.effect(rank)) : '';
  } catch {
    return '';
  }
}
