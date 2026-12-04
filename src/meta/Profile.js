import { LEVELS, getLevel, levelsOfWorld } from '../data/levels/index.js';
import { WORLDS } from '../data/worlds.js';
import { TOWERS } from '../data/towers.js';
import { applyDifficulty, applyModSpec, defaultMods } from '../sim/mods.js';
import { HeroDefs, SpellDefs } from '../sim/registry.js';
import { UPGRADES, UPGRADES_BY_ID, RENAMED_UPGRADES, costToRank } from './upgrades.js';
import { ACHIEVEMENTS_BY_ID } from './achievementDefs.js';

/** localStorage keys (the main key keeps its historical name so old saves load) */
const KEY = 'aether-bastion-save-v1';
const BACKUP_KEY = 'aether-bastion-save-backup';
const CORRUPT_KEY = 'aether-bastion-save-corrupt';

/** current save schema version (see MIGRATIONS) */
export const SAVE_VERSION = 2;
/** max spells that can be equipped at once */
export const MAX_EQUIPPED_SPELLS = 3;
const MAX_IMPORT_LENGTH = 4_000_000;

export const DEFAULT_SETTINGS = {
  masterVolume: 0.8,
  musicVolume: 0.5,
  sfxVolume: 0.8,
  muted: false,
  quality: 'high', // low | medium | high
  damageNumbers: true,
  floatingGold: true,
  screenShake: true,
  screenFlash: true, // full-screen flashes, damage pulses, sky lightning, chromatic kicks
  fxLights: true, // dynamic point lights from explosions (high quality)
  autoStartWaves: false,
  difficulty: 'normal',
  tutorial: true,
};

/** lifetime counters (profile.data.stats). Numbers unless noted. */
function freshStats() {
  return {
    kills: 0,
    bossKills: 0,
    goldEarned: 0,
    goldSpent: 0,
    towersBuilt: 0,
    towersSold: 0,
    upgrades: 0,
    wins: 0,
    losses: 0,
    abandoned: 0,
    games: 0,
    playTime: 0, // seconds of game time (all modes, incl. abandoned battles)
    realPlayTime: 0, // wall-clock seconds spent in battles (unpaused)
    spellsCast: 0,
    heroAbilities: 0,
    leaked: 0,
    damageDealt: 0,
    earlyCalls: 0,
    mineGold: 0, // gold paid by Aether Mines (income, interest, prospecting)
    flawless: 0, // wins without losing a life
    heroicWins: 0,
    veteranWins: 0,
    winStreak: 0,
    bestWinStreak: 0,
    randomPlays: 0,
    randomWins: 0,
    endlessRuns: 0,
    killsByType: {}, // enemyId -> n
    killsByTower: {}, // towerId -> n
    towersBuiltByType: {}, // towerId -> n
    branches: {}, // 'towerId:a|b' -> n   (final forms built)
    spellsById: {}, // spellId -> casts
    heroes: {}, // heroId -> { plays, wins, kills, bestLevel }
  };
}

const STAT_MAPS = ['killsByType', 'killsByTower', 'towersBuiltByType', 'branches', 'spellsById'];

function freshData() {
  return {
    version: SAVE_VERSION,
    created: Date.now(),
    levels: {}, // levelId -> { stars: 0..3, heroic: bool, best: { lives, time } | null, plays, wins, firstWin? }
    endless: {}, // levelId -> best wave (number)
    endlessStats: {}, // levelId -> { runs, bestKills, bestTime }
    daily: {}, // 'YYYY-MM-DD' -> { wave, won, plays, stars, lives, time }
    upgrades: {}, // upgradeId -> rank
    achievements: {}, // id -> unlocked timestamp
    stats: freshStats(),
    seen: { enemies: {}, towers: {}, tips: {} },
    heroes: { selected: 'kael' },
    spells: { equipped: ['meteor', 'frostNova'] },
    settings: { ...DEFAULT_SETTINGS },
  };
}

// ====================================================================== validation helpers
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const nonNeg = (v) => Math.max(0, num(v));
const int = (v, lo, hi, d = lo) => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : d;
  return Math.max(lo, Math.min(hi, n));
};
const SAFE_KEY = /^[\w:.\-]{1,64}$/;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function numMap(v) {
  const out = {};
  if (!isObj(v)) return out;
  for (const [k, n] of Object.entries(v)) if (SAFE_KEY.test(k) && typeof n === 'number' && Number.isFinite(n) && n > 0) out[k] = n;
  return out;
}

/**
 * Structural check used by import() and load(): returns a list of problems that make the object
 * unusable as a save (empty list = acceptable; minor issues are repaired by sanitize()).
 */
export function validateSave(data, { allowNewer = false } = {}) {
  const errors = [];
  if (!isObj(data)) return ['not an object'];
  if (data.version != null && (typeof data.version !== 'number' || !Number.isFinite(data.version) || data.version < 0))
    errors.push('bad version');
  else if (data.version > SAVE_VERSION && !allowNewer) errors.push(`save is from a newer version (${data.version})`);
  if (!isObj(data.levels)) errors.push('missing levels');
  for (const k of ['endless', 'daily', 'upgrades', 'achievements', 'stats', 'seen', 'settings', 'heroes', 'spells', 'endlessStats'])
    if (data[k] != null && !isObj(data[k])) errors.push(`${k} must be an object`);
  if (isObj(data.levels)) {
    for (const [id, rec] of Object.entries(data.levels)) {
      if (!SAFE_KEY.test(id)) errors.push(`bad level id "${String(id).slice(0, 20)}"`);
      else if (!isObj(rec)) errors.push(`level ${id}: not an object`);
      else if (rec.stars != null && (typeof rec.stars !== 'number' || rec.stars < 0 || rec.stars > 3)) errors.push(`level ${id}: bad stars`);
      if (errors.length > 8) break;
    }
  }
  if (isObj(data.upgrades))
    for (const [id, r] of Object.entries(data.upgrades))
      if (typeof r !== 'number' || !Number.isFinite(r) || r < 0) {
        errors.push(`upgrade ${String(id).slice(0, 20)}: bad rank`);
        break;
      }
  return errors;
}

/**
 * Versioned migrations: MIGRATIONS[n] upgrades a save from version n to n + 1.
 * Saves without a version are treated as version 1 (the original format).
 */
const MIGRATIONS = {
  1(d) {
    // renamed upgrades
    if (isObj(d.upgrades))
      for (const [from, to] of Object.entries(RENAMED_UPGRADES))
        if (d.upgrades[from] != null) {
          d.upgrades[to] = Math.max(d.upgrades[to] || 0, d.upgrades[from]);
          delete d.upgrades[from];
        }
    // early builds recorded daily / generated maps as campaign levels: drop those records
    if (isObj(d.levels)) for (const id of Object.keys(d.levels)) if (/^(daily|random|gen)[-_:]/i.test(id)) delete d.levels[id];
    // daily records gain play counts
    if (isObj(d.daily)) for (const r of Object.values(d.daily)) if (isObj(r) && r.plays == null) r.plays = 1;
    if (isObj(d.stats) && d.stats.games == null) d.stats.games = nonNeg(d.stats.wins) + nonNeg(d.stats.losses);
    return d;
  },
};

export function migrateSave(data) {
  let v = typeof data.version === 'number' && data.version >= 1 ? Math.floor(data.version) : 1;
  while (v < SAVE_VERSION) {
    const m = MIGRATIONS[v];
    if (m) data = m(data) || data;
    v++;
  }
  data.version = Math.max(v, SAVE_VERSION);
  return data;
}

/** repair / normalise every field (never throws); returns a clean data object */
export function sanitizeSave(raw) {
  const base = freshData();
  const d = isObj(raw) ? raw : {};
  const out = base;
  out.version = Math.max(SAVE_VERSION, Math.floor(num(d.version, SAVE_VERSION)));
  out.created = num(d.created, base.created);

  if (isObj(d.levels))
    for (const [id, r] of Object.entries(d.levels)) {
      if (!SAFE_KEY.test(id) || !isObj(r)) continue;
      const rec = { stars: int(r.stars, 0, 3, 0), heroic: !!r.heroic, plays: nonNeg(r.plays), wins: nonNeg(r.wins), best: null };
      if (isObj(r.best) && Number.isFinite(r.best.lives) && Number.isFinite(r.best.time)) rec.best = { lives: Math.max(0, r.best.lives), time: Math.max(0, Math.round(r.best.time)) };
      if (typeof r.firstWin === 'number') rec.firstWin = r.firstWin;
      if (rec.stars > 0 && rec.wins === 0) rec.wins = 1;
      if (rec.plays < rec.wins) rec.plays = rec.wins;
      out.levels[id] = rec;
    }

  if (isObj(d.endless)) for (const [id, w] of Object.entries(d.endless)) if (SAFE_KEY.test(id) && num(w) > 0) out.endless[id] = Math.floor(num(w));
  if (isObj(d.endlessStats))
    for (const [id, r] of Object.entries(d.endlessStats))
      if (SAFE_KEY.test(id) && isObj(r)) out.endlessStats[id] = { runs: nonNeg(r.runs), bestKills: nonNeg(r.bestKills), bestTime: nonNeg(r.bestTime) };

  if (isObj(d.daily))
    for (const [k, r] of Object.entries(d.daily)) {
      if (!DATE_KEY.test(k) || !isObj(r)) continue;
      out.daily[k] = { wave: nonNeg(r.wave), won: !!r.won, plays: Math.max(1, nonNeg(r.plays)), stars: int(r.stars, 0, 3, 0), lives: nonNeg(r.lives), time: nonNeg(r.time) };
    }

  if (isObj(d.upgrades))
    for (const [id, r] of Object.entries(d.upgrades)) {
      const u = UPGRADES_BY_ID[id];
      if (!u) continue; // removed upgrade: its stars are refunded automatically
      const rank = int(r, 0, u.maxRank, 0);
      if (rank > 0) out.upgrades[id] = rank;
    }

  if (isObj(d.achievements))
    for (const [id, t] of Object.entries(d.achievements)) {
      if (!SAFE_KEY.test(id)) continue;
      if (typeof t === 'number' && t > 0) out.achievements[id] = t;
      else if (t === true) out.achievements[id] = Date.now();
    }

  const st = isObj(d.stats) ? d.stats : {};
  for (const k of Object.keys(out.stats)) {
    if (STAT_MAPS.includes(k)) out.stats[k] = numMap(st[k]);
    else if (k === 'heroes') {
      if (isObj(st.heroes))
        for (const [id, h] of Object.entries(st.heroes))
          if (SAFE_KEY.test(id) && isObj(h))
            out.stats.heroes[id] = { plays: nonNeg(h.plays), wins: nonNeg(h.wins), kills: nonNeg(h.kills), bestLevel: nonNeg(h.bestLevel) };
    } else out.stats[k] = nonNeg(st[k]);
  }

  if (isObj(d.seen))
    for (const [kind, bag] of Object.entries(d.seen)) {
      if (!SAFE_KEY.test(kind) || !isObj(bag)) continue;
      const clean = {};
      for (const [id, v] of Object.entries(bag)) if (SAFE_KEY.test(id) && v) clean[id] = typeof v === 'number' ? v : 1;
      out.seen[kind] = clean;
    }

  if (isObj(d.heroes) && typeof d.heroes.selected === 'string' && SAFE_KEY.test(d.heroes.selected)) out.heroes.selected = d.heroes.selected;
  if (isObj(d.spells) && Array.isArray(d.spells.equipped))
    out.spells.equipped = [...new Set(d.spells.equipped.filter((s) => typeof s === 'string' && SAFE_KEY.test(s)))].slice(0, 6);

  if (isObj(d.settings))
    for (const [k, v] of Object.entries(d.settings)) {
      if (!SAFE_KEY.test(k)) continue;
      if (k in DEFAULT_SETTINGS) {
        if (typeof v === typeof DEFAULT_SETTINGS[k] && (typeof v !== 'number' || Number.isFinite(v))) out.settings[k] = v;
      } else if (v !== undefined && typeof v !== 'function') out.settings[k] = v; // settings added by other modules
    }

  // keep unknown top-level sections (written by newer builds or other modules) untouched
  for (const [k, v] of Object.entries(d)) if (!(k in out) && SAFE_KEY.test(k) && v !== undefined && typeof v !== 'function') out[k] = v;
  return out;
}

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // access can throw (privacy mode / sandboxed iframes)
  }
}

function encodeB64(str) {
  if (typeof btoa === 'function') return btoa(unescape(encodeURIComponent(str)));
  return Buffer.from(str, 'utf8').toString('base64');
}

function decodeB64(str) {
  if (typeof atob === 'function') return decodeURIComponent(escape(atob(str)));
  return Buffer.from(str, 'base64').toString('utf8');
}

const isCampaignLevel = (l) => !!l && !l.endless && !l.hidden;

/**
 * Persistent player profile (localStorage). The single source of truth for progression.
 * UI reads it; App calls recordResult() after each level; Game receives buildMods() output.
 * The AchievementTracker (src/meta/achievements.js) adds run details via recordRunDetails().
 *
 *   Profile.load({ storage? })  -> Profile        (defensive: corrupted saves are backed up and repaired)
 *   profile.loadStatus          'fresh' | 'loaded' | 'recovered' | 'reset'
 */
export class Profile {
  constructor(data, storage) {
    this.data = data && isObj(data) ? sanitizeSave(migrateSave(data)) : freshData();
    this.storage = storage === undefined ? defaultStorage() : storage;
    this.listeners = new Set();
    this.loadStatus = 'fresh';
    this.loadError = null;
  }

  static load(opts = {}) {
    const storage = opts.storage !== undefined ? opts.storage : defaultStorage();
    const read = (k) => {
      try {
        return storage ? storage.getItem(k) : null;
      } catch {
        return null;
      }
    };
    const parse = (raw) => {
      if (!raw) return null;
      try {
        const d = JSON.parse(raw);
        // a save written by a newer build is kept (unknown sections survive) rather than wiped
        return validateSave(d, { allowNewer: true }).length ? null : d;
      } catch {
        return null;
      }
    };
    const raw = read(KEY);
    let data = parse(raw);
    let status = data ? 'loaded' : 'fresh';
    let error = null;
    if (raw && !data) {
      // corrupted main save: keep a copy for manual recovery, then try the last good backup
      console.warn('[Profile] save data is corrupted; trying backup');
      error = 'corrupted save';
      try {
        storage?.setItem(CORRUPT_KEY, raw);
      } catch {
        /* storage full */
      }
      data = parse(read(BACKUP_KEY));
      status = data ? 'recovered' : 'reset';
    }
    const p = new Profile(data, storage);
    p.loadStatus = status;
    p.loadError = error;
    if (status === 'loaded') {
      // remember the last save that loaded cleanly
      try {
        storage?.setItem(BACKUP_KEY, raw);
      } catch {
        /* ignore */
      }
    }
    if (status === 'recovered' || status === 'reset') p.save();
    return p;
  }

  save() {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.data));
    } catch (err) {
      console.warn('[Profile] failed to save', err);
    }
    for (const fn of [...this.listeners]) {
      try {
        fn(this);
      } catch (err) {
        console.error('[Profile] change listener threw', err);
      }
    }
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  reset() {
    const settings = this.data.settings;
    this.data = freshData();
    this.data.settings = settings;
    this.save();
  }

  /** portable string (base64 JSON) for backup / transfer between browsers */
  export() {
    return encodeB64(JSON.stringify(this.data));
  }

  /**
   * Replace the profile with an exported string (base64 JSON, or raw JSON). Throws an Error with a
   * readable message and leaves the current profile untouched when the data is not a valid save.
   */
  import(str) {
    if (typeof str !== 'string' || !str.trim()) throw new Error('Invalid save: empty');
    if (str.length > MAX_IMPORT_LENGTH) throw new Error('Invalid save: too large');
    const s = str.trim();
    let data;
    try {
      data = JSON.parse(s.startsWith('{') ? s : decodeB64(s.replace(/\s+/g, '')));
    } catch {
      throw new Error('Invalid save: not a save code');
    }
    const errors = validateSave(data);
    if (errors.length) throw new Error('Invalid save: ' + errors.slice(0, 3).join(', '));
    this.data = sanitizeSave(migrateSave(data));
    this.save();
    return true;
  }

  get settings() {
    return this.data.settings;
  }

  setSetting(key, value) {
    this.data.settings[key] = value;
    this.save();
  }

  // ---------------------------------------------------------------- stars & unlocks
  levelRecord(id) {
    return this.data.levels[id] || null;
  }

  stars(id) {
    return this.data.levels[id]?.stars || 0;
  }

  /** best { lives, time } of a level, or null */
  levelBest(id) {
    return this.data.levels[id]?.best || null;
  }

  isHeroicCleared(id) {
    return !!this.data.levels[id]?.heroic;
  }

  /** heroic mode unlocks after a 3-star clear of a level that has a challenge */
  isHeroicUnlocked(id) {
    const l = getLevel(id);
    return !!l?.challenge && this.stars(id) >= 3;
  }

  /** stars from campaign levels (3 per level) */
  campaignStars() {
    let n = 0;
    for (const l of LEVELS) if (isCampaignLevel(l)) n += this.stars(l.id);
    return n;
  }

  /** bonus stars from heroic clears (1 per level) */
  heroicStars() {
    let n = 0;
    for (const l of LEVELS) if (isCampaignLevel(l) && l.challenge && this.data.levels[l.id]?.heroic) n++;
    return n;
  }

  /** reward stars from unlocked achievements */
  achievementStars() {
    let n = 0;
    for (const id of Object.keys(this.data.achievements)) n += ACHIEVEMENTS_BY_ID[id]?.reward?.stars || 0;
    return n;
  }

  /** all stars earned: campaign + heroic bonus + achievement rewards */
  totalStars() {
    return this.campaignStars() + this.heroicStars() + this.achievementStars();
  }

  /** the most stars the current content can give */
  maxStars() {
    let n = 0;
    for (const l of LEVELS) if (isCampaignLevel(l)) n += 3 + (l.challenge ? 1 : 0);
    for (const a of Object.values(ACHIEVEMENTS_BY_ID)) n += a.reward?.stars || 0;
    return n;
  }

  spentStars() {
    let n = 0;
    for (const [id, rank] of Object.entries(this.data.upgrades)) {
      const u = UPGRADES_BY_ID[id];
      if (u) n += costToRank(u, rank);
    }
    return n;
  }

  availableStars() {
    return this.totalStars() - this.spentStars();
  }

  isWorldUnlocked(w) {
    if (w === 0) return true;
    const prev = levelsOfWorld(w - 1);
    return prev.length > 0 && prev.every((l) => this.stars(l.id) > 0);
  }

  isLevelUnlocked(id) {
    const lvl = getLevel(id);
    if (!lvl) return false;
    if (lvl.endless) return this.isWorldUnlocked(lvl.world) && levelsOfWorld(lvl.world).slice(0, 3).every((l) => this.stars(l.id) > 0);
    if (!this.isWorldUnlocked(lvl.world)) return false;
    const list = levelsOfWorld(lvl.world);
    const i = list.findIndex((l) => l.id === id);
    return i <= 0 || this.stars(list[i - 1].id) > 0;
  }

  /** next level to play (first unlocked level without stars), or null once every campaign level is cleared */
  nextLevel() {
    for (let w = 0; w < WORLDS.length; w++) for (const l of levelsOfWorld(w)) if (this.isLevelUnlocked(l.id) && !this.stars(l.id)) return l;
    return null;
  }

  /**
   * { stars, max, completed, total, perfect, heroic, heroicMax, unlocked } for world `w` (0-based):
   * completed = levels cleared (>= 1 star), perfect = 3-star levels, heroic = heroic clears.
   */
  worldProgress(w) {
    const list = levelsOfWorld(w);
    const out = { stars: 0, max: list.length * 3, completed: 0, total: list.length, perfect: 0, heroic: 0, heroicMax: 0, unlocked: this.isWorldUnlocked(w) };
    for (const l of list) {
      const s = this.stars(l.id);
      out.stars += s;
      if (s > 0) out.completed++;
      if (s >= 3) out.perfect++;
      if (l.challenge) {
        out.heroicMax++;
        if (this.data.levels[l.id]?.heroic) out.heroic++;
      }
    }
    return out;
  }

  /** whole-campaign summary (same fields as worldProgress) */
  campaignProgress() {
    const out = { stars: 0, max: 0, completed: 0, total: 0, perfect: 0, heroic: 0, heroicMax: 0 };
    for (let w = 0; w < WORLDS.length; w++) {
      const p = this.worldProgress(w);
      for (const k of Object.keys(out)) out[k] += p[k];
    }
    return out;
  }

  /**
   * generic unlock condition:
   *   undefined | { level: id } | { stars: n } | { achievement: id } | { world: index } | { all: [conds] } | { any: [conds] }
   * (keys combine with AND)
   */
  isUnlocked(cond) {
    if (!cond) return true;
    if (typeof cond !== 'object') return true;
    if (cond.level && !(this.stars(cond.level) > 0)) return false;
    if (cond.stars && this.totalStars() < cond.stars) return false;
    if (cond.achievement && !this.data.achievements[cond.achievement]) return false;
    if (cond.world != null && !this.isWorldUnlocked(cond.world)) return false;
    if (Array.isArray(cond.all) && !cond.all.every((c) => this.isUnlocked(c))) return false;
    if (Array.isArray(cond.any) && cond.any.length && !cond.any.some((c) => this.isUnlocked(c))) return false;
    return true;
  }

  // ---------------------------------------------------------------- heroes, spells, towers
  isHeroUnlocked(heroDefOrId) {
    const def = typeof heroDefOrId === 'string' ? HeroDefs[heroDefOrId] : heroDefOrId;
    return !!def && this.isUnlocked(def.unlock);
  }

  isSpellUnlocked(spellDefOrId) {
    const def = typeof spellDefOrId === 'string' ? SpellDefs[spellDefOrId] : spellDefOrId;
    return !!def && this.isUnlocked(def.unlock);
  }

  unlockedHeroes() {
    return Object.values(HeroDefs).filter((d) => this.isUnlocked(d.unlock));
  }

  unlockedSpells() {
    return Object.values(SpellDefs).filter((d) => this.isUnlocked(d.unlock));
  }

  /** selected hero id if it exists and is unlocked, else the first unlocked hero (or null) */
  selectedHeroId() {
    const id = this.data.heroes?.selected;
    if (id && HeroDefs[id] && this.isUnlocked(HeroDefs[id].unlock)) return id;
    return this.unlockedHeroes()[0]?.id ?? null;
  }

  /** select a hero (must exist and be unlocked). Returns true on success. */
  selectHero(id) {
    if (!this.isHeroUnlocked(id)) return false;
    this.data.heroes.selected = id;
    this.save();
    return true;
  }

  /** equipped spell ids that exist and are unlocked (max MAX_EQUIPPED_SPELLS) */
  equippedSpells() {
    return (this.data.spells?.equipped || []).filter((id) => this.isSpellUnlocked(id)).slice(0, MAX_EQUIPPED_SPELLS);
  }

  /** equip spells (unknown/locked/duplicate ids are dropped). Returns the equipped list. */
  equipSpells(ids, max = MAX_EQUIPPED_SPELLS) {
    const list = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && this.isSpellUnlocked(id)))].slice(0, max);
    this.data.spells.equipped = list;
    this.save();
    return list;
  }

  /**
   * Towers the player has unlocked (codex): every tower offered by a campaign level the player has
   * cleared, plus (playable = true) the levels currently open to play.
   */
  unlockedTowerIds({ playable = true } = {}) {
    const set = new Set();
    for (const l of LEVELS) {
      if (!isCampaignLevel(l)) continue;
      if (this.stars(l.id) > 0 || (playable && this.isLevelUnlocked(l.id))) for (const t of l.towers || Object.keys(TOWERS)) if (TOWERS[t]) set.add(t);
    }
    return Object.keys(TOWERS).filter((t) => set.has(t));
  }

  endlessBest(id) {
    return this.data.endless[id] || 0;
  }

  dailyRecord(key) {
    return this.data.daily[key] || null;
  }

  /** number of daily challenges won */
  dailyWins() {
    let n = 0;
    for (const r of Object.values(this.data.daily)) if (r?.won) n++;
    return n;
  }

  // ---------------------------------------------------------------- upgrades
  upgradeRank(id) {
    return this.data.upgrades[id] || 0;
  }

  /** stars needed for the next rank (null when maxed / unknown) */
  upgradeNextCost(id) {
    const u = UPGRADES_BY_ID[id];
    if (!u) return null;
    const rank = this.upgradeRank(id);
    return rank >= u.maxRank ? null : u.cost[rank] ?? u.cost[u.cost.length - 1];
  }

  canBuyUpgrade(id) {
    const u = UPGRADES_BY_ID[id];
    if (!u) return false;
    const rank = this.upgradeRank(id);
    if (rank >= u.maxRank) return false;
    if (u.requires && !u.requires.every((r) => this.upgradeRank(r) > 0)) return false;
    return this.availableStars() >= (u.cost[rank] ?? u.cost[u.cost.length - 1] ?? Infinity);
  }

  buyUpgrade(id) {
    if (!this.canBuyUpgrade(id)) return false;
    this.data.upgrades[id] = this.upgradeRank(id) + 1;
    this.save();
    return true;
  }

  /** refund one rank (only if nothing bought depends on it at rank 1). Returns true on success. */
  refundUpgrade(id) {
    const rank = this.upgradeRank(id);
    if (rank <= 0) return false;
    if (rank === 1 && UPGRADES.some((u) => this.upgradeRank(u.id) > 0 && u.requires?.includes(id))) return false;
    if (rank === 1) delete this.data.upgrades[id];
    else this.data.upgrades[id] = rank - 1;
    this.save();
    return true;
  }

  resetUpgrades() {
    this.data.upgrades = {};
    this.save();
  }

  // ---------------------------------------------------------------- game setup
  /**
   * Build the mods object for a new Game.
   * opts: { difficulty, heroic: bool, extra: modSpec (daily mutators etc.) }
   */
  buildMods(level, opts = {}) {
    const mods = defaultMods();
    applyDifficulty(mods, opts.difficulty || this.settings.difficulty || 'normal');
    for (const u of UPGRADES) {
      const rank = this.upgradeRank(u.id);
      if (rank > 0) {
        try {
          u.apply(mods, Math.min(rank, u.maxRank));
        } catch (err) {
          console.error('[Profile] upgrade apply failed', u.id, err);
        }
      }
    }
    if (level?.modifiers) applyModSpec(mods, level.modifiers);
    if (opts.heroic && level?.challenge) applyModSpec(mods, level.challenge.modifiers);
    if (opts.extra) applyModSpec(mods, opts.extra);
    return mods;
  }

  // ---------------------------------------------------------------- results
  /** add a game's stats block (game.stats / result.stats) to the lifetime stats */
  _accumulate(st, time) {
    const s = this.data.stats;
    if (!isObj(st)) st = {};
    for (const k of ['kills', 'bossKills', 'goldEarned', 'goldSpent', 'towersBuilt', 'towersSold', 'upgrades', 'spellsCast', 'leaked', 'damageDealt', 'earlyCalls'])
      s[k] = (s[k] || 0) + nonNeg(st[k]);
    s.playTime += nonNeg(time);
    s.games++;
    for (const k of ['killsByType', 'killsByTower']) {
      const src = st[k];
      if (!isObj(src)) continue;
      const dst = s[k];
      for (const [id, v] of Object.entries(src)) if (num(v) > 0) dst[id] = (dst[id] || 0) + v;
    }
  }

  /**
   * Record a finished game. result = game.result; ctx = { heroic, difficulty, mode, dailyKey }
   * Returns { newStars, firstClear, heroicCleared, prevStars, newBest, prevEndlessBest, newEndlessBest }
   */
  recordResult(result, ctx = {}) {
    ctx = ctx || {};
    const out = { newStars: 0, firstClear: false, heroicCleared: false, prevStars: 0, newBest: false, prevEndlessBest: 0, newEndlessBest: false };
    if (!isObj(result) || typeof result.levelId !== 'string') return out;
    const id = result.levelId;
    out.prevStars = this.stars(id);
    const s = this.data.stats;
    const won = !!result.won;
    this._accumulate(result.stats, result.time);
    if (won) s.wins++;
    else s.losses++;
    const mode = ctx.mode || result.mode || 'campaign';
    const flawless = won && num(result.lives) >= num(result.maxLives, Infinity);
    if (mode !== 'endless') {
      s.winStreak = won ? s.winStreak + 1 : 0;
      s.bestWinStreak = Math.max(s.bestWinStreak, s.winStreak);
      if (flawless) s.flawless++;
      if (won && (ctx.difficulty || this.settings.difficulty) === 'veteran') s.veteranWins++;
    }

    if (mode === 'endless') {
      out.prevEndlessBest = this.data.endless[id] || 0;
      const wave = nonNeg(result.wave);
      out.newEndlessBest = wave > out.prevEndlessBest;
      this.data.endless[id] = Math.max(out.prevEndlessBest, wave);
      const es = this.data.endlessStats[id] || (this.data.endlessStats[id] = { runs: 0, bestKills: 0, bestTime: 0 });
      es.runs++;
      es.bestKills = Math.max(es.bestKills, nonNeg(result.stats?.kills));
      es.bestTime = Math.max(es.bestTime, Math.round(nonNeg(result.time)));
      s.endlessRuns++;
    } else if (mode === 'daily') {
      const key = DATE_KEY.test(ctx.dailyKey || '') ? ctx.dailyKey : null;
      if (key) {
        const prev = this.data.daily[key] || { wave: 0, won: false, plays: 0, stars: 0, lives: 0, time: 0 };
        const rec = { ...prev, plays: (prev.plays || 0) + 1, wave: Math.max(prev.wave || 0, nonNeg(result.wave)), won: prev.won || won };
        if (won && (num(result.stars) > (prev.stars || 0) || (num(result.stars) === prev.stars && num(result.lives) > (prev.lives || 0)))) {
          rec.stars = int(result.stars, 0, 3, 0);
          rec.lives = nonNeg(result.lives);
          rec.time = Math.round(nonNeg(result.time));
          out.newBest = true;
        }
        this.data.daily[key] = rec;
      }
    } else if (mode === 'random') {
      s.randomPlays++;
      if (won) s.randomWins++;
    } else if (isCampaignLevel(getLevel(id))) {
      const level = getLevel(id);
      const rec = this.data.levels[id] || { stars: 0, heroic: false, plays: 0, wins: 0, best: null };
      rec.plays++;
      if (won) {
        rec.wins++;
        out.firstClear = rec.stars === 0;
        if (out.firstClear) rec.firstWin = Date.now();
        if (ctx.heroic && level.challenge) {
          out.heroicCleared = !rec.heroic;
          rec.heroic = true;
          if (out.heroicCleared) out.newStars += 1;
          s.heroicWins++;
          // a heroic win is also at least as good as the normal clear
          if (result.stars > rec.stars) {
            out.newStars += result.stars - rec.stars;
            rec.stars = result.stars;
          }
        } else if (result.stars > rec.stars) {
          out.newStars += result.stars - rec.stars;
          rec.stars = result.stars;
        }
        // whole seconds, floored like formatTime(), so the stored best matches the time shown for the run
        const time = Math.floor(nonNeg(result.time));
        if (!rec.best || result.lives > rec.best.lives || (result.lives === rec.best.lives && time < rec.best.time)) {
          out.newBest = !!rec.best;
          rec.best = { lives: result.lives, time };
        }
      }
      this.data.levels[id] = rec;
    }
    this.save();
    return out;
  }

  /**
   * Lifetime stats of a battle the player left before it ended (quit / restart). Kills, gold and
   * play time still count toward lifetime totals; wins/losses do not.
   */
  recordAbandoned(game, ctx = {}) {
    if (!game || !isObj(game.stats)) return;
    this._accumulate(game.stats, game.time);
    this.data.stats.abandoned++;
    // leaving an endless run still sets a record: count the waves fully cleared
    const id = game.level?.id;
    if ((ctx?.mode || game.mode) === 'endless' && typeof id === 'string' && SAFE_KEY.test(id) && game.waves) {
      let cleared = nonNeg(game.waves.number);
      for (const i of game.waves.remaining?.keys?.() || []) cleared = Math.min(cleared, i);
      if (cleared > (this.data.endless[id] || 0)) this.data.endless[id] = cleared;
      const es = this.data.endlessStats[id] || (this.data.endlessStats[id] = { runs: 0, bestKills: 0, bestTime: 0 });
      es.runs++;
      es.bestKills = Math.max(es.bestKills, nonNeg(game.stats.kills));
      es.bestTime = Math.max(es.bestTime, Math.round(nonNeg(game.time)));
      this.data.stats.endlessRuns++;
    }
    this.save();
  }

  /**
   * Extra per-run details collected by the AchievementTracker:
   * { builtByType: {towerId: n}, branches: {'tower:a': n}, spells: {spellId: n}, heroAbilities, mineGold,
   *   heroId, heroLevel, heroKills, won, realTime (wall-clock seconds) }
   */
  recordRunDetails(d, { save = true } = {}) {
    if (!isObj(d)) return;
    const s = this.data.stats;
    const addMap = (dst, src) => {
      if (!isObj(src)) return;
      for (const [k, v] of Object.entries(src)) if (SAFE_KEY.test(k) && num(v) > 0) dst[k] = (dst[k] || 0) + v;
    };
    addMap(s.towersBuiltByType, d.builtByType);
    addMap(s.branches, d.branches);
    addMap(s.spellsById, d.spells);
    s.heroAbilities += nonNeg(d.heroAbilities);
    s.mineGold += nonNeg(d.mineGold);
    s.realPlayTime += Math.min(nonNeg(d.realTime), 6 * 3600);
    if (typeof d.heroId === 'string' && SAFE_KEY.test(d.heroId)) {
      const h = s.heroes[d.heroId] || (s.heroes[d.heroId] = { plays: 0, wins: 0, kills: 0, bestLevel: 0 });
      h.plays++;
      if (d.won) h.wins++;
      h.kills += nonNeg(d.heroKills);
      h.bestLevel = Math.max(h.bestLevel, nonNeg(d.heroLevel));
    }
    if (save) this.save();
  }

  markSeen(kind, id) {
    const bag = this.data.seen[kind] || (this.data.seen[kind] = {});
    if (bag[id]) return false;
    bag[id] = Date.now();
    this.save();
    return true;
  }

  hasSeen(kind, id) {
    return !!this.data.seen[kind]?.[id];
  }
}
