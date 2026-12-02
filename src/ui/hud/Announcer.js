import { h, mount, numText, isTouch } from '../dom.js';
import { TOWERS } from '../../data/towers.js';
import { enemyIcon } from '../glossary.js';
import { pill } from '../components/widgets.js';
import { portrait } from '../portraits.js';

/**
 * Center-screen announcements (wave banners), first-seen enemy intro cards, tutorial tips and the
 * build/spell mode hint. Everything here is pause-free and non-blocking.
 */
export class Announcer {
  constructor(hud) {
    this.hud = hud;
    this.banner = h('div.wave-banner');
    this.queue = [];
    this.showing = null;
    this.intro = h('div.intro-stack');
    this.introQueue = [];
    this.introShown = null;
    this.tips = h('div.tip-slot');
    this.hint = h('div.mode-hint.hidden');
    this.paused = h('div.paused-ind.hidden', null, h('div.paused-t', null, 'Paused'), h('div.paused-s', null, 'Press ', h('kbd', null, 'Space'), ' to resume'));
    this.el = h('div.announcer', null, this.banner, this.intro, this.tips, this.hint, this.paused);
  }

  // ---------------------------------------------------------------- wave banners
  /** kind: 'wave' | 'boss' | 'clear' | 'final' | 'info' */
  announce(kind, title, sub = '', ms = 2600) {
    this.queue.push({ kind, title, sub, ms });
    if (this.queue.length > 3) this.queue.splice(0, this.queue.length - 3);
    if (!this.showing) this.next();
  }

  next() {
    const b = this.queue.shift();
    if (!b) {
      this.showing = null;
      return;
    }
    this.showing = b;
    const el = h(
      'div.wb.' + b.kind,
      null,
      b.kind === 'boss' ? h('div.wb-warn', null, '⚠ Warning ⚠') : null,
      h('div.wb-title', null, numText(b.title)),
      b.sub ? h('div.wb-sub', null, b.sub) : null,
      h('div.wb-line'),
    );
    mount(this.banner, el);
    const ms = this.queue.length ? Math.min(b.ms, 1600) : b.ms;
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => {
        if (el.isConnected) el.remove();
        this.next();
      }, 380);
    }, ms);
  }

  // ---------------------------------------------------------------- enemy intro cards
  introduce(def) {
    if (this.introQueue.some((d) => d.id === def.id) || this.introShown?.id === def.id) return;
    this.introQueue.push(def);
    if (!this.introShown) this.nextIntro();
  }

  nextIntro() {
    const d = this.introQueue.shift();
    if (!d) {
      this.introShown = null;
      return;
    }
    this.introShown = d;
    const traits = [];
    if (d.boss) traits.push(pill('Boss', 'red'));
    if (d.flying) traits.push(pill('Flying', 'cyan'));
    if (d.stealth) traits.push(pill('Stealth', 'violet'));
    if (d.shield) traits.push(pill('Shielded', 'cyan'));
    if ((d.armor || 0) >= 0.3) traits.push(pill('Armored', 'gold'));
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      card.classList.add('out');
      setTimeout(() => {
        card.remove();
        this.nextIntro();
      }, 350);
    };
    const card = h(
      'div.intro-card.interactive',
      { style: { '--c': d.color || '#ff9a3c' }, onclick: close },
      h('div.ic-kicker', null, d.boss ? 'Boss encountered' : 'New enemy'),
      h(
        'div.ic-body',
        null,
        h('div.ic-portrait', null, portrait('enemy', d.id, { size: 78, fallback: enemyIcon(d.id) })),
        h('div.ic-text', null, h('div.ic-name', null, d.name), traits.length ? h('div.ic-tags', null, traits) : null, h('div.ic-desc', null, d.desc || '')),
      ),
      d.counter ? h('div.ic-counter', null, '💡 ', d.counter) : null,
      h('div.ic-timer'),
    );
    mount(this.intro, card);
    const ms = this.introQueue.length ? 4200 : 7000;
    card.style.setProperty('--ms', ms + 'ms');
    setTimeout(close, ms);
  }

  // ---------------------------------------------------------------- tutorial tips
  showTips(level, profile) {
    const tips = (level.tips || []).map((text, i) => ({ text, key: `${level.id}:${i}` })).filter((t) => !profile.hasSeen('tips', t.key));
    if (!tips.length) return;
    let i = 0;
    const render = () => {
      const t = tips[i];
      if (!t) {
        mount(this.tips);
        return;
      }
      const last = i === tips.length - 1;
      mount(
        this.tips,
        h(
          'div.tip-card-h.interactive',
          null,
          h('div.tch-icon', null, '💡'),
          h('div.tch-text', null, h('div.tch-k', null, `Tip ${i + 1} of ${tips.length}`), h('div.tch-t', null, t.text)),
          h(
            'div.tch-btns',
            null,
            h(
              'button.btn.small' + (last ? '.primary' : ''),
              {
                type: 'button',
                onclick: () => {
                  profile.markSeen('tips', t.key);
                  this.hud.ui.sfx('click');
                  i++;
                  render();
                },
              },
              last ? 'Got it' : 'Next ›',
            ),
            !last
              ? h(
                  'button.btn.small.ghost',
                  {
                    type: 'button',
                    onclick: () => {
                      for (const x of tips) profile.markSeen('tips', x.key);
                      mount(this.tips);
                    },
                  },
                  'Skip',
                )
              : null,
          ),
        ),
      );
    };
    render();
  }

  /** put the tip card away (without marking it seen) */
  hideTips() {
    const card = this.tips.firstElementChild;
    if (!card || card.classList.contains('out')) return;
    card.classList.add('out');
    setTimeout(() => card.isConnected && card.remove(), 350);
  }

  // ---------------------------------------------------------------- mode hint
  setMode(mode, arg, game) {
    if (mode === 'build' && arg) {
      const d = TOWERS[arg];
      mount(this.hint, h('span.mh-icon', null, d?.icon || '🏗️'), h('span', null, isTouch() ? `Tap a tile to place ${d?.name || 'tower'}` : `Place ${d?.name || 'tower'}`), h('span.mh-keys', null, h('kbd', null, 'Shift'), '+click builds more · ', h('kbd', null, 'Esc'), ' cancel'));
    } else if (mode === 'spell') {
      const s = game.spellbook.slots[arg];
      mount(this.hint, h('span.mh-icon', null, s?.def.icon || '✨'), h('span', null, `Cast ${s?.def.name || 'spell'}`), isTouch() ? h('span', null, '· tap a target') : h('span.mh-keys', null, 'click a target · ', h('kbd', null, 'Esc'), ' cancel'));
    } else if (mode === 'heroAbility') {
      const a = game.hero?.def.ability;
      mount(this.hint, h('span.mh-icon', null, a?.icon || '✨'), h('span', null, a?.name || 'Ability'), isTouch() ? h('span', null, '· tap a target') : h('span.mh-keys', null, 'click a target · ', h('kbd', null, 'Esc'), ' cancel'));
    }
    this.hint.classList.toggle('hidden', !(mode === 'build' || mode === 'spell' || mode === 'heroAbility'));
  }

  setPaused(p) {
    this.paused.classList.toggle('hidden', !p);
  }
}

