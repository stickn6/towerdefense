import { h, toggleClass, setText, isTouch } from '../dom.js';
import { TOWERS, TOWER_ORDER } from '../../data/towers.js';
import { DAMAGE_TYPE_INFO } from '../../sim/constants.js';
import { tipCard } from '../components/tooltip.js';
import { towerKeyStats, isPassiveTower } from '../format.js';
import { modFor } from '../../sim/Tower.js';

/**
 * Bottom build bar: one card per tower (icon, name, cost, hotkey). Affordability, limits and
 * bans update per frame via class toggles only. Horizontally scrollable on small screens.
 */
export class BuildBar {
  constructor(hud) {
    this.hud = hud;
    const g = hud.game;
    this.game = g;
    this.cards = [];
    const ids = TOWER_ORDER.filter((id) => TOWERS[id] && (g.level.towers || TOWER_ORDER).includes(id));
    for (const id of ids) {
      const def = TOWERS[id];
      const banned = !g.availableTowers.includes(id);
      const costEl = h('span.bc-cost', null, String(g.towerCost(id)));
      const countEl = def.limit ? h('span.bc-limit', null, '') : null;
      const card = h(
        'button.build-card' + (banned ? '.banned' : ''),
        {
          type: 'button',
          style: { '--c': def.color },
          tip: () => this.tip(def, banned),
          onclick: () => this.pick(id),
        },
        def.hotkey ? h('span.bc-key', null, def.hotkey.toUpperCase()) : null,
        h('span.bc-icon', null, def.icon),
        h('span.bc-name', null, shortName(def.name)),
        h('span.bc-price', null, h('span.bc-coin'), costEl),
        countEl,
        banned ? h('span.bc-ban', null, '⛔') : null,
      );
      this.cards.push({ id, def, card, costEl, countEl, banned, cost: -1, state: '', n: -1 });
    }
    this.scroller = h('div.build-scroll', null, this.cards.map((c) => c.card));
    this.el = h('div.buildbar-wrap', null, h('div.buildbar.interactive', null, this.scroller));
    this.active = null;
  }

  pick(id) {
    const c = this.cards.find((x) => x.id === id);
    if (!c) return;
    const g = this.game;
    const ia = this.hud.view?.interaction;
    if (!ia) return;
    if (c.banned) {
      this.hud.ui.toast(`${c.def.name} is banned in this mode`, 'error');
      return;
    }
    if (ia.mode === 'build' && ia.buildType === id) {
      ia.setMode('none');
      return;
    }
    const lim = c.def.limit && g.towers.filter((t) => t.type === id).length >= c.def.limit;
    if (lim) {
      this.hud.ui.toast(`Limit reached: ${c.def.limit} ${c.def.name}`, 'error');
      return;
    }
    if (g.towers.length >= g.mods.maxTowers) {
      this.hud.ui.toast('Tower limit reached', 'error');
      return;
    }
    if (g.gold < g.towerCost(id)) {
      this.hud.ui.toast(`Not enough gold for ${c.def.name}`, 'error');
      this.shake(c.card);
      return;
    }
    this.hud.ui.sfx('click');
    ia.setMode('build', id);
    // scroll the picked card into view on narrow screens
    if (this.scroller.scrollWidth > this.scroller.clientWidth) c.card.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }

  shake(el) {
    el.animate?.([{ transform: 'translateX(0)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(0)' }], { duration: 220 });
  }

  pickByKey(key) {
    const k = key.toLowerCase();
    const c = this.cards.find((x) => x.def.hotkey && x.def.hotkey.toLowerCase() === k);
    if (!c) return false;
    this.pick(c.id);
    return true;
  }

  setMode(mode, buildType) {
    this.active = mode === 'build' ? buildType : null;
    for (const c of this.cards) toggleClass(c.card, 'active', c.id === this.active);
  }

  tip(def, banned) {
    const g = this.game;
    const s = { ...def.tiers[0].stats };
    if (s.damage != null) s.damage *= modFor(g.mods.towerDamage, def.id);
    if (s.dps != null) s.dps *= modFor(g.mods.towerDamage, def.id);
    if (s.range != null) s.range *= modFor(g.mods.towerRange, def.id) * g.rangeMul;
    if (s.rate != null) s.rate *= modFor(g.mods.towerRate, def.id);
    const stats = towerKeyStats(def, s).filter((x) => x.key !== 'edps').slice(0, 5);
    const dt = DAMAGE_TYPE_INFO[def.damageType];
    const passive = isPassiveTower(def);
    const targets = passive ? null : def.targets?.air && def.targets?.ground ? 'Hits ground + air' : def.targets?.air ? 'Air only' : 'Ground only';
    return tipCard({
      title: def.name,
      icon: def.icon,
      hotkey: def.hotkey?.toUpperCase(),
      color: def.color,
      sub: def.role,
      lines: [
        h('div.tip-desc', null, def.desc),
        ...stats.map((x) => h('div.tl', null, `${x.icon} ${x.label}`, h('b', null, x.text))),
        !passive && dt ? h('div.tl', null, `${dt.icon} Damage`, h('b', { style: { color: dt.color } }, dt.name)) : null,
        targets ? h('div.tl', null, '🎯 Targets', h('b', null, targets)) : null,
      ].filter(Boolean),
      foot: banned ? '⛔ Banned in this mode' : `💰 ${g.towerCost(def.id)} gold${def.limit ? ` · max ${def.limit}` : ''}${isTouch() ? '' : ' · Shift+click to build several'}`,
    });
  }

  update() {
    const g = this.game;
    const gold = g.gold;
    const full = g.towers.length >= g.mods.maxTowers;
    for (const c of this.cards) {
      if (c.banned) continue;
      const cost = g.towerCost(c.id);
      if (cost !== c.cost) {
        c.cost = cost;
        setText(c.costEl, String(cost));
      }
      let state = gold >= cost ? 'ok' : 'poor';
      if (c.def.limit) {
        let n = 0;
        for (const t of g.towers) if (t.type === c.id) n++;
        if (n !== c.n) {
          c.n = n;
          setText(c.countEl, `${n}/${c.def.limit}`);
        }
        if (n >= c.def.limit) state = 'limit';
      }
      if (full) state = 'limit';
      if (state !== c.state) {
        c.state = state;
        toggleClass(c.card, 'poor', state === 'poor');
        toggleClass(c.card, 'limit', state === 'limit');
      }
    }
  }
}

function shortName(name) {
  // keep cards compact: "Arcane Beacon" -> "Beacon", "Frost Spire" -> "Frost"
  const map = { 'Arcane Beacon': 'Beacon', 'Frost Spire': 'Frost', 'Tesla Coil': 'Tesla', 'Prism Lens': 'Prism', 'Venom Hive': 'Venom', 'Aether Mine': 'Mine', 'Rocket Battery': 'Rockets', 'Gravity Well': 'Gravity', 'Flame Brazier': 'Flame' };
  return map[name] || name.split(' ')[0];
}
