import { h, clear } from './dom.js';
import { Tooltip } from './components/tooltip.js';
import { Toasts } from './components/toasts.js';
import { GfxNotice } from './components/gfxNotice.js';
import { Hud } from './hud/Hud.js';
import { SCREENS } from './screens/index.js';
import { snapshotUnlocks } from './unlocks.js';
import './styles/base.css';
import './styles/menus.css';
import './styles/meta.css';
import './styles/hud.css';

/**
 * UI root controller. Owns the DOM layers, the menu screen router, the in-level HUD,
 * modals, toasts and tooltips, and global keyboard routing.
 *
 * Public API used by App:   new UI(app), ui.update(dt)
 * Used by screens/HUD:      ui.go(name, params), ui.back(), ui.play(levelId, opts, returnTo), ui.toast(text, kind),
 *                           ui.sfx(name), ui.modals, ui.layers, ui.tooltip, ui.app
 * Emits on app.bus:         'screen' { name, params }
 * Listens on app.bus:       levelStarted levelExited gameResult toast achievement selectionChanged modeChanged
 *                           speedChanged pauseChanged gfxContext (graphics device reset notice)
 * UI sound names (app.audio.play): click hover open error warning upgrade sell achievement victory defeat star
 * Screens: title campaign endless heroes spells upgrades codex achievements records settings credits
 *          (+ modals: level detail, daily challenge, random map, pause, settings, pickers, welcome)
 */
export class UI {
  constructor(app) {
    this.app = app;
    this.root = app.uiRoot;
    clear(this.root);
    this.layers = {
      screen: h('div.layer.screens'),
      hud: h('div.layer.hud'),
      overlay: h('div.layer.overlay'),
      top: h('div.layer.top'),
    };
    this.root.append(this.layers.screen, this.layers.hud, this.layers.overlay, this.layers.top);
    this.tooltip = new Tooltip(this.layers.top);
    this.toasts = new Toasts(this.layers.top, {
      onShowAchievement: () => this.sfx('achievement'),
      // a summary card opens the Feats screen (menus only: never yank the player out of a battle)
      canOpenFeats: () => !this.hud,
      onOpenFeats: () => {
        if (!this.hud && this.screenName !== 'achievements') this.go('achievements');
      },
    });
    this.gfxNotice = new GfxNotice(this.layers.top, this);
    this.modals = [];
    this.screen = null;
    this.screenName = null;
    this.history = [];
    this.hud = null;
    this.returnTo = { name: 'campaign', params: null };
    this.session = { difficulty: null, heroic: false };

    app.bus.on('levelStarted', ({ game, opts }) => this._onLevelStarted(game, opts));
    app.bus.on('levelExited', () => this._onLevelExited());
    app.bus.on('toast', ({ text, kind }) => this.toast(text, kind || 'info'));
    app.bus.on('gfxContext', ({ state }) => this.gfxNotice.set(state));
    app.bus.on('achievement', ({ def }) => this.toasts.achievement(def));
    // achievements earned by a battle wait until the result screen has animated in
    app.bus.on('gameResult', () => this.toasts.holdAchievements(2600));
    window.addEventListener('keydown', (e) => this._onKey(e));
    // stop the browser context menu over the UI / canvas (right-click cancels in game)
    app.root.addEventListener('contextmenu', (e) => e.preventDefault());
    // in battle, clicked buttons must not keep focus (Space would re-activate them)
    this.root.addEventListener('click', (e) => {
      if (!this.hud) return;
      const b = e.target instanceof Element ? e.target.closest('button') : null;
      if (b) b.blur();
    });
    // generic hover / click sounds for buttons
    this.root.addEventListener('pointerenter', (e) => this._hoverSound(e), true);

    this.go('title');
    app.startBackdrop();
    this._removeBoot();
  }

  // ---------------------------------------------------------------- helpers
  sfx(name, opts) {
    try {
      this.app.audio?.play?.(name, opts);
    } catch {
      /* audio is optional */
    }
  }

  toast(text, kind = 'info', ms) {
    if (kind === 'error') this.sfx('error');
    else if (kind === 'warn') this.sfx('warning');
    this.toasts.show(text, kind, ms);
  }

  get profile() {
    return this.app.profile;
  }

  _hoverSound(e) {
    const t = e.target;
    if (!(t instanceof Element) || !t.matches('.btn, .seg-btn, .card-btn, .build-card, .level-node, .tile-btn')) return;
    if (t.disabled) return;
    const now = performance.now();
    if (now - (this._lastHover || 0) < 70) return;
    this._lastHover = now;
    this.sfx('hover', { volume: 0.5 });
  }

  _removeBoot() {
    const boot = document.getElementById('boot');
    if (!boot) return;
    setTimeout(() => {
      boot.classList.add('gone');
      setTimeout(() => boot.remove(), 800);
    }, 350);
  }

  // ---------------------------------------------------------------- screens
  /** show a menu screen (replaces the current one). opts.replace: don't push history */
  go(name, params = null, opts = {}) {
    const make = SCREENS[name];
    if (!make) {
      console.warn('[UI] unknown screen', name);
      return;
    }
    if (this.screen && !opts.replace && !opts.fromBack && this.screenName !== name) this.history.push({ name: this.screenName, params: this.screenParams });
    if (name === 'title') this.history = [];
    this._closeScreen();
    this.closeModals();
    this.tooltip.hide();
    const scr = make(this, params || {}) || {};
    this.screen = scr;
    this.screenName = name;
    this.screenParams = params;
    if (scr.el) {
      scr.el.classList.add('screen', 'screen-' + name);
      this.layers.screen.appendChild(scr.el);
    }
    this.app.bus.emit('screen', { name, params });
  }

  back() {
    if (this.screen?.onBack?.() === true) return;
    const prev = this.history.pop();
    this.sfx('click');
    if (prev) this.go(prev.name, prev.params, { fromBack: true });
    else this.go('title');
  }

  _closeScreen() {
    if (!this.screen) return;
    try {
      this.screen.destroy?.();
    } catch (err) {
      console.error('[UI] screen destroy failed', err);
    }
    const el = this.screen.el;
    if (el) {
      el.classList.add('leaving');
      el.style.pointerEvents = 'none';
      setTimeout(() => el.remove(), 220);
    }
    this.screen = null;
    this.screenName = null;
  }

  closeModals() {
    for (const m of [...this.modals]) m.close();
  }

  // ---------------------------------------------------------------- levels
  /**
   * Start a level from a menu. returnTo: { name, params } screen to come back to on exit.
   */
  play(levelId, opts = {}, returnTo = null) {
    this.returnTo = returnTo || { name: this.screenName && this.screenName !== 'title' ? this.screenName : 'campaign', params: this.screenParams };
    try {
      this.app.startLevel(levelId, opts);
    } catch (err) {
      console.error('[UI] failed to start level', err);
      this.toast('Could not start this level', 'error');
    }
  }

  _onLevelStarted(game, opts) {
    this._closeScreen();
    this.closeModals();
    this.tooltip.hide();
    if (this.hud) this.hud.destroy();
    this._unlocksBefore = snapshotUnlocks(this.app.profile);
    this.hud = new Hud(this, game, opts);
    this.layers.screen.classList.add('in-level');
  }

  _onLevelExited() {
    if (this.hud) this.hud.destroy();
    this.hud = null;
    this._unlocksBefore = null;
    this.layers.screen.classList.remove('in-level');
    this.closeModals();
    const r = this.returnTo || { name: 'campaign' };
    this.go(r.name, r.params, { replace: true });
  }

  /** leave the running level and go back to the menus */
  quitLevel() {
    this.app.setPaused(false);
    this.app.exitLevel();
  }

  get unlocksBefore() {
    return this._unlocksBefore;
  }

  // ---------------------------------------------------------------- input
  _onKey(e) {
    const tag = e.target?.tagName;
    const typing = (tag === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'range') || tag === 'TEXTAREA' || tag === 'SELECT';
    if (typing && e.code !== 'Escape') return;
    if (e.repeat && e.code === 'Space') return;
    // modals first
    if (this.modals.length) {
      const top = this.modals[this.modals.length - 1];
      if (e.code === 'Escape') {
        e.preventDefault();
        if (top.dismissable) top.close();
        return;
      }
      if (top.opts.onKey?.(e) === true) e.preventDefault();
      return;
    }
    if (this.hud) {
      if (this.hud.onKey(e)) e.preventDefault();
      return;
    }
    if (this.screen?.onKey?.(e) === true) {
      e.preventDefault();
      return;
    }
    if (e.code === 'Escape' && this.screenName !== 'title') {
      e.preventDefault();
      this.back();
    }
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    this.tooltip.update();
    if (this.hud) this.hud.update(dt);
    else if (this.screen?.update) this.screen.update(dt);
  }
}
