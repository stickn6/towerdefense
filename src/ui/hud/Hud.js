import { h } from '../dom.js';
import { ENEMIES } from '../../data/enemies.js';
import { summarizeWave } from '../../sim/waves.js';
import { WORLDS } from '../../data/worlds.js';
import { TopBar } from './TopBar.js';
import { BuildBar } from './BuildBar.js';
import { TowerPanel } from './TowerPanel.js';
import { HeroSpells } from './HeroSpells.js';
import { BossBar } from './BossBar.js';
import { Announcer } from './Announcer.js';
import { showResult } from './Result.js';
import { openModal, confirmModal } from '../components/modal.js';
import { settingsPanel } from '../screens/settings.js';
import { formatNumber, formatTime, levelLabel } from '../format.js';
import { DIFFICULTY_INFO } from '../glossary.js';
import { prewarm } from '../portraits.js';
import { levelEnemies } from '../screens/levelInfo.js';
import { TOWERS } from '../../data/towers.js';

const SPEEDS = [1, 2, 3];
/** early calls are refused while this many waves are still spawning (stops wave stacking by tap / key spam) */
const MAX_SPAWNING_WAVES = 2;
/** physical key fallback for layouts where digits need Shift (AZERTY ...) */
const CODE_KEYS = { Digit1: '1', Digit2: '2', Digit3: '3', Digit4: '4', Digit5: '5', Digit6: '6', Digit7: '7', Digit8: '8', Digit9: '9', Digit0: '0', Minus: '-', Equal: '=', KeyB: 'b' };
const GOLD_POPUP_REASONS = new Set(['wave', 'early', 'income', 'interest', 'sell', 'mine', 'bonus', 'spell', 'event', 'refund']);

/**
 * In-level HUD orchestrator: builds the HUD widgets, wires game/app events, routes hotkeys,
 * shows the pause menu and the result screen. Per-frame work is delegated to the widgets and
 * limited to cheap text/class/style-variable updates.
 */
export class Hud {
  constructor(ui, game, opts = {}) {
    this.ui = ui;
    this.app = ui.app;
    this.game = game;
    this.opts = opts;
    this.offs = [];
    this.result = null;
    this.pauseMenu = null;
    this.leaks = { total: 0, flying: 0, stealth: 0, boss: 0, armored: 0, fast: 0 };
    this.prevEndlessBest = this.app.profile.data.endless?.[game.level.id] || 0;
    this._autoWave = -1;
    this._warned = {};
    this._bossBannerAt = -Infinity;

    this.top = new TopBar(this);
    this.build = new BuildBar(this);
    this.panel = new TowerPanel(this);
    this.dock = new HeroSpells(this);
    this.boss = new BossBar(this);
    this.ann = new Announcer(this);
    this.vignette = h('div.dmg-vignette');
    const world = WORLDS[game.level.world] || WORLDS[0];
    this.levelTag = h(
      'div.level-tag',
      null,
      h('span.lt-icon', null, game.level.endless ? '♾️' : world.icon),
      h('span.lt-name', null, game.level.name),
      opts.mode === 'daily' ? h('span.lt-mode', null, 'Daily') : opts.heroic ? h('span.lt-mode.heroic', null, 'Heroic') : null,
    );
    this.el = h(
      'div.hud' + (game.hero ? '.has-hero' : '') + (game.spellbook.slots.length ? '.has-spells' : ''),
      null,
      this.vignette,
      this.top.el,
      this.levelTag,
      this.boss.el,
      this.ann.el,
      this.panel.el,
      this.dock.el,
      this.build.el,
    );
    ui.layers.hud.appendChild(this.el);
    this._wire();
    this.setCore();
    if (this.app.settings.tutorial !== false) setTimeout(() => !this.destroyed && this.ann.showTips(game.level, this.app.profile), 600);
    this._prewarmTimer = setTimeout(() => !this.destroyed && this.prewarmPortraits(), 900);
    // intro banner
    const label = game.level.endless ? 'Endless' : opts.mode === 'daily' ? 'Daily Challenge' : opts.mode === 'random' ? 'Random Map' : `Level ${levelLabel(game.level)}`;
    setTimeout(() => !this.destroyed && this.adviseNextWave(), 4000);
    this.ann.announce('info', game.level.name, `${label} · Build your defenses, then press Start`, 3000);
  }

  get view() {
    return this.app.view;
  }

  _wire() {
    const g = this.game;
    const bus = this.app.bus;
    const p = this.app.profile;
    const on = (src, ev, fn) => this.offs.push(src.on(ev, fn));

    on(g, 'enemySpawn', ({ enemy }) => {
      const id = enemy.type;
      if (!p.hasSeen('enemies', id)) {
        p.markSeen('enemies', id);
        if (ENEMIES[id] && !ENEMIES[id].summonOnly) this.ann.introduce(ENEMIES[id]);
        this.top.renderPreview();
      }
    });
    on(g, 'bossSpawn', ({ enemy }) => {
      this.boss.add(enemy);
      // the HUD owns boss arrival banners (enemyFx keeps phase / enrage lines): the boss wave's own banner covers
      // bosses that arrive with it; one that arrives later (or outside a boss wave) gets its own banner
      if (g.time - this._bossBannerAt > 6) {
        this._bossBannerAt = g.time;
        const d = enemy.def;
        const intro = d.abilities?.find((a) => a.id === 'phases')?.intro;
        this.ann.announce('boss', d.name, intro || 'A colossal foe approaches!', 3000);
      }
    });
    on(g, 'bossPhase', () => this.boss.flashPhase());
    on(g, 'waveStart', ({ index, wave, early, bonus }) => {
      const w = g.waves;
      const n = index + 1;
      const last = !w.endless && n === w.total;
      if (wave?.boss) {
        this._bossBannerAt = g.time;
        this.ann.announce('boss', wave.name || `Wave ${n}`, wave.message || 'A colossal foe approaches!', 3200);
      } else if (last) this.ann.announce('final', 'Final Wave', wave?.message || wave?.name || 'Hold the line!', 2800);
      else this.ann.announce('wave', `Wave ${n}`, wave?.message || wave?.name || (w.endless ? 'The swarm grows stronger' : `${w.total - n} more to go`), 2200);
      if (early && bonus > 0) this.ui.toast(`Early call bonus +${bonus} gold`, 'gold', 1600);
      // tutorial tips belong to the opening: put away unread ones once the second wave is under way
      // (they are not marked as seen, so they come back on the next attempt)
      if (index >= 1) this.ann.hideTips();
      this.top.renderPreview();
      this.adviseNextWave();
    });
    on(g, 'waveCleared', ({ index, bonus }) => {
      if (g.state !== 'playing') return;
      if (bonus > 0) this.ann.announce('clear', `Wave ${index + 1} cleared`, `+${bonus} gold`, 1800);
    });
    on(g, 'livesChanged', ({ delta }) => {
      this.setCore();
      if (delta < 0 && g.lives > 0 && g.lives / g.maxLives <= 0.3 && !this._warned.low) {
        this._warned.low = true;
        this.ui.toast('The Core is failing — lives critical!', 'error', 2600);
      }
      if (delta < 0) {
        this.top.flashLives();
        // red edge flash: the post-process grade pulses on leaks (medium/high); 'low' has no post chain
        const st = this.app.settings;
        if (!this.app.renderer.composer && st.screenFlash !== false)
          this.vignette.animate?.([{ opacity: 0 }, { opacity: Math.min(1, 0.45 + -delta * 0.08), offset: 0.15 }, { opacity: 0 }], { duration: 650, easing: 'ease-out' });
      }
    });
    on(g, 'enemyLeaked', ({ enemy }) => {
      const L = this.leaks;
      L.total++;
      if (enemy.flying) L.flying++;
      if (enemy.def.stealth) L.stealth++;
      if (enemy.boss) L.boss++;
      if ((enemy.def.armor || 0) >= 0.3) L.armored++;
      if ((enemy.def.speed || 0) >= 1.6) L.fast++;
    });
    on(g, 'goldChanged', ({ delta, reason }) => {
      if (reason === 'stolen' && delta < 0) {
        this.top.bumpGold(delta);
        this.ui.toast(`${-delta} gold stolen!`, 'error', 1400);
      } else if (delta > 0 && GOLD_POPUP_REASONS.has(reason)) this.top.bumpGold(delta, reason);
    });
    on(g, 'actionFailed', ({ reason }) => this.ui.toast(reason || 'Cannot do that', 'error'));
    on(g, 'towerUpgraded', ({ tower }) => {
      if (this.panel.sel === tower) this.panel.refresh();
    });
    on(g, 'towerTargeting', ({ tower }) => {
      if (this.panel.sel === tower) this.panel.refresh();
    });
    on(g, 'towerBuilt', () => this.ui.tooltip.target && this.ui.tooltip.hide());

    on(bus, 'selectionChanged', ({ selected }) => {
      this.panel.show(selected);
      this.dock.setSelected(selected);
    });
    on(bus, 'modeChanged', ({ mode, buildType, spellSlot }) => {
      this.build.setMode(mode, buildType);
      this.dock.setMode(mode, spellSlot);
      this.ann.setMode(mode, mode === 'build' ? buildType : spellSlot, g);
    });
    on(bus, 'speedChanged', ({ speed }) => this.top.setSpeed(speed));
    on(bus, 'pauseChanged', ({ paused }) => {
      this.top.setPaused(paused);
      this.ann.setPaused(paused && !this.pauseMenu && !this.result);
      this.el.classList.toggle('paused', paused);
    });
    on(bus, 'gameResult', (r) => {
      this.view?.interaction?.cancel();
      this.view?.interaction?.select(null);
      this.el.classList.add('ended');
      this._resultTimer = setTimeout(() => {
        if (this.destroyed) return;
        this.closePauseMenu(false);
        this.ui.closeModals();
        this.result = showResult(this, r);
      }, r.result?.won ? 1300 : 1600);
    });
  }

  /** one-time warnings when the next wave needs a counter the player has not built */
  adviseNextWave() {
    const g = this.game;
    const next = g.waves.next;
    if (!next || g.state === 'won' || g.state === 'lost') return;
    let ids;
    try {
      ids = summarizeWave(next).map((x) => x.enemy);
    } catch {
      return;
    }
    const W = this._warned;
    if (!W.fly && ids.some((id) => ENEMIES[id]?.flying) && !g.towers.some((t) => t.def.targets?.air)) {
      W.fly = true;
      this.ui.toast('Flyers in the next wave — build anti-air towers!', 'warn', 3200);
    }
    if (!W.stealth && ids.some((id) => ENEMIES[id]?.stealth) && g.availableTowers.includes('beacon') && !g.towers.some((t) => t.def.behavior === 'support')) {
      W.stealth = true;
      this.ui.toast('Stealthed enemies approach — a Beacon reveals them!', 'warn', 3200);
    }
  }

  /** render HUD portraits (unseen enemies, hero, towers) while the player is still setting up */
  prewarmPortraits() {
    const g = this.game;
    const p = this.app.profile;
    const list = [];
    for (const id of levelEnemies(g.level)) if (!p.hasSeen('enemies', id)) list.push({ kind: 'enemy', id });
    if (g.hero) list.push({ kind: 'hero', id: g.hero.def.id });
    for (const id of g.availableTowers) {
      if (!TOWERS[id]) continue;
      for (let tier = 1; tier <= 3; tier++) list.push({ kind: 'tower', id, tier });
      list.push({ kind: 'tower', id, tier: 3, branch: 'a' }, { kind: 'tower', id, tier: 3, branch: 'b' });
    }
    prewarm(list);
  }

  setCore() {
    const g = this.game;
    try {
      this.view?.map?.setCoreHealth?.(Math.max(0, g.lives / g.maxLives));
    } catch {
      /* optional environment API */
    }
  }

  // ---------------------------------------------------------------- actions
  /** number of distinct waves whose enemies are still spawning */
  wavesSpawning() {
    const sp = this.game.waves.spawners;
    if (sp.length <= 1) return sp.length;
    const seen = new Set();
    for (const s of sp) seen.add(s.wave);
    return seen.size;
  }

  /** true while early calls are on hold because too many waves are still arriving */
  callBlocked() {
    const g = this.game;
    return g.state === 'playing' && g.waves.hasNext && g.waves.countdown == null && this.wavesSpawning() >= MAX_SPAWNING_WAVES;
  }

  callWave() {
    const g = this.game;
    if (g.state === 'ready' || (g.state === 'playing' && g.waves.hasNext)) {
      if (this.callBlocked()) {
        this.ui.toast('Two waves are already marching in — wait for them to arrive', 'error', 1400);
        return;
      }
      this.ui.sfx('click');
      g.callNextWave();
      if (this.app.paused && !this.pauseMenu) this.app.setPaused(false);
    }
  }

  castSpell(i) {
    const g = this.game;
    const slot = g.spellbook.slots[i];
    const ia = this.view?.interaction;
    if (!slot || !ia || g.state === 'won' || g.state === 'lost') return;
    if (g.state === 'ready') {
      // cooldowns wait for the battle: let the sim refuse it (actionFailed -> toast + error sound)
      g.castSpell(i, 0, 0);
      return;
    }
    if (slot.cooldown > 0) {
      this.ui.toast(`${slot.def.name} recharging — ${Math.ceil(slot.cooldown)}s`, 'error', 1200);
      return;
    }
    this.ui.sfx('click');
    if (slot.def.targeting === 'none') {
      const x = g.hero ? g.hero.x : g.grid.w / 2;
      const z = g.hero ? g.hero.z : g.grid.h / 2;
      g.castSpell(i, x, z);
      return;
    }
    if (ia.mode === 'spell' && ia.spellSlot === i) ia.setMode('none');
    else ia.setMode('spell', i);
  }

  heroAbility() {
    const g = this.game;
    const hero = g.hero;
    const ia = this.view?.interaction;
    if (!hero || !ia) return;
    if (!hero.abilityReady) {
      this.ui.toast(hero.stunned ? `${hero.def.name} is stunned` : `${hero.def.ability?.name || 'Ability'} recharging — ${Math.ceil(hero.abilityCooldown)}s`, 'error', 1200);
      return;
    }
    this.ui.sfx('click');
    const tg = hero.def.ability?.targeting;
    if (tg === 'self' || tg === 'none') {
      g.heroAbility(hero.x, hero.z);
      return;
    }
    if (ia.mode === 'heroAbility') ia.setMode('none');
    else ia.setMode('heroAbility');
  }

  selectHero() {
    const hero = this.game.hero;
    const v = this.view;
    if (!hero || !v) return;
    this.ui.sfx('click');
    if (v.interaction.selected === hero) v.cameraController.focus?.(hero.x, hero.z);
    v.interaction.setMode('none');
    v.interaction.select(hero);
  }

  cycleSpeed() {
    const i = SPEEDS.indexOf(this.app.speed);
    this.app.setSpeed(SPEEDS[(i + 1) % SPEEDS.length]);
    this.ui.sfx('click');
  }

  restart() {
    this.app.setPaused(false);
    this.app.restartLevel();
  }

  exitToMenu() {
    this.ui.quitLevel();
  }

  // ---------------------------------------------------------------- pause menu
  openPauseMenu() {
    if (this.pauseMenu || this.result) return;
    const app = this.app;
    const g = this.game;
    const wasPaused = app.paused;
    if (!wasPaused) app.setPaused(true);
    this.ann.setPaused(false);
    const lvl = g.level;
    const diff = DIFFICULTY_INFO[this.opts.difficulty || app.settings.difficulty]?.name;
    const body = h(
      'div.pause-body',
      null,
      h(
        'div.pause-info',
        null,
        h('div.pi', null, h('span', null, '🌊'), h('b', null, `${g.waves.number}${g.waves.endless ? '' : '/' + g.waves.total}`), h('small', null, 'Wave')),
        h('div.pi', null, h('span', null, '💎'), h('b', null, `${g.lives}/${g.maxLives}`), h('small', null, 'Lives')),
        h('div.pi', null, h('span', null, '☠️'), h('b', null, formatNumber(g.stats.kills)), h('small', null, 'Kills')),
        h('div.pi', null, h('span', null, '⏱️'), h('b', null, formatTime(g.time)), h('small', null, 'Time')),
      ),
      h(
        'div.pause-btns',
        null,
        h('button.btn.primary.big.block', { type: 'button', onclick: () => this.closePauseMenu(true) }, '▶ Resume'),
        h('button.btn.big.block', { type: 'button', onclick: () => this.openSettings() }, '⚙️ Settings'),
        h(
          'button.btn.big.block',
          {
            type: 'button',
            onclick: () =>
              confirmModal(this.ui, {
                title: 'Restart level?',
                text: 'Your current progress in this battle will be lost.',
                yes: 'Restart',
                icon: '↻',
                onYes: () => {
                  this.closePauseMenu(false);
                  this.restart();
                },
              }),
          },
          '↻ Restart',
        ),
        h(
          'button.btn.big.block.ghost',
          {
            type: 'button',
            onclick: () =>
              confirmModal(this.ui, {
                title: 'Abandon the battle?',
                text: 'Leave this level and return to the map. Progress in this battle is lost.',
                yes: 'Quit',
                danger: true,
                icon: '🏳️',
                onYes: () => {
                  this.closePauseMenu(false);
                  this.exitToMenu();
                },
              }),
          },
          '🏳️ Quit to Map',
        ),
      ),
      h('div.pause-keys.muted', null, h('kbd', null, 'Esc'), ' resume · ', h('kbd', null, 'Space'), ' pause · ', h('kbd', null, 'F'), ' speed · ', h('kbd', null, 'N'), ' next wave'),
    );
    this.pauseMenu = openModal(this.ui, {
      title: 'Paused',
      subtitle: `${lvl.name}${diff ? ' · ' + diff : ''}${this.opts.heroic ? ' · Heroic' : ''}`,
      icon: '⏸',
      cls: 'pause-modal',
      body,
      onClose: () => {
        const resume = this._resumeOnClose !== false;
        this._resumeOnClose = undefined;
        this.pauseMenu = null;
        if (resume && !wasPaused && !this.destroyed) app.setPaused(false);
        else if (app.paused && !this.result) this.ann.setPaused(true);
      },
    });
  }

  closePauseMenu(resume = true) {
    if (!this.pauseMenu) return;
    this._resumeOnClose = resume;
    this.pauseMenu.close();
  }

  openSettings() {
    const body = settingsPanel(this.ui, { inGame: true });
    openModal(this.ui, { title: 'Settings', icon: '⚙️', cls: 'settings-modal', body, actions: [{ label: 'Done', cls: 'primary' }], onClose: () => body.dispose() });
  }

  // ---------------------------------------------------------------- keyboard
  onKey(e) {
    const g = this.game;
    const v = this.view;
    if (!v) return false;
    const code = e.code;
    // held keys auto-repeat: every HUD action is one press = one action (no wave / upgrade / spell spam)
    if (e.repeat) return false;
    if (this.result) {
      if (code === 'Enter' || code === 'NumpadEnter') {
        this.result.primary();
        return true;
      }
      return false;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const ia = v.interaction;
    switch (code) {
      case 'Escape':
        if (ia.mode !== 'none') ia.cancel();
        else if (ia.selected) ia.select(null);
        else this.openPauseMenu();
        return true;
      case 'Space':
        this.app.togglePause();
        return true;
      case 'KeyF':
        this.cycleSpeed();
        return true;
      case 'KeyN':
        this.callWave();
        return true;
      case 'KeyZ':
        this.castSpell(0);
        return true;
      case 'KeyX':
        this.castSpell(1);
        return true;
      case 'KeyC':
        this.castSpell(2);
        return true;
      case 'KeyR':
        this.heroAbility();
        return true;
      case 'KeyH':
        this.selectHero();
        return true;
      case 'KeyU':
        if (ia.selected?.kind === 'tower') this.panel.upgrade(null);
        return true;
      case 'KeyT':
        this.panel.cycleTargeting();
        return true;
      case 'Delete':
      case 'Backspace':
        if (ia.selected?.kind === 'tower') this.panel.sell(true);
        return true;
      case 'KeyM':
        this.app.setSetting('muted', !this.app.settings.muted);
        this.ui.toast(this.app.settings.muted ? 'Sound muted' : 'Sound on', 'info', 900);
        return true;
      default:
        break;
    }
    if (e.key && e.key.length === 1 && this.build.pickByKey(e.key)) return true;
    const phys = CODE_KEYS[code];
    if (phys && this.build.pickByKey(phys)) return true;
    return false;
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    if (this.destroyed) return;
    const g = this.game;
    this.top.update(dt);
    this.build.update(dt);
    this.panel.update(dt);
    this.dock.update(dt);
    this.boss.update(dt);
    // auto-start: call the next wave as soon as its countdown begins (never the very first wave)
    if (this.app.settings.autoStartWaves && g.state === 'playing' && g.waves.countdown != null && g.waves.hasNext && this._autoWave !== g.waves.index) {
      this._autoWave = g.waves.index;
      g.callNextWave();
    }
  }

  destroy() {
    this.destroyed = true;
    clearTimeout(this._resultTimer);
    clearTimeout(this._prewarmTimer);
    for (const off of this.offs) off();
    this.offs = [];
    if (this.pauseMenu) this.closePauseMenu(false);
    this.result?.destroy();
    this.result = null;
    this.el.remove();
  }
}
