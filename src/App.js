import { EventBus } from './core/EventBus.js';
import { hashString } from './core/rng.js';
import './content/index.js';
import { Game } from './sim/Game.js';
import { SIM_DT, MAX_STEPS_PER_FRAME } from './sim/constants.js';
import { AutoPlayer } from './sim/bot.js';
import { getLevel, levelsOfWorld } from './data/levels/index.js';
import { Renderer } from './view/Renderer.js';
import { GameView } from './view/GameView.js';
import { Profile } from './meta/Profile.js';
import { AudioEngine } from './audio/AudioEngine.js';
import { AchievementTracker } from './meta/achievements.js';
import { UI } from './ui/UI.js';

/** the menu backdrop follows the player's settings, minus in-battle feedback */
const BACKDROP_FX = { damageNumbers: false, floatingGold: false, screenShake: false };
const backdropSettings = (settings) => ({ ...settings, ...BACKDROP_FX });

/**
 * Application shell: owns the renderer, the profile, audio, UI and the current level.
 *
 * App bus events (app.bus):
 *   'levelStarted'   { game, view, opts }      'levelExited' { game }
 *   'pauseChanged'   { paused }                'speedChanged' { speed }
 *   'settingsChanged'{ key, value }            'screen' { name, params }
 *   + Interaction events: 'selectionChanged', 'modeChanged', 'hoverChanged', 'toast'
 */
export class App {
  constructor(root) {
    this.root = root;
    this.canvas = root.querySelector('#scene');
    this.fxLayer = root.querySelector('#fx-layer');
    this.uiRoot = root.querySelector('#ui');
    this.bus = new EventBus();
    this.profile = Profile.load();
    this.renderer = new Renderer(this.canvas, { quality: this.profile.settings.quality });
    this.audio = new AudioEngine(this);
    this.achievements = new AchievementTracker(this);
    this.game = null;
    this.view = null;
    this.levelOpts = null;
    this.speed = 1;
    this.paused = false;
    this.acc = 0;
    this.backdrop = null;
    this.ui = new UI(this);
    this.last = performance.now();
    this.frame = 0;
    this.fps = 60;
    this._loop = (t) => this.loop(t);
    requestAnimationFrame(this._loop);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.game && this.game.state === 'playing' && !this.paused) this.setPaused(true);
    });
  }

  get settings() {
    return this.profile.settings;
  }

  setSetting(key, value) {
    this.profile.setSetting(key, value);
    if (key === 'quality') this.renderer.setQuality(value);
    if (this.view?.fx) this.view.fx.settings = this.settings;
    if (this.backdrop?.view?.fx) this.backdrop.view.fx.settings = backdropSettings(this.settings);
    this.bus.emit('settingsChanged', { key, value });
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
    this.view = new GameView({ game, renderer: this.renderer, appBus: this.bus, fxLayer: this.fxLayer, settings: this.settings });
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
    const view = new GameView({ game, renderer: this.renderer, appBus: new EventBus(), fxLayer: this.fxLayer, settings: backdropSettings(this.settings) });
    view.interaction.enabled = false;
    view.cameraController.enabled = false;
    view.cameraController.goalDistance *= 0.8;
    view.cameraController.goalPitch = 0.75;
    const bot = new AutoPlayer(game, { skill: 1, thinkEvery: 0.5 });
    this.backdrop = { game, view, bot, acc: 0 };
  }

  stopBackdrop() {
    if (!this.backdrop) return;
    this.backdrop.view.dispose();
    this.backdrop = null;
    this.fxLayer.innerHTML = '';
  }

  // ---------------------------------------------------------------- main loop
  loop(now) {
    requestAnimationFrame(this._loop);
    const realDt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.frame++;
    if (realDt > 0) this.fps = this.fps * 0.95 + (1 / realDt) * 0.05;
    try {
      if (this.game && this.view) {
        let simDt = 0;
        if (!this.paused) {
          this.acc += realDt * this.speed;
          let steps = 0;
          while (this.acc >= SIM_DT && steps < MAX_STEPS_PER_FRAME) {
            this.game.update(SIM_DT);
            this.acc -= SIM_DT;
            steps++;
          }
          if (steps >= MAX_STEPS_PER_FRAME) this.acc = 0;
          simDt = steps * SIM_DT;
        }
        this.view.update(this.paused ? 0 : realDt * this.speed, realDt);
      } else if (this.backdrop) {
        const b = this.backdrop;
        b.acc += realDt;
        let steps = 0;
        while (b.acc >= SIM_DT && steps < 4) {
          b.game.update(SIM_DT);
          b.bot.update(SIM_DT);
          b.acc -= SIM_DT;
          steps++;
        }
        if (steps >= 4) b.acc = 0;
        b.view.cameraController.goalYaw += realDt * 0.04;
        b.view.update(realDt, realDt);
        if (b.game.state === 'won' || b.game.state === 'lost') this.startBackdrop(b.game.level.id);
      }
      this.ui.update(realDt);
      this.renderer.render();
    } catch (err) {
      console.error('[App] frame error', err);
    }
  }
}
