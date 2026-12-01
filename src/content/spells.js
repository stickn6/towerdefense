import { SpellDefs } from '../sim/registry.js';

/**
 * PLAYER SPELLS. See src/sim/SpellBook.js for the definition format.
 * (Placeholder roster: expanded by the heroes & spells pass.)
 */
SpellDefs.meteor = {
  id: 'meteor',
  name: 'Meteor Strike',
  icon: '☄️',
  color: '#ff7a2e',
  desc: 'Call down a meteor that deals heavy fire damage in an area and burns survivors.',
  cooldown: 40,
  targeting: 'point',
  radius: 1.6,
  cast(game, x, z, power) {
    const delay = 0.8;
    game.fx('meteor', { x, z, radius: 1.6, delay, color: '#ff7a2e' });
    game.addZone({
      x,
      z,
      radius: 1.6,
      duration: delay + 0.01,
      interval: delay,
      visual: { kind: 'target', color: '#ff7a2e' },
      onTick(zone, inside, g) {
        for (const e of g.enemiesInRadius(x, z, 1.6, { includeHidden: true, air: true }))
          g.hitEnemy(e, { damage: 220 * power, type: 'fire', statuses: [{ id: 'burn', dps: 20 * power, duration: 4 }] });
        g.fx('explosion', { x, y: 0.2, z, radius: 1.8, color: '#ff7a2e' });
        g.fx('shake', { amount: 0.5 });
      },
    });
  },
};

SpellDefs.frostNova = {
  id: 'frostNova',
  name: 'Frost Nova',
  icon: '🧊',
  color: '#8fe3ff',
  desc: 'Freeze every enemy in a wide area for 3 seconds.',
  cooldown: 45,
  targeting: 'point',
  radius: 2.4,
  cast(game, x, z, power) {
    for (const e of game.enemiesInRadius(x, z, 2.4, { includeHidden: true, air: true })) {
      game.hitEnemy(e, { damage: 30 * power, type: 'ice', statuses: [{ id: 'freeze', duration: 3 * power }] });
    }
    game.fx('nova', { x, z, radius: 2.4, color: '#8fe3ff' });
  },
};
