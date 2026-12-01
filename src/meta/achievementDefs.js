/**
 * ACHIEVEMENT DEFINITIONS (pure data + predicates; no DOM). The AchievementTracker
 * (src/meta/achievements.js) evaluates them. Profile imports this module for reward stars.
 *
 *   { id, name, desc, icon, category, hidden?, reward?: { stars },
 *     // counters (lifetime / collection progress, shown as a progress bar):
 *     count?(t) -> number, target?: number | (() => number),
 *     // in-battle triggers: game event name -> predicate (t, payload) -> boolean
 *     on?: { enemyKilled?, towerBuilt?, towerUpgraded?, towerSold?, goldChanged?, waveStart?, waveCleared?, spellCast?, heroLevelUp? },
 *     // end of battle (gameResult): (t, result, ctx) -> boolean
 *     result?(t, result, ctx) -> boolean }
 *
 * `t` is the tracker "lens": t.profile, t.run (current battle state or null), t.game (live game or null),
 * t.stat(key) (lifetime + live), t.mapStat(map, id), t.mapCount(map, filter?) and t.endlessBest().
 * Achievements must never throw on missing content (no heroes, no levels for a world...): a counter whose
 * target is 0 is simply unattainable until the content exists.
 */
import { LEVELS, levelsOfWorld } from '../data/levels/index.js';
import { WORLDS } from '../data/worlds.js';
import { TOWERS } from '../data/towers.js';
import { ENEMIES } from '../data/enemies.js';
import { HeroDefs } from '../sim/registry.js';

export const ACHIEVEMENT_CATEGORIES = [
  { id: 'campaign', name: 'Campaign', icon: '🗺️' },
  { id: 'combat', name: 'Combat', icon: '⚔️' },
  { id: 'towers', name: 'Towers', icon: '🏰' },
  { id: 'heroes', name: 'Heroes & Magic', icon: '🦸' },
  { id: 'economy', name: 'Economy', icon: '💰' },
  { id: 'progress', name: 'Progress', icon: '⭐' },
  { id: 'modes', name: 'Endless & Daily', icon: '♾️' },
  { id: 'secrets', name: 'Secrets', icon: '❔' },
];

const campaignLevels = () => LEVELS.filter((l) => !l.endless && !l.hidden);
const isBattle = (ctx) => !ctx?.mode || ctx.mode === 'campaign' || ctx.mode === 'daily' || ctx.mode === 'random';
const fmt = (n) => n.toLocaleString('en-US');

// ---------------------------------------------------------------------- campaign
const CAMPAIGN = [
  {
    id: 'firstWin',
    name: 'First Light',
    desc: 'Win your first battle.',
    icon: '🏆',
    result: (t, r) => r.won,
  },
  {
    id: 'flawless',
    name: 'Flawless Defense',
    desc: 'Win a battle without losing a single life.',
    icon: '💎',
    reward: { stars: 1 },
    result: (t, r, ctx) => r.won && isBattle(ctx) && r.lives >= r.maxLives,
  },
  {
    id: 'noSell',
    name: 'No Take-Backs',
    desc: 'Win a battle without selling a single tower.',
    icon: '🧱',
    result: (t, r) => r.won && !!t.run && t.run.sold === 0 && t.run.built > 0,
  },
  {
    id: 'minimalist',
    name: 'Minimalist',
    desc: 'Win a battle that offers at least 6 tower types using no more than 3 of them.',
    icon: '🎨',
    reward: { stars: 1 },
    result: (t, r) => r.won && !!t.run && t.run.types.size >= 1 && t.run.types.size <= 3 && t.run.available >= 6,
  },
  {
    id: 'veteranWin',
    name: 'Hardened',
    desc: 'Win a battle on Veteran difficulty.',
    icon: '💀',
    reward: { stars: 1 },
    result: (t, r) => r.won && t.run?.difficulty === 'veteran',
  },
  {
    id: 'blitz',
    name: 'Blitzkrieg',
    desc: 'Call 10 waves early in a single battle.',
    icon: '⏩',
    on: { waveStart: (t) => (t.game?.stats.earlyCalls || 0) >= 10 },
  },
  {
    id: 'heroicFirst',
    name: 'Heroic Deed',
    desc: 'Conquer a level on Heroic.',
    icon: '🛡️',
    count: (t) => t.heroicClears(),
    target: 1,
  },
  {
    id: 'heroic10',
    name: 'Legend of the Isles',
    desc: 'Conquer 10 levels on Heroic.',
    icon: '⚜️',
    reward: { stars: 1 },
    count: (t) => t.heroicClears(),
    target: 10,
  },
  {
    id: 'heroicAll',
    name: 'Mythic Warden',
    desc: 'Conquer every level on Heroic.',
    icon: '🌟',
    reward: { stars: 2 },
    count: (t) => t.heroicClears(),
    target: () => campaignLevels().filter((l) => l.challenge).length,
  },
];

const WORLD_TITLES = [
  { name: 'Warden of the Vale', icon: '🌿' },
  { name: 'Lord of the Dunes', icon: '🏜️' },
  { name: 'Frostpeak Sovereign', icon: '🏔️' },
  { name: 'Keeper of the Hollows', icon: '🔷' },
  { name: 'Voidwalker', icon: '🌌' },
];
WORLDS.forEach((w, i) => {
  const title = WORLD_TITLES[i] || { name: `${w.name} Perfected`, icon: w.icon || '⭐' };
  CAMPAIGN.push({
    id: `worldStars_${w.id}`,
    name: title.name,
    desc: `Earn all 3 stars on every level of ${w.name}.`,
    icon: title.icon,
    reward: { stars: 1 },
    count: (t) => t.profile.worldProgress(i).stars,
    target: () => levelsOfWorld(i).length * 3,
  });
});
CAMPAIGN.push({
  id: 'allStars',
  name: 'Constellation',
  desc: 'Earn all 3 stars on every campaign level.',
  icon: '✨',
  reward: { stars: 2 },
  count: (t) => t.profile.campaignStars(),
  target: () => campaignLevels().length * 3,
});

// ---------------------------------------------------------------------- combat
const COMBAT = [
  { id: 'kills100', name: 'Pest Control', desc: 'Defeat 100 enemies.', icon: '🪲', count: (t) => t.stat('kills'), target: 100 },
  { id: 'kills1k', name: 'Swarm Breaker', desc: `Defeat ${fmt(1000)} enemies.`, icon: '🗡️', count: (t) => t.stat('kills'), target: 1000 },
  { id: 'kills10k', name: 'Bane of the Hollow', desc: `Defeat ${fmt(10000)} enemies.`, icon: '☠️', reward: { stars: 1 }, count: (t) => t.stat('kills'), target: 10000 },
  { id: 'bossFirst', name: 'Giant Slayer', desc: 'Defeat a boss.', icon: '👑', count: (t) => t.stat('bossKills'), target: 1 },
  {
    id: 'multiKill',
    name: 'Chain Reaction',
    desc: 'Defeat 20 enemies within 2 seconds.',
    icon: '💥',
    on: { enemyKilled: (t) => t.run?.multiKill >= 20 },
  },
  {
    id: 'bestiary',
    name: 'Field Researcher',
    desc: 'Defeat 25 different kinds of enemies.',
    icon: '📖',
    count: (t) => t.mapCount('killsByType', (id) => !!ENEMIES[id]),
    target: 25,
  },
];

const BOSS_TITLES = {
  boss_thornback: { name: 'Timber!', icon: '🌳', verb: 'Fell' },
  boss_sandwyrm: { name: 'Wyrmslayer', icon: '🐍', verb: 'Defeat' },
  boss_rime: { name: 'The Great Thaw', icon: '🧊', verb: 'Shatter' },
  boss_prism: { name: 'Shattered Spectrum', icon: '💠', verb: 'Defeat' },
  boss_herald: { name: 'Silence the Herald', icon: '🕳️', verb: 'Defeat' },
  boss_hydra: { name: 'Heads Will Roll', icon: '🐉', verb: 'Defeat' },
  boss_stormwing: { name: 'Clipped Wings', icon: '🦅', verb: 'Bring down' },
};
for (const e of Object.values(ENEMIES)) {
  if (!e.boss || e.summonOnly) continue;
  const b = BOSS_TITLES[e.id] || { name: `${e.name} Slain`, icon: '👹', verb: 'Defeat' };
  COMBAT.push({
    id: 'slay_' + e.id,
    name: b.name,
    desc: `${b.verb} ${e.name.startsWith('The ') ? 'the ' + e.name.slice(4) : 'the ' + e.name}.`,
    icon: b.icon,
    count: (t) => t.mapStat('killsByType', e.id),
    target: 1,
  });
}

// ---------------------------------------------------------------------- towers
const TOWER_FEATS = {
  ballista: { name: 'Bolt from the Blue', icon: '🏹', target: 1000 },
  cannon: { name: 'Big Bada Boom', icon: '💣', target: 1000 },
  frost: { name: 'Cold Shoulder', icon: '❄️', target: 300 },
  tesla: { name: 'Thunderstruck', icon: '⚡', target: 1000 },
  flame: { name: 'Pyromaniac', icon: '🔥', target: 1000 },
  mortar: { name: 'Shell Shock', icon: '🎯', target: 1000 },
  prism: { name: 'Death Ray', icon: '🔆', target: 750 },
  venom: { name: 'Plague Doctor', icon: '🧪', target: 750 },
  railgun: { name: 'Line Them Up', icon: '🔫', target: 500 },
  vortex: { name: 'Gravity Always Wins', icon: '🌀', target: 300 },
  missile: { name: 'Fire and Forget', icon: '🚀', target: 750 },
};
const branchCount = () => Object.values(TOWERS).reduce((n, d) => n + Object.keys(d.branches || {}).length, 0);

const TOWER_ACH = [
  {
    id: 'branch',
    name: 'Specialist',
    desc: 'Upgrade a tower to one of its two final forms.',
    icon: '🔱',
    on: { towerUpgraded: (t, p) => !!p?.tower?.branch },
  },
  {
    id: 'allBranches',
    name: 'Grand Architect',
    desc: 'Build every final form of every tower.',
    icon: '🏛️',
    reward: { stars: 2 },
    count: (t) => t.mapCount('branches', (k) => {
      const [tid, b] = k.split(':');
      return !!TOWERS[tid]?.branches?.[b];
    }),
    target: branchCount,
  },
  {
    id: 'fullArsenal',
    name: 'Full Arsenal',
    desc: `Build all ${Object.keys(TOWERS).length} tower types in a single battle.`,
    icon: '🧰',
    reward: { stars: 1 },
    on: { towerBuilt: (t) => !!t.run && t.run.types.size >= Object.keys(TOWERS).length },
  },
];
for (const [tid, f] of Object.entries(TOWER_FEATS)) {
  const def = TOWERS[tid];
  if (!def) continue;
  TOWER_ACH.push({
    id: 'towerKills_' + tid,
    name: f.name,
    desc: `Defeat ${fmt(f.target)} enemies with ${def.name}s.`,
    icon: f.icon,
    count: (t) => t.mapStat('killsByTower', tid),
    target: f.target,
  });
}
if (TOWERS.mine)
  TOWER_ACH.push({
    id: 'towerGold_mine',
    name: 'Aether Tycoon',
    desc: `Earn ${fmt(5000)} gold from Aether Mines.`,
    icon: '⛏️',
    count: (t) => t.stat('mineGold'),
    target: 5000,
  });
if (TOWERS.beacon) {
  const beaconCheck = (t) => {
    const g = t.game;
    if (!g) return false;
    for (const tw of g.towers) if (tw.def.behavior === 'support' && (tw.state?.buffed || 0) >= 8) return true;
    return false;
  };
  TOWER_ACH.push({
    id: 'beaconLight',
    name: 'Guiding Light',
    desc: 'Empower 8 towers with a single Arcane Beacon.',
    icon: '🔮',
    on: { waveStart: beaconCheck, waveCleared: beaconCheck, towerUpgraded: beaconCheck },
  });
}

// ---------------------------------------------------------------------- heroes & magic
const HEROES = [
  {
    id: 'heroMax',
    name: 'Living Legend',
    desc: 'Raise your hero to maximum level in a single battle.',
    icon: '🦸',
    reward: { stars: 1 },
    on: { heroLevelUp: (t, p) => !!p?.hero && p.level >= p.hero.maxLevel },
  },
  {
    id: 'champion',
    name: 'Champion',
    desc: 'Your hero defeats 100 enemies in a single battle.',
    icon: '🥇',
    on: { enemyKilled: (t, p) => p?.source?.kind === 'hero' && p.source.kills >= 100 },
  },
  {
    id: 'heroAll',
    name: 'Fellowship',
    desc: 'Win a battle with every hero.',
    icon: '🤝',
    reward: { stars: 1 },
    count: (t) => Object.keys(HeroDefs).filter((id) => (t.profile.data.stats.heroes[id]?.wins || 0) > 0).length,
    target: () => Math.max(3, Object.keys(HeroDefs).length),
  },
  { id: 'spells100', name: 'Archmage', desc: 'Cast 100 spells.', icon: '🧙', count: (t) => t.stat('spellsCast'), target: 100 },
  {
    id: 'spellstorm',
    name: 'Spellstorm',
    desc: 'Cast 3 different spells within 5 seconds.',
    icon: '🌪️',
    on: {
      spellCast: (t) => {
        const casts = t.run?.casts;
        if (!casts || casts.length < 3) return false;
        const now = t.game.time;
        const ids = new Set();
        for (const c of casts) if (now - c.time <= 5) ids.add(c.id);
        return ids.size >= 3;
      },
    },
  },
];

// ---------------------------------------------------------------------- economy & progress
const ECONOMY = [
  {
    id: 'hoarder',
    name: "Dragon's Hoard",
    desc: `Hold ${fmt(2000)} gold at once.`,
    icon: '🐲',
    on: { goldChanged: (t, p) => (p?.gold || 0) >= 2000 },
  },
  { id: 'tycoon', name: 'Golden Touch', desc: `Earn ${fmt(100000)} gold.`, icon: '🪙', count: (t) => t.stat('goldEarned'), target: 100000 },
];

const PROGRESS = [
  {
    id: 'investor',
    name: 'Investor',
    desc: 'Buy your first star upgrade.',
    icon: '📈',
    count: (t) => Object.values(t.profile.data.upgrades).reduce((n, r) => n + r, 0),
    target: 1,
  },
  {
    id: 'perfectionist',
    name: 'Perfectionist',
    desc: 'Raise a star upgrade to its maximum rank.',
    icon: '🏅',
    count: (t) => (t.maxedUpgrades() > 0 ? 1 : 0),
    target: 1,
  },
  { id: 'stars50', name: 'Rising Star', desc: 'Collect 50 stars.', icon: '⭐', count: (t) => t.profile.totalStars(), target: 50 },
];

// ---------------------------------------------------------------------- endless & daily
const MODES = [
  { id: 'endless10', name: 'Holding the Line', desc: 'Reach wave 10 in Endless mode.', icon: '♾️', count: (t) => t.endlessBest(), target: 10 },
  { id: 'endless25', name: 'Unyielding', desc: 'Reach wave 25 in Endless mode.', icon: '🗿', count: (t) => t.endlessBest(), target: 25 },
  { id: 'endless50', name: 'Eternal Bastion', desc: 'Reach wave 50 in Endless mode.', icon: '🏰', reward: { stars: 1 }, count: (t) => t.endlessBest(), target: 50 },
  { id: 'dailyFirst', name: 'Daily Duty', desc: 'Conquer a Daily Challenge.', icon: '📅', count: (t) => t.profile.dailyWins(), target: 1 },
  { id: 'daily7', name: 'Devoted Warden', desc: 'Conquer 7 Daily Challenges.', icon: '🗓️', reward: { stars: 1 }, count: (t) => t.profile.dailyWins(), target: 7 },
];

// ---------------------------------------------------------------------- secrets (hidden until unlocked)
const SECRETS = [
  {
    id: 'clutch',
    name: 'By a Thread',
    desc: 'Win a battle with exactly 1 life remaining.',
    icon: '😅',
    hidden: true,
    result: (t, r) => r.won && r.lives === 1,
  },
  {
    id: 'fireSale',
    name: 'Clearance Sale',
    desc: 'Sell 10 towers in a single battle.',
    icon: '🏷️',
    hidden: true,
    on: { towerSold: (t) => (t.run?.sold || 0) >= 10 },
  },
  {
    id: 'photoFinish',
    name: 'Photo Finish',
    desc: 'Defeat a boss in the last stretch of its road.',
    icon: '📸',
    hidden: true,
    on: {
      enemyKilled: (t, p) => {
        const e = p?.enemy;
        return !!e && e.boss && !e.leaked && e.path?.length > 0 && e.dist >= e.path.length * 0.9;
      },
    },
  },
  {
    id: 'midnight',
    name: 'Midnight Watch',
    desc: 'Win a battle between midnight and 4 AM.',
    icon: '🦉',
    hidden: true,
    result: (t, r) => r.won && new Date().getHours() < 4,
  },
];

const withCat = (list, category) => list.map((a) => ({ category, ...a }));

export const ACHIEVEMENTS = [
  ...withCat(CAMPAIGN, 'campaign'),
  ...withCat(COMBAT, 'combat'),
  ...withCat(TOWER_ACH, 'towers'),
  ...withCat(HEROES, 'heroes'),
  ...withCat(ECONOMY, 'economy'),
  ...withCat(PROGRESS, 'progress'),
  ...withCat(MODES, 'modes'),
  ...withCat(SECRETS, 'secrets'),
];

export const ACHIEVEMENTS_BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

/** resolved numeric target of a counter achievement (0 when not a counter / not attainable) */
export function achievementTarget(def) {
  if (!def || !def.count) return 0;
  try {
    const t = typeof def.target === 'function' ? def.target() : def.target;
    return Number.isFinite(t) && t > 0 ? t : 0;
  } catch {
    return 0;
  }
}
