import * as THREE from 'three';

/**
 * Pooled DOM floating text (damage numbers, gold gains, combos, status words) projected from world
 * positions into the #fx-layer.
 *
 *   text.spawn(x, y, z, '+12', { color: '#ffd54f', size: 16, life: 1.1, rise: 0.8, cls: 'gold' })
 *
 * cls (style variants): '' (plain) | 'dmg' | 'crit' | 'gold' | 'combo' | 'status' | 'info' | 'big'
 * Extra options: icon (prefix glyph), glow (css color for a coloured halo), drift (x drift, world units),
 *                stack (key: texts sharing a key push each other up instead of overlapping)
 * Styles are injected once from here (the UI owns the css files) and everything else is inline.
 */
const STYLE_ID = 'aether-floating-text-style';
const CSS = `
.fxt { position:absolute; left:0; top:0; pointer-events:none; white-space:nowrap; will-change:transform,opacity;
  font-family: "Trebuchet MS", system-ui, -apple-system, "Segoe UI", sans-serif; font-weight:900; line-height:1;
  letter-spacing:0.02em; color:#fff; contain:layout style;
  text-shadow: 0 2px 0 rgba(0,0,0,0.55), 0 0 4px rgba(0,0,0,0.55), 1px 0 0 rgba(0,0,0,0.4), -1px 0 0 rgba(0,0,0,0.4); }
.fxt-dmg { font-weight:800; }
.fxt-crit { font-style:italic; letter-spacing:0.01em;
  text-shadow: 0 2px 0 rgba(0,0,0,0.7), 0 0 3px #000, 0 0 12px var(--glow, #ff5252); }
.fxt-crit::after { content:'!'; margin-left:1px; }
.fxt-gold { font-weight:800; color:#ffd54f;
  text-shadow: 0 2px 0 #6d4c00, 0 0 3px rgba(0,0,0,0.7), 0 0 8px rgba(255,193,7,0.45); }
.fxt-gold .fxt-ic { display:inline-block; width:0.82em; height:0.82em; margin-right:0.18em; border-radius:50%;
  vertical-align:-0.08em; background: radial-gradient(circle at 35% 30%, #fff8c4 0 18%, #ffd54f 35%, #e0a000 75%, #9c6b00 100%);
  box-shadow: 0 1px 0 #5d4000, inset 0 0 0 1px rgba(120,80,0,0.6); }
.fxt-combo { font-size:22px; font-style:italic; letter-spacing:0.04em;
  text-shadow: 0 3px 0 rgba(0,0,0,0.6), 0 0 4px #000, 0 0 16px var(--glow, #ff9100); }
.fxt-combo i { font-style:inherit; text-transform:uppercase; }
.fxt-combo b { font-size:1.3em; margin-left:0.14em; }
.fxt-status { font-weight:800; font-size:12px; letter-spacing:0.08em; text-transform:uppercase; opacity:0.95; }
.fxt-info { font-weight:800; }
.fxt-big { font-size:30px; letter-spacing:0.06em; text-transform:uppercase;
  text-shadow: 0 3px 0 rgba(0,0,0,0.65), 0 0 6px #000, 0 0 22px var(--glow, #ffd54f); }
`;

function injectStyle() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

/** per-variant motion profile: life, rise (world units), pop (overshoot scale), hang (fraction before fade) */
const PROFILE = {
  '': { life: 1.0, rise: 0.7, pop: 1.25, hang: 0.65 },
  dmg: { life: 0.75, rise: 0.55, pop: 1.3, hang: 0.55 },
  crit: { life: 1.05, rise: 0.75, pop: 1.7, hang: 0.6 },
  gold: { life: 0.95, rise: 0.85, pop: 1.2, hang: 0.55 },
  combo: { life: 1.35, rise: 0.6, pop: 1.8, hang: 0.7 },
  status: { life: 1.0, rise: 0.5, pop: 1.15, hang: 0.6 },
  info: { life: 1.3, rise: 0.7, pop: 1.3, hang: 0.7 },
  big: { life: 2.0, rise: 0.6, pop: 1.9, hang: 0.75 },
};

export class FloatingText {
  constructor(layer, camera) {
    this.layer = layer;
    this.camera = camera;
    this.items = [];
    this.pool = [];
    this.max = 70;
    this._v = new THREE.Vector3();
    this.stacks = new Map(); // stack key -> { t, n }
    this.time = 0;
    this._frameSpawns = 0;
    injectStyle();
  }

  spawn(x, y, z, text, o = {}) {
    if (!this.layer) return null;
    // mass kills: cap low-priority texts (gold, plain damage) per frame to avoid DOM churn spikes
    const low = o.cls === 'gold' || o.cls === 'dmg';
    if (low && this._frameSpawns >= 10) return null;
    this._frameSpawns++;
    if (this.items.length >= this.max) this._remove(0);
    let el = this.pool.pop();
    if (!el) {
      el = document.createElement('div');
      el.style.opacity = '0';
    }
    const cls = o.cls || '';
    const variant = PROFILE[cls] ? cls : '';
    el.className = 'fxt' + (variant ? ' fxt-' + variant : '') + (cls && !PROFILE[cls] ? ' ' + cls : '');
    if (o.icon === 'coin' || (variant === 'gold' && o.icon !== false)) {
      el.innerHTML = '<span class="fxt-ic"></span>';
      el.appendChild(document.createTextNode(text));
    } else if (o.html) {
      el.innerHTML = o.html;
    } else {
      el.textContent = (o.icon ? o.icon + ' ' : '') + text;
    }
    el.style.color = o.color || (variant === 'gold' ? '#ffd54f' : '#ffffff');
    el.style.fontSize = (o.size || (variant === 'combo' ? 22 : variant === 'big' ? 30 : 15)) + 'px';
    if (o.glow) el.style.setProperty('--glow', o.glow);
    else el.style.removeProperty('--glow');
    el.style.transform = 'translate(-9999px,-9999px)';
    this.layer.appendChild(el);
    const p = PROFILE[variant];
    // stacking: numbers on the same target climb instead of overlapping
    let yOff = 0;
    if (o.stack != null) {
      const s = this.stacks.get(o.stack);
      if (s && this.time - s.t < 0.35) {
        s.n = (s.n + 1) % 4;
        s.t = this.time;
        yOff = s.n * 0.22;
      } else this.stacks.set(o.stack, { t: this.time, n: 0 });
      if (this.stacks.size > 200) this.stacks.clear();
    }
    const item = {
      el,
      x,
      y: y + yOff,
      z,
      age: 0,
      life: o.life ?? p.life,
      rise: o.rise ?? p.rise,
      pop: o.pop ?? p.pop,
      hang: p.hang,
      dx: o.drift ?? (Math.random() - 0.5) * 0.35,
      lastOp: -1,
      shake: variant === 'crit' || variant === 'combo' || variant === 'big' ? 1 : 0,
    };
    this.items.push(item);
    return item;
  }

  _remove(i) {
    const it = this.items[i];
    it.el.remove();
    if (this.pool.length < 90) this.pool.push(it.el);
    this.items.splice(i, 1);
  }

  update(dt, width, height) {
    this.time += dt;
    this._frameSpawns = 0;
    const v = this._v;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      it.age += dt;
      if (it.age >= it.life) {
        this._remove(i);
        i--;
        continue;
      }
      const t = it.age / it.life;
      // ease-out rise
      const e = 1 - (1 - t) * (1 - t) * (1 - t);
      v.set(it.x + it.dx * e, it.y + it.rise * e, it.z).project(this.camera);
      if (v.z > 1 || v.x < -1.2 || v.x > 1.2 || v.y < -1.2 || v.y > 1.2) {
        if (it.lastOp !== 0) {
          it.el.style.opacity = '0';
          it.lastOp = 0;
        }
        continue;
      }
      let sx = (v.x * 0.5 + 0.5) * width;
      const sy = (-v.y * 0.5 + 0.5) * height;
      // pop: overshoot then settle (back-out), slight shrink while fading
      const k = Math.min(1, t / 0.12);
      let s = k < 1 ? 0.35 + (it.pop - 0.35) * k : it.pop - (it.pop - 1) * Math.min(1, (t - 0.12) / 0.15);
      if (t > it.hang) s *= 1 - (t - it.hang) * 0.35;
      if (it.shake && t < 0.18) sx += Math.sin(it.age * 90) * 2.5 * (1 - t / 0.18);
      it.el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-50%) scale(${s.toFixed(3)})`;
      const op = t > it.hang ? Math.max(0, (1 - t) / (1 - it.hang)) : 1;
      const q = Math.round(op * 50) / 50;
      if (q !== it.lastOp) {
        it.el.style.opacity = String(q);
        it.lastOp = q;
      }
    }
  }

  clear() {
    while (this.items.length) this._remove(0);
    this.stacks.clear();
  }
}
