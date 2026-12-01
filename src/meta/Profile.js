import { LEVELS, getLevel, levelsOfWorld } from '../data/levels/index.js';
import { WORLDS } from '../data/worlds.js';
import { applyDifficulty, applyModSpec, defaultMods } from '../sim/mods.js';
import { UPGRADES } from './upgrades.js';

const KEY = 'aether-bastion-save-v1';

export const DEFAULT_SETTINGS = {
  masterVolume: 0.8,
  musicVolume: 0.5,
  sfxVolume: 0.8,
  muted: false,
  quality: 'high', // low | medium | high
  damageNumbers: true,
  floatingGold: true,
  screenShake: true,
  autoStartWaves: false,
  showGrid: true,
  difficulty: 'normal',
  tutorial: true,
};

function freshData() {
  return {
    version: 1,
    created: Date.now(),
    levels: {}, // levelId -> { stars: 0..3, heroic: bool, best: { lives, time }, plays, wins }
    endless: {}, // levelId -> best wave
    daily: {}, // 'YYYY-MM-DD' -> { wave, won }
    upgrades: {}, // upgradeId -> rank
    achievements: {}, // id -> unlocked timestamp
    stats: { kills: 0, bossKills: 0, goldEarned: 0, towersBuilt: 0, wins: 0, losses: 0, playTime: 0, spellsCast: 0, leaked: 0, killsByType: {}, killsByTower: {} },
    seen: { enemies: {}, towers: {}, tips: {} },
    heroes: { selected: 'kael' },
    spells: { equipped: ['meteor', 'frostNova'] },
    settings: { ...DEFAULT_SETTINGS },
  };
}

/**
 * Persistent player profile (localStorage). The single source of truth for progression.
 * UI reads it; App calls recordResult() after each level; Game receives buildMods() output.
 */
export class Profile {
  constructor(data) {
    this.data = data;
    this.listeners = new Set();
  }

  static load() {
    let data = null;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) data = JSON.parse(raw);
    } catch (err) {
      console.warn('[Profile] failed to load save', err);
    }
    const base = freshData();
    if (!data || typeof data !== 'object') data = base;
    // merge missing keys (forward compatibility)
    for (const k of Object.keys(base)) if (data[k] == null) data[k] = base[k];
    data.settings = { ...DEFAULT_SETTINGS, ...data.settings };
    data.stats = { ...base.stats, ...data.stats };
    data.seen = { ...base.seen, ...data.seen };
    return new Profile(data);
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch (err) {
      console.warn('[Profile] failed to save', err);
    }
    for (const fn of this.listeners) fn(this);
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

  export() {
    return btoa(unescape(encodeURIComponent(JSON.stringify(this.data))));
  }

  import(str) {
    const data = JSON.parse(decodeURIComponent(escape(atob(str))));
    if (!data || typeof data !== 'object' || !data.levels) throw new Error('Invalid save');
    this.data = data;
    this.save();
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

  /** stars incl. heroic bonus star */
  totalStars() {
    let n = 0;
    for (const r of Object.values(this.data.levels)) n += (r.stars || 0) + (r.heroic ? 1 : 0);
    return n;
  }

  spentStars() {
    let n = 0;
    for (const [id, rank] of Object.entries(this.data.upgrades)) {
      const u = UPGRADES.find((x) => x.id === id);
      if (!u) continue;
      for (let r = 0; r < rank; r++) n += u.cost[r] ?? u.cost[u.cost.length - 1];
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

  /** next level to play (first unlocked level without stars) */
  nextLevel() {
    for (let w = 0; w < WORLDS.length; w++)
      for (const l of levelsOfWorld(w)) if (this.isLevelUnlocked(l.id) && !this.stars(l.id)) return l;
    return LEVELS.find((l) => !l.endless) || null;
  }

  /** generic unlock condition: undefined | { level: id } | { stars: n } | { achievement: id } */
  isUnlocked(cond) {
    if (!cond) return true;
    if (cond.level && !(this.stars(cond.level) > 0)) return false;
    if (cond.stars && this.totalStars() < cond.stars) return false;
    if (cond.achievement && !this.data.achievements[cond.achievement]) return false;
    return true;
  }

  // ---------------------------------------------------------------- upgrades
  upgradeRank(id) {
    return this.data.upgrades[id] || 0;
  }

  canBuyUpgrade(id) {
    const u = UPGRADES.find((x) => x.id === id);
    if (!u) return false;
    const rank = this.upgradeRank(id);
    if (rank >= u.maxRank) return false;
    if (u.requires && !u.requires.every((r) => this.upgradeRank(r) > 0)) return false;
    return this.availableStars() >= (u.cost[rank] ?? Infinity);
  }

  buyUpgrade(id) {
    if (!this.canBuyUpgrade(id)) return false;
    this.data.upgrades[id] = this.upgradeRank(id) + 1;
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
      if (rank > 0) u.apply(mods, rank);
    }
    if (level?.modifiers) applyModSpec(mods, level.modifiers);
    if (opts.heroic && level?.challenge) applyModSpec(mods, level.challenge.modifiers);
    if (opts.extra) applyModSpec(mods, opts.extra);
    return mods;
  }

  // ---------------------------------------------------------------- results
  /**
   * Record a finished game. result = game.result; ctx = { heroic, difficulty, mode, dailyKey }
   * Returns { newStars, firstClear, heroicCleared, prevStars }
   */
  recordResult(result, ctx = {}) {
    const id = result.levelId;
    const out = { newStars: 0, firstClear: false, heroicCleared: false, prevStars: this.stars(id) };
    const s = this.data.stats;
    const st = result.stats;
    s.kills += st.kills;
    s.bossKills += st.bossKills;
    s.goldEarned += st.goldEarned;
    s.towersBuilt += st.towersBuilt;
    s.spellsCast += st.spellsCast;
    s.leaked += st.leaked;
    s.playTime += result.time;
    for (const [k, v] of Object.entries(st.killsByType || {})) s.killsByType[k] = (s.killsByType[k] || 0) + v;
    for (const [k, v] of Object.entries(st.killsByTower || {})) s.killsByTower[k] = (s.killsByTower[k] || 0) + v;
    if (result.won) s.wins++;
    else s.losses++;

    if (ctx.mode === 'endless' || result.mode === 'endless') {
      this.data.endless[id] = Math.max(this.data.endless[id] || 0, result.wave);
    } else if (ctx.mode === 'daily' && ctx.dailyKey) {
      const prev = this.data.daily[ctx.dailyKey] || { wave: 0, won: false };
      this.data.daily[ctx.dailyKey] = { wave: Math.max(prev.wave, result.wave), won: prev.won || result.won };
    } else {
      const rec = this.data.levels[id] || { stars: 0, heroic: false, plays: 0, wins: 0, best: null };
      rec.plays++;
      if (result.won) {
        rec.wins++;
        out.firstClear = rec.stars === 0;
        if (ctx.heroic) {
          out.heroicCleared = !rec.heroic;
          rec.heroic = true;
          if (out.heroicCleared) out.newStars += 1;
        } else if (result.stars > rec.stars) {
          out.newStars += result.stars - rec.stars;
          rec.stars = result.stars;
        }
        if (!rec.best || result.lives > rec.best.lives || (result.lives === rec.best.lives && result.time < rec.best.time))
          rec.best = { lives: result.lives, time: Math.round(result.time) };
      }
      this.data.levels[id] = rec;
    }
    this.save();
    return out;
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
