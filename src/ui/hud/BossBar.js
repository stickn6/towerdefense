import { h, mount, setText, setVar, toggleClass } from '../dom.js';
import { enemyIcon } from '../glossary.js';

/**
 * Boss health bar at the top of the screen while a boss lives: name, hp + shield, phase ticks,
 * a pulse on phase changes and the count of additional bosses.
 */
export class BossBar {
  constructor(hud) {
    this.hud = hud;
    this.bosses = [];
    this.cur = null;
    this.icon = h('span.boss-icon');
    this.name = h('span.boss-name');
    this.extra = h('span.boss-extra');
    this.pct = h('span.boss-pct');
    this.fill = h('div.boss-fill');
    this.trail = h('div.boss-trail');
    this.shield = h('div.boss-shield');
    this.ticks = h('div.boss-ticks');
    this.el = h(
      'div.bossbar.hidden',
      null,
      h('div.boss-head', null, this.icon, this.name, this.extra, this.pct),
      h('div.boss-track', null, this.trail, this.fill, this.shield, this.ticks),
    );
    this._hp = -1;
    this._trail = 1;
  }

  add(enemy) {
    if (!this.bosses.includes(enemy)) this.bosses.push(enemy);
    if (!this.cur) this.setCurrent(enemy);
  }

  setCurrent(e) {
    this.cur = e;
    // lets the HUD keep other top-centre widgets (tutorial tips) clear of the bar
    this.hud.el?.classList.toggle('has-boss', !!e);
    if (!e) {
      this.el.classList.add('hidden');
      return;
    }
    const d = e.def;
    setText(this.icon, enemyIcon(d.id));
    setText(this.name, d.name);
    this.el.style.setProperty('--c', d.color || '#ff5252');
    const phases = (e.abilities || []).find((a) => a.id === 'phases');
    const ats = (phases?.list || []).map((x) => x.at).filter((x) => x > 0 && x < 1);
    const heads = (e.abilities || []).find((a) => a.id === 'hydraHeads');
    if (heads?.at) ats.push(...heads.at);
    const enr = (e.abilities || []).find((a) => a.id === 'enrage');
    if (enr?.threshold) ats.push(enr.threshold);
    mount(this.ticks, [...new Set(ats)].map((a) => h('span.boss-tick', { style: { left: `${a * 100}%` } })));
    this._hp = -1;
    this._trail = e.hp / e.maxHp;
    this.el.classList.remove('hidden');
    this.el.animate?.([{ opacity: 0, transform: 'translate(-50%, -12px) scaleX(0.6)' }, { opacity: 1, transform: 'translate(-50%, 0) scaleX(1)' }], { duration: 500, easing: 'cubic-bezier(.2,1.3,.4,1)' });
  }

  /** a boss changed phase: pulse the bar (the phase text itself is shown by the boss banner fx) */
  flashPhase() {
    if (!this.cur) return;
    this.el.animate?.(
      [
        { filter: 'brightness(2.2)', transform: 'translateX(-50%) scale(1.04)' },
        { filter: 'none', transform: 'translateX(-50%) scale(1)' },
      ],
      { duration: 600, easing: 'ease-out' },
    );
  }

  update(dt) {
    if (!this.bosses.length) return;
    // drop dead bosses
    let changed = false;
    for (let i = this.bosses.length - 1; i >= 0; i--) {
      if (!this.bosses[i].alive) {
        this.bosses.splice(i, 1);
        changed = true;
      }
    }
    if (changed || (this.cur && !this.bosses.includes(this.cur))) this.setCurrent(this.bosses[0] || null);
    const e = this.cur;
    if (!e) return;
    const f = Math.max(0, e.hp / e.maxHp);
    const q = Math.round(f * 1000) / 1000;
    if (q !== this._hp) {
      this._hp = q;
      setVar(this.fill, '--p', q.toFixed(3));
      setText(this.pct, `${Math.ceil(q * 100)}%`);
      toggleClass(this.el, 'low', q < 0.25);
    }
    // delayed "damage trail"
    if (this._trail > f) this._trail = Math.max(f, this._trail - dt * 0.35);
    else this._trail = f;
    setVar(this.trail, '--p', (Math.round(this._trail * 500) / 500).toFixed(3));
    const sh = e.maxShield > 0 || e.shield > 0 ? Math.min(1, e.shield / e.maxHp) : 0;
    setVar(this.shield, '--p', (Math.round(sh * 200) / 200).toFixed(3));
    const more = this.bosses.length - 1;
    setText(this.extra, more > 0 ? `+${more}` : '');
    toggleClass(this.el, 'hidden-boss', !!e.untargetable);
  }
}
