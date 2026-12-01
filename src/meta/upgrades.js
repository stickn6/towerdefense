import { mulMap } from '../sim/mods.js';

/**
 * STAR UPGRADES (permanent meta progression bought with stars).
 * { id, name, desc, icon, category, maxRank, cost: [stars per rank], requires?: [ids],
 *   apply(mods, rank) }   -- mutate mods (see src/sim/mods.js)
 * (Placeholder: expanded by the meta progression pass.)
 */
export const UPGRADES = [
  {
    id: 'startGold',
    name: 'War Chest',
    desc: '+30 starting gold per rank.',
    icon: '💰',
    category: 'economy',
    maxRank: 3,
    cost: [1, 2, 3],
    apply(mods, rank) {
      mods.startGold += 30 * rank;
    },
  },
  {
    id: 'ballistaDmg',
    name: 'Tempered Bolts',
    desc: 'Ballistae deal +8% damage per rank.',
    icon: '🏹',
    category: 'towers',
    maxRank: 3,
    cost: [1, 2, 3],
    apply(mods, rank) {
      mulMap(mods.towerDamage, 'ballista', 1 + 0.08 * rank);
    },
  },
];
