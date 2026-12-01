import { h } from '../dom.js';

/**
 * Toast stack (errors / info) and achievement popups.
 */
export class Toasts {
  constructor(root) {
    this.el = h('div.toasts', { 'aria-live': 'polite' });
    this.ach = h('div.ach-stack');
    root.append(this.el, this.ach);
    this.last = { text: '', t: 0 };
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

  achievement(def) {
    if (!def) return;
    const reward = def.reward?.stars ? h('div.ach-reward', null, `+${def.reward.stars} ★`) : null;
    const el = h(
      'div.ach-pop.panel',
      null,
      h('div.ach-icon', null, def.icon || '🏆'),
      h('div.ach-text', null, h('div.ach-kicker', null, 'Achievement unlocked'), h('div.ach-name', null, def.name || def.id), def.desc ? h('div.ach-desc', null, def.desc) : null),
      reward,
    );
    this.ach.appendChild(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => el.remove(), 500);
    }, 4600);
  }
}
