import { HeroDefs } from '../sim/registry.js';

/**
 * HEROES. See src/sim/Hero.js for the definition format.
 * (Placeholder roster: expanded by the heroes & spells pass.)
 */
HeroDefs.kael = {
  id: 'kael',
  name: 'Kael',
  title: 'the Stormcaller',
  desc: 'A battle-mage who hurls lightning. Strong against groups of flyers.',
  color: '#ffe95c',
  icon: '⚡',
  model: 'kael',
  speed: 2.4,
  damage: 14,
  range: 2.6,
  rate: 1.0,
  damageType: 'lightning',
  air: true,
  ground: true,
  attack: 'projectile',
  projectile: { type: 'bullet', speed: 14, visual: { model: 'orb', color: '#ffe95c', size: 0.9 } },
  growth: { damage: 0.14, range: 0.02, rate: 0.03 },
  maxLevel: 10,
  ability: {
    name: 'Thunderclap',
    desc: 'Calls down a lightning storm that damages and stuns enemies in an area.',
    icon: '🌩️',
    cooldown: 22,
    targeting: 'point',
    radius: 1.8,
    cast(game, hero, x, z) {
      const dmg = 60 * hero.stats.abilityPower;
      for (const e of game.enemiesInRadius(x, z, 1.8, { includeHidden: true })) {
        game.hitEnemy(e, { damage: dmg, type: 'lightning', source: hero, statuses: [{ id: 'stun', duration: 1.2 }] });
      }
      game.fx('lightning', { x, z, radius: 1.8, color: '#ffe95c' });
      game.fx('shake', { amount: 0.3 });
    },
  },
};
