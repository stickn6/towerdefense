#!/usr/bin/env node
/**
 * Headless balance simulator. Plays levels with the AutoPlayer bot (no rendering).
 *
 *   node tools/simulate.mjs w1l3                 # one level, 3 runs
 *   node tools/simulate.mjs all --runs 2         # every campaign level
 *   node tools/simulate.mjs w2 --skill 0.6       # every level in world 2
 *   options: --runs N  --skill 0..1  --difficulty casual|normal|veteran  --hero kael|none
 *            --spells meteor,frostNova  --maxTime 1800  --verbose  --endless (play endless maps to wave N via --waves N)
 *            --heroic (play each level's Heroic challenge)
 * Mods are built exactly like the game does for a fresh profile (Profile.buildMods: difficulty, level
 * modifiers, heroic challenge). Unknown options are an error.
 *
 * The bot is decent but not optimal: a level that the bot wins with ~3 stars at skill 0.8 is
 * probably too easy for late game; a level the bot cannot win at skill 1.0 is probably too hard.
 */
import '../src/content/index.js';
import { Game } from '../src/sim/Game.js';
import { AutoPlayer } from '../src/sim/bot.js';
import { LEVELS, getLevel } from '../src/data/levels/index.js';
import { DIFFICULTIES, SIM_DT } from '../src/sim/constants.js';
import { HeroDefs, SpellDefs } from '../src/sim/registry.js';
import { Profile } from '../src/meta/Profile.js';

const args = process.argv.slice(2);
const VALUE_OPTS = ['runs', 'skill', 'difficulty', 'hero', 'spells', 'maxTime', 'waves'];
const FLAG_OPTS = ['verbose', 'endless', 'heroic'];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  const name = a.startsWith('--') ? a.slice(2) : null;
  if (name && VALUE_OPTS.includes(name) && i + 1 < args.length) i++;
  else if (!(name ? FLAG_OPTS.includes(name) : i === 0)) {
    console.error(`unknown or incomplete argument "${a}" (options: ${[...VALUE_OPTS.map((o) => `--${o} <v>`), ...FLAG_OPTS.map((o) => '--' + o)].join(' ')})`);
    process.exit(1);
  }
}
const opt = (n, d) => {
  const i = args.indexOf('--' + n);
  return i >= 0 ? args[i + 1] : d;
};
const flag = (n) => args.includes('--' + n);
const target = args[0] && !args[0].startsWith('--') ? args[0] : 'all';
const runs = parseInt(opt('runs', '3'), 10);
const skill = parseFloat(opt('skill', '0.8'));
const difficulty = opt('difficulty', 'normal');
const heroArg = opt('hero', 'auto');
const maxTime = parseFloat(opt('maxTime', '2400'));
const endlessWaves = parseInt(opt('waves', '30'), 10);
const verbose = flag('verbose');
const heroic = flag('heroic');
if (!DIFFICULTIES[difficulty]) {
  console.error(`unknown difficulty "${difficulty}" (${Object.keys(DIFFICULTIES).join('|')})`);
  process.exit(1);
}

let levels;
if (target === 'all') levels = LEVELS.filter((l) => !l.endless && !l.hidden);
else if (/^w\d$/.test(target)) levels = LEVELS.filter((l) => l.world === parseInt(target.slice(1), 10) - 1 && !l.hidden && (flag('endless') ? l.endless : !l.endless));
else if (target === 'endless') levels = LEVELS.filter((l) => l.endless);
else levels = [getLevel(target)].filter(Boolean);
if (!levels.length) {
  console.error('no levels matched', target);
  process.exit(1);
}

const heroIds = Object.keys(HeroDefs);
if (heroArg !== 'none' && heroArg !== 'auto' && !HeroDefs[heroArg]) {
  console.error(`unknown hero "${heroArg}" (${heroIds.join('|')}|auto|none)`);
  process.exit(1);
}
const spellIds = (opt('spells', '') || Object.keys(SpellDefs).slice(0, 3).join(',')).split(',').filter((s) => SpellDefs[s]);

let totalWins = 0;
let totalRuns = 0;
const t0 = Date.now();
const profile = new Profile(null, null); // fresh profile: no star upgrades
for (const level of levels) {
  if (heroic && !level.challenge) console.warn(`warn: ${level.id} has no Heroic challenge, playing it normally`);
  const res = [];
  for (let r = 0; r < runs; r++) {
    const mods = profile.buildMods(level, { difficulty, heroic });
    const heroId = heroArg === 'none' ? null : heroArg === 'auto' ? heroIds[r % Math.max(1, heroIds.length)] : heroArg;
    const game = new Game({ level, mods, heroId, spells: spellIds, seed: 1000 + r * 7919, mode: level.endless ? 'endless' : 'campaign' });
    const bot = new AutoPlayer(game, { skill });
    let steps = 0;
    const maxSteps = maxTime / SIM_DT;
    while (game.state !== 'won' && game.state !== 'lost' && steps < maxSteps) {
      game.update(SIM_DT);
      bot.update(SIM_DT);
      steps++;
      if (level.endless && game.waves.number >= endlessWaves && game.enemies.length === 0) break;
    }
    const timedOut = steps >= maxSteps;
    res.push({
      won: game.state === 'won' || (level.endless && game.state !== 'lost'),
      lives: game.lives,
      maxLives: game.maxLives,
      stars: game.state === 'won' ? game.starsFor() : 0,
      wave: game.waves.number,
      total: game.waves.total,
      time: game.time,
      timedOut,
      towers: game.towers.length,
      gold: game.gold,
      leaked: game.stats.leaked,
    });
    if (verbose)
      console.log(
        `  run ${r}: ${game.state}${timedOut ? ' (TIMEOUT)' : ''} wave ${game.waves.number}/${game.waves.total} lives ${game.lives}/${game.maxLives} t=${game.time.toFixed(0)}s towers=${game.towers.length} gold=${game.gold} hero=${heroId}`,
      );
  }
  const wins = res.filter((x) => x.won).length;
  totalWins += wins;
  totalRuns += res.length;
  const avg = (f) => (res.reduce((s, x) => s + f(x), 0) / res.length).toFixed(1);
  console.log(
    `${level.id.padEnd(6)} ${String(level.name).padEnd(26)}${heroic && level.challenge ? ' HEROIC' : ''} win ${wins}/${res.length}  stars ${avg((x) => x.stars)}  lives ${avg((x) => x.lives)}/${res[0].maxLives}  wave ${avg((x) => x.wave)}/${res[0].total === Infinity ? '∞' : res[0].total}  time ${avg((x) => x.time)}s${res.some((x) => x.timedOut) ? '  TIMEOUT!' : ''}`,
  );
}
console.log(`\n${totalWins}/${totalRuns} wins  (${((Date.now() - t0) / 1000).toFixed(1)}s, skill ${skill}, ${difficulty}${heroic ? ', heroic' : ''})`);
