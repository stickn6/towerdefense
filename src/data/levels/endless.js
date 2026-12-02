/**
 * ENDLESS MAPS — one per world (w1e..w5e). Waves are procedural (src/sim/waveGen.js): themed waves
 * (Swarm, Sky Raid, Armored Column, Shadow Ambush, Blitz, Siege...), elite modifiers, a boss every 10 waves
 * cycling through `bossPool`, and a champion at every x5 wave from wave 15.
 *
 * Endless-only level fields read by waveGen:
 *   enemyPool / bossPool     this map's roster (preferred over the world's pools)
 *   latePool, latePoolWave   extra enemies that join the pool from wave `latePoolWave` (default 20)
 *   endlessDifficulty        budget multiplier (default 1 + world * 0.05; tuned per map below)
 *   endlessHp                health multiplier, ramped in over waves 1-30 (default 1; tuned per map below)
 *   unlockBonus              lets tougher enemies appear earlier (default world * 0.6)
 * Unlocks (Profile): the first three campaign levels of the world cleared.
 * Balance (tools/simulate.mjs endless --waves 150 --maxTime 9000, skill 0.8): the bot falls around wave
 * ~58 / 51 / 55 / 48 / 50 (w1e..w5e) with mid-campaign star upgrades and ~59 / 35 / 47 / 33 / 40 with none.
 * Multi-lane maps share a long trunk road near the Core so one strong defense can cover it.
 *
 * World events of worlds 1-3 live in other modules; `events` is a getter that keeps only the registered ones, so
 * this file never depends on module load order (an id that is not registered is simply left out).
 */
import { WorldEvents } from '../../sim/registry.js';

const ALL_TOWERS = ['ballista', 'cannon', 'frost', 'tesla', 'flame', 'mortar', 'prism', 'venom', 'mine', 'beacon', 'railgun', 'vortex', 'missile'];

function endless(def) {
  const { events, ...rest } = def;
  const level = { index: 99, endless: true, towers: ALL_TOWERS, decor: 0.03, waveDelay: 12, ...rest };
  if (events) {
    Object.defineProperty(level, 'events', {
      enumerable: true,
      get: () => events.filter((ev) => WorldEvents[typeof ev === 'string' ? ev : ev.id]),
    });
  }
  return level;
}

export const ENDLESS_LEVELS = [
  // ------------------------------------------------------------------ Verdant Vale
  endless({
    id: 'w1e',
    world: 0,
    name: 'Evergreen Serpentine',
    desc: 'One endless road coils across the greenest island of the Vale. Every bend you guard is a bend they must walk again — and they never stop coming.',
    size: [24, 14],
    terrain: [
      '   ..T.....x......T..   ',
      '  ....*.......*......x  ',
      '........................',
      '.T.....~~.....T.........',
      '...*...~~......*.....T..',
      '........................',
      'x..........*.........*..',
      '..T.....*.....~~........',
      '........................',
      '...*..T.......~~...*..T.',
      '.x........*.............',
      '........................',
      '  ..x....*......T...x.  ',
      '   ...T.....x.....T..   ',
    ],
    paths: [
      [
        [-1, 2],
        [20, 2],
        [20, 5],
        [3, 5],
        [3, 8],
        [20, 8],
        [20, 11],
        [-1, 11],
      ],
    ],
    flyPaths: [
      [
        [-1, 2],
        [11, 0],
        [22, 3],
        [12, 6],
        [1, 7],
        [12, 9],
        [22, 10],
        [11, 13],
        [-1, 11],
      ],
    ],
    endlessDifficulty: 1.3,
    endlessHp: 2.1,
    startGold: 450,
    lives: 20,
    events: ['gale', 'thornbloom'],
    enemyPool: ['scuttler', 'runner', 'swarmling', 'brute', 'wisp', 'shieldbearer', 'shaman', 'ghoul'],
    latePool: ['splitter', 'harpy', 'troll'],
    bossPool: ['boss_thornback'],
    tips: ['Endless: every 10th wave is a boss, every 5th from wave 15 brings a champion. How far can you go?'],
  }),

  // ------------------------------------------------------------------ Sunscorch Dunes
  endless({
    id: 'w2e',
    world: 1,
    name: 'Sea of Glass Sand',
    desc: 'Two caravan roads cross twice over the endless dunes before they meet at the Core. The sandstorms never end, and neither does the swarm.',
    size: [26, 14],
    terrain: [
      '   ..^..x.....x....^..x   ',
      '  ......*..........*....  ',
      '.....................x....',
      '..........x...*.......*...',
      '.^...*.............~~.....',
      '...................~~..^..',
      '..........................',
      'x..*.......*..............',
      '......^...........*....x..',
      '..x............^..........',
      '...........*.............x',
      '.~~...*...............*...',
      '..~~......x........*......',
      '   ..x......^.....x....   ',
    ],
    paths: [
      [
        [-1, 3],
        [9, 3],
        [9, 10],
        [18, 10],
        [18, 6],
        [26, 6],
      ],
      [
        [5, -1],
        [5, 6],
        [13, 6],
        [13, 12],
        [21, 12],
        [21, 6],
        [26, 6],
      ],
    ],
    // flyers shadow the caravan roads, cutting the corners
    flyPaths: [
      [
        [-1, 3],
        [9, 4],
        [16, 10],
        [26, 6],
      ],
      [
        [5, -1],
        [8, 6],
        [14, 11],
        [21, 10],
        [26, 6],
      ],
    ],
    endlessDifficulty: 1.08,
    endlessHp: 1.6,
    startGold: 600,
    lives: 20,
    events: ['sandstorm', { id: 'dustdevil', first: 45 }],
    enemyPool: ['scuttler', 'runner', 'brute', 'harpy', 'splitter', 'phantom', 'ironclad', 'spellward', 'burrower', 'lantern', 'shellback'],
    latePool: ['troll', 'charger', 'gargoyle'],
    bossPool: ['boss_sandwyrm', 'boss_thornback'],
    tips: ['The caravan roads cross three times before they merge: towers at a crossing guard both roads.'],
  }),

  // ------------------------------------------------------------------ Frostpeak Reach
  endless({
    id: 'w3e',
    world: 2,
    name: 'The Eternal Winter',
    desc: 'The Core sits at the heart of a frozen crater. Two glacier roads spiral in from opposite ends of the world — and the blizzard has not stopped for a thousand years.',
    size: [26, 15],
    terrain: [
      '   ..^....x.....^...x..   ',
      '  .....*.........*.....x  ',
      '..........................',
      '.x.......~~~..........*...',
      '...^.....~~~...^..........',
      '..........................',
      '.*....*......^......*...x.',
      '.........*......*.........',
      '..^.......................',
      '....*...^.............^...',
      'x.............~~~...*.....',
      '...*..........~~~.....x...',
      '..........................',
      '  x....*..x.....*......   ',
      '   ..^.......x.....^...   ',
    ],
    // two glacier roads from opposite ends of the world meet below the crater and climb it together
    paths: [
      [[-1, 3], [4, 3], [4, 13], [13, 13], [13, 10], [8, 10], [8, 6], [18, 6], [18, 2], [13, 2]],
      [[26, 3], [21, 3], [21, 13], [13, 13], [13, 10], [8, 10], [8, 6], [18, 6], [18, 2], [13, 2]],
    ],
    flyPaths: [
      [[-1, 3], [4, 8], [9, 13], [13, 11], [8, 8], [14, 6], [18, 4], [13, 2]],
      [[26, 3], [21, 8], [17, 13], [13, 11], [8, 8], [14, 6], [18, 4], [13, 2]],
    ],
    endlessDifficulty: 1.4,
    endlessHp: 1.7,
    startGold: 700,
    lives: 20,
    events: [{ id: 'blizzard', interval: 50 }, { id: 'aurora', first: 60 }, { id: 'avalanche', first: 45 }],
    enemyPool: ['scuttler', 'brute', 'troll', 'frostborn', 'charger', 'gargoyle', 'broodmother', 'shieldbearer', 'harpy', 'carrier', 'purifier'],
    latePool: ['ironclad', 'wraith', 'golem'],
    bossPool: ['boss_sandwyrm', 'boss_rime', 'boss_stormwing'],
    tips: ['Both glacier roads meet below the crater and climb it together — the shared road up to the Core is where your strongest towers belong.'],
  }),

  // ------------------------------------------------------------------ Crystal Hollows
  endless({
    id: 'w4e',
    world: 3,
    name: 'The Infinite Geode',
    desc: 'A cavern of endless crystal facets. Three roads tangle through the geode, crossing again and again before they reach the Core. Power nodes glitter everywhere — the dark is deep.',
    size: [26, 15],
    terrain: [
      '   ..^....*.....x...^..   ',
      '  ..*.......x........*.^  ',
      ' .......*............... .',
      '..........................',
      '.^..*...........*.....*...',
      '.......................^..',
      '..*.......................',
      '.x....*..................x',
      '...*..........*...........',
      '.........................^',
      '.x.....*..........*...*...',
      '..*.......................',
      '.......*......*...........',
      '  ^........^.......*..x.  ',
      '   x...^.........x..*.    ',
    ],
    // three roads tangle through the geode and join one shared vein to the Core
    paths: [
      [[-1, 3], [7, 3], [7, 11], [14, 11], [14, 7], [22, 7], [22, 12], [26, 12]],
      [[17, -1], [17, 4], [12, 4], [12, 9], [20, 9], [20, 7], [22, 7], [22, 12], [26, 12]],
      [[4, 15], [4, 6], [10, 6], [10, 13], [17, 13], [17, 7], [22, 7], [22, 12], [26, 12]],
    ],
    flyPaths: [
      [[-1, 3], [7, 7], [14, 9], [18, 7], [22, 10], [26, 12]],
      [[17, -1], [12, 6], [16, 9], [22, 8], [26, 12]],
      [[4, 15], [7, 6], [10, 10], [17, 10], [22, 11], [26, 12]],
    ],
    endlessDifficulty: 1.15,
    endlessHp: 1.45,
    startGold: 850,
    lives: 20,
    events: [{ id: 'darkness', first: 35, every: 50 }, { id: 'crystalBloom', first: 60, every: 45, count: 2 }],
    enemyPool: ['shardling', 'golem', 'wraith', 'saboteur', 'juggernaut', 'phantom', 'ironclad', 'spellward', 'gargoyle', 'burrower', 'mirrorknight', 'wyvern', 'clockwork', 'lantern'],
    latePool: ['voidling', 'bombardier', 'troll'],
    bossPool: ['boss_rime', 'boss_prism', 'boss_stormwing'],
    tips: ['Darkness shortens your range, but Aether Surges empower towers on power nodes — and this geode is full of them.'],
  }),

  // ------------------------------------------------------------------ The Shattered Void
  endless({
    id: 'w5e',
    world: 4,
    name: 'Where Stars Die',
    desc: 'Three shards of a broken world, held together by bridges of light around the last Core. Rifts open, stars fall, and the Void sends everything it has — forever.',
    size: [26, 15],
    terrain: [
      '   ..^.  ..*....  ..^..   ',
      '  ......  .......  ...*.  ',
      ' .......  ...x...  ...... ',
      '.^......  .......  ......^',
      '....*...  .*.....  .*.....',
      '........  .......  ......x',
      '..x.....  .....*.  .......',
      '.....*..  .......  ...*...',
      '........  ..*....  .x.....',
      '.^......  .......  .......',
      '........  ....x..  ..*....',
      '...*....  .*.....  .......',
      '........  .......  ...*.^.',
      '  ..x...  ...*...  ....   ',
      '   ..^..  ..^....  ..^.   ',
    ],
    // three roads cross from the western shard, merge on the middle shard and bridge to the Core
    paths: [
      [[-1, 2], [5, 2], [5, 5], [12, 5], [12, 7], [15, 7], [15, 11], [21, 11], [21, 3], [24, 3], [24, 8]],
      [[14, -1], [14, 3], [10, 3], [10, 5], [12, 5], [12, 7], [15, 7], [15, 11], [21, 11], [21, 3], [24, 3], [24, 8]],
      [[-1, 12], [5, 12], [5, 9], [12, 9], [12, 7], [15, 7], [15, 11], [21, 11], [21, 3], [24, 3], [24, 8]],
    ],
    flyPaths: [
      [[-1, 2], [5, 5], [12, 6], [15, 10], [21, 9], [22, 4], [24, 8]],
      [[14, -1], [11, 4], [13, 7], [16, 11], [21, 7], [24, 8]],
      [[-1, 12], [6, 10], [12, 8], [16, 10], [21, 6], [24, 8]],
    ],
    endlessDifficulty: 1.4,
    endlessHp: 1.45,
    startGold: 1000,
    lives: 20,
    events: [
      { id: 'riftStorm', first: 40, every: 40, spawnCount: 2, maxTeleports: 6, jump: 4 },
      { id: 'starfall', first: 30, every: 34, count: 2 },
      { id: 'voidSurge', first: 80, every: 60 },
    ],
    enemyPool: ['voidling', 'siphoner', 'voidmoth', 'wraith', 'phantom', 'juggernaut', 'golem', 'saboteur', 'charger', 'troll', 'bombardier', 'mirrorknight', 'clockwork', 'wyvern'],
    latePool: ['shellback', 'carrier', 'purifier'],
    bossPool: ['boss_prism', 'boss_hydra', 'boss_stormwing', 'boss_herald'],
    tips: ['Every road merges on the middle shard and crosses one last bridge to the Core. Rifts fling enemies forward; starfall smites the biggest packs.'],
  }),
];
