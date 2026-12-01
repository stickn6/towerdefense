import { h, clear } from '../dom.js';

/**
 * Global tooltip. Any element with an `_tip` property (string | Node | () => string|Node)
 * gets a tooltip on hover (mouse) or long-press (touch). Use `h(tag, { tip })` to set it.
 */
export class Tooltip {
  constructor(root) {
    this.el = h('div.tooltip', { role: 'tooltip' });
    root.appendChild(this.el);
    this.target = null;
    this._press = null;
    this._onOver = (e) => {
      if (e.pointerType === 'touch') return;
      const t = findTip(e.target);
      if (t !== this.target) t ? this.show(t) : this.hide();
    };
    this._onDown = (e) => {
      if (e.pointerType !== 'touch') {
        // clicking usually changes what the tooltip describes: refresh it shortly after
        if (this.target) setTimeout(() => this.target && this.target.isConnected && this.show(this.target, true), 60);
        return;
      }
      this.hide();
      const t = findTip(e.target);
      if (!t) return;
      clearTimeout(this._press);
      const x = e.clientX;
      const y = e.clientY;
      this._pressAt = { x, y };
      this._press = setTimeout(() => this.show(t), 420);
    };
    this._onUp = (e) => {
      if (e.pointerType === 'touch') {
        clearTimeout(this._press);
        if (this.target) setTimeout(() => this.hide(), 1600);
      }
    };
    this._onMove = (e) => {
      if (e.pointerType === 'touch' && this._pressAt && Math.hypot(e.clientX - this._pressAt.x, e.clientY - this._pressAt.y) > 10) clearTimeout(this._press);
    };
    document.addEventListener('pointerover', this._onOver);
    document.addEventListener('pointerdown', this._onDown, true);
    document.addEventListener('pointerup', this._onUp, true);
    document.addEventListener('pointermove', this._onMove, { passive: true });
    window.addEventListener('blur', () => this.hide());
  }

  show(target, refresh = false) {
    const tip = target._tip;
    let content = typeof tip === 'function' ? tip() : tip;
    if (content == null || content === '') {
      this.hide();
      return;
    }
    this.target = target;
    if (!refresh || this.el.firstChild == null || typeof tip === 'function') {
      clear(this.el);
      if (content instanceof Node) this.el.appendChild(content);
      else this.el.appendChild(h('div.tip-text', null, String(content)));
    }
    this.el.classList.add('show');
    this.place(target);
  }

  place(target) {
    const r = target.getBoundingClientRect();
    const el = this.el;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const tw = el.offsetWidth;
    const th = el.offsetHeight;
    const pref = target.dataset.tipSide || 'top';
    let x;
    let y;
    if (pref === 'right' && r.right + 10 + tw < W) {
      x = r.right + 10;
      y = r.top + r.height / 2 - th / 2;
    } else if (pref === 'left' && r.left - 10 - tw > 0) {
      x = r.left - 10 - tw;
      y = r.top + r.height / 2 - th / 2;
    } else {
      x = r.left + r.width / 2 - tw / 2;
      y = pref === 'bottom' || r.top - th - 10 < 4 ? r.bottom + 10 : r.top - th - 10;
      if (y + th > H - 4) y = Math.max(4, r.top - th - 10);
    }
    x = Math.max(6, Math.min(W - tw - 6, x));
    y = Math.max(6, Math.min(H - th - 6, y));
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  hide() {
    this.target = null;
    this.el.classList.remove('show');
  }

  /** call each frame: hide when the target vanished */
  update() {
    if (this.target && !this.target.isConnected) this.hide();
  }
}

function findTip(node) {
  while (node && node !== document.body) {
    if (node._tip != null) return node;
    node = node.parentNode;
  }
  return null;
}

/** standard rich tooltip body: title, optional subtitle/hotkey, lines */
export function tipCard({ title, sub, hotkey, icon, lines = [], foot, color }) {
  return h(
    'div.tip-card',
    color ? { style: { '--accent': color } } : null,
    h('div.tip-head', null, icon ? h('span.tip-icon', null, icon) : null, h('span.tip-title', null, title), hotkey ? h('kbd', null, hotkey) : null),
    sub ? h('div.tip-sub', null, sub) : null,
    lines.length ? h('div.tip-lines', null, lines.map((l) => (l instanceof Node ? l : h('div', null, l)))) : null,
    foot ? h('div.tip-foot', null, foot) : null,
  );
}
