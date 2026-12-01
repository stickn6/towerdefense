/**
 * DAILY CHALLENGE (placeholder — the levels pass implements a procedural map generator).
 * generateDaily(dateKey 'YYYY-MM-DD') => { level, mutators: [{ id, name, desc }], extraMods: modSpec }
 */
import { LEVELS } from './levels/index.js';
import { hashString } from '../core/rng.js';

export function todayKey(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

export function generateDaily(dateKey = todayKey()) {
  const campaign = LEVELS.filter((l) => !l.endless);
  const base = campaign[hashString(dateKey) % campaign.length];
  const level = { ...base, id: 'daily-' + dateKey, name: `Daily: ${base.name}` };
  return { level, mutators: [{ id: 'tough', name: 'Thick Skins', desc: 'Enemies have +25% health.' }], extraMods: { enemyHp: 1.25 } };
}
