import { SpellDefs } from './registry.js';

/**
 * Player spells (equipped loadout). Spell defs live in src/content/spells.js (SpellDefs registry):
 * {
 *   id, name, icon, desc, color,
 *   cooldown,                       // seconds
 *   targeting: 'point' | 'none',    // 'point' requires a map position
 *   radius?,                        // for the targeting preview
 *   initialCooldown?,               // fraction of cooldown at level start (default 0.5)
 *   cast(game, x, z, power) -> false to cancel,   // power = mods.spellPower
 *   unlock?: { level: 'w1l3' } | { stars: n }
 * }
 */
export class SpellBook {
  constructor(game, ids = []) {
    this.game = game;
    this.slots = ids
      .map((id) => SpellDefs[id])
      .filter(Boolean)
      .map((def) => ({
        id: def.id,
        def,
        cooldown: def.cooldown * (def.initialCooldown ?? 0.5) * (game.mods.spellCooldown ?? 1),
        casts: 0,
      }));
  }

  maxCooldown(slot) {
    return slot.def.cooldown * (this.game.mods.spellCooldown ?? 1);
  }

  ready(i) {
    const s = this.slots[i];
    return !!s && s.cooldown <= 0;
  }

  cast(i, x, z) {
    const s = this.slots[i];
    const g = this.game;
    if (!s || g.state === 'won' || g.state === 'lost') return false;
    if (g.state === 'ready') {
      // cooldowns only run once the battle has started (Game.update), so nothing is castable before it
      g.emit('actionFailed', { action: 'spell', reason: 'Spells charge once the battle starts' });
      return false;
    }
    if (s.cooldown > 0) return false;
    const ok = s.def.cast(g, x, z, g.mods.spellPower ?? 1);
    if (ok === false) return false;
    s.cooldown = this.maxCooldown(s);
    s.casts++;
    g.stats.spellsCast++;
    g.emit('spellCast', { id: s.id, def: s.def, x, z });
    return true;
  }

  /** ticked by Game.update only while the battle is running (state 'playing') */
  update(dt) {
    for (const s of this.slots) if (s.cooldown > 0) s.cooldown = Math.max(0, s.cooldown - dt);
  }
}
