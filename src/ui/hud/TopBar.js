import { h, mount, setText, toggleClass, setVar } from '../dom.js';
import { ENEMIES } from '../../data/enemies.js';
import { summarizeWave } from '../../sim/waves.js';
import { enemyIcon } from '../glossary.js';
import { enemyTip } from '../screens/levelInfo.js';
import { tipCard } from '../components/tooltip.js';
import { formatNumber } from '../format.js';

const SPEEDS = [1, 2, 3];

/**
 * Top HUD bar: gold, lives (+ core integrity bar), wave counter & progress, next-wave preview,
 * call-wave button (countdown ring + early bonus), speed and pause/menu controls.
 */
export class TopBar {
  constructor(hud) {
    this.hud = hud;
    const { game, app } = hud;
    this.game = game;
    this.app = app;
    // ---- resources
    this.goldN = h('span.res-n', null, '0');
    this.goldDelta = h('span.res-delta');
    this.gold = h(
      'div.res.res-gold',
      { tip: () => tipCard({ title: 'Gold', icon: '💰', lines: ['Earn gold by defeating enemies, clearing waves and calling waves early.', `Earned this battle: ${formatNumber(game.stats.goldEarned)}`] }) },
      h('span.res-icon.coin'),
      this.goldN,
      this.goldDelta,
    );
    this.livesN = h('span.res-n', null, '0');
    this.livesBar = h('div.core-bar', null, h('div.core-fill'));
    this.lives = h(
      'div.res.res-lives',
      { tip: () => tipCard({ title: 'Aether Core', icon: '💎', lines: [`Integrity: ${game.lives} / ${game.maxLives}`, 'Each enemy that reaches the Core drains lives. Bosses drain many.', '3 ★ at 90%+ lives, 2 ★ at 50%+.'] }) },
      h('span.res-icon.gem'),
      h('div.res-stack', null, this.livesN, this.livesBar),
    );
    const left = h('div.hud-group.res-group.interactive', null, this.gold, this.lives);

    // ---- wave
    this.waveN = h('span.wave-n', null, '0');
    this.waveT = h('span.wave-t', null, '');
    this.waveProg = h('div.wave-prog', null, h('div.wave-prog-fill'));
    this.preview = h('div.wave-preview');
    this.callLabel = h('span.call-label', null, 'Start');
    this.callSub = h('span.call-sub', null, '');
    this.callRing = h('span.call-ring');
    this.callBtn = h(
      'button.call-btn',
      {
        type: 'button',
        tip: () => this.callTip(),
        'data-tip-side': 'bottom',
        onclick: () => hud.callWave(),
      },
      this.callRing,
      h('span.call-icon', null, '⚔'),
      h('span.call-text', null, this.callLabel, this.callSub),
      h('kbd.call-kbd', null, 'N'),
    );
    const center = h(
      'div.hud-group.wave-group.interactive',
      null,
      h('div.wave-info', { tip: () => this.waveTip() }, h('div.wave-line', null, h('span.wave-k', null, 'Wave'), this.waveN, this.waveT), this.waveProg),
      this.preview,
      this.callBtn,
    );

    // ---- controls
    this.speedBtns = SPEEDS.map((s) =>
      h(
        'button.ctl-btn.speed-btn',
        { type: 'button', tip: `Game speed ×${s} (F to cycle)`, 'data-tip-side': 'bottom', onclick: () => (hud.ui.sfx('click'), app.setSpeed(s)) },
        `${s}×`,
      ),
    );
    this.pauseBtn = h('button.ctl-btn.pause-btn', { type: 'button', tip: 'Pause (Space)', 'data-tip-side': 'bottom', onclick: () => (hud.ui.sfx('click'), app.togglePause()) }, h('span.pause-glyph'));
    this.menuBtn = h('button.ctl-btn.menu-btn', { type: 'button', tip: 'Menu (Esc)', 'data-tip-side': 'bottom', onclick: () => hud.openPauseMenu() }, '☰');
    const right = h('div.hud-group.ctl-group.interactive', null, h('div.speed-seg', null, this.speedBtns), this.pauseBtn, this.menuBtn);

    this.el = h('div.topbar', null, left, center, right);
    this._last = { gold: -1, lives: -1, wave: -1, state: '', cd: -1, bonus: -1, next: -2, callNum: -1, blocked: null };
    this.renderPreview();
    this.setSpeed(app.speed);
    this.setPaused(app.paused);
  }

  setSpeed(s) {
    this.speedBtns.forEach((b, i) => toggleClass(b, 'on', SPEEDS[i] === s));
  }

  setPaused(p) {
    toggleClass(this.pauseBtn, 'on', p);
  }

  waveTip() {
    const g = this.game;
    const w = g.waves;
    const lines = [];
    if (w.endless) lines.push('Endless mode — survive as long as you can.');
    else lines.push(`${Math.max(0, w.total - w.number)} waves remaining`);
    lines.push(`Enemies on the field: ${g.enemies.length}`);
    return tipCard({ title: `Wave ${w.number}${w.endless ? '' : ' of ' + w.total}`, icon: '🌊', lines });
  }

  callTip() {
    const g = this.game;
    const w = g.waves;
    if (g.state === 'ready') return tipCard({ title: 'Start the battle', icon: '⚔️', hotkey: 'N', lines: ['Build your first towers, then send the first wave.'] });
    if (!w.hasNext) return tipCard({ title: 'Final wave', icon: '🏁', lines: ['No more waves — clear the field!'] });
    const b = w.earlyBonus();
    return tipCard({
      title: 'Call next wave early',
      icon: '⏩',
      hotkey: 'N',
      lines: [
        w.countdown != null ? `Next wave in ${Math.ceil(w.countdown)}s.` : 'The current wave is still arriving.',
        this.hud.callBlocked() ? 'Two waves are already marching in — wait for one to finish arriving.' : b > 0 ? `Call now for +${b} bonus gold.` : 'Calling early stacks waves on top of each other.',
      ],
    });
  }

  /** next-wave composition chips */
  renderPreview() {
    const g = this.game;
    const next = g.waves.next;
    const p = this.app.profile;
    if (!next) {
      mount(this.preview, h('span.preview-done', null, g.waves.endless ? '∞' : 'Final wave'));
      return;
    }
    let list = [];
    try {
      list = summarizeWave(next);
    } catch {
      list = [];
    }
    const flags = { fly: false, boss: false, stealth: false };
    const chips = list.slice(0, 5).map(({ enemy, count }) => {
      const d = ENEMIES[enemy];
      if (!d) return null;
      if (d.flying) flags.fly = true;
      if (d.boss) flags.boss = true;
      if (d.stealth) flags.stealth = true;
      const seen = p.hasSeen('enemies', enemy);
      return h(
        'span.pv-chip' + (d.boss ? '.boss' : '') + (seen ? '' : '.unseen'),
        { style: { '--c': d.color || '#999' }, tip: () => enemyTip(d, p), 'data-tip-side': 'bottom' },
        h('span.pv-icon', null, seen ? enemyIcon(enemy) : '?'),
        h('span.pv-n', null, String(count)),
      );
    });
    for (const { enemy } of list.slice(5)) {
      const d = ENEMIES[enemy];
      if (d?.flying) flags.fly = true;
      if (d?.boss) flags.boss = true;
      if (d?.stealth) flags.stealth = true;
    }
    mount(
      this.preview,
      h('span.pv-label', null, 'Next'),
      chips,
      list.length > 5 ? h('span.pv-more', null, `+${list.length - 5}`) : null,
      flags.fly ? h('span.pv-flag.fly', { tip: 'Flying enemies — you need anti-air towers', 'data-tip-side': 'bottom' }, '🪽') : null,
      flags.stealth ? h('span.pv-flag.stealth', { tip: 'Stealthed enemies — build a Beacon to reveal them', 'data-tip-side': 'bottom' }, '👁') : null,
      flags.boss ? h('span.pv-flag.boss', { tip: 'Boss incoming!', 'data-tip-side': 'bottom' }, '👑') : null,
      next.name ? h('span.pv-name', null, next.name) : null,
    );
  }

  bumpGold(delta, kind) {
    if (!delta) return;
    const el = h('span.gold-float' + (delta < 0 ? '.neg' : ''), null, `${delta > 0 ? '+' : ''}${delta}`);
    if (kind) el.classList.add(kind);
    this.gold.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }

  flashLives() {
    this.lives.animate?.(
      [
        { transform: 'scale(1)', filter: 'brightness(1)' },
        { transform: 'scale(1.12)', filter: 'brightness(1.8) saturate(1.6)', offset: 0.25 },
        { transform: 'scale(1)', filter: 'brightness(1)' },
      ],
      { duration: 420, easing: 'ease-out' },
    );
  }

  update() {
    const g = this.game;
    const L = this._last;
    if (g.gold !== L.gold) {
      const now = performance.now();
      if (L.gold >= 0 && g.gold > L.gold && now - (this._bumpT || 0) > 140) {
        this._bumpT = now;
        this.goldN.animate?.([{ transform: 'scale(1.16)', color: '#fff3c4' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
      }
      L.gold = g.gold;
      setText(this.goldN, formatNumber(g.gold));
    }
    if (g.lives !== L.lives) {
      L.lives = g.lives;
      setText(this.livesN, `${g.lives}`);
      const f = Math.max(0, Math.min(1, g.lives / g.maxLives));
      setVar(this.livesBar, '--p', f.toFixed(3));
      toggleClass(this.lives, 'low', f <= 0.3);
      toggleClass(this.lives, 'mid', f > 0.3 && f < 0.9);
    }
    const w = g.waves;
    const num = w.number;
    if (num !== L.wave) {
      L.wave = num;
      setText(this.waveN, String(num));
      setText(this.waveT, w.endless ? '' : `/ ${w.total}`);
      if (!w.endless) setVar(this.waveProg, '--p', (num / Math.max(1, w.total)).toFixed(3));
      else setVar(this.waveProg, '--p', '1');
      this.renderPreview();
    }
    // call button state
    const state = g.state;
    const cd = w.countdown;
    const cdi = cd == null ? -1 : Math.ceil(cd);
    const bonus = state === 'playing' && cd != null ? w.earlyBonus() : 0;
    const hasNext = w.hasNext;
    const blocked = this.hud.callBlocked();
    // the wave number is part of the key: an early call while a wave is spawning changes nothing else
    if (state !== L.state || cdi !== L.cd || bonus !== L.bonus || hasNext !== L.next || num !== L.callNum || blocked !== L.blocked) {
      L.state = state;
      L.cd = cdi;
      L.bonus = bonus;
      L.next = hasNext;
      L.callNum = num;
      L.blocked = blocked;
      const b = this.callBtn;
      toggleClass(b, 'ready', state === 'ready');
      toggleClass(b, 'counting', state === 'playing' && cd != null);
      toggleClass(b, 'disabled', blocked || (state !== 'ready' && (!hasNext || state !== 'playing')));
      if (state === 'ready') {
        setText(this.callLabel, num === 0 ? 'Start Battle' : 'Next Wave');
        setText(this.callSub, w.endless ? 'Endless swarm' : `${w.total} waves`);
      } else if (!hasNext) {
        setText(this.callLabel, w.endless ? 'Endless' : 'Final Wave');
        setText(this.callSub, state === 'playing' ? 'Hold the line!' : '');
      } else if (cd != null) {
        setText(this.callLabel, `Next in ${cdi}s`);
        setText(this.callSub, bonus > 0 ? `Call now +${bonus}💰` : 'Call now');
      } else if (blocked) {
        setText(this.callLabel, 'Call Wave');
        setText(this.callSub, 'Waves arriving…');
      } else {
        setText(this.callLabel, 'Call Wave');
        setText(this.callSub, `Wave ${num + 1} early`);
      }
    }
    if (cd != null && state === 'playing') setVar(this.callRing, '--p', (1 - cd / Math.max(0.001, w.waveDelay)).toFixed(3));
    else setVar(this.callRing, '--p', '0');
  }
}
