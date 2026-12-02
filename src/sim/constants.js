/** Simulation-wide constants. The sim works in TILE UNITS: 1 unit == 1 grid tile.
 *  Tile (i, j) spans x in [i, i+1], z in [j, j+1]; its center is (i + 0.5, j + 0.5).
 *  y is height above the ground plane (ground == 0). */

export const SIM_DT = 1 / 60;
export const MAX_STEPS_PER_FRAME = 16;

/** altitude (tile units) at which flying enemies travel */
export const FLY_HEIGHT = 1.55;
/** default projectile hit height for ground enemies */
export const GROUND_HIT_HEIGHT = 0.35;

export const DAMAGE_TYPES = ['physical', 'fire', 'ice', 'lightning', 'poison', 'arcane', 'true'];

export const DAMAGE_TYPE_INFO = {
  physical: { name: 'Physical', color: '#e8d9b5', icon: '⚔' },
  fire: { name: 'Fire', color: '#ff7a2e', icon: '🔥' },
  ice: { name: 'Ice', color: '#8fe3ff', icon: '❄' },
  lightning: { name: 'Lightning', color: '#ffe95c', icon: '⚡' },
  poison: { name: 'Poison', color: '#8cff5a', icon: '☠' },
  arcane: { name: 'Arcane', color: '#c77dff', icon: '✦' },
  true: { name: 'True', color: '#ffffff', icon: '◆' },
};

export const TARGET_MODES = ['first', 'last', 'strong', 'weak', 'close'];
export const TARGET_MODE_NAMES = {
  first: 'First',
  last: 'Last',
  strong: 'Strongest',
  weak: 'Weakest',
  close: 'Closest',
};

/** tile types */
export const T = {
  VOID: 0, // no ground (island edge)
  GRASS: 1, // buildable
  PATH: 2,
  BLOCKED: 3, // rock / tree / decoration (not buildable)
  WATER: 4, // not buildable
  NODE: 5, // buildable power node: towers here get NODE_BONUS
};

export const NODE_BONUS = { damage: 1.15, range: 1.1 };

export const DEFAULT_SELL_RATIO = 0.7;
export const DEFAULT_WAVE_DELAY = 14; // seconds of countdown before the next wave auto-starts
export const FIRST_WAVE_DELAY = null; // null = wait for player to press "Start"
export const EARLY_CALL_GOLD_PER_SEC = 1.5; // bonus gold per second of countdown skipped

export const DIFFICULTIES = {
  casual: { id: 'casual', name: 'Casual', enemyHp: 0.75, enemySpeed: 0.95, startGold: 1.2, lives: 1.5, bounty: 1.1 },
  normal: { id: 'normal', name: 'Normal', enemyHp: 1, enemySpeed: 1, startGold: 1, lives: 1, bounty: 1 },
  veteran: { id: 'veteran', name: 'Veteran', enemyHp: 1.18, enemySpeed: 1.08, startGold: 0.9, lives: 0.5, bounty: 0.9 },
};
