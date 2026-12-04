/**
 * LEVEL REGISTRY. Each world has its own file exporting an array of level definitions.
 * See ARCHITECTURE.md "Level format".
 */
import { WORLD1_LEVELS } from './world1.js';
import { WORLD2_LEVELS } from './world2.js';
import { WORLD3_LEVELS } from './world3.js';
import { WORLD4_LEVELS } from './world4.js';
import { WORLD5_LEVELS } from './world5.js';
import { ENDLESS_LEVELS } from './endless.js';

export const LEVELS = [...WORLD1_LEVELS, ...WORLD2_LEVELS, ...WORLD3_LEVELS, ...WORLD4_LEVELS, ...WORLD5_LEVELS, ...ENDLESS_LEVELS];

export const LEVELS_BY_ID = Object.fromEntries(LEVELS.map((l) => [l.id, l]));

/** campaign levels of world `w` (0-based) in order */
export function levelsOfWorld(w) {
  return LEVELS.filter((l) => l.world === w && !l.endless && !l.hidden).sort((a, b) => a.index - b.index);
}

/** endless maps */
export function endlessLevels() {
  return LEVELS.filter((l) => l.endless);
}

export function getLevel(id) {
  return LEVELS_BY_ID[id] || null;
}
