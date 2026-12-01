/** Endless maps (one per world) — owned by the levels pass (worlds 4-5 + endless + daily). */
export const ENDLESS_LEVELS = [
  {
    id: 'w1e',
    world: 0,
    index: 99,
    endless: true,
    name: 'Vale Endless',
    desc: 'Survive as long as you can.',
    size: [20, 12],
    paths: [
      [
        [-1, 5],
        [4, 5],
        [4, 1],
        [9, 1],
        [9, 9],
        [14, 9],
        [14, 4],
        [20, 4],
      ],
    ],
    decor: 0.05,
    startGold: 300,
    lives: 20,
    enemyPool: ['scuttler', 'runner', 'swarmling', 'brute', 'wisp', 'shieldbearer', 'shaman'],
    bossPool: ['boss_thornback'],
  },
];
