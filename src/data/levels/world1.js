/** World 1 — Verdant Vale (placeholder content; expanded by the levels pass) */
export const WORLD1_LEVELS = [
  {
    id: 'w1l1',
    world: 0,
    index: 0,
    name: 'Greenwood Crossing',
    desc: 'The swarm approaches the outer islands. Build Ballistae along the road.',
    size: [18, 11],
    paths: [
      [
        [-1, 2],
        [5, 2],
        [5, 7],
        [11, 7],
        [11, 3],
        [15, 3],
        [15, 8],
        [18, 8],
      ],
    ],
    nodes: [[8, 5]],
    decor: 0.06,
    startGold: 220,
    lives: 20,
    towers: ['ballista', 'cannon', 'frost', 'tesla', 'flame', 'mortar', 'prism', 'venom', 'mine', 'beacon', 'railgun', 'vortex', 'missile'],
    waves: [
      ['8 scuttler /1.2'],
      ['10 scuttler /0.9', '4 runner /0.8 +6'],
      ['12 scuttler /0.7', '3 wisp /1.5 +4'],
      { g: ['2 brute /3', '10 swarmling /0.3 +3', '6 runner /0.6 +8'], bonus: 30 },
      { g: ['1 boss_thornback +2', '10 scuttler /1 +5'], name: 'Boss', message: 'The Thornback Behemoth awakens!' },
    ],
    tips: ['Click a tower in the bottom bar, then click a grass tile to build it.', 'Enemies follow the road. Stop them before they reach the Aether Core!'],
  },
];
