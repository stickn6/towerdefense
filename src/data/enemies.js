/**
 * ENEMY ROSTER. See ARCHITECTURE.md "Enemy definition".
 * speed: tiles / second.  armor: physical damage reduction 0..0.9.  resist: { fire: 0.5, ... } (-1..0.95)
 * abilities: names (or { id, ...params }) of EnemyAbilities implemented in src/content/enemies/*.
 * world: index of the world where the enemy is introduced (codex ordering / endless pools).
 */
export const ENEMIES = {
  // ------------------------------------------------------------------ common
  scuttler: {
    id: 'scuttler', name: 'Scuttler', world: 0,
    desc: 'A skittering husk-beetle. Weak alone, dangerous in numbers.',
    hp: 32, speed: 1.1, armor: 0, bounty: 4, size: 0.75, color: '#7a9a3a',
  },
  runner: {
    id: 'runner', name: 'Skitter', world: 0,
    desc: 'A fast, fragile lizard that sprints past slow defenses.',
    hp: 20, speed: 2.0, armor: 0, bounty: 3, size: 0.65, color: '#d4a55a',
  },
  brute: {
    id: 'brute', name: 'Bramble Brute', world: 0,
    desc: 'A hulking brute with bark-like hide. Resists physical damage.',
    hp: 140, speed: 0.75, armor: 0.3, bounty: 12, size: 1.25, color: '#6d4c41', lifeCost: 2,
  },
  swarmling: {
    id: 'swarmling', name: 'Gnatling', world: 0,
    desc: 'Tiny buzzing pests that come in huge swarms.',
    hp: 11, speed: 1.45, armor: 0, bounty: 1, size: 0.45, color: '#c0ca33',
  },
  wisp: {
    id: 'wisp', name: 'Wisp', world: 0, flying: true,
    desc: 'A drifting spirit. Flies over the path — only anti-air towers can hit it.',
    hp: 28, speed: 1.25, armor: 0, bounty: 5, size: 0.7, color: '#80deea',
  },
  shieldbearer: {
    id: 'shieldbearer', name: 'Bulwark', world: 0,
    desc: 'Carries a magical shield that absorbs damage until broken.',
    hp: 70, shield: 70, speed: 0.85, armor: 0.1, bounty: 9, size: 1.0, color: '#90a4ae',
    abilities: [{ id: 'shieldRegen', delay: 4, rate: 0.1 }],
  },
  shaman: {
    id: 'shaman', name: 'Mender', world: 0,
    desc: 'Periodically heals nearby allies.',
    hp: 60, speed: 0.9, armor: 0, bounty: 10, size: 0.9, color: '#66bb6a',
    resist: { arcane: 0.2 },
    abilities: [{ id: 'healAura', radius: 2.2, amount: 0.12, interval: 3 }],
  },
  splitter: {
    id: 'splitter', name: 'Blobber', world: 1,
    desc: 'A wobbling ooze that splits into two Bloblings when destroyed.',
    hp: 85, speed: 0.85, armor: 0, bounty: 6, size: 1.05, color: '#ab47bc',
    resist: { poison: 0.5 },
    abilities: [{ id: 'split', into: 'splitling', count: 2 }],
  },
  splitling: {
    id: 'splitling', name: 'Blobling', world: 1,
    desc: 'A small ooze shed by a Blobber.',
    hp: 26, speed: 1.25, armor: 0, bounty: 2, size: 0.55, color: '#ce93d8',
    resist: { poison: 0.5 },
  },
  phantom: {
    id: 'phantom', name: 'Shade', world: 1, stealth: true,
    desc: 'Invisible unless revealed by an Arcane Beacon or area damage.',
    hp: 50, speed: 1.3, armor: 0, bounty: 8, size: 0.85, color: '#5e35b1',
    resist: { arcane: 0.3 },
  },
  ironclad: {
    id: 'ironclad', name: 'Ironhide', world: 1,
    desc: 'Encased in thick plates. Very resistant to physical damage, weak to lightning.',
    hp: 170, speed: 0.65, armor: 0.6, bounty: 14, size: 1.15, color: '#78909c', lifeCost: 2,
    resist: { lightning: -0.4 },
  },
  spellward: {
    id: 'spellward', name: 'Runeward', world: 1,
    desc: 'Etched with runes that dampen magic. Resists fire, ice, lightning and arcane.',
    hp: 110, speed: 0.9, armor: 0, bounty: 11, size: 1.0, color: '#26a69a',
    resist: { fire: 0.55, ice: 0.55, lightning: 0.55, arcane: 0.55, poison: 0.3 },
  },
  burrower: {
    id: 'burrower', name: 'Tunneler', world: 1,
    desc: 'Periodically burrows underground where it cannot be hit.',
    hp: 90, speed: 1.0, armor: 0.15, bounty: 9, size: 0.95, color: '#a1887f',
    abilities: [{ id: 'burrow', interval: 5, duration: 2, speedMul: 1.4 }],
  },
  broodmother: {
    id: 'broodmother', name: 'Broodmother', world: 2,
    desc: 'Spawns swarms of Gnatlings as she marches.',
    hp: 260, speed: 0.6, armor: 0.15, bounty: 20, size: 1.4, color: '#8d6e63', lifeCost: 3,
    abilities: [{ id: 'summon', enemy: 'swarmling', count: 3, interval: 5 }],
  },
  troll: {
    id: 'troll', name: 'Mossback Troll', world: 2,
    desc: 'Regenerates rapidly when not taking damage. Burn it down fast — fire stops regeneration.',
    hp: 190, speed: 0.8, armor: 0.1, bounty: 15, size: 1.3, color: '#558b2f', lifeCost: 2,
    abilities: [{ id: 'regen', rate: 0.05, delay: 1.5 }],
  },
  charger: {
    id: 'charger', name: 'Rampager', world: 2,
    desc: 'Charges forward in bursts of terrifying speed.',
    hp: 110, speed: 0.9, armor: 0.2, bounty: 10, size: 1.05, color: '#d84315',
    abilities: [{ id: 'dash', interval: 4, duration: 1.0, power: 1.8 }],
  },
  frostborn: {
    id: 'frostborn', name: 'Frostborn', world: 2,
    desc: 'Born of the glacier. Immune to slows and freezing, resists ice.',
    hp: 120, speed: 1.0, armor: 0.2, bounty: 11, size: 1.05, color: '#b3e5fc',
    resist: { ice: 0.8, fire: -0.3 }, immune: ['slow', 'freeze'],
  },
  gargoyle: {
    id: 'gargoyle', name: 'Gargoyle', world: 2, flying: true,
    desc: 'A stone-skinned flyer. Armored and tough.',
    hp: 120, speed: 0.95, armor: 0.45, bounty: 12, size: 1.0, color: '#757575',
  },
  harpy: {
    id: 'harpy', name: 'Harpy', world: 1, flying: true,
    desc: 'Fast, shrieking flyers that come in flocks.',
    hp: 26, speed: 1.9, armor: 0, bounty: 4, size: 0.7, color: '#f48fb1',
  },
  juggernaut: {
    id: 'juggernaut', name: 'Juggernaut', world: 3,
    desc: 'An unstoppable siege beast. Cannot be stunned. Costs 4 lives if it gets through.',
    hp: 750, speed: 0.45, armor: 0.45, bounty: 45, size: 1.8, color: '#4e342e', lifeCost: 4,
    immune: ['stun', 'freeze'], ccResist: 0.4,
  },
  wraith: {
    id: 'wraith', name: 'Wraith', world: 3,
    desc: 'Periodically phases out of reality, becoming immune to physical damage.',
    hp: 95, speed: 1.15, armor: 0, bounty: 10, size: 0.95, color: '#b39ddb',
    abilities: [{ id: 'phase', interval: 5, duration: 1.8 }],
  },
  saboteur: {
    id: 'saboteur', name: 'Sparkjack', world: 3,
    desc: 'A crackling gremlin. When destroyed it releases an EMP that disables nearby towers for 3s.',
    hp: 70, speed: 1.35, armor: 0, bounty: 9, size: 0.8, color: '#ffca28',
    resist: { lightning: 0.7 },
    abilities: [{ id: 'empOnDeath', radius: 1.8, duration: 3 }],
  },
  golem: {
    id: 'golem', name: 'Prism Golem', world: 3,
    desc: 'Adapts: gains resistance to whichever damage type hit it last.',
    hp: 240, speed: 0.7, armor: 0.2, bounty: 18, size: 1.35, color: '#ba68c8', lifeCost: 2,
    abilities: [{ id: 'adapt', amount: 0.5 }],
  },
  shardling: {
    id: 'shardling', name: 'Shardling', world: 3,
    desc: 'A sliver of living crystal.',
    hp: 40, speed: 1.4, armor: 0.3, bounty: 3, size: 0.55, color: '#e1bee7',
  },
  voidling: {
    id: 'voidling', name: 'Voidling', world: 4,
    desc: 'Blinks forward through the void every few seconds.',
    hp: 80, speed: 1.0, armor: 0.1, bounty: 9, size: 0.85, color: '#311b92',
    resist: { arcane: 0.4 },
    abilities: [{ id: 'blink', interval: 4, distance: 1.6 }],
  },
  siphoner: {
    id: 'siphoner', name: 'Siphoner', world: 4,
    desc: 'If it reaches your core it steals 25 gold as well as a life.',
    hp: 85, speed: 1.6, armor: 0, bounty: 10, size: 0.8, color: '#00bfa5',
    abilities: [{ id: 'stealGold', amount: 25 }],
  },
  voidmoth: {
    id: 'voidmoth', name: 'Void Moth', world: 4, flying: true, stealth: true,
    desc: 'An invisible flyer from beyond. Requires detection and anti-air.',
    hp: 70, speed: 1.3, armor: 0, bounty: 9, size: 0.85, color: '#7e57c2',
  },

  // ------------------------------------------------------------------ bosses
  boss_thornback: {
    id: 'boss_thornback', name: 'Thornback Behemoth', world: 0, boss: true,
    desc: 'An ancient beast of the Vale. Regenerates, summons Scuttlers and its roar hastens allies.',
    hp: 2600, speed: 0.42, armor: 0.3, bounty: 250, size: 2.4, color: '#33691e', lifeCost: 10, ccResist: 0.5,
    abilities: [{ id: 'regen', rate: 0.006, delay: 0 }, { id: 'summon', enemy: 'scuttler', count: 4, interval: 8 }, { id: 'warcry', interval: 10, radius: 3, power: 0.4, duration: 3 }],
  },
  boss_sandwyrm: {
    id: 'boss_sandwyrm', name: 'Dune Wyrm', world: 1, boss: true,
    desc: 'Burrows through the sand, surfacing to unleash Skitters.',
    hp: 4200, speed: 0.5, armor: 0.35, bounty: 320, size: 2.4, color: '#c8a165', lifeCost: 10, ccResist: 0.5,
    abilities: [{ id: 'burrow', interval: 7, duration: 3, speedMul: 1.6 }, { id: 'summon', enemy: 'runner', count: 4, interval: 7 }],
  },
  boss_rime: {
    id: 'boss_rime', name: 'Rime Colossus', world: 2, boss: true,
    desc: 'Its frozen breath encases nearby towers in ice, disabling them.',
    hp: 6500, speed: 0.4, armor: 0.4, bounty: 400, size: 2.6, color: '#81d4fa', lifeCost: 12, ccResist: 0.6,
    resist: { ice: 0.9, fire: -0.25 }, immune: ['slow', 'freeze'],
    abilities: [{ id: 'freezeTowers', interval: 9, radius: 3, duration: 3.5 }],
  },
  boss_prism: {
    id: 'boss_prism', name: 'Prismatic Titan', world: 3, boss: true,
    desc: 'Adapts to damage types, raises crystal shields and sheds Shardlings.',
    hp: 9000, speed: 0.38, armor: 0.3, bounty: 500, size: 2.6, color: '#ce93d8', lifeCost: 15, ccResist: 0.6,
    abilities: [{ id: 'adapt', amount: 0.45 }, { id: 'crystalShield', interval: 12, amount: 0.15 }, { id: 'summon', enemy: 'shardling', count: 3, interval: 6 }],
  },
  boss_herald: {
    id: 'boss_herald', name: 'The Void Herald', world: 4, boss: true,
    desc: 'Master of the Shattered Void. Blinks through space, summons Shades and grows stronger as it weakens.',
    hp: 14000, speed: 0.4, armor: 0.3, bounty: 800, size: 2.8, color: '#4a148c', lifeCost: 20, ccResist: 0.65,
    resist: { arcane: 0.4 },
    abilities: [{ id: 'blink', interval: 6, distance: 2.5 }, { id: 'summon', enemy: 'phantom', count: 3, interval: 7 }, { id: 'enrage', threshold: 0.4, speed: 1.5 }],
  },
};

export const ENEMY_ORDER = Object.keys(ENEMIES);
