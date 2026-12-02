#!/usr/bin/env node
/**
 * Headless balance simulator. Plays levels with the AutoPlayer bot (no rendering), in parallel worker threads.
 *
 *   node tools/simulate.mjs w1l3                       # one level, 3 runs
 *   node tools/simulate.mjs all --runs 4               # every campaign level
 *   node tools/simulate.mjs w2 --skill 0.6             # every level in world 2
 *   node tools/simulate.mjs w5 --loadout progress --stars mid --runs 6
 *   node tools/simulate.mjs endless --waves 150        # endless maps: how far does the bot get?
 *   node tools/simulate.mjs daily --runs 20            # 20 generated daily challenges
 *   node tools/simulate.mjs random --runs 20           # 20 generated random maps (all worlds)
 *
 * options:
 *   --runs N            runs per level (default 3); run r uses seed 1000 + r*7919 (+ --seed offset)
 *   --skill 0..1        bot placement noise (default 0.8)
 *   --difficulty casual|normal|veteran
 *   --heroic            play each level's Heroic challenge
 *   --hero id|auto|none|progress
 *                       auto = cycle through every hero; progress = cycle through the heroes a player has
 *                       unlocked when reaching that level (see the progression model below). Default: progress
 *   --spells a,b,c|progress
 *                       progress = the 3 best spells unlocked by then (default)
 *   --loadout progress  shorthand for --hero progress --spells progress (the default)
 *   --stars none|low|mid|high|<n>
 *                       star upgrades bought with the stars a player has earned by that level
 *                       (low/mid/high = 1.5 / 2.25 / 3 stars per cleared level, i.e. 9-18 per world)
 *                       or r<x> = x stars per cleared level, or exactly <n> stars; bought in a plausible order
 *                       (see BUY_ORDER). Default none
 *   --hp X              extra enemy health multiplier (calibration: find the level's breaking point)
 *   --jobs N            worker threads (default: CPU count, max 4)
 *   --maxTime S         give up after S simulated seconds (default 2400)
 *   --waves N           endless: stop after wave N (default 30)
 *   --verbose           one line per run
 *   --json file         also write the per-level summary as JSON
 *
 * The bot is decent but not optimal (it never sells, re-targets or micro-manages the hero): a level
 * the bot wins with 3 stars at skill 0.8 is probably too easy; one it cannot win at 1.0 is probably too hard.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import '../src/content/index.js';
import { Game } from '../src/sim/Game.js';
import { AutoPlayer } from '../src/sim/bot.js';
import { LEVELS, getLevel } from '../src/data/levels/index.js';
import { SIM_DT } from '../src/sim/constants.js';
import { applyDifficulty, applyModSpec, defaultMods } from '../src/sim/mods.js';
import { HeroDefs, SpellDefs } from '../src/sim/registry.js';
import { UPGRADES_BY_ID } from '../src/meta/upgrades.js';
import { generateDaily, generateRandomLevel } from '../src/data/daily.js';

// ------------------------------------------------------------------ progression model
const CAMPAIGN = LEVELS.filter((l) => !l.endless && !l.hidden).sort((a, b) => a.world - b.world || a.index - b.index);
const STAR_RATE = { none: 0, low: 1.5, mid: 2.25, high: 3 };
/** spells a decent player equips first (damage and crowd control before utility) */
const SPELL_PREF = ['meteor', 'chainStorm', 'arcaneBarrage', 'blackHole', 'frostNova', 'timeWarp', 'sentinel', 'poisonCloud', 'overcharge', 'barricade', 'goldRush', 'healingLight'];
/** plausible order in which a player buys star upgrades (one rank per entry, skipped while locked) */
const BUY_ORDER = [
  'startGold', 'honedArsenal', 'coreBulwark', 'bountyHunter', 'spellweaving', 'heroicMight', 'battleDrills',
  'startGold', 'eagleEye', 'honedArsenal', 'arcaneFocus', 'spec_ballista', 'spec_cannon', 'startGold',
  'coreBulwark', 'spoilsOfWar', 'clockworkGears', 'bountyHunter', 'honedArsenal', 'eagleEye', 'spec_frost',
  'spec_tesla', 'witheringWard', 'daringCommander', 'startGold', 'heroicMight', 'spellweaving', 'arcaneFocus',
  'coreBulwark', 'honedArsenal', 'siegeDoctrine', 'elementalDoctrine', 'clockworkGears', 'eagleEye', 'startGold',
  'aetherDividends', 'hinderingGlyphs', 'coreBulwark', 'witheringWard', 'spec_mortar', 'spec_prism', 'spec_missile',
  'spec_railgun', 'bountyHunter', 'seasonedVeteran', 'heroicMight', 'spellweaving', 'arcaneFocus', 'aetherDoctrine',
  'spoilsOfWar', 'clockworkGears', 'spec_ballista', 'spec_cannon', 'spec_frost', 'spec_tesla', 'aegis',
  ...Object.keys(UPGRADES_BY_ID),
];

/** how many campaign levels a player has cleared when starting `level`, and the stars earned so far */
export function progressAt(level, rate) {
  let cleared = CAMPAIGN.findIndex((l) => l.id === level.id);
  if (cleared < 0) cleared = Math.min(CAMPAIGN.length, 6 * ((level.world ?? 4) + 1)); // endless / generated maps
  return { cleared, stars: Math.round(cleared * rate) };
}

function isUnlockedAt(cond, prog) {
  if (!cond) return true;
  if (cond.level) {
    const i = CAMPAIGN.findIndex((l) => l.id === cond.level);
    if (i < 0 || i >= prog.cleared) return false;
  }
  if (cond.stars && prog.stars < cond.stars) return false;
  return true;
}

export function heroesAt(prog) {
  return Object.values(HeroDefs).filter((d) => isUnlockedAt(d.unlock, prog)).map((d) => d.id);
}

export function spellsAt(prog) {
  const ids = Object.values(SpellDefs).filter((d) => isUnlockedAt(d.unlock, prog)).map((d) => d.id);
  return SPELL_PREF.filter((id) => ids.includes(id)).slice(0, 3);
}

/** spend `stars` on upgrades in BUY_ORDER; returns {id: rank} */
export function buyUpgrades(stars) {
  const ranks = {};
  let left = stars;
  const buy = (id) => {
    const u = UPGRADES_BY_ID[id];
    if (!u) return false;
    const r = ranks[id] || 0;
    if (r >= u.maxRank) return false;
    if (u.requires && !u.requires.every((q) => ranks[q] > 0)) return false;
    const c = u.cost[r] ?? u.cost[u.cost.length - 1];
    if (c > left) return false;
    ranks[id] = r + 1;
    left -= c;
    return true;
  };
  // one rank per BUY_ORDER entry, then anything still affordable
  for (const id of BUY_ORDER) buy(id);
  let more = true;
  while (more) {
    more = false;
    for (const id of Object.keys(UPGRADES_BY_ID)) if (buy(id)) more = true;
  }
  return ranks;
}

export function modsFor(level, { difficulty = 'normal', upgrades = {}, heroic = false, extra = null } = {}) {
  const mods = applyDifficulty(defaultMods(), difficulty);
  for (const [id, rank] of Object.entries(upgrades)) UPGRADES_BY_ID[id]?.apply(mods, rank);
  if (level.modifiers) applyModSpec(mods, level.modifiers);
  if (heroic && level.challenge) applyModSpec(mods, level.challenge.modifiers);
  if (extra) applyModSpec(mods, extra);
  return mods;
}

/** play one game; returns a result row */
export function playOne(level, o) {
  const mods = modsFor(level, o);
  const game = new Game({ level, mods, heroId: o.heroId, spells: o.spells, seed: o.seed, mode: level.endless ? 'endless' : 'campaign' });
  const bot = new AutoPlayer(game, { skill: o.skill });
  let steps = 0;
  const maxSteps = o.maxTime / SIM_DT;
  while (game.state !== 'won' && game.state !== 'lost' && steps < maxSteps) {
    game.update(SIM_DT);
    bot.update(SIM_DT);
    steps++;
    if (level.endless && game.waves.number >= o.endlessWaves && game.enemies.length === 0) break;
  }
  return {
    won: game.state === 'won' || (!!level.endless && game.state !== 'lost'),
    state: game.state,
    lives: game.lives,
    maxLives: game.maxLives,
    stars: game.state === 'won' ? game.starsFor() : 0,
    wave: game.waves.number,
    total: game.waves.total,
    time: game.time,
    timedOut: steps >= maxSteps,
    towers: game.towers.length,
    gold: game.gold,
    leaked: game.stats.leaked,
    heroId: o.heroId,
    heroLevel: game.hero?.level ?? 0,
  };
}

// ------------------------------------------------------------------ worker
function resolveLevel(job) {
  if (job.daily) {
    const d = generateDaily(job.daily);
    return { level: d.level, extra: d.extraMods };
  }
  if (job.random) return { level: generateRandomLevel(job.random.seed, { world: job.random.world, lanes: job.random.lanes }), extra: null };
  return { level: getLevel(job.levelId), extra: null };
}

if (!isMainThread) {
  parentPort.on('message', (job) => {
    if (job === 'exit') process.exit(0);
    const { level, extra } = resolveLevel(job);
    let row;
    try {
      const more = job.opts.hp && job.opts.hp !== 1 ? { enemyHp: job.opts.hp } : null;
      row = playOne(level, { ...job.opts, extra: more ? { ...(extra || {}), ...more, enemyHp: (extra?.enemyHp ?? 1) * more.enemyHp } : extra });
    } catch (err) {
      row = { error: String(err && err.stack ? err.stack : err) };
    }
    parentPort.postMessage({ id: job.id, row });
  });
} else if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  main(); // run as a script (importing this file only exposes the progression helpers)
}

// ------------------------------------------------------------------ main
async function main() {
  process.stdout.on('error', () => process.exit(0)); // e.g. piped into head
  const args = process.argv.slice(2);
  const opt = (n, d) => {
    const i = args.indexOf('--' + n);
    return i >= 0 ? args[i + 1] : d;
  };
  const flag = (n) => args.includes('--' + n);
  const target = args[0] && !args[0].startsWith('--') ? args[0] : 'all';
  const runs = parseInt(opt('runs', '3'), 10);
  const skill = parseFloat(opt('skill', '0.8'));
  const difficulty = opt('difficulty', 'normal');
  const loadout = opt('loadout', 'progress');
  const heroArg = opt('hero', loadout === 'progress' ? 'progress' : 'auto');
  const spellArg = opt('spells', loadout === 'progress' ? 'progress' : 'meteor,frostNova,chainStorm');
  const starsArg = opt('stars', 'none');
  const heroic = flag('heroic');
  const maxTime = parseFloat(opt('maxTime', '2400'));
  const endlessWaves = parseInt(opt('waves', '30'), 10);
  const seedOff = parseInt(opt('seed', '0'), 10);
  const verbose = flag('verbose');
  const jobsN = Math.max(1, parseInt(opt('jobs', String(Math.min(4, cpus().length))), 10));
  const rate = STAR_RATE[starsArg] ?? (/^r[\d.]+$/.test(starsArg) ? parseFloat(starsArg.slice(1)) : null);
  const fixedStars = rate == null ? parseInt(starsArg, 10) || 0 : null;

  // which levels
  let entries; // [{ key, name, job(r) }]
  const campaignEntry = (l) => ({ key: l.id, name: l.name, level: l, job: () => ({ levelId: l.id }) });
  if (target === 'daily') {
    const base = Date.UTC(2026, 0, 1);
    entries = [{ key: 'daily', name: 'Daily challenges', level: null, perRunJob: (r) => ({ daily: new Date(base + (r + seedOff) * 86400000).toISOString().slice(0, 10) }) }];
  } else if (target === 'random' || /^random\d$/.test(target)) {
    const worlds = target === 'random' ? [0, 1, 2, 3, 4] : [parseInt(target.slice(6), 10) - 1];
    entries = worlds.map((w) => ({
      key: `random-w${w + 1}`,
      name: `Random maps, world ${w + 1}`,
      level: { world: w },
      perRunJob: (r) => ({ random: { seed: 5000 + (r + seedOff) * 104729 + w, world: w, lanes: 1 + (r % 3) } }),
    }));
  } else {
    let levels;
    if (target === 'all') levels = CAMPAIGN;
    else if (/^w\d$/.test(target)) levels = LEVELS.filter((l) => l.world === parseInt(target.slice(1), 10) - 1 && !l.hidden && (flag('endless') ? l.endless : !l.endless));
    else if (target === 'endless') levels = LEVELS.filter((l) => l.endless);
    else
      levels = target.split(',').flatMap((t) => (/^w\d$/.test(t) ? CAMPAIGN.filter((l) => l.world === parseInt(t.slice(1), 10) - 1) : [getLevel(t)].filter(Boolean)));
    entries = levels.map(campaignEntry);
  }
  if (!entries.length) {
    console.error('no levels matched', target);
    process.exit(1);
  }

  const heroIds = Object.keys(HeroDefs);
  const jobs = [];
  for (const en of entries) {
    const lvl = en.level || { world: 4 };
    // unlocks follow the stars a player has earned (mid rate unless low/high is asked), even when none are spent
    const prog = progressAt(lvl, rate ? rate : STAR_RATE.mid);
    const upgrades = rate != null ? buyUpgrades(Math.round(prog.cleared * rate)) : buyUpgrades(fixedStars);
    const heroPool = heroArg === 'progress' ? heroesAt(prog) : heroArg === 'auto' ? heroIds : heroArg === 'none' ? [null] : [heroArg];
    const spells = spellArg === 'progress' ? spellsAt(prog) : spellArg.split(',').filter((s) => SpellDefs[s]);
    en.info = { prog, upgrades, heroPool, spells };
    for (let r = 0; r < runs; r++) {
      const base = en.perRunJob ? en.perRunJob(r) : en.job(r);
      jobs.push({
        id: jobs.length,
        entry: en.key,
        ...base,
        opts: {
          difficulty,
          upgrades,
          heroic,
          heroId: heroPool[r % Math.max(1, heroPool.length)] ?? null,
          spells,
          seed: 1000 + (r + seedOff) * 7919,
          skill,
          maxTime,
          endlessWaves,
          hp: parseFloat(opt('hp', '1')),
        },
      });
    }
  }

  const t0 = Date.now();
  const results = new Map(entries.map((e) => [e.key, []]));
  await new Promise((resolve) => {
    let next = 0;
    let done = 0;
    const workers = [];
    const file = fileURLToPath(import.meta.url);
    for (let w = 0; w < Math.min(jobsN, jobs.length); w++) {
      const wk = new Worker(file);
      workers.push(wk);
      wk.on('message', ({ id, row }) => {
        const job = jobs[id];
        if (row.error) console.error(`[${job.entry} run ${id}] ${row.error}`);
        else results.get(job.entry).push({ ...row, job });
        if (++done === jobs.length) {
          for (const x of workers) x.postMessage('exit');
          resolve();
          return;
        }
        if (next < jobs.length) wk.postMessage(jobs[next++]);
      });
      wk.on('error', (err) => console.error('worker error', err));
      if (next < jobs.length) wk.postMessage(jobs[next++]);
    }
  });

  let totalWins = 0;
  let totalRuns = 0;
  const summary = [];
  for (const en of entries) {
    const res = results.get(en.key).sort((a, b) => a.job.id - b.job.id);
    if (!res.length) continue;
    if (verbose)
      for (const x of res)
        console.log(
          `  ${en.key} ${x.job.daily || (x.job.random ? 'seed ' + x.job.random.seed : '')} ${x.state}${x.timedOut ? ' (TIMEOUT)' : ''} wave ${x.wave}/${x.total} lives ${x.lives}/${x.maxLives} t=${x.time.toFixed(0)}s towers=${x.towers} gold=${x.gold} hero=${x.heroId}@${x.heroLevel}`,
        );
    const wins = res.filter((x) => x.won).length;
    totalWins += wins;
    totalRuns += res.length;
    const avgN = (f) => res.reduce((s, x) => s + f(x), 0) / res.length;
    const avg = (f) => avgN(f).toFixed(1);
    const s = {
      id: en.key,
      wins,
      runs: res.length,
      stars: +avgN((x) => x.stars).toFixed(2),
      lives: +avgN((x) => x.lives).toFixed(2),
      maxLives: res[0].maxLives,
      wave: +avgN((x) => x.wave).toFixed(1),
      minWave: Math.min(...res.map((x) => x.wave)),
      maxWave: Math.max(...res.map((x) => x.wave)),
    };
    summary.push(s);
    const tot = res[0].total === Infinity ? '∞' : res[0].total;
    console.log(
      `${en.key.padEnd(9)} ${String(en.name).padEnd(26)} win ${wins}/${res.length}  stars ${avg((x) => x.stars)}  lives ${avg((x) => x.lives)}/${res[0].maxLives}  wave ${avg((x) => x.wave)}/${tot}${res[0].total === Infinity || en.perRunJob ? ` (min ${s.minWave} max ${s.maxWave})` : ''}  time ${avg((x) => x.time)}s${res.some((x) => x.timedOut) ? '  TIMEOUT!' : ''}`,
    );
  }
  const first = entries[0].info;
  const upCount = Object.values(first.upgrades).reduce((a, b) => a + b, 0);
  console.log(
    `\n${totalWins}/${totalRuns} wins  (${((Date.now() - t0) / 1000).toFixed(1)}s, skill ${skill}, ${difficulty}${heroic ? ', heroic' : ''}, stars ${starsArg}${upCount ? ` (${upCount} ranks at ${entries[0].key})` : ''}, heroes ${heroArg}, spells ${spellArg === 'progress' ? 'progress [' + first.spells.join(',') + ' at ' + entries[0].key + ']' : spellArg})`,
  );
  const jsonFile = opt('json', null);
  if (jsonFile) writeFileSync(jsonFile, JSON.stringify({ args, summary }, null, 1));
}
