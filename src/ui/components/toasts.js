import { h } from '../dom.js';

const ACH_MS = 4600;
/** phones / short landscape screens: one achievement card at a time */
const SMALL_SCREEN = '(max-width: 700px), (max-height: 560px)';

/**
 * Toast stack (errors / info) and achievement popups.
 * Achievement popups are queued: at most 3 on screen (1 on small screens); a burst that does not fit
 * is folded into a single "+N more achievements" card. opts.onShowAchievement() fires once per card
 * shown (sound); a summary card is clickable (opts.onOpenFeats) while opts.canOpenFeats() allows it.
 */
export class Toasts {
  constructor(root, opts = {}) {
    this.el = h('div.toasts', { 'aria-live': 'polite' });
    this.ach = h('div.ach-stack');
    root.append(this.el, this.ach);
    this.last = { text: '', t: 0 };
    this.opts = opts;
    this.achQueue = [];
    this.achShown = 0;
    this.achHoldUntil = 0;
    this._achTimer = null;
    this._achPumpQueued = false;
  }

  show(text, kind = 'info', ms = 2200) {
    if (!text) return;
    const now = performance.now();
    if (this.last.text === text && now - this.last.t < 900) {
      // repeat: bump the existing toast instead of stacking duplicates
      const ex = this.el.lastElementChild;
      if (ex) {
        ex.classList.remove('bump');
        void ex.offsetWidth;
        ex.classList.add('bump');
      }
      this.last.t = now;
      return;
    }
    this.last = { text, t: now };
    const icon = kind === 'error' ? '⛔' : kind === 'warn' ? '⚠️' : kind === 'gold' ? '💰' : kind === 'success' ? '✅' : 'ℹ️';
    const el = h('div.toast.' + kind, null, h('span.toast-icon', null, icon), h('span', null, text));
    this.el.appendChild(el);
    while (this.el.children.length > 4) this.el.firstElementChild.remove();
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 300);
    }, ms);
  }

  /** queue an achievement popup (a synchronous burst is collected before anything is shown) */
  achievement(def) {
    if (!def) return;
    this.achQueue.push(def);
    if (this._achPumpQueued) return;
    this._achPumpQueued = true;
    queueMicrotask(() => {
      this._achPumpQueued = false;
      this._pumpAch();
    });
  }

  /** keep achievement popups back for `ms` (e.g. while the result screen animates in) */
  holdAchievements(ms) {
    this.achHoldUntil = Math.max(this.achHoldUntil, performance.now() + ms);
  }

  _achLimit() {
    try {
      return window.matchMedia?.(SMALL_SCREEN).matches ? 1 : 3;
    } catch {
      return 3;
    }
  }

  _pumpAch() {
    clearTimeout(this._achTimer);
    this._achTimer = null;
    if (!this.achQueue.length) return;
    const wait = this.achHoldUntil - performance.now();
    if (wait > 0) {
      this._achTimer = setTimeout(() => this._pumpAch(), wait + 20);
      return;
    }
    let free = this._achLimit() - this.achShown;
    let shownNow = 0;
    while (free > 0 && this.achQueue.length) {
      // the last free slot takes everything still waiting as one summary card
      if (free === 1 && this.achQueue.length > 1) this._showAch(null, this.achQueue.splice(0), this.achShown > 0 || shownNow > 0);
      else this._showAch(this.achQueue.shift());
      shownNow++;
      free--;
    }
  }

  _showAch(def, group = null, more = false) {
    let el;
    if (group) {
      const n = group.length;
      const names = group.slice(0, 3).map((d) => d.name || d.id);
      const stars = group.reduce((s, d) => s + (d.reward?.stars || 0), 0);
      const open = this.opts.onOpenFeats && (this.opts.canOpenFeats?.() ?? true) ? this.opts.onOpenFeats : null;
      el = h(
        'div.ach-pop.panel.summary' + (open ? '.link' : ''),
        open ? { onclick: () => open(), tip: 'Open Feats' } : null,
        h('div.ach-icon', null, '🏆'),
        h(
          'div.ach-text',
          null,
          h('div.ach-kicker', null, 'Achievements unlocked'),
          h('div.ach-name', null, more ? `+${n} more achievements` : `${n} achievements unlocked`),
          h('div.ach-desc', null, names.join(' · ') + (n > 3 ? ` and ${n - 3} more` : '')),
        ),
        stars ? h('div.ach-reward', null, `+${stars} ★`) : null,
      );
    } else {
      const reward = def.reward?.stars ? h('div.ach-reward', null, `+${def.reward.stars} ★`) : null;
      el = h(
        'div.ach-pop.panel',
        null,
        h('div.ach-icon', null, def.icon || '🏆'),
        h('div.ach-text', null, h('div.ach-kicker', null, 'Achievement unlocked'), h('div.ach-name', null, def.name || def.id), def.desc ? h('div.ach-desc', null, def.desc) : null),
        reward,
      );
    }
    this.ach.appendChild(el);
    this.achShown++;
    try {
      this.opts.onShowAchievement?.();
    } catch {
      /* sound is optional */
    }
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => {
        el.remove();
        this.achShown--;
        this._pumpAch();
      }, 500);
    }, ACH_MS);
  }
}
