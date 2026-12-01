/**
 * Unlock bookkeeping for the results screen: snapshot what is unlocked before a level,
 * then diff afterwards to celebrate new worlds / levels / heroes / spells.
 */
import { LEVELS, getLevel } from '../data/levels/index.js';
import { WORLDS } from '../data/worlds.js';
import { HeroDefs, SpellDefs } from '../sim/registry.js';
import { ACHIEVEMENTS } from '../meta/achievements.js';

export function snapshotUnlocks(profile) {
  const s = { worlds: new Set(), levels: new Set(), heroes: new Set(), spells: new Set() };
  try {
    for (let w = 0; w < WORLDS.length; w++) if (profile.isWorldUnlocked(w)) s.worlds.add(w);
    for (const l of LEVELS) if (profile.isLevelUnlocked(l.id)) s.levels.add(l.id);
    for (const d of Object.values(HeroDefs)) if (profile.isUnlocked(d.unlock)) s.heroes.add(d.id);
    for (const d of Object.values(SpellDefs)) if (profile.isUnlocked(d.unlock)) s.spells.add(d.id);
  } catch (err) {
    console.warn('[UI] unlock snapshot failed', err);
  }
  return s;
}

/** -> [{ kind, icon, name, desc }] newly unlocked since `before` */
export function diffUnlocks(profile, before) {
  if (!before) return [];
  const now = snapshotUnlocks(profile);
  const out = [];
  for (const w of now.worlds)
    if (!before.worlds.has(w) && WORLDS[w]) out.push({ kind: 'World', icon: WORLDS[w].icon, name: WORLDS[w].name, desc: WORLDS[w].subtitle });
  for (const id of now.levels) {
    if (before.levels.has(id)) continue;
    const l = getLevel(id);
    if (!l || now.worlds.has(l.world) !== before.worlds.has(l.world)) continue; // covered by the world entry
    out.push({ kind: l.endless ? 'Endless map' : 'Level', icon: l.endless ? '♾️' : '🗺️', name: l.name, desc: l.endless ? 'Survive the endless swarm' : `Level ${l.world + 1}-${l.index + 1}` });
  }
  for (const id of now.heroes)
    if (!before.heroes.has(id)) {
      const d = HeroDefs[id];
      out.push({ kind: 'Hero', icon: d.icon || '🦸', name: d.name, desc: d.title || '' });
    }
  for (const id of now.spells)
    if (!before.spells.has(id)) {
      const d = SpellDefs[id];
      out.push({ kind: 'Spell', icon: d.icon || '✨', name: d.name, desc: '' });
    }
  return out;
}

/** human-readable unlock condition ({ level } | { stars } | { achievement }) */
export function unlockText(cond) {
  if (!cond) return '';
  const parts = [];
  if (cond.level) {
    const l = getLevel(cond.level);
    parts.push(l ? `Clear ${l.world + 1}-${l.index + 1} ${l.name}` : `Clear level ${cond.level}`);
  }
  if (cond.stars) parts.push(`Collect ${cond.stars} ★`);
  if (cond.achievement) {
    const a = ACHIEVEMENTS.find((x) => x.id === cond.achievement);
    parts.push(`Achievement: ${a ? a.name : cond.achievement}`);
  }
  return parts.join(' · ');
}
