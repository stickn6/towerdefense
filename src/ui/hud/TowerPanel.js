import { h, mount, setText, toggleClass, isTouch } from '../dom.js';
import { TARGET_MODES, TARGET_MODE_NAMES, DAMAGE_TYPE_INFO } from '../../sim/constants.js';
import { TARGET_ICONS } from '../glossary.js';
import { tipCard } from '../components/tooltip.js';
import { towerKeyStats, describeTower, statDeltas, towerPreviewStats, heroLines, usesTargeting, formatNumber, num } from '../format.js';
import { portrait } from '../portraits.js';
import { bar, pill } from '../components/widgets.js';

/**
 * Selection panel (right side; bottom sheet on phones): tower stats, buffs, kills & damage,
 * behaviour lines, upgrade / branch choice, targeting, sell. Also shows the hero when selected.
 * Rebuilt on selection / upgrade / targeting events; live values refreshed per frame with setText.
 */
export class TowerPanel {
  constructor(hud) {
    this.hud = hud;
    this.game = hud.game;
    this.el = h('aside.sel-panel.interactive.hidden');
    // phones: the bottom sheet opens collapsed (header + actions); the grip expands it
    this.grip = h('button.sp-grip', {
      type: 'button',
      'aria-label': 'Show details',
      onclick: () => {
        const on = this.el.classList.toggle('expanded');
        this.grip.setAttribute('aria-label', on ? 'Show less' : 'Show details');
        this.el.scrollTop = 0;
      },
    });
    this.sel = null;
    this.live = null;
    this.sellArmed = 0;
  }

  get view() {
    return this.hud.view;
  }

  show(sel) {
    // the phone sheet stays expanded only across refreshes of the same selection (upgrade, targeting)
    if (sel !== this.sel) this.collapse();
    this.sel = sel;
    this.sellArmed = 0;
    if (!sel) {
      this.el.classList.add('hidden');
      this.live = null;
      return;
    }
    this.el.classList.remove('hidden');
    if (sel.kind === 'hero') this.renderHero(sel);
    else this.renderTower(sel);
    this.el.prepend(this.grip);
    this.el.animate?.([{ opacity: 0.4, transform: 'translateX(14px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' });
  }

  refresh() {
    if (this.sel) this.show(this.sel);
  }

  /** phones: back to the collapsed bottom sheet (header + actions) */
  collapse() {
    this.el.classList.remove('expanded');
    this.grip.setAttribute('aria-label', 'Show details');
  }

  close() {
    this.view?.interaction.select(null);
  }

  // ---------------------------------------------------------------- tower
  renderTower(t) {
    const g = this.game;
    const d = t.def;
    const lvl = t.level;
    const pips = h(
      'div.lvl-pips',
      { tip: `Level ${lvl} of 4` },
      [1, 2, 3, 4].map((i) => h('span.lvl-pip' + (i <= lvl ? '.on' : '') + (i === 4 ? '.br' : ''))),
    );
    const statEls = {};
    const stats = towerKeyStats(d, t.stats);
    const statsGrid = h(
      'div.sp-stats',
      null,
      stats.map((s) => {
        const v = h('b.sp-v', null, s.text);
        const buff = h('span.sp-buff');
        statEls[s.key] = { v, buff, base: s };
        return h('div.sp-stat', { tip: s.label }, h('span.sp-icon', null, s.icon), h('span.sp-l', null, s.label), v, buff);
      }),
    );
    const killsEl = h('b', null, '0');
    const dmgEl = h('b', null, '0');
    const extraEl = h('span.sp-extra');
    const descLines = describeTower(t);
    const linesEl = h('ul.sp-lines', null, descLines.map((l) => h('li', null, l)));
    const dt = DAMAGE_TYPE_INFO[d.damageType];

    // upgrade section
    let upg = null;
    let upgBtn = null;
    let upgCost = 0;
    const branchBtns = [];
    if (t.needsBranch) {
      upg = h(
        'div.branch-pick',
        null,
        h('div.sp-sect', null, 'Choose a specialization'),
        h(
          'div.branch-cards',
          null,
          ['a', 'b'].map((k) => {
            const b = d.branches[k];
            const cost = t.upgradeCost(k);
            // both sides through the same mods / node pipeline as the live stats shown above
            const next = towerPreviewStats(t, 3, k);
            const preview = describeTower({ def: d, stats: next, tier: 3, branch: k, level: 4, state: {}, totalSpent: t.totalSpent + cost });
            const deltas = statDeltas(d, towerPreviewStats(t), next).slice(0, 3);
            const btn = h(
              'button.branch-card',
              {
                type: 'button',
                style: { '--c': d.color },
                tip: () =>
                  tipCard({
                    title: b.name,
                    icon: d.icon,
                    sub: `Specialization ${k.toUpperCase()} · 💰 ${cost}`,
                    lines: [h('div.tip-desc', null, b.desc), ...deltas.map((x) => deltaLine(x)), ...preview.slice(0, 4).map((l) => h('div.tip-dim', null, '• ' + l))],
                  }),
                onclick: () => this.upgrade(k),
              },
              portrait('tower', d.id, { size: 56, fallback: d.icon, tier: 3, branch: k }),
              h('span.bcard-name', null, b.name),
              h('span.bcard-desc', null, b.desc),
              h('span.bcard-cost', null, h('span.bc-coin'), String(cost)),
            );
            branchBtns.push({ btn, cost });
            return btn;
          }),
        ),
      );
    } else if (t.canUpgrade()) {
      upgCost = t.upgradeCost();
      const nextTier = d.tiers[t.tier];
      const deltas = statDeltas(d, towerPreviewStats(t), towerPreviewStats(t, t.tier + 1, null));
      upgBtn = h(
        'button.upg-btn',
        { type: 'button', onclick: () => this.upgrade(null), tip: `Upgrade (U)` },
        h('span.upg-k', null, 'Upgrade', h('kbd', null, 'U')),
        h('span.upg-name', null, nextTier.name || d.name),
        h('span.upg-cost', null, h('span.bc-coin'), String(upgCost)),
      );
      upg = h('div.upg-sec', null, upgBtn, deltas.length ? h('div.upg-deltas', null, deltas.slice(0, 4).map((x) => deltaLine(x))) : null);
    } else {
      upg = h('div.maxed-note', null, '✦ Fully upgraded');
    }

    // targeting
    const tgt = usesTargeting(d)
      ? h(
          'div.sp-target',
          null,
          h('div.sp-sect', null, 'Targeting', h('kbd', null, 'T')),
          h(
            'div.tgt-row',
            null,
            TARGET_MODES.map((m) =>
              h(
                'button.tgt-btn' + (t.targeting === m ? '.on' : ''),
                {
                  type: 'button',
                  tip: `Target the ${TARGET_MODE_NAMES[m].toLowerCase()} enemy`,
                  onclick: () => {
                    this.hud.ui.sfx('click');
                    g.setTargeting(t, m);
                  },
                },
                h('span.tgt-i', null, TARGET_ICONS[m] || '•'),
                h('span.tgt-l', null, TARGET_MODE_NAMES[m]),
              ),
            ),
          ),
        )
      : null;

    const sellVal = h('span', null, String(t.sellValue()));
    const sellBtn = h(
      'button.sell-btn' + (g.mods.noSell ? '.disabled' : ''),
      { type: 'button', tip: g.mods.noSell ? 'Selling is disabled in this mode' : 'Sell (Delete) — click twice to confirm', onclick: () => this.sell() },
      h('span.sell-l', null, 'Sell'),
      h('span.sell-v', null, h('span.bc-coin'), sellVal),
    );

    mount(
      this.el,
      h(
        'div.sp-head',
        { style: { '--c': d.color } },
        portrait('tower', d.id, { size: 64, fallback: d.icon, tier: t.tier, branch: t.branch }),
        h(
          'div.sp-titles',
          null,
          h('div.sp-name', null, t.displayName),
          h('div.sp-sub', null, pips, t.branch ? h('span.sp-branch', null, `Path ${t.branch.toUpperCase()}`) : h('span.sp-tier', null, `Tier ${t.tier}`)),
          h('div.sp-role', null, d.role),
        ),
        h('button.sp-x', { type: 'button', 'aria-label': 'Close', onclick: () => this.close() }, '✕'),
      ),
      h(
        'div.sp-tags',
        null,
        dt && d.behavior !== 'economy' && d.behavior !== 'support' ? pill(`${dt.icon} ${dt.name}`, '') : null,
        t.onNode ? pill('💠 Power node', 'cyan', 'Built on a power node: +15% damage, +10% range') : null,
        extraEl,
      ),
      statsGrid,
      h('div.sp-record', null, h('span', null, '☠ Kills ', killsEl), h('span', null, '⚔ Damage ', dmgEl)),
      descLines.length ? linesEl : null,
      upg,
      tgt,
      sellBtn,
    );
    this.live = { kind: 'tower', t, statEls, killsEl, dmgEl, extraEl, upgBtn, upgCost, branchBtns, sellVal, sellBtn, lastKey: '', lines: descLines.join('|'), linesEl, tick: 0 };
    this.updateTower(true);
  }

  updateTower(force = false) {
    const L = this.live;
    const t = L.t;
    const g = this.game;
    // affordability is checked every frame; everything else ~8x per second (no per-frame allocations)
    if (L.upgBtn) toggleClass(L.upgBtn, 'poor', g.gold < L.upgCost);
    for (let i = 0; i < L.branchBtns.length; i++) toggleClass(L.branchBtns[i].btn, 'poor', g.gold < L.branchBtns[i].cost);
    if (!force && ++L.tick % 8 !== 0) return;
    setText(L.killsEl, formatNumber(t.kills || 0));
    setText(L.dmgEl, formatNumber(t.damageDealt || 0));
    // live stat values (+ buff arrows)
    const cur = towerKeyStats(t.def, t.stats);
    for (const s of cur) {
      const e = L.statEls[s.key];
      if (!e) continue;
      setText(e.v, s.text);
    }
    const b = t.buffs || {};
    const buffD = (b.damage || 1) - 1;
    const buffR = (b.rate || 1) - 1;
    const buffG = (b.range || 1) - 1;
    const key = `${buffD.toFixed(2)}|${buffR.toFixed(2)}|${buffG.toFixed(2)}|${(b.crit || 0).toFixed(2)}|${t.disabled ? 1 : 0}`;
    if (key !== L.lastKey || force) {
      L.lastKey = key;
      const parts = [];
      if (t.disabled) parts.push(pill('⛔ Disabled', 'red', 'Frozen, stunned or hit by an EMP'));
      if (Math.abs(buffD) > 0.005 || Math.abs(buffR) > 0.005 || Math.abs(buffG) > 0.005 || b.crit > 0.005) {
        const txt = [buffD > 0.005 ? `+${Math.round(buffD * 100)}% dmg` : '', buffR > 0.005 ? `+${Math.round(buffR * 100)}% speed` : '', buffG > 0.005 ? `+${Math.round(buffG * 100)}% range` : '', b.crit > 0.005 ? `+${Math.round(b.crit * 100)}% crit` : '']
          .filter(Boolean)
          .join(', ');
        parts.push(pill('▲ Empowered', 'green', `Buffs active: ${txt}`));
      }
      mount(L.extraEl, parts);
      setBuff(L.statEls.damage, buffD);
      setBuff(L.statEls.dps, buffD);
      setBuff(L.statEls.rate, buffR);
      setBuff(L.statEls.range, buffG);
    }
    setText(L.sellVal, String(t.sellValue()));
    if (this.sellArmed && performance.now() > this.sellArmed) {
      this.sellArmed = 0;
      toggleClass(L.sellBtn, 'armed', false);
    }
    // behaviour lines can change (mine income earned, beacon targets): refresh a few times a second
    if (L.tick % 24 === 0) {
      const lines = describeTower(t);
      const k = lines.join('|');
      if (k !== L.lines) {
        L.lines = k;
        mount(L.linesEl, lines.map((l) => h('li', null, l)));
      }
    }
  }

  upgrade(branch) {
    const t = this.sel;
    if (!t || t.kind !== 'tower') return false;
    const g = this.game;
    if (!t.canUpgrade()) return false;
    if (t.needsBranch && !branch) {
      this.hud.ui.toast('Choose a specialization', 'info');
      return false;
    }
    const cost = t.upgradeCost(branch);
    if (g.gold < cost) {
      this.hud.ui.toast('Not enough gold', 'error');
      return false;
    }
    // the upgrade / branch sound comes from GameAudio's towerUpgraded hook (spatial)
    return !!g.upgrade(t, branch);
  }

  sell(immediate = false) {
    const t = this.sel;
    if (!t || t.kind !== 'tower') return;
    const g = this.game;
    if (g.mods.noSell) {
      this.hud.ui.toast('Selling is disabled in this mode', 'error');
      return;
    }
    if (!immediate && !this.sellArmed) {
      this.sellArmed = performance.now() + 2200;
      toggleClass(this.live.sellBtn, 'armed', true);
      this.hud.ui.sfx('click');
      return;
    }
    this.sellArmed = 0;
    g.sell(t); // sound: GameAudio's towerSold hook
  }

  cycleTargeting() {
    const t = this.sel;
    if (!t || t.kind !== 'tower' || !usesTargeting(t.def)) return false;
    const i = TARGET_MODES.indexOf(t.targeting);
    const m = TARGET_MODES[(i + 1) % TARGET_MODES.length];
    this.game.setTargeting(t, m);
    this.hud.ui.toast(`Targeting: ${TARGET_MODE_NAMES[m]}`, 'info', 900);
    return true;
  }

  // ---------------------------------------------------------------- hero
  renderHero(hero) {
    const d = hero.def;
    const xpBar = bar(0, 'violet');
    const lvlEl = h('span.hp-lvl', null, '1');
    const statsEl = h('div.sp-stats');
    const linesEl = h('ul.sp-lines.hidden');
    const perkEl = h('div.hero-perk.hidden');
    const ab = d.ability;
    mount(
      this.el,
      h(
        'div.sp-head',
        { style: { '--c': d.color || '#5ef2ff' } },
        portrait('hero', d.id, { size: 64, fallback: d.icon }),
        h('div.sp-titles', null, h('div.sp-name', null, d.name), h('div.sp-sub', null, h('span.sp-tier', null, 'Level ', lvlEl), d.title ? h('span.sp-branch', null, d.title) : null), h('div.sp-role', null, d.desc || '')),
        h('button.sp-x', { type: 'button', 'aria-label': 'Close', onclick: () => this.close() }, '✕'),
      ),
      h('div.hero-xp-row', null, h('span.muted.small', null, 'Experience'), xpBar),
      statsEl,
      linesEl,
      perkEl,
      ab ? h('div.ability-mini', null, h('span.am-icon', null, ab.icon), h('div', null, h('div.am-name', null, ab.name, h('kbd', null, 'R')), h('div.am-desc', null, ab.desc))) : null,
      d.passive ? h('div.ability-mini.passive', null, h('span.am-icon', null, d.passive.icon || '🌀'), h('div', null, h('div.am-name', null, d.passive.name), h('div.am-desc', null, d.passive.desc || ''))) : null,
      h('div.move-hint', null, `👆 ${isTouch() ? 'Tap' : 'Click'} anywhere on the map to move `, d.name),
    );
    this.live = { kind: 'hero', hero, xpBar, lvlEl, statsEl, linesEl, perkEl, lastLvl: -1 };
    this.updateHero();
  }

  updateHero() {
    const L = this.live;
    const hero = L.hero;
    L.xpBar.set(hero.level >= hero.maxLevel ? 1 : hero.xp / Math.max(1, hero.xpToNext));
    if (hero.level !== L.lastLvl) {
      L.lastLvl = hero.level;
      setText(L.lvlEl, hero.level >= hero.maxLevel ? `${hero.level} (max)` : String(hero.level));
      const s = hero.stats;
      mount(
        L.statsEl,
        [
          ['⚔️', 'Damage', num(s.damage)],
          ['⏱️', 'Attacks / s', num(s.rate, 2)],
          ['📡', 'Range', num(s.range)],
          ['👣', 'Speed', num(s.speed)],
        ].map(([i, l, v]) => h('div.sp-stat', null, h('span.sp-icon', null, i), h('span.sp-l', null, l), h('b.sp-v', null, v))),
      );
      // live ability numbers and the next level-up perk
      const lines = heroLines(hero);
      mount(L.linesEl, lines.map((l) => h('li', null, l)));
      toggleClass(L.linesEl, 'hidden', !lines.length);
      const perk = (hero.def.perks || []).filter((p) => p.level > hero.level).sort((a, b) => a.level - b.level)[0];
      mount(L.perkEl, perk ? [h('span.hp-k', null, `Lv ${perk.level} perk`), ' ', perk.desc] : null);
      toggleClass(L.perkEl, 'hidden', !perk);
    }
  }

  update() {
    if (!this.live) return;
    if (this.live.kind === 'tower') this.updateTower();
    else this.updateHero();
  }
}

function deltaLine(x) {
  return h('div.delta', null, h('span.delta-l', null, `${x.icon} ${x.label}`), h('span.delta-v', null, h('span.delta-from', null, x.from), ' → ', h('b.delta-to' + (x.up ? '.up' : '.down'), null, x.to)));
}

function setBuff(e, v) {
  if (!e) return;
  setText(e.buff, v > 0.005 ? `▲${Math.round(v * 100)}%` : v < -0.005 ? `▼${Math.round(-v * 100)}%` : '');
  toggleClass(e.buff, 'down', v < -0.005);
}
