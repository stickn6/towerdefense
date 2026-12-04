import { h, setText, toggleClass, setVar, isTouch } from '../dom.js';
import { radial } from '../components/widgets.js';
import { tipCard } from '../components/tooltip.js';
import { portrait } from '../portraits.js';
import { heroLines, spellLines } from '../format.js';

const SPELL_KEYS = ['Z', 'X', 'C'];

/** radial sweep fraction for a running cooldown, rounded to 1/200 (never 0 while it still runs) */
const sweep = (cd, max) => Math.max(0.005, Math.round((cd / (max || 1)) * 200) / 200);

/**
 * Bottom-left dock: hero portrait (level, xp ring, select) + hero ability, and spell buttons
 * with radial cooldown sweeps and hotkeys.
 */
export class HeroSpells {
  constructor(hud) {
    this.hud = hud;
    const g = hud.game;
    this.game = g;
    this.spells = g.spellbook.slots.map((slot, i) => {
      const d = slot.def;
      const rad = radial();
      const cdText = h('span.sp-cd');
      const btn = h(
        'button.spell-btn',
        {
          type: 'button',
          style: { '--c': d.color || '#c77dff' },
          tip: () =>
            tipCard({
              title: d.name,
              icon: d.icon,
              hotkey: SPELL_KEYS[i],
              color: d.color,
              sub: `Cooldown ${Math.round(g.spellbook.maxCooldown(slot))}s${d.radius ? ` · Radius ${d.radius}` : ''}`,
              lines: [d.desc, ...spellLines(d, g.mods.spellPower ?? 1).map((l) => h('div.tip-dim', null, '• ' + l))],
              foot:
                g.state === 'ready'
                  ? `Charges once the battle starts${slot.cooldown > 0 ? ` · then ready in ${Math.ceil(slot.cooldown)}s` : ''}`
                  : slot.cooldown > 0
                    ? `Ready in ${Math.ceil(slot.cooldown)}s`
                    : d.targeting === 'none'
                      ? `${isTouch() ? 'Tap' : 'Click'} to cast`
                      : `${isTouch() ? 'Tap' : 'Click'}, then pick a spot on the map`,
            }),
          'data-tip-side': 'right',
          onclick: () => hud.castSpell(i),
        },
        h('span.spell-icon', null, d.icon),
        rad,
        cdText,
        h('span.spell-key', null, SPELL_KEYS[i]),
      );
      return { slot, btn, rad, cdText, q: -1, text: null, ready: null, waiting: null };
    });

    this.heroEl = null;
    const hero = g.hero;
    if (hero) {
      const d = hero.def;
      this.lvl = h('span.hero-lvl', null, '1');
      this.xpRing = h('span.hero-xp');
      this.abRad = radial();
      this.abCd = h('span.sp-cd');
      this.abBtn = h(
        'button.ability-btn',
        {
          type: 'button',
          style: { '--c': d.color || '#ffd54f' },
          tip: () =>
            tipCard({
              title: d.ability?.name || 'Ability',
              icon: d.ability?.icon,
              hotkey: 'R',
              color: d.color,
              sub: `Cooldown ${d.ability?.cooldown ?? '?'}s`,
              lines: [d.ability?.desc || '', ...heroLines(hero).map((l) => h('div.tip-dim', null, '• ' + l))],
              foot: hero.abilityCooldown > 0 ? `Ready in ${Math.ceil(hero.abilityCooldown)}s` : 'Ready!',
            }),
          'data-tip-side': 'right',
          onclick: () => hud.heroAbility(),
        },
        h('span.spell-icon', null, d.ability?.icon || '✨'),
        this.abRad,
        this.abCd,
        h('span.spell-key', null, 'R'),
      );
      this.portrait = h(
        'button.hero-portrait',
        {
          type: 'button',
          style: { '--c': d.color || '#5ef2ff' },
          tip: () => tipCard({ title: `${d.name} ${d.title || ''}`, icon: d.icon, hotkey: 'H', sub: `Level ${hero.level}`, lines: [isTouch() ? 'Tap to select, then tap the map to move.' : 'Click to select, then click the map to move.'] }),
          'data-tip-side': 'right',
          onclick: () => hud.selectHero(),
        },
        this.xpRing,
        h('span.hero-face', null, portrait('hero', d.id, { size: 62, fallback: d.icon || '🦸' })),
        this.lvl,
        h('span.spell-key', null, 'H'),
      );
      this.heroEl = h('div.hero-block', null, this.portrait, this.abBtn);
      this._hero = { lvl: -1, xp: -1, q: -1, text: null, ready: null, stun: null };
    }
    this.el = h('div.dock-left.interactive', null, this.spells.length ? h('div.spell-col', null, this.spells.map((s) => s.btn)) : null, this.heroEl);
  }

  setMode(mode, spellSlot) {
    this.spells.forEach((s, i) => toggleClass(s.btn, 'active', mode === 'spell' && spellSlot === i));
    if (this.abBtn) toggleClass(this.abBtn, 'active', mode === 'heroAbility');
  }

  setSelected(sel) {
    if (this.portrait) toggleClass(this.portrait, 'selected', !!sel && sel.kind === 'hero');
  }

  update() {
    const g = this.game;
    const book = g.spellbook;
    // spell cooldowns only run once the battle starts (Game.update): until then the buttons wait
    const waiting = g.state === 'ready';
    for (const s of this.spells) {
      const cd = s.slot.cooldown;
      const ready = cd <= 0;
      if (ready !== s.ready) {
        toggleClass(s.btn, 'ready', ready);
        if (ready && s.ready === false) s.btn.animate?.([{ transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
        s.ready = ready;
      }
      if (waiting !== s.waiting) {
        s.waiting = waiting;
        toggleClass(s.btn, 'waiting', waiting);
      }
      // sweep and label are cached separately, so 'almost ready' (sweep ~0, label "1") never sticks once ready
      const q = ready ? 0 : sweep(cd, book.maxCooldown(s.slot));
      if (q !== s.q) {
        s.q = q;
        s.rad.set(q);
      }
      const text = ready || waiting ? '' : String(Math.ceil(cd));
      if (text !== s.text) {
        s.text = text;
        setText(s.cdText, text);
      }
    }
    const hero = g.hero;
    if (hero && this._hero) {
      const H = this._hero;
      if (hero.level !== H.lvl) {
        if (H.lvl > 0) this.portrait.animate?.([{ transform: 'scale(1.18)', filter: 'brightness(1.8)' }, { transform: 'scale(1)', filter: 'none' }], { duration: 500, easing: 'ease-out' });
        H.lvl = hero.level;
        setText(this.lvl, String(hero.level));
      }
      const xp = hero.level >= hero.maxLevel ? 1 : Math.round((hero.xp / Math.max(1, hero.xpToNext)) * 100) / 100;
      if (xp !== H.xp) {
        H.xp = xp;
        setVar(this.xpRing, '--p', xp.toFixed(2));
      }
      const cd = hero.abilityCooldown;
      const ready = cd <= 0;
      if (ready !== H.ready) {
        toggleClass(this.abBtn, 'ready', ready);
        if (ready && H.ready === false) this.abBtn.animate?.([{ transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 320 });
        H.ready = ready;
      }
      const q = ready ? 0 : sweep(cd, (hero.def.ability?.cooldown ?? 20) * (g.mods.spellCooldown ?? 1));
      if (q !== H.q) {
        H.q = q;
        this.abRad.set(q);
      }
      const text = ready ? '' : String(Math.ceil(cd));
      if (text !== H.text) {
        H.text = text;
        setText(this.abCd, text);
      }
      const stun = hero.stunned;
      if (stun !== H.stun) {
        H.stun = stun;
        toggleClass(this.portrait, 'stunned', stun);
      }
    }
  }
}
