import { h, clear, setText, toggleClass } from './dom.js';
import { TOWERS, TOWER_ORDER } from '../data/towers.js';
import { LEVELS } from '../data/levels/index.js';
import { TARGET_MODES, TARGET_MODE_NAMES } from '../sim/constants.js';
import { formatNumber } from '../core/util.js';
import './styles.css';

/**
 * Minimal UI shell (placeholder — the UI pass replaces this with full menus/HUD).
 * Public API used by App: new UI(app), ui.update(dt)
 */
export class UI {
  constructor(app) {
    this.app = app;
    this.root = app.uiRoot;
    this.screen = null;
    this.hud = null;
    app.bus.on('levelStarted', ({ game }) => this.showHud(game));
    app.bus.on('gameResult', (r) => this.showResult(r));
    app.bus.on('toast', ({ text }) => this.toast(text));
    window.addEventListener('keydown', (e) => this.onKey(e));
    this.showMenu();
    app.startBackdrop();
  }

  toast(text) {
    const el = h('div.toast', null, text);
    this.root.appendChild(el);
    setTimeout(() => el.remove(), 1800);
  }

  showMenu() {
    clear(this.root);
    this.hud = null;
    this.screen = 'menu';
    const levels = LEVELS.map((l) =>
      h('button.btn', { onclick: () => this.app.startLevel(l.id) }, `${l.name}${l.endless ? ' (Endless)' : ''}`),
    );
    this.root.appendChild(h('div.menu', null, h('h1.title', null, 'Aether Bastion'), h('div.menu-list', null, levels)));
  }

  showHud(game) {
    clear(this.root);
    this.screen = 'hud';
    const app = this.app;
    const top = h('div.hud-top', null);
    const gold = h('span.stat.gold');
    const lives = h('span.stat.lives');
    const wave = h('span.stat.wave');
    const waveBtn = h('button.btn.wave-btn', { onclick: () => game.callNextWave() }, 'Start');
    const speedBtn = h('button.btn', { onclick: () => app.setSpeed(app.speed === 1 ? 2 : app.speed === 2 ? 3 : 1) }, '1x');
    const pauseBtn = h('button.btn', { onclick: () => app.togglePause() }, '❚❚');
    const menuBtn = h('button.btn', { onclick: () => { app.exitLevel(); this.showMenu(); } }, 'Menu');
    top.append(gold, lives, wave, waveBtn, speedBtn, pauseBtn, menuBtn);

    const bar = h('div.build-bar');
    const towerBtns = {};
    for (const id of TOWER_ORDER) {
      if (!game.availableTowers.includes(id)) continue;
      const def = TOWERS[id];
      const b = h('button.tower-btn', { title: `${def.name}: ${def.role}`, onclick: () => this.view.interaction.setMode('build', id) }, h('div.icon', null, def.icon), h('div.cost', null, game.towerCost(id)));
      towerBtns[id] = b;
      bar.appendChild(b);
    }
    const spells = h('div.spell-bar');
    game.spellbook.slots.forEach((s, i) => {
      spells.appendChild(h('button.spell-btn', { title: s.def.name, onclick: () => this.view.interaction.setMode('spell', i) }, s.def.icon));
    });
    if (game.hero) spells.appendChild(h('button.spell-btn.hero', { title: game.hero.def.ability.name, onclick: () => this.view.interaction.setMode('heroAbility') }, game.hero.def.ability.icon));

    const panel = h('div.tower-panel.hidden');
    this.root.append(top, bar, spells, panel);
    this.hud = { game, gold, lives, wave, waveBtn, speedBtn, pauseBtn, towerBtns, panel, spells };
    app.bus.on('selectionChanged', ({ selected }) => this.renderPanel(selected));
    app.bus.on('speedChanged', ({ speed }) => setText(speedBtn, speed + 'x'));
  }

  get view() {
    return this.app.view;
  }

  renderPanel(sel) {
    const hud = this.hud;
    if (!hud) return;
    const p = hud.panel;
    clear(p);
    toggleClass(p, 'hidden', !sel);
    if (!sel) return;
    const g = hud.game;
    if (sel.kind === 'hero') {
      p.append(h('h3', null, `${sel.def.name} — Lv ${sel.level}`), h('p', null, sel.def.desc));
      return;
    }
    const t = sel;
    p.append(h('h3', null, `${t.displayName} (Lv ${t.level})`), h('p', null, t.def.role));
    const s = t.stats;
    p.append(h('p.small', null, `Dmg ${Math.round(s.damage ?? s.dps ?? 0)}  Range ${(s.range || 0).toFixed(1)}  Kills ${t.kills}`));
    if (t.needsBranch) {
      for (const k of ['a', 'b']) {
        const b = t.def.branches[k];
        p.append(h('button.btn', { onclick: () => { g.upgrade(t, k); this.renderPanel(t); } }, `${b.name} (${t.upgradeCost(k)})`), h('p.small', null, b.desc));
      }
    } else if (t.canUpgrade()) {
      p.append(h('button.btn', { onclick: () => { g.upgrade(t); this.renderPanel(t); } }, `Upgrade (${t.upgradeCost()})`));
    }
    const tsel = h('select', { onchange: (e) => g.setTargeting(t, e.target.value) }, TARGET_MODES.map((m) => h('option', { value: m, selected: t.targeting === m }, TARGET_MODE_NAMES[m])));
    p.append(tsel, h('button.btn.sell', { onclick: () => { g.sell(t); } }, `Sell (${t.sellValue()})`));
  }

  showResult({ result }) {
    const el = h(
      'div.result',
      null,
      h('h2', null, result.won ? `Victory! ${'★'.repeat(result.stars)}` : 'Defeat'),
      h('button.btn', { onclick: () => { el.remove(); this.app.restartLevel(); } }, 'Retry'),
      h('button.btn', { onclick: () => { el.remove(); this.app.exitLevel(); this.showMenu(); } }, 'Menu'),
    );
    this.root.appendChild(el);
  }

  onKey(e) {
    if (!this.hud || !this.view) return;
    const g = this.hud.game;
    if (e.code === 'Escape') this.view.interaction.cancel();
    else if (e.code === 'Space') {
      e.preventDefault();
      this.app.togglePause();
    } else if (e.key === 'n' || e.key === 'N') g.callNextWave();
    else {
      const id = TOWER_ORDER.find((t) => TOWERS[t].hotkey === e.key && g.availableTowers.includes(t));
      if (id) this.view.interaction.setMode('build', id);
    }
  }

  update() {
    const hud = this.hud;
    if (!hud || !this.app.game) return;
    const g = hud.game;
    setText(hud.gold, `💰 ${formatNumber(g.gold)}`);
    setText(hud.lives, `❤ ${g.lives}`);
    setText(hud.wave, `Wave ${g.waves.number}/${g.waves.total === Infinity ? '∞' : g.waves.total}`);
    const cd = g.waves.countdown;
    setText(hud.waveBtn, g.state === 'ready' ? 'Start' : cd != null ? `Next (${Math.ceil(cd)}s)` : 'Next');
    for (const [id, b] of Object.entries(hud.towerBtns)) toggleClass(b, 'disabled', g.gold < g.towerCost(id));
  }
}
