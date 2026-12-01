#!/usr/bin/env node
/**
 * Meta progression tests: Profile (load / migrate / validate / import / export / helpers / results),
 * star upgrades (data + balance + mods) and achievements (definitions + AchievementTracker end-to-end
 * with real headless Games played by the AutoPlayer). Uses an in-memory localStorage mock.
 *
 *   node tools/test-meta.mjs [--verbose]
 */
import '../src/content/index.js';
import { EventBus } from '../src/core/EventBus.js';
import { Game } from '../src/sim/Game.js';
import { AutoPlayer } from '../src/sim/bot.js';
import { SIM_DT } from '../src/sim/constants.js';
import { defaultMods } from '../src/sim/mods.js';
import { HeroDefs, SpellDefs } from '../src/sim/registry.js';
import { TOWERS } from '../src/data/towers.js';
import { LEVELS, getLevel, levelsOfWorld } from '../src/data/levels/index.js';
import { WORLDS } from '../src/data/worlds.js';
import { Profile, SAVE_VERSION, validateSave, sanitizeSave } from '../src/meta/Profile.js';
import { UPGRADES, UPGRADE_CATEGORIES, totalTreeCost, costToRank, upgradeEffect } from '../src/meta/upgrades.js';
import { ACHIEVEMENTS, ACHIEVEMENTS_BY_ID, AchievementTracker, achievementTarget } from '../src/meta/achievements.js';

const verbose = process.argv.includes('--verbose');
// expected warnings (corrupted saves, failing storage) are counted, not printed
let warnings = 0;
const realWarn = console.warn;
console.warn = (...a) => {
  warnings++;
  if (verbose) realWarn('    [warn]', ...a.map((x) => (x instanceof Error ? x.message : x)));
};
let passed = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) {
    passed++;
    if (verbose) console.log('  ok  ', msg);
  } else {
    failures.push(msg);
    console.log('  FAIL', msg);
  }
}
function section(name) {
  console.log(`\n# ${name}`);
}
function throws(fn) {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
}

// ------------------------------------------------------------------ localStorage mock
class MemStorage {
  constructor(init = {}) {
    this.map = new Map(Object.entries(init));
    this.writes = 0;
    this.failWrites = false;
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.writes++;
    this.map.set(k, String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
}
const KEY = 'aether-bastion-save-v1';
globalThis.localStorage = new MemStorage();

const campaign = LEVELS.filter((l) => !l.endless && !l.hidden);
const firstLevel = levelsOfWorld(0)[0] || campaign[0];

// ================================================================== upgrades
section('upgrades: data');
{
  const ids = new Set();
  const cats = new Set(UPGRADE_CATEGORIES.map((c) => c.id));
  for (const u of UPGRADES) {
    ok(!ids.has(u.id), `upgrade ${u.id}: unique id`);
    ids.add(u.id);
    ok(u.name && u.desc && u.icon, `upgrade ${u.id}: has name/desc/icon`);
    ok(cats.has(u.category), `upgrade ${u.id}: known category ${u.category}`);
    ok(u.maxRank >= 1 && u.maxRank <= 5, `upgrade ${u.id}: maxRank 1..5`);
    ok(Array.isArray(u.cost) && u.cost.length >= u.maxRank && u.cost.every((c) => c > 0), `upgrade ${u.id}: cost per rank`);
    for (const r of u.requires || []) ok(UPGRADES.some((x) => x.id === r) && r !== u.id, `upgrade ${u.id}: requires ${r} exists`);
    ok(upgradeEffect(u, u.maxRank).length > 0, `upgrade ${u.id}: effect text`);
    const m = defaultMods();
    u.apply(m, u.maxRank);
    const bad = JSON.stringify(m, (k, v) => (typeof v === 'number' && !Number.isFinite(v) && v !== Infinity ? 'NaN!' : v)).includes('NaN!');
    ok(!bad, `upgrade ${u.id}: apply() keeps mods finite`);
  }
  ok(UPGRADES.length >= 36 && UPGRADES.length <= 45, `36-45 upgrades (${UPGRADES.length})`);
  for (const t of Object.keys(TOWERS)) ok(UPGRADES.some((u) => u.tower === t), `tower ${t} has a specialization`);
  const total = totalTreeCost();
  ok(total >= 170 && total <= 210, `full tree costs 170-210 stars (${total})`);
  // max power per stat line with everything bought
  const m = defaultMods();
  for (const u of UPGRADES) u.apply(m, u.maxRank);
  const line = (map, t) => (map.all ?? 1) * (map[t] ?? 1);
  let worst = 0;
  for (const t of Object.keys(TOWERS)) {
    for (const k of ['towerDamage', 'towerRange', 'towerRate']) worst = Math.max(worst, line(m[k], t));
    ok(line(m.towerCost, t) >= 0.85, `tower ${t}: cost discount moderate (${line(m.towerCost, t).toFixed(3)})`);
  }
  ok(worst <= 1.31, `max tower stat line <= +31% (${((worst - 1) * 100).toFixed(1)}%)`);
  ok(m.spellPower <= 1.31 && m.heroDamage <= 1.31 && m.heroXp <= 1.31 && m.bounty <= 1.31, 'spell power / hero / bounty lines <= +31%');
  ok(m.spellCooldown >= 0.78, `spell cooldown reduction moderate (${m.spellCooldown.toFixed(3)})`);
  ok(m.enemyHp >= 0.95 && m.enemySpeed >= 0.95, 'enemy debuffs small');
  ok(m.sellRatio <= 0.85, `sell ratio capped (${m.sellRatio})`);
  ok(m.heroStartLevel === 2, 'Seasoned Veteran: +2 hero start levels at max');
}

// ================================================================== achievements: data
section('achievements: data');
{
  const ids = new Set();
  for (const a of ACHIEVEMENTS) {
    ok(!ids.has(a.id), `achievement ${a.id}: unique`);
    ids.add(a.id);
    ok(a.name && a.desc && a.icon && a.category, `achievement ${a.id}: name/desc/icon/category`);
    ok(typeof a.count === 'function' || typeof a.result === 'function' || (a.on && Object.keys(a.on).length > 0), `achievement ${a.id}: has a trigger`);
    if (a.count) ok(a.target != null, `achievement ${a.id}: counter has a target`);
    if (a.reward) ok(a.reward.stars >= 1 && a.reward.stars <= 3, `achievement ${a.id}: reward 1..3 stars`);
  }
  ok(ACHIEVEMENTS.length >= 50 && ACHIEVEMENTS.length <= 65, `50-65 achievements (${ACHIEVEMENTS.length})`);
  const rewards = ACHIEVEMENTS.reduce((n, a) => n + (a.reward?.stars || 0), 0);
  ok(rewards >= 15 && rewards <= 30, `achievement reward stars 15-30 (${rewards})`);
  ok(ACHIEVEMENTS.some((a) => a.hidden), 'has hidden achievements');
  ok(!!ACHIEVEMENTS_BY_ID.firstWin, 'firstWin kept');
}

// ================================================================== profile: load / migrate / validate
section('profile: load, corruption, migration');
{
  const st = new MemStorage();
  const p = Profile.load({ storage: st });
  ok(p.loadStatus === 'fresh', 'fresh profile without save');
  ok(p.data.version === SAVE_VERSION, 'fresh profile is current version');
  ok(p.totalStars() === 0 && p.availableStars() === 0, 'fresh profile has no stars');
  ok(p.settings.difficulty === 'normal', 'default settings');

  // corrupted JSON, no backup -> reset (raw copy kept)
  const st2 = new MemStorage({ [KEY]: '{"levels": {"w1l1": {"stars": 3}' });
  const p2 = Profile.load({ storage: st2 });
  ok(p2.loadStatus === 'reset', 'corrupted JSON -> reset');
  ok(st2.getItem('aether-bastion-save-corrupt')?.startsWith('{"levels"'), 'corrupted save backed up');
  ok(JSON.parse(st2.getItem(KEY)).version === SAVE_VERSION, 'reset profile written');

  // corrupted with a good backup -> recovered
  const good = JSON.stringify({ version: 2, levels: { [firstLevel.id]: { stars: 2 } } });
  const st3 = new MemStorage({ [KEY]: 'garbage{{', 'aether-bastion-save-backup': good });
  const p3 = Profile.load({ storage: st3 });
  ok(p3.loadStatus === 'recovered' && p3.stars(firstLevel.id) === 2, 'corrupted save recovered from backup');

  // valid JSON but not a save -> reset
  ok(Profile.load({ storage: new MemStorage({ [KEY]: '[1,2,3]' }) }).loadStatus === 'reset', 'array JSON rejected');
  ok(Profile.load({ storage: new MemStorage({ [KEY]: '"hello"' }) }).loadStatus === 'reset', 'string JSON rejected');

  // a good load refreshes the backup
  const st4 = new MemStorage({ [KEY]: good });
  ok(Profile.load({ storage: st4 }).loadStatus === 'loaded' && st4.getItem('aether-bastion-save-backup') === good, 'clean load refreshes backup');

  // a save from a newer build is kept, not wiped
  const st7 = new MemStorage({ [KEY]: JSON.stringify({ version: SAVE_VERSION + 1, levels: { [firstLevel.id]: { stars: 3 } }, future: { x: 1 } }) });
  const p7 = Profile.load({ storage: st7 });
  ok(p7.loadStatus === 'loaded' && p7.stars(firstLevel.id) === 3 && p7.data.future?.x === 1 && p7.data.version === SAVE_VERSION + 1, 'newer-version save loads without data loss');

  // storage that throws
  const bad = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  const p5 = Profile.load({ storage: bad });
  ok(p5.loadStatus === 'fresh', 'throwing storage -> fresh profile');
  p5.setSetting('muted', true);
  ok(p5.settings.muted === true, 'saving with throwing storage does not throw');
  ok(Profile.load({ storage: null }).loadStatus === 'fresh', 'no storage (node) -> fresh profile');

  // v1 save migration
  const v1 = {
    created: 123,
    levels: { [firstLevel.id]: { stars: 3, heroic: true, plays: 4, wins: 2, best: { lives: 20, time: 300.4 } }, 'daily-2026-01-01': { stars: 3 } },
    endless: { w1e: 12 },
    daily: { '2026-01-01': { wave: 20, won: true }, 'not-a-date': { wave: 1 } },
    upgrades: { startGold: 2, ballistaDmg: 3, removedUpgrade: 4, eagleEye: 99 },
    achievements: { firstWin: 1700000000000, legacy: true },
    stats: { kills: 50, wins: 2, losses: 1, killsByType: { scuttler: 40, bad: 'x' }, playTime: -5 },
    seen: { enemies: { scuttler: 1 } },
    heroes: { selected: 'kael' },
    spells: { equipped: ['meteor', 'meteor', 'frostNova', 42] },
    settings: { masterVolume: 'loud', muted: true, uiScale: 1.2 },
    customSection: { hello: 'world' },
  };
  const st6 = new MemStorage({ [KEY]: JSON.stringify(v1) });
  const p6 = Profile.load({ storage: st6 });
  const d = p6.data;
  ok(p6.loadStatus === 'loaded', 'v1 save loads');
  ok(d.version === SAVE_VERSION, 'v1 migrated to current version');
  ok(d.upgrades.spec_ballista === 3 && !('ballistaDmg' in d.upgrades), 'renamed upgrade migrated');
  ok(!('removedUpgrade' in d.upgrades), 'unknown upgrade dropped (refunded)');
  ok(d.upgrades.eagleEye === UPGRADES.find((u) => u.id === 'eagleEye').maxRank, 'rank clamped to maxRank');
  ok(!d.levels['daily-2026-01-01'], 'daily pseudo-level removed');
  ok(d.levels[firstLevel.id].best.time === 300, 'best time normalised');
  ok(d.daily['2026-01-01'].plays === 1 && !d.daily['not-a-date'], 'daily records migrated / invalid keys dropped');
  ok(d.stats.towersBuiltByType && d.stats.heroes && d.stats.games === 3, 'stats extended');
  ok(d.stats.killsByType.scuttler === 40 && !('bad' in d.stats.killsByType), 'stat maps sanitised');
  ok(d.stats.playTime === 0, 'negative stats clamped');
  ok(typeof d.achievements.legacy === 'number', 'boolean achievement flags converted');
  ok(JSON.stringify(d.spells.equipped) === JSON.stringify(['meteor', 'frostNova']), 'equipped spells deduped / filtered');
  ok(d.settings.masterVolume === 0.8 && d.settings.muted === true && d.settings.uiScale === 1.2, 'settings type-checked, extra keys kept');
  ok(d.customSection?.hello === 'world', 'unknown top-level sections preserved');

  ok(validateSave({ version: 99, levels: {} }).length > 0, 'future version rejected');
  ok(validateSave({ levels: { w1l1: { stars: 9 } } }).length > 0, 'bad stars rejected');
  ok(validateSave({ levels: {}, upgrades: { a: -1 } }).length > 0, 'negative ranks rejected');
  ok(validateSave({ levels: {} }).length === 0, 'minimal save accepted');
  ok(sanitizeSave(null).version === SAVE_VERSION, 'sanitize(null) gives a fresh save');
}

section('profile: export / import');
{
  const st = new MemStorage();
  const p = Profile.load({ storage: st });
  p.data.levels[firstLevel.id] = { stars: 3, heroic: false, plays: 1, wins: 1, best: { lives: 20, time: 100 } };
  p.setSetting('quality', 'low');
  const code = p.export();
  ok(typeof code === 'string' && /^[A-Za-z0-9+/=]+$/.test(code), 'export is base64');
  const q = Profile.load({ storage: new MemStorage() });
  q.import(code);
  ok(q.stars(firstLevel.id) === 3 && q.settings.quality === 'low', 'import(export()) round trip');
  const q2 = Profile.load({ storage: new MemStorage() });
  q2.import(JSON.stringify({ version: 1, levels: { [firstLevel.id]: { stars: 1 } }, upgrades: { ballistaDmg: 1 } }));
  ok(q2.stars(firstLevel.id) === 1 && q2.upgradeRank('spec_ballista') === 1, 'raw JSON import + migration');
  const before = JSON.stringify(q.data);
  const garbage = ['', '   ', 'hello world', 'aGVsbG8=', Buffer.from('[1,2]').toString('base64'), Buffer.from('{"foo":1}').toString('base64'),
    Buffer.from(JSON.stringify({ version: 999, levels: {} })).toString('base64'), JSON.stringify({ levels: 'nope' }), 'x'.repeat(5_000_000), null, 42];
  for (const g of garbage) ok(throws(() => q.import(g)), `import rejects garbage ${JSON.stringify(String(g).slice(0, 24))}`);
  ok(JSON.stringify(q.data) === before, 'failed imports leave the profile untouched');
  let msg = '';
  try {
    q.import('hello world');
  } catch (e) {
    msg = e.message;
  }
  ok(/Invalid save/.test(msg), `import error message readable ("${msg}")`);
}

section('profile: stars, upgrades, helpers');
{
  const st = new MemStorage();
  const p = Profile.load({ storage: st });
  ok(!p.canBuyUpgrade('startGold') && !p.buyUpgrade('startGold'), 'cannot buy without stars');
  p.data.levels[firstLevel.id] = { stars: 3, heroic: true, plays: 1, wins: 1, best: { lives: 20, time: 100 } };
  p.data.levels['bogus-level'] = { stars: 3, heroic: true, plays: 1, wins: 1, best: null };
  const H = firstLevel.challenge ? 1 : 0; // heroic star only exists for levels with a challenge
  ok(p.totalStars() === 3 + H, `stars only count real campaign levels (+heroic) (${p.totalStars()})`);
  p.data.achievements.flawless = Date.now();
  ok(p.totalStars() === 3 + H + ACHIEVEMENTS_BY_ID.flawless.reward.stars, 'achievement reward stars count');
  ok(p.achievementStars() === ACHIEVEMENTS_BY_ID.flawless.reward.stars, 'achievementStars()');
  ok(p.buyUpgrade('startGold') && p.upgradeRank('startGold') === 1, 'buy rank 1');
  ok(p.spentStars() === costToRank(UPGRADES.find((u) => u.id === 'startGold'), 1), 'spent stars');
  ok(!p.canBuyUpgrade('aegis'), 'requirements enforced');
  ok(!p.canBuyUpgrade('nope'), 'unknown upgrade');
  const mods = p.buildMods(firstLevel, {});
  ok(mods.startGold === 20, `buildMods applies upgrades (startGold ${mods.startGold})`);
  ok(p.refundUpgrade('startGold') && p.upgradeRank('startGold') === 0, 'refund one rank');
  p.data.upgrades = { startGold: 1, aetherDividends: 1 };
  ok(!p.refundUpgrade('startGold'), 'cannot refund a prerequisite in use');
  p.resetUpgrades();
  ok(p.spentStars() === 0, 'reset upgrades');

  p.data.upgrades = { seasonedVeteran: 2, battleDrills: 1 };
  const heroId = Object.keys(HeroDefs)[0];
  if (heroId) {
    const g = new Game({ level: firstLevel, mods: p.buildMods(firstLevel, {}), heroId, spells: [] });
    ok(g.hero.level === 3, `Seasoned Veteran: hero starts at level 3 (${g.hero.level})`);
    const g0 = new Game({ level: firstLevel, mods: defaultMods(), heroId, spells: [] });
    ok(g0.hero.level === 1, 'default hero starts at level 1');
  }
  p.data.upgrades = {};

  const wp = p.worldProgress(0);
  ok(wp.stars === 3 && wp.max === levelsOfWorld(0).length * 3 && wp.completed === 1 && wp.heroic === H, `worldProgress(0) ${JSON.stringify(wp)}`);
  ok(p.worldProgress(42).max === 0, 'worldProgress of a missing world');
  ok(p.levelBest(firstLevel.id)?.lives === 20 && p.levelBest('nope') === null, 'levelBest');
  ok(p.campaignProgress().stars === 3, 'campaignProgress');
  ok(p.isUnlocked(undefined) && p.isUnlocked({ level: firstLevel.id }) && !p.isUnlocked({ stars: 999 }), 'isUnlocked level/stars');
  ok(p.isUnlocked({ achievement: 'flawless' }) && !p.isUnlocked({ achievement: 'heroMax' }), 'isUnlocked achievement');
  ok(p.isUnlocked({ any: [{ stars: 999 }, { world: 0 }] }) && !p.isUnlocked({ all: [{ stars: 999 }, { world: 0 }] }), 'isUnlocked any/all');
  if (heroId) {
    ok(p.isHeroUnlocked(heroId) && p.isHeroUnlocked(HeroDefs[heroId]), 'isHeroUnlocked(id|def)');
    ok(p.selectHero(heroId) && p.selectedHeroId() === heroId, 'selectHero');
  }
  ok(!p.selectHero('nobody') && !p.isHeroUnlocked('nobody'), 'unknown hero rejected');
  ok(p.isSpellUnlocked({ id: 'x', unlock: { stars: 1 } }) && !p.isSpellUnlocked({ id: 'x', unlock: { stars: 9999 } }), 'isSpellUnlocked(def)');
  const spells = Object.keys(SpellDefs);
  const eq = p.equipSpells([...spells, spells[0], 'nope', 7]);
  ok(eq.length === Math.min(3, spells.filter((s) => p.isSpellUnlocked(s)).length) && !eq.includes('nope'), `equipSpells filters (${eq})`);
  ok(JSON.stringify(p.equippedSpells()) === JSON.stringify(eq), 'equippedSpells');
  const towers = p.unlockedTowerIds();
  ok(towers.length > 0 && towers.every((t) => TOWERS[t]), `unlockedTowerIds (${towers.length})`);
  ok(p.isHeroicUnlocked(firstLevel.id) === !!firstLevel.challenge, 'isHeroicUnlocked');
  ok(p.maxStars() >= campaign.length * 3, 'maxStars');
}

section('profile: recordResult');
{
  const p = Profile.load({ storage: new MemStorage() });
  const mk = (over = {}) => ({
    won: true, stars: 2, lives: 15, maxLives: 20, wave: 10, totalWaves: 10, time: 200, mode: 'campaign', levelId: firstLevel.id,
    stats: { kills: 100, bossKills: 1, goldEarned: 500, goldSpent: 400, towersBuilt: 5, towersSold: 1, upgrades: 3, spellsCast: 2, leaked: 5, damageDealt: 9000, earlyCalls: 2, killsByType: { scuttler: 100 }, killsByTower: { ballista: 60 } },
    ...over,
  });
  let r = p.recordResult(mk());
  ok(r.newStars === 2 && r.firstClear && p.stars(firstLevel.id) === 2, 'first clear 2 stars');
  r = p.recordResult(mk({ stars: 3, lives: 20 }));
  ok(r.newStars === 1 && !r.firstClear && p.stars(firstLevel.id) === 3 && r.newBest, 'improve to 3 stars, new best');
  r = p.recordResult(mk({ stars: 1 }));
  ok(r.newStars === 0 && p.stars(firstLevel.id) === 3 && r.prevStars === 3, 'worse result keeps stars');
  r = p.recordResult(mk({ stars: 3 }), { heroic: true });
  if (firstLevel.challenge) ok(r.heroicCleared && r.newStars === 1 && p.data.levels[firstLevel.id].heroic, 'heroic clear +1 star');
  else ok(!r.heroicCleared && r.newStars === 0 && !p.data.levels[firstLevel.id].heroic, 'no heroic star for a level without a challenge');
  r = p.recordResult(mk({ won: false, stars: 0 }));
  ok(p.data.stats.losses === 1 && p.data.stats.winStreak === 0 && p.data.stats.bestWinStreak === 4, 'loss resets streak');
  ok(p.data.stats.kills === 500 && p.data.stats.killsByTower.ballista === 300 && p.data.stats.games === 5, 'lifetime stats accumulate');
  ok(p.data.stats.flawless === 1, 'flawless wins counted');
  // endless
  r = p.recordResult(mk({ won: false, mode: 'endless', levelId: 'w1e', wave: 17 }), { mode: 'endless' });
  ok(p.endlessBest('w1e') === 17 && r.newEndlessBest && p.data.endlessStats.w1e.runs === 1, 'endless best');
  p.recordResult(mk({ won: false, mode: 'endless', levelId: 'w1e', wave: 9 }), { mode: 'endless' });
  ok(p.endlessBest('w1e') === 17, 'endless best kept');
  // daily
  p.recordResult(mk({ levelId: 'daily-2026-12-01', mode: 'daily', stars: 2 }), { mode: 'daily', dailyKey: '2026-12-01' });
  p.recordResult(mk({ levelId: 'daily-2026-12-01', mode: 'daily', won: false, stars: 0, wave: 30 }), { mode: 'daily', dailyKey: '2026-12-01' });
  const dr = p.dailyRecord('2026-12-01');
  ok(dr.won && dr.plays === 2 && dr.stars === 2 && dr.wave === 30 && p.dailyWins() === 1, `daily record ${JSON.stringify(dr)}`);
  ok(!p.data.levels['daily-2026-12-01'], 'daily does not create a level record');
  // random
  p.recordResult(mk({ levelId: 'random-123', mode: 'random' }), { mode: 'random' });
  ok(!p.data.levels['random-123'] && p.data.stats.randomWins === 1, 'random maps do not create level records');
  // unknown level in campaign mode / invalid input
  p.recordResult(mk({ levelId: 'no-such-level' }));
  ok(!p.data.levels['no-such-level'], 'unknown level not recorded');
  ok(!throws(() => p.recordResult(null)) && !throws(() => p.recordResult({})) && !throws(() => p.recordResult({ levelId: firstLevel.id })), 'invalid results ignored');
  p.recordRunDetails({ builtByType: { ballista: 3 }, branches: { 'ballista:a': 1 }, spells: { meteor: 2 }, heroAbilities: 4, mineGold: 50, heroId: 'kael', heroLevel: 6, heroKills: 30, won: true });
  ok(p.data.stats.towersBuiltByType.ballista === 3 && p.data.stats.branches['ballista:a'] === 1 && p.data.stats.heroes.kael.wins === 1 && p.data.stats.heroes.kael.bestLevel === 6, 'run details recorded');
}

// ================================================================== achievements end-to-end
/** a minimal stand-in for App: bus + profile + startLevel/finish/exit like src/App.js */
function makeApp(storage = new MemStorage()) {
  const app = { bus: new EventBus(), profile: Profile.load({ storage }), game: null, levelOpts: null, events: [] };
  app.bus.on('achievement', ({ def }) => app.events.push(def.id));
  app.achievements = new AchievementTracker(app);
  app.startLevel = (level, opts = {}) => {
    const mode = opts.mode || (level.endless ? 'endless' : 'campaign');
    const mods = app.profile.buildMods(level, { difficulty: opts.difficulty, heroic: opts.heroic, extra: opts.extraMods });
    const heroId = opts.heroId !== undefined ? opts.heroId : app.profile.selectedHeroId();
    const game = new Game({ level, mods, heroId, spells: opts.spells || app.profile.equippedSpells(), mode, seed: opts.seed ?? 4242 });
    app.game = game;
    app.levelOpts = { ...opts, levelId: level.id, mode };
    game.on('gameOver', (result) => {
      const ctx = { heroic: app.levelOpts.heroic, difficulty: app.levelOpts.difficulty, mode: app.levelOpts.mode, dailyKey: app.levelOpts.dailyKey };
      const progress = app.profile.recordResult(result, ctx);
      app.bus.emit('gameResult', { result, progress, ctx, game });
    });
    app.bus.emit('levelStarted', { game, view: null, opts: app.levelOpts });
    return game;
  };
  app.exitLevel = () => {
    const game = app.game;
    app.game = null;
    if (game) app.bus.emit('levelExited', { game });
  };
  return app;
}

function play(game, { maxTime = 1500, until = null } = {}) {
  const bot = new AutoPlayer(game, { skill: 1 });
  let steps = 0;
  while (game.state !== 'won' && game.state !== 'lost' && steps < maxTime / SIM_DT) {
    game.update(SIM_DT);
    bot.update(SIM_DT);
    steps++;
    if (until && until(game)) break;
  }
  return game;
}

const flush = () => new Promise((r) => setTimeout(r, 0));

section('achievements: real games (AutoPlayer)');
{
  const app = makeApp();
  const p = app.profile;
  ok(app.achievements.summary().unlocked === 0, 'nothing unlocked on a fresh profile');
  // give the run a healthy economy so the bot wins reliably and builds a lot
  p.data.upgrades = { startGold: 5 };
  const game = app.startLevel(firstLevel, { difficulty: 'casual' });
  // live progress while playing
  play(game, { until: (g) => g.stats.kills >= 30 });
  const live = app.achievements.getProgress('kills100');
  ok(live && live.cur === Math.min(100, game.stats.kills) && live.max === 100, `live counter progress includes the running battle (${JSON.stringify(live)})`);
  const lp = app.achievements.progress('kills100');
  ok(lp && lp.value === live.cur && lp.target === 100, 'progress() UI shape {value,target}');
  ok(p.data.stats.kills === 0, 'lifetime stats untouched mid-battle');
  play(game);
  ok(game.state === 'won' || game.state === 'lost', `game finished (${game.state}, wave ${game.waves.number}/${game.waves.total})`);
  const st = p.data.stats;
  ok(st.kills === game.stats.kills && st.kills > 0, `kills recorded once (${st.kills})`);
  ok(st.games === 1 && st.wins + st.losses === 1, 'one game recorded');
  ok(st.realPlayTime > 0 && st.realPlayTime < 600, `wall-clock play time recorded (${st.realPlayTime.toFixed(3)}s)`);
  ok(Math.abs(st.playTime - game.time) < 1e-6, 'game time recorded');
  const built = Object.values(st.towersBuiltByType).reduce((a, b) => a + b, 0);
  ok(built === game.stats.towersBuilt && built > 0, `towers built by type recorded (${built})`);
  if (game.hero) ok(st.heroes[game.hero.type]?.plays === 1 && st.heroes[game.hero.type].bestLevel === game.hero.level, 'hero usage recorded');
  if (game.state === 'won') {
    ok(!!p.data.achievements.firstWin && app.events.includes('firstWin'), 'firstWin unlocked + achievement event emitted');
    ok(p.stars(firstLevel.id) > 0, 'level stars recorded');
    if (game.lives >= game.maxLives) ok(!!p.data.achievements.flawless, 'flawless unlocked');
    if (game.stats.towersSold === 0) ok(!!p.data.achievements.noSell, 'noSell unlocked');
  }
  if (st.kills >= 100) ok(!!p.data.achievements.kills100, 'kills100 unlocked');
  if (game.stats.bossKills > 0) ok(!!p.data.achievements.bossFirst, 'bossFirst unlocked');
  ok(app.achievements.unlockedThisRun.length === app.events.length, 'unlockedThisRun matches events');
  const unlockedBefore = Object.keys(p.data.achievements).length;
  if (verbose) console.log('    unlocked:', app.events.join(', '));

  // a second game abandoned midway (quit): lifetime kills still count, no win/loss
  const killsBefore = st.kills;
  const realBefore = st.realPlayTime;
  const g2 = app.startLevel(firstLevel, { difficulty: 'casual', seed: 99 });
  app.bus.emit('pauseChanged', { paused: true });
  const t0 = Date.now();
  while (Date.now() - t0 < 30); // 30ms "paused" must not count
  app.bus.emit('pauseChanged', { paused: false });
  play(g2, { until: (g) => g.stats.kills >= 12 });
  app.exitLevel();
  ok(st.realPlayTime - realBefore < 0.5, 'paused time not counted as play time');
  ok(st.abandoned === 1 && st.kills === killsBefore + g2.stats.kills && st.games === 2 && st.wins + st.losses === 1, 'abandoned battle keeps kills, no win/loss');

  // restart without exit: the previous battle is flushed as abandoned
  const g3 = app.startLevel(firstLevel, { difficulty: 'casual', seed: 7 });
  play(g3, { until: (g) => g.stats.kills >= 5 });
  const g4 = app.startLevel(firstLevel, { difficulty: 'casual', seed: 8 });
  ok(st.abandoned === 2 && st.kills === killsBefore + g2.stats.kills + g3.stats.kills, 'restart flushes the previous battle');
  g3.update(SIM_DT);
  ok(st.abandoned === 2, 'old game events are ignored after restart');
  app.exitLevel();
  ok(Object.keys(p.data.achievements).length >= unlockedBefore, 'achievements persist');

  // reload from storage: everything persisted
  const reloaded = Profile.load({ storage: app.profile.storage });
  ok(reloaded.data.stats.kills === st.kills && Object.keys(reloaded.data.achievements).length === Object.keys(p.data.achievements).length, 'reloaded profile matches');
  ok(g4 !== null, 'restart game created');
}

section('endless: quitting keeps the record');
{
  const endless = LEVELS.find((l) => l.endless);
  if (endless) {
    const app = makeApp();
    const p = app.profile;
    const g = app.startLevel(endless, { difficulty: 'casual' });
    play(g, { maxTime: 600, until: (gg) => gg.waves.number >= 4 && !gg.waves.remaining.has(2) });
    const cleared = Math.min(g.waves.number, ...g.waves.remaining.keys());
    app.exitLevel();
    ok(p.endlessBest(endless.id) === cleared && cleared >= 3, `quit endless at wave ${g.waves.number}: best = ${cleared} cleared waves`);
    ok(p.data.endlessStats[endless.id]?.runs === 1 && p.data.stats.endlessRuns === 1, 'endless run counted');
    ok(p.data.stats.wins === 0 && p.data.stats.losses === 0, 'quitting endless is neither win nor loss');
  }
}

section('achievements: synthetic battle events');
{
  const app = makeApp();
  const p = app.profile;
  const level = firstLevel;
  const game = app.startLevel(level, {});
  const types = Object.keys(TOWERS);
  // build every tower type (events only — fullArsenal tracks types built)
  for (const t of types) game.emit('towerBuilt', { tower: { type: t, kind: 'tower', def: TOWERS[t] }, cost: 1 });
  ok(!!p.data.achievements.fullArsenal, 'fullArsenal: all tower types in one battle');
  game.emit('towerUpgraded', { tower: { type: 'ballista', branch: 'a', kind: 'tower', def: TOWERS.ballista } });
  ok(!!p.data.achievements.branch, 'branch: final form');
  for (let i = 0; i < 9; i++) game.emit('towerSold', { tower: {}, refund: 1 });
  ok(!p.data.achievements.fireSale, 'fireSale not yet at 9 sales');
  game.emit('towerSold', { tower: {}, refund: 1 });
  ok(!!p.data.achievements.fireSale, 'fireSale at 10 sales');
  game.emit('goldChanged', { gold: 1999, delta: 5, reason: 'bounty' });
  ok(!p.data.achievements.hoarder, 'hoarder not at 1999');
  game.emit('goldChanged', { gold: 2001, delta: 5, reason: 'bounty' });
  ok(!!p.data.achievements.hoarder, 'hoarder at 2000+');
  const mineTower = { kind: 'tower', type: 'mine', def: TOWERS.mine };
  game.emit('goldChanged', { gold: 100, delta: 40, reason: 'mine', from: mineTower });
  ok(app.achievements.run.mineGold === 40 && app.achievements.stat('mineGold') === 40, 'mine gold tracked live');
  // multi kill: 19 kills spread out, then 20 within 2s
  const fakeEnemy = { boss: false, type: 'scuttler', def: { id: 'scuttler' }, path: { length: 10 }, dist: 1 };
  for (let i = 0; i < 19; i++) {
    game.time = i * 0.5;
    game.emit('enemyKilled', { enemy: fakeEnemy, source: null, gold: 1 });
  }
  ok(!p.data.achievements.multiKill, 'multiKill not for spread out kills');
  for (let i = 0; i < 20; i++) {
    game.time = 20 + i * 0.09;
    game.emit('enemyKilled', { enemy: fakeEnemy, source: null, gold: 1 });
  }
  ok(!!p.data.achievements.multiKill, 'multiKill: 20 kills in 2 seconds');
  game.time = 30;
  game.emit('enemyKilled', { enemy: { ...fakeEnemy, boss: true, dist: 9.5 }, source: null, gold: 1 });
  ok(!!p.data.achievements.photoFinish, 'photoFinish: boss killed near the end');
  const hero = { kind: 'hero', kills: 100, maxLevel: 10 };
  game.emit('enemyKilled', { enemy: fakeEnemy, source: hero, gold: 1 });
  ok(!!p.data.achievements.champion, 'champion: hero with 100 kills');
  game.emit('heroLevelUp', { hero, level: 9 });
  ok(!p.data.achievements.heroMax, 'heroMax not at 9');
  game.emit('heroLevelUp', { hero, level: 10 });
  ok(!!p.data.achievements.heroMax, 'heroMax at max level');
  game.emit('spellCast', { id: 'a', def: {}, x: 0, z: 0 });
  game.time = 32;
  game.emit('spellCast', { id: 'b', def: {}, x: 0, z: 0 });
  game.time = 40;
  game.emit('spellCast', { id: 'c', def: {}, x: 0, z: 0 });
  ok(!p.data.achievements.spellstorm, 'spellstorm needs 3 spells within 5s');
  game.time = 41;
  game.emit('spellCast', { id: 'b', def: {}, x: 0, z: 0 });
  game.time = 42;
  game.emit('spellCast', { id: 'a', def: {}, x: 0, z: 0 });
  ok(!!p.data.achievements.spellstorm, 'spellstorm: 3 different spells in 5s');
  game.stats.earlyCalls = 10;
  game.emit('waveStart', { index: 3, wave: {}, early: true, bonus: 5 });
  ok(!!p.data.achievements.blitz, 'blitz: 10 early calls');
  if (TOWERS.beacon) {
    game.towers.push({ def: TOWERS.beacon, state: { buffed: 8 } });
    game.emit('waveCleared', { index: 3, wave: {}, bonus: 0 });
    game.towers.pop();
    ok(!!p.data.achievements.beaconLight, 'beaconLight: 8 towers empowered');
  }
  // forced result: lost battle -> no firstWin
  game.forceFinish(false);
  ok(!p.data.achievements.firstWin, 'no firstWin on defeat');
  ok(p.data.stats.towersBuiltByType.ballista === 1 && p.data.stats.branches['ballista:a'] === 1 && p.data.stats.towersSold >= 0, 'run details recorded at result');
  ok(p.data.stats.spellsById.a === 2, 'spells by id recorded');

  // clutch, minimalist (needs >= 6 available types), veteran
  const g2 = app.startLevel(level, { difficulty: 'veteran' });
  for (const t of ['ballista', 'cannon']) g2.emit('towerBuilt', { tower: { type: t, kind: 'tower', def: TOWERS[t] }, cost: 1 });
  g2.lives = 1;
  g2.forceFinish(true);
  ok(!!p.data.achievements.clutch, 'clutch: won with 1 life');
  ok(!!p.data.achievements.veteranWin, 'veteranWin');
  ok(!!p.data.achievements.firstWin, 'firstWin on forced win');
  ok(!!p.data.achievements.minimalist === g2.availableTowers.length >= 6, `minimalist depends on available towers (${g2.availableTowers.length})`);
  ok(!!p.data.achievements.noSell, 'noSell on a win without selling');
  ok(!p.data.achievements.flawless, 'not flawless with 1 life');
  app.exitLevel();
  ok(p.data.stats.abandoned === 0, 'finished battles are not abandoned on exit');
}

section('achievements: counters & profile-driven');
{
  const app = makeApp();
  const p = app.profile;
  // lifetime counters from stats (e.g. imported save)
  p.data.stats.kills = 1000;
  p.data.stats.spellsCast = 100;
  p.data.stats.killsByTower.ballista = 1000;
  p.data.stats.killsByType = Object.fromEntries(Object.keys((await import('../src/data/enemies.js')).ENEMIES).slice(0, 25).map((k) => [k, 1]));
  p.save();
  await flush();
  for (const id of ['kills100', 'kills1k', 'spells100', 'towerKills_ballista', 'bestiary']) ok(!!p.data.achievements[id], `${id} unlocked from lifetime stats`);
  ok(!p.data.achievements.kills10k, 'kills10k not yet');
  const pr = app.achievements.getProgress('kills10k');
  ok(pr.cur === 1000 && pr.max === 10000, 'getProgress {cur,max}');
  ok(app.achievements.getProgress('firstWin') === null, 'non-counter has no progress');
  ok(app.achievements.getProgress('bossFirst') === null, 'one-shot counter has no progress bar');
  ok(app.achievements.getProgress('nope') === null, 'unknown id progress null');
  // slay bosses via killsByType
  const bossIds = ACHIEVEMENTS.filter((a) => a.id.startsWith('slay_')).map((a) => a.id.slice(5));
  p.data.stats.killsByType[bossIds[0]] = 1;
  p.save();
  await flush();
  ok(!!p.data.achievements['slay_' + bossIds[0]], `slay_${bossIds[0]} from lifetime kills`);
  // endless / daily
  p.data.endless.w1e = 26;
  p.data.daily['2026-11-30'] = { wave: 20, won: true, plays: 1, stars: 3, lives: 20, time: 1 };
  p.save();
  await flush();
  ok(p.data.achievements.endless10 && p.data.achievements.endless25 && !p.data.achievements.endless50, 'endless milestones');
  ok(!!p.data.achievements.dailyFirst && !p.data.achievements.daily7, 'daily milestones');
  // stars & upgrades
  for (const l of campaign) p.data.levels[l.id] = { stars: 3, heroic: !!l.challenge, plays: 1, wins: 1, best: null };
  p.save();
  await flush();
  for (let w = 0; w < WORLDS.length; w++) {
    const has = levelsOfWorld(w).length > 0;
    const a = ACHIEVEMENTS.find((x) => x.id === `worldStars_${WORLDS[w].id}`);
    ok(!!p.data.achievements[a.id] === has, `${a.id} ${has ? 'unlocked' : 'unattainable without levels'}`);
  }
  ok(!!p.data.achievements.allStars, 'allStars');
  const starsNow = p.totalStars();
  ok(starsNow === p.campaignStars() + p.heroicStars() + p.achievementStars(), `totalStars = campaign + heroic + rewards (${starsNow})`);
  ok(!!p.data.achievements.stars50 === starsNow >= 50, 'stars50 matches total stars');
  const cheap = UPGRADES.find((u) => !u.requires);
  p.buyUpgrade(cheap.id);
  await flush();
  ok(!!p.data.achievements.investor, 'investor after first upgrade');
  p.data.upgrades[cheap.id] = cheap.maxRank;
  p.save();
  await flush();
  ok(!!p.data.achievements.perfectionist, 'perfectionist after a maxed upgrade');
  // no double unlock / no duplicate events
  const n = app.events.length;
  ok(!app.achievements.unlock('kills100') && app.events.length === n, 'unlock() is idempotent');
  ok(new Set(app.events).size === app.events.length, 'no duplicate achievement events');
  const sum = app.achievements.summary();
  ok(sum.unlocked === Object.keys(p.data.achievements).filter((id) => ACHIEVEMENTS_BY_ID[id]).length && sum.total === ACHIEVEMENTS.length, `summary ${JSON.stringify(sum)}`);
  ok(app.achievements.list().length === ACHIEVEMENTS.length, 'list()');
  app.achievements.dispose();
}

section('achievements: robustness');
{
  // tracker with a bare app (no levels / heroes data issues must not throw)
  const bus = new EventBus();
  const p = Profile.load({ storage: new MemStorage() });
  const t = new AchievementTracker({ bus, profile: p });
  ok(!throws(() => bus.emit('gameResult', {})), 'empty gameResult ignored');
  ok(!throws(() => bus.emit('gameResult', { result: { won: true, lives: 1, maxLives: 20, levelId: 'x' }, ctx: {} })), 'gameResult without a run');
  ok(!!p.data.achievements.firstWin, 'result predicates work without a tracked run');
  ok(!throws(() => bus.emit('levelExited', {})), 'levelExited without a run');
  ok(!throws(() => bus.emit('levelStarted', {})), 'levelStarted without a game');
  for (const a of ACHIEVEMENTS) if (a.count) ok(!throws(() => t.getProgress(a.id)), `progress(${a.id}) safe`);
  ok(achievementTarget(null) === 0 && achievementTarget({ count: () => 1, target: () => { throw new Error('x'); } }) === 0, 'achievementTarget guards');
  t.dispose();
}

console.log(`\n${passed} passed, ${failures.length} failed (${warnings} expected warnings)`);
if (failures.length) {
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
}
