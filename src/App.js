import { EventBus } from './core/EventBus.js';
import { hashString } from './core/rng.js';
import './content/index.js';
import { Game } from './sim/Game.js';
import { SIM_DT, MAX_STEPS_PER_FRAME } from './sim/constants.js';
import { AutoPlayer } from './sim/bot.js';
import { getLevel, levelsOfWorld } from './data/levels/index.js';
import { Renderer, lowerQuality, QUALITY_ORDER } from './view/Renderer.js';
import { Diagnostics } from './core/diagnostics.js';
import { GameView } from './view/GameView.js';
import { Profile } from './meta/Profile.js';
import { AudioEngine } from './audio/AudioEngine.js';
import { AchievementTracker } from './meta/achievements.js';
import { UI } from './ui/UI.js';

/** the menu backdrop follows the player's settings, minus in-battle feedback */
const BACKDROP_FX = { damageNumbers: false, floatingGold: false, screenShake: false };
const backdropSettings = (settings) => ({ ...settings, ...BACKDROP_FX });
const QUALITY_LABEL = { low: 'Low', medium: 'Medium', high: 'High' };
/** repeated graphics-device resets step quality down: this many losses within the window */
const LOSS_STEP = { count: 2, windowMs: 3 * 60 * 1000 };
/** if a lost context is not back after this long, offer a reload */
const LOSS_STUCK_MS = 5000;

/** ?quality=low|medium|high: applies for this session without touching the saved setting */
function qualityFromUrl() {
  try {
    const q = new URLSearchParams(window.location.search).get('quality');
    return QUALITY_ORDER.includes(q) ? q : null;
  } catch {
    return null;
  }
}

/** rewrite (or, with null, drop) the ?quality= parameter in the address bar without reloading */
function setUrlQuality(q) {
  try {
    const url = new URL(window.location.href);
    if ((url.searchParams.get('quality') || null) === q) return;
    if (q) url.searchParams.set('quality', q);
    else url.searchParams.delete('quality');
    window.history.replaceState(window.history.state, '', url.toString());
  } catch {
    /* no history API (or a sandboxed frame): the override still ends for this session */
  }
}

/**
 * Application shell: owns the renderer, the profile, audio, UI and the current level.
 *
 * App bus events (app.bus):
 *   'levelStarted'   { game, view, opts }      'levelExited' { game }
 *   'pauseChanged'   { paused }                'speedChanged' { speed }
 *   'settingsChanged'{ key, value }            'screen' { name, params }
 *   'gfxContext'     { state: 'lost'|'stuck'|'restored' }   (graphics device reset notice)
 *   'qualityChanged' { requested, quality, reason }         (effective renderer quality changed)
 *   + Interaction events: 'selectionChanged', 'modeChanged', 'hoverChanged', 'toast'
 *
 * Robustness: every per-frame stage (sim, view, UI, render) is isolated, so a throwing subsystem never
 * stops the frame from being drawn; errors go through `app.diag` (rate-limited console, ring buffer for
 * Settings > Graphics info, one toast for a persistent per-frame error). Renderer events drive the
 * context-loss notice, the self-check / repeated-loss quality step-down and capability caps.
 */
export class App {
  constructor(root) {
    this.root = root;
    this.canvas = root.querySelector('#scene');
    this.fxLayer = root.querySelector('#fx-layer');
    this.uiRoot = root.querySelector('#ui');
    this.bus = new EventBus();
    this.diag = new Diagnostics();
    this._notices = []; // toasts raised before the UI exists
    this._lossTimes = [];
    this.profile = Profile.load();
    this.qualityOverride = qualityFromUrl();
    this.renderer = new Renderer(this.canvas, {
      quality: this.qualityOverride || this.profile.settings.quality,
      onEvent: (type, detail) => this._onRendererEvent(type, detail),
    });
    this.audio = new AudioEngine(this);
    this.achievements = new AchievementTracker(this);
    this.game = null;
    this.view = null;
    this.levelOpts = null;
    this.speed = 1;
    this.paused = false;
    this.acc = 0;
    this.backdrop = null;
    this._onViewError = (where, err) => this._frameError('view.' + where, err);
    this.ui = new UI(this);
    for (const n of this._notices.splice(0)) this.ui.toast(n.text, n.kind, n.ms);
    this.last = performance.now();
    this.frame = 0;
    this.fps = 60;
    this._loop = (t) => this.loop(t);
    requestAnimationFrame(this._loop);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.game && this.game.state === 'playing' && !this.paused) this.setPaused(true);
    });
    // uncaught errors are already printed by the browser: only record them for Graphics info
    window.addEventListener('error', (e) => this.diag.error('window', e.error || e.message, { silent: true }));
    window.addEventListener('unhandledrejection', (e) => this.diag.error('promise', e.reason, { silent: true }));
  }

  get settings() {
    return this.profile.settings;
  }

  /** the battle stands still: paused by the player, or held while the graphics context is lost (see loop()) */
  get held() {
    return this.paused || !!this.renderer?.contextLost;
  }

  /**
   * opts.reason (quality only): 'setting' (the player's choice, default) or 'self-check' / 'context-loss' (an
   * automatic step-down); passed on in 'qualityChanged'.
   */
  setSetting(key, value, { reason = 'setting' } = {}) {
    this.profile.setSetting(key, value);
    if (key === 'quality') {
      if (reason === 'setting') {
        // an explicit choice replaces the session's ?quality= override, in the address bar too (a reload keeps it)
        if (this.qualityOverride) setUrlQuality(null);
        this.qualityOverride = null;
        // graphics resets at the quality the player just replaced no longer count towards a step-down
        this._lossTimes = [];
      }
      this.renderer.setQuality(value);
    }
    this._syncViewSettings();
    this.bus.emit('settingsChanged', { key, value });
    if (key === 'quality') this._emitQualityChanged(reason);
  }

  _emitQualityChanged(reason) {
    this.bus.emit('qualityChanged', { requested: this.renderer.requestedQuality, quality: this.renderer.quality, reason });
  }

  /** settings as the views see them: `quality` is the quality the renderer actually runs (override, caps) */
  viewSettings() {
    return { ...this.settings, quality: this.renderer.quality };
  }

  _syncViewSettings() {
    if (this.view?.fx) this.view.fx.settings = this.viewSettings();
    if (this.backdrop?.view?.fx) this.backdrop.view.fx.settings = backdropSettings(this.viewSettings());
  }

  // ---------------------------------------------------------------- robustness
  /** toast now, or as soon as the UI exists */
  notify(text, kind = 'info', ms = 2200) {
    if (this.ui) this.ui.toast(text, kind, ms);
    else this._notices.push({ text, kind, ms });
  }

  /** a stage of the frame threw: rate-limited log + ring buffer; a per-frame failure surfaces once */
  _frameError(where, err) {
    const r = this.diag.error(where, err);
    // the stage name stays in the log and the Graphics info report: the toast is for players
    if (r.persistent) this.notify('Something in the game keeps going wrong, but you can keep playing. To report it, copy Settings › Graphics info.', 'warn', 7000);
  }

  /**
   * Step graphics quality down one level from what runs now (never below Low); returns the new quality or null.
   * reason: 'self-check' | 'context-loss' (sent with qualityChanged); why: detail for the diagnostics log.
   * Normally the saved setting changes, so the next launch starts where it works. During a ?quality= session only
   * the session steps down (the saved setting is the player's and stays as it is), and the link's parameter follows,
   * so a reload does not go straight back to the failing quality.
   */
  _stepQualityDown(reason, why, text) {
    const from = this.renderer.quality;
    const to = lowerQuality(from);
    if (!to) return null;
    const session = !!this.qualityOverride;
    if (session) {
      this.qualityOverride = to;
      setUrlQuality(to);
      this.renderer.setQuality(to);
      this._syncViewSettings();
      this._emitQualityChanged(reason);
    } else this.setSetting('quality', to, { reason });
    this.diag.event('stepDown', { from, to, reason: why, ...(session ? { session } : {}) });
    this.notify(text.replace('{q}', QUALITY_LABEL[to]), 'warn', 7000);
    return to;
  }

  _onRendererEvent(type, detail) {
    this.diag.event(type, detail);
    if (type === 'qualityCapped') {
      // emitted once the renderer runs the capped quality; a cap that does not lower what runs needs no toast
      if (detail.quality !== detail.requested) {
        const why = detail.reason === 'no-float-color-buffer' ? "this device can't run the glow effects" : "the graphics driver couldn't set up the effects";
        this.notify(`Graphics quality limited to ${QUALITY_LABEL[detail.quality]}: ${why}.`, 'warn', 6000);
      }
      // a cap found while the Renderer is still being constructed: nothing to sync yet (the toast is queued).
      // A view under construction (the cap fired from its setScene) is synced by startLevel / startBackdrop.
      if (!this.renderer) return;
      this._syncViewSettings();
      this._emitQualityChanged(detail.reason);
    } else if (type === 'selfCheckFailed') {
      this._stepQualityDown('self-check', 'self-check: ' + detail.reasons.join(', '), "Graphics quality lowered to {q} because the picture wasn't rendering correctly. You can change it in Settings.");
    } else if (type === 'contextLost') {
      const now = performance.now();
      this._lossTimes = this._lossTimes.filter((t) => now - t < LOSS_STEP.windowMs);
      this._lossTimes.push(now);
      // the battle holds while nothing can be drawn: loop() skips the sim while renderer.contextLost (app.held; the
      // game's audio loops and the real-time play clock follow it). The pause state is not touched, so the player's
      // own pause and the pause menu keep working as usual.
      clearTimeout(this._lossTimer);
      this._lossTimer = setTimeout(() => {
        if (this.renderer.contextLost) this.bus.emit('gfxContext', { state: 'stuck' });
      }, LOSS_STUCK_MS);
      this.bus.emit('gfxContext', { state: 'lost' });
    } else if (type === 'contextRestored') {
      clearTimeout(this._lossTimer);
      // three dropped every program with the old context: re-link what the level can need now, not mid-battle
      for (const v of [this.view, this.backdrop?.view]) {
        try {
          v?.rewarm();
        } catch (err) {
          this.diag.error('rewarm', err);
        }
      }
      if (this._lossTimes.length >= LOSS_STEP.count) {
        this._lossTimes = [];
        this._stepQualityDown('context-loss', 'repeated context loss', 'Graphics quality lowered to {q} after repeated graphics device resets. You can change it in Settings.');
      }
      this.bus.emit('gfxContext', { state: 'restored' });
    }
  }

  // ---------------------------------------------------------------- level lifecycle
  /**
   * opts: { difficulty?, heroic?, mode?: 'campaign'|'endless'|'daily', heroId?, spells?, extraMods?, seed?, dailyKey?, level? (inline level def) }
   */
  startLevel(levelId, opts = {}) {
    const level = opts.level || getLevel(levelId);
    if (!level) throw new Error('Unknown level ' + levelId);
    this.stopBackdrop();
    this._teardownLevel();
    const mode = opts.mode || (level.endless ? 'endless' : 'campaign');
    const mods = this.profile.buildMods(level, { difficulty: opts.difficulty, heroic: opts.heroic, extra: opts.extraMods });
    const heroId = opts.heroId !== undefined ? opts.heroId : this.profile.data.heroes.selected;
    const spells = opts.spells || this.profile.data.spells.equipped;
    const game = new Game({ level, mods, heroId, spells, mode, seed: opts.seed ?? hashString(level.id + ':' + Date.now()) });
    this.game = game;
    this.levelOpts = { ...opts, levelId: level.id, mode };
    this.view = new GameView({ game, renderer: this.renderer, appBus: this.bus, fxLayer: this.fxLayer, settings: this.viewSettings(), onError: this._onViewError });
    // the view's setScene can cap the quality (post chain targets are checked when first built): follow what runs
    this._syncViewSettings();
    this.speed = 1;
    this.paused = false;
    this.acc = 0;
    game.on('gameOver', (result) => this._onGameOver(result));
    this.bus.emit('levelStarted', { game, view: this.view, opts: this.levelOpts });
    return game;
  }

  restartLevel() {
    if (!this.levelOpts) return;
    const { levelId, ...opts } = this.levelOpts;
    this.startLevel(levelId, opts);
  }

  exitLevel() {
    const game = this.game;
    this._teardownLevel();
    if (game) this.bus.emit('levelExited', { game });
    this.startBackdrop();
  }

  _teardownLevel() {
    if (this.view) this.view.dispose();
    this.view = null;
    this.game = null;
    this.fxLayer.innerHTML = '';
  }

  _onGameOver(result) {
    const ctx = { heroic: this.levelOpts?.heroic, difficulty: this.levelOpts?.difficulty, mode: this.levelOpts?.mode, dailyKey: this.levelOpts?.dailyKey };
    // Profile.recordResult handles every mode: random/daily maps feed lifetime stats but never create level/star records
    const progress = this.profile.recordResult(result, ctx);
    if (ctx.mode === 'random') progress.random = true;
    this.lastResult = { result, progress, ctx };
    this.bus.emit('gameResult', { result, progress, ctx, game: this.game });
  }

  setSpeed(s) {
    this.speed = s;
    this.bus.emit('speedChanged', { speed: s });
  }

  setPaused(p) {
    this.paused = p;
    this.bus.emit('pauseChanged', { paused: p });
  }

  togglePause() {
    this.setPaused(!this.paused);
  }

  // ---------------------------------------------------------------- menu backdrop (attract mode)
  startBackdrop(levelId = null) {
    this.stopBackdrop();
    let level = levelId ? getLevel(levelId) : null;
    if (!level) {
      const next = this.profile.nextLevel();
      const w = next ? next.world : 0;
      const list = levelsOfWorld(w);
      level = list[Math.min(list.length - 1, 2)] || next || getLevel('w1l1');
    }
    if (!level) return;
    const mods = this.profile.buildMods(level, { difficulty: 'casual' });
    mods.startGold += 600;
    mods.lives += 1000;
    const game = new Game({ level, mods, heroId: null, spells: [], mode: 'campaign', seed: 7 });
    const view = new GameView({ game, renderer: this.renderer, appBus: new EventBus(), fxLayer: this.fxLayer, settings: backdropSettings(this.viewSettings()), onError: this._onViewError });
    view.interaction.enabled = false;
    view.cameraController.enabled = false;
    view.cameraController.goalDistance *= 0.8;
    view.cameraController.goalPitch = 0.75;
    const bot = new AutoPlayer(game, { skill: 1, thinkEvery: 0.5 });
    this.backdrop = { game, view, bot, acc: 0 };
    this._syncViewSettings();
  }

  stopBackdrop() {
    if (!this.backdrop) return;
    this.backdrop.view.dispose();
    this.backdrop = null;
    this.fxLayer.innerHTML = '';
  }

  // ---------------------------------------------------------------- main loop
  /**
   * One frame. Each stage is isolated: whatever throws (sim, view, UI), the frame is still rendered, so
   * the picture never freezes on an update bug (a resize would then also leave the canvas black).
   * While the graphics context is lost nothing can be drawn, so the battle and the backdrop hold (sim and
   * animation time stand still) until it is restored; `paused` is left alone (see _onRendererEvent).
   */
  loop(now) {
    requestAnimationFrame(this._loop);
    const realDt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.frame++;
    if (realDt > 0) this.fps = this.fps * 0.95 + (1 / realDt) * 0.05;
    const lost = this.renderer.contextLost;
    if (this.game && this.view) {
      const running = !this.held;
      if (running) {
        try {
          this.acc += realDt * this.speed;
          let steps = 0;
          while (this.acc >= SIM_DT && steps < MAX_STEPS_PER_FRAME) {
            this.game.update(SIM_DT);
            this.acc -= SIM_DT;
            steps++;
          }
          if (steps >= MAX_STEPS_PER_FRAME) this.acc = 0;
        } catch (err) {
          this.acc = 0;
          this._frameError('sim', err);
        }
      }
      try {
        this.view.update(running ? realDt * this.speed : 0, realDt);
      } catch (err) {
        this._frameError('view', err);
      }
    } else if (this.backdrop && !lost) {
      const b = this.backdrop;
      try {
        b.acc += realDt;
        let steps = 0;
        while (b.acc >= SIM_DT && steps < 4) {
          b.game.update(SIM_DT);
          b.bot.update(SIM_DT);
          b.acc -= SIM_DT;
          steps++;
        }
        if (steps >= 4) b.acc = 0;
      } catch (err) {
        b.acc = 0;
        this._frameError('backdrop', err);
      }
      try {
        b.view.cameraController.goalYaw += realDt * 0.04;
        b.view.update(realDt, realDt);
        if (b.game.state === 'won' || b.game.state === 'lost') this.startBackdrop(b.game.level.id);
      } catch (err) {
        this._frameError('backdrop.view', err);
      }
    }
    try {
      this.ui.update(realDt);
    } catch (err) {
      this._frameError('ui', err);
    }
    try {
      this.renderer.render();
    } catch (err) {
      this._frameError('render', err);
    }
  }
}
