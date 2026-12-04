import { ACHIEVEMENTS, ACHIEVEMENTS_BY_ID, ACHIEVEMENT_CATEGORIES, achievementTarget } from './achievementDefs.js';
import { UPGRADES } from './upgrades.js';

export { ACHIEVEMENTS, ACHIEVEMENTS_BY_ID, ACHIEVEMENT_CATEGORIES, achievementTarget };

/**
 * AchievementTracker — watches the app and unlocks achievements in the Profile.
 *
 *   new AchievementTracker(app)      app: { bus: EventBus, profile: Profile }
 *   Listens on app.bus: 'levelStarted' { game, opts } (hooks the game's events), 'gameResult'
 *   { result, progress, ctx, game } and 'levelExited' { game }; and on profile changes (stars, upgrades).
 *   Emits app.bus 'achievement' { def } for every unlock (the UI toasts it).
 *
 * Public API:
 *   unlock(id) -> bool            isUnlocked(id) -> bool
 *   getProgress(id) -> { cur, max } | null        (counters with target > 1, includes the running battle)
 *   progress(id) -> { value, target } | null      (same, in the shape the UI's achievements screen expects)
 *   list() -> [{ def, unlocked, at, progress }]   summary() -> { unlocked, total, rewardStars, earnedStars }
 *   unlockedThisRun -> [def]      achievements unlocked during the current / last battle
 *   checkCounters()               re-evaluate counters now        dispose()
 *
 * Lifetime stats: Profile.recordResult() (called by App) adds game.stats; this tracker adds the
 * per-run details only it sees (towers built by type, final forms, spells by id, hero usage, mine gold)
 * through profile.recordRunDetails(), and records abandoned battles (quit / restart) through
 * profile.recordAbandoned() so their kills still count.
 */

/** game events the tracker listens to (bookkeeping + achievement predicates) */
const GAME_EVENTS = ['enemyKilled', 'towerBuilt', 'towerUpgraded', 'towerSold', 'goldChanged', 'waveStart', 'waveCleared', 'spellCast', 'heroAbility', 'heroLevelUp'];
const MULTI_KILL = 20;
const MULTI_KILL_WINDOW = 2;
const COUNTER_INTERVAL = 1; // seconds of game time between live counter checks
/** live game.stats keys merged into lifetime stats while a battle runs */
const RUN_STAT_KEYS = { mineGold: 'mineGold', heroAbilities: 'heroAbilities' };
const RUN_MAP_KEYS = { towersBuiltByType: 'builtByType', branches: 'branches', spellsById: 'spells' };

const nowSec = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()) / 1000;

const warned = new Set();
function safe(fn, def, ...args) {
  try {
    return !!fn(...args);
  } catch (err) {
    if (!warned.has(def.id)) {
      warned.add(def.id);
      console.warn(`[Achievements] "${def.id}" check failed`, err);
    }
    return false;
  }
}

export class AchievementTracker {
  constructor(app) {
    this.app = app;
    this.run = null;
    this.unlockedThisRun = [];
    this.counters = ACHIEVEMENTS.filter((a) => typeof a.count === 'function');
    this.resultDefs = ACHIEVEMENTS.filter((a) => typeof a.result === 'function');
    /** event name -> defs with an `on[event]` predicate */
    this.byEvent = {};
    for (const a of ACHIEVEMENTS) for (const ev of Object.keys(a.on || {})) (this.byEvent[ev] || (this.byEvent[ev] = [])).push(a);
    this._busy = false;
    this._queued = false;
    this._offs = [];
    const bus = app.bus;
    if (bus) {
      this._offs.push(bus.on('levelStarted', (p) => this._onLevelStarted(p?.game, p?.opts)));
      this._offs.push(bus.on('gameResult', (p) => this._onGameResult(p || {})));
      this._offs.push(bus.on('levelExited', (p) => this._onLevelExited(p?.game)));
      this._offs.push(bus.on('pauseChanged', (p) => this._onPause(!!p?.paused || this._gfxLost())));
      // a lost graphics context holds the battle too (App.loop): the real-time clock stops with it
      this._offs.push(bus.on('gfxContext', () => this._onPause(!!this.app.paused || this._gfxLost())));
    }
    this._offProfile = this.profile?.onChange?.(() => this._scheduleCheck()) || null;
    // catch up with progress made before this tracker existed (old saves, new achievements)
    this.checkCounters();
  }

  get profile() {
    return this.app.profile;
  }

  dispose() {
    this._detach();
    for (const off of this._offs) off();
    this._offs.length = 0;
    this._offProfile?.();
  }

  // ---------------------------------------------------------------- unlocking
  isUnlocked(id) {
    return !!this.profile?.data.achievements[id];
  }

  unlock(id) {
    const p = this.profile;
    if (!p || p.data.achievements[id]) return false;
    const def = ACHIEVEMENTS_BY_ID[id];
    if (!def) return false;
    p.data.achievements[id] = Date.now();
    this._busy = true;
    try {
      p.save();
    } finally {
      this._busy = false;
    }
    this.unlockedThisRun.push(def);
    this.app.bus?.emit('achievement', { def });
    // reward stars may complete star counters
    if (def.reward?.stars) this._scheduleCheck();
    return true;
  }

  // ---------------------------------------------------------------- lens used by achievement predicates
  get game() {
    const r = this.run;
    return r && !r.recorded ? r.game : null;
  }

  /** lifetime stat + the running battle's contribution */
  stat(key) {
    const base = this.profile?.data.stats?.[key] || 0;
    const r = this.run;
    if (!r || r.recorded) return base;
    if (RUN_STAT_KEYS[key]) return base + (r[RUN_STAT_KEYS[key]] || 0);
    const v = r.game.stats?.[key];
    return base + (typeof v === 'number' ? v : 0);
  }

  _liveMap(map) {
    const r = this.run;
    if (!r || r.recorded) return null;
    if (RUN_MAP_KEYS[map]) return r[RUN_MAP_KEYS[map]];
    return r.game.stats?.[map] || null;
  }

  /** lifetime map entry (killsByType, killsByTower, towersBuiltByType, branches, spellsById) + live */
  mapStat(map, id) {
    const base = this.profile?.data.stats?.[map]?.[id] || 0;
    const live = this._liveMap(map);
    return base + (live?.[id] || 0);
  }

  /** number of distinct keys with a positive value in a lifetime map (+ live) passing `filter` */
  mapCount(map, filter = null) {
    const seen = new Set();
    const add = (obj) => {
      if (!obj) return;
      for (const k in obj) if (obj[k] > 0 && (!filter || filter(k))) seen.add(k);
    };
    add(this.profile?.data.stats?.[map]);
    add(this._liveMap(map));
    return seen.size;
  }

  /** best endless wave (saved bests + the running endless battle) */
  endlessBest() {
    let best = 0;
    for (const v of Object.values(this.profile?.data.endless || {})) if (v > best) best = v;
    const g = this.game;
    if (g && g.mode === 'endless') best = Math.max(best, g.waves?.number || 0);
    return best;
  }

  heroicClears() {
    return this.profile?.heroicStars?.() || 0;
  }

  maxedUpgrades() {
    let n = 0;
    for (const u of UPGRADES) if ((this.profile?.upgradeRank(u.id) || 0) >= u.maxRank) n++;
    return n;
  }

  // ---------------------------------------------------------------- progress (UI)
  getProgress(id) {
    const def = ACHIEVEMENTS_BY_ID[id];
    if (!def || !def.count) return null;
    const max = achievementTarget(def);
    if (!(max > 1)) return null; // one-shot goals (target 1) have no meaningful progress bar
    let cur = 0;
    try {
      cur = Number(def.count(this)) || 0;
    } catch {
      cur = 0;
    }
    if (this.isUnlocked(id)) cur = Math.max(cur, max);
    return { cur: Math.min(cur, max), max };
  }

  /** UI-compatible progress: { value, target } */
  progress(id) {
    const p = this.getProgress(typeof id === 'object' ? id?.id : id);
    return p ? { value: p.cur, target: p.max } : null;
  }

  list() {
    const ach = this.profile?.data.achievements || {};
    return ACHIEVEMENTS.map((def) => ({ def, unlocked: !!ach[def.id], at: ach[def.id] || null, progress: this.getProgress(def.id) }));
  }

  summary() {
    const ach = this.profile?.data.achievements || {};
    let unlocked = 0;
    let rewardStars = 0;
    let earnedStars = 0;
    for (const a of ACHIEVEMENTS) {
      const s = a.reward?.stars || 0;
      rewardStars += s;
      if (ach[a.id]) {
        unlocked++;
        earnedStars += s;
      }
    }
    return { unlocked, total: ACHIEVEMENTS.length, rewardStars, earnedStars };
  }

  // ---------------------------------------------------------------- evaluation
  /** unlock every counter achievement whose target is reached; returns the ids unlocked */
  checkCounters() {
    const out = [];
    if (!this.profile) return out;
    for (const def of this.counters) {
      if (this.isUnlocked(def.id)) continue;
      const target = achievementTarget(def);
      if (!(target > 0)) continue;
      let cur = 0;
      try {
        cur = Number(def.count(this)) || 0;
      } catch (err) {
        if (!warned.has(def.id)) {
          warned.add(def.id);
          console.warn(`[Achievements] "${def.id}" progress failed`, err);
        }
        continue;
      }
      if (cur >= target && this.unlock(def.id)) out.push(def.id);
    }
    return out;
  }

  _scheduleCheck() {
    if (this._busy || this._queued) return;
    this._queued = true;
    const run = () => {
      this._queued = false;
      this.checkCounters();
    };
    if (typeof queueMicrotask === 'function') queueMicrotask(run);
    else Promise.resolve().then(run);
  }

  _checkEvent(type, payload) {
    const defs = this.byEvent[type];
    if (!defs) return;
    for (const def of defs) if (!this.isUnlocked(def.id) && safe(def.on[type], def, this, payload)) this.unlock(def.id);
  }

  // ---------------------------------------------------------------- battle lifecycle
  _onLevelStarted(game, opts = {}) {
    if (this.run && !this.run.recorded) this._abandon(this.run);
    this._detach();
    this.unlockedThisRun = [];
    if (!game || !game.bus) return;
    const run = {
      game,
      opts: opts || {},
      mode: opts?.mode || game.mode,
      levelId: game.level?.id,
      heroic: !!opts?.heroic,
      difficulty: game.mods?.difficulty || opts?.difficulty || 'normal',
      available: game.availableTowers?.length || 0,
      types: new Set(),
      built: 0,
      builtByType: {},
      branches: {},
      sold: 0,
      spells: {},
      casts: [],
      heroAbilities: 0,
      mineGold: 0,
      killRing: new Float64Array(MULTI_KILL),
      killIdx: 0,
      killN: 0,
      multiKill: 0,
      lastCounterCheck: 0,
      clock: nowSec(),
      realTime: 0,
      paused: !!this.app.paused || this._gfxLost(),
      recorded: false,
      offs: [],
    };
    this.run = run;
    for (const type of GAME_EVENTS) {
      const fn = this['_ev_' + type];
      run.offs.push(game.on(type, (p) => {
        if (this.run !== run || run.recorded) return;
        if (fn) fn.call(this, run, p);
        this._checkEvent(type, p);
      }));
    }
  }

  _detach() {
    const r = this.run;
    if (!r) return;
    for (const off of r.offs) off();
    r.offs.length = 0;
  }

  /** the App holds the battle while its graphics context is lost (absent in headless tests) */
  _gfxLost() {
    return !!this.app.renderer?.contextLost;
  }

  /** paused: the battle stands still (the player's pause or a held battle), so wall-clock time does not count */
  _onPause(paused) {
    const r = this.run;
    if (!r || r.recorded || r.paused === paused) return;
    const now = nowSec();
    if (paused) r.realTime += now - r.clock;
    r.clock = now;
    r.paused = paused;
  }

  _details(run, won) {
    const hero = run.game.hero;
    if (!run.paused) {
      const now = nowSec();
      run.realTime += now - run.clock;
      run.clock = now;
    }
    return {
      realTime: run.realTime,
      builtByType: run.builtByType,
      branches: run.branches,
      spells: run.spells,
      heroAbilities: run.heroAbilities,
      mineGold: run.mineGold,
      heroId: hero ? hero.type : null,
      heroLevel: hero ? hero.level : 0,
      heroKills: hero ? hero.kills || 0 : 0,
      won,
    };
  }

  _onGameResult({ result, ctx, game }) {
    const run = this.run;
    if (!result) return;
    const p = this.profile;
    if (run && (!game || run.game === game) && !run.recorded) {
      run.recorded = true; // Profile.recordResult already added game.stats
      this._busy = true;
      try {
        p?.recordRunDetails(this._details(run, !!result.won));
      } finally {
        this._busy = false;
      }
    }
    for (const def of this.resultDefs) if (!this.isUnlocked(def.id) && safe(def.result, def, this, result, ctx || {})) this.unlock(def.id);
    this.checkCounters();
    if (run) this._detach();
  }

  _onLevelExited(game) {
    const run = this.run;
    if (run && (!game || run.game === game) && !run.recorded) this._abandon(run);
    this._detach();
  }

  /** the player left a battle before it ended: keep its lifetime stats (no win / loss) */
  _abandon(run) {
    run.recorded = true;
    const p = this.profile;
    if (!p) return;
    this._busy = true;
    try {
      const d = this._details(run, false);
      d.heroId = null; // an abandoned battle does not count as a hero outing
      p.recordRunDetails(d, { save: false });
      p.recordAbandoned(run.game, { mode: run.mode });
    } finally {
      this._busy = false;
    }
    this.checkCounters();
  }

  // ---------------------------------------------------------------- per-event bookkeeping
  _ev_enemyKilled(run, p) {
    const t = run.game.time;
    run.killRing[run.killIdx] = t;
    run.killIdx = (run.killIdx + 1) % MULTI_KILL;
    run.killN++;
    run.multiKill = run.killN >= MULTI_KILL && t - run.killRing[run.killIdx] <= MULTI_KILL_WINDOW ? MULTI_KILL : 0;
    if (p?.enemy?.boss || t - run.lastCounterCheck >= COUNTER_INTERVAL) {
      run.lastCounterCheck = t;
      this.checkCounters();
    }
  }

  _ev_towerBuilt(run, p) {
    const type = p?.tower?.type;
    if (!type) return;
    run.built++;
    run.types.add(type);
    run.builtByType[type] = (run.builtByType[type] || 0) + 1;
  }

  _ev_towerUpgraded(run, p) {
    const tw = p?.tower;
    if (tw?.branch) {
      const k = `${tw.type}:${tw.branch}`;
      run.branches[k] = (run.branches[k] || 0) + 1;
      this.checkCounters();
    }
  }

  _ev_towerSold(run) {
    run.sold++;
  }

  _ev_goldChanged(run, p) {
    const from = p?.from;
    if (p?.delta > 0 && from && from.kind === 'tower' && from.def?.behavior === 'economy') run.mineGold += p.delta;
  }

  _ev_spellCast(run, p) {
    const id = p?.id;
    if (!id) return;
    run.spells[id] = (run.spells[id] || 0) + 1;
    run.casts.push({ id, time: run.game.time });
    if (run.casts.length > 8) run.casts.shift();
    this.checkCounters();
  }

  _ev_heroAbility(run) {
    run.heroAbilities++;
  }

  _ev_waveStart() {
    this.checkCounters();
  }

  _ev_waveCleared() {
    this.checkCounters();
  }
}
