import { COMBAT } from './combat.js';
import { GAME, GAME_COMBAT_HOOKS } from './game.js';

/**
 * The complete SFX registry: name -> { fn(voice, opts), vol, gap, max, prio, vary, rev, ui?, duck?, duckTime? }.
 * See combat.js for the field meanings. AudioEngine.play(name, opts) looks names up here.
 */
export const SOUNDS = { ...COMBAT, ...GAME };
Object.assign(GAME_COMBAT_HOOKS, COMBAT);

for (const k in SOUNDS) {
  const d = SOUNDS[k];
  d.name = k;
  d.vol ??= 0.5;
  d.gap ??= 0;
  d.max ??= 4;
  d.prio ??= 1;
  d.vary ??= [0, 0];
  d.rev ??= 0.1;
}

export const SOUND_NAMES = Object.keys(SOUNDS);
