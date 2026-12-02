import { h, mount } from '../dom.js';
import { DAMAGE_TYPE_INFO } from '../../sim/constants.js';
import { shell, split } from './shell.js';
import { heroList, currentHero, setHero } from './loadout.js';
import { badge, bar, pill } from '../components/widgets.js';
import { unlockText } from '../unlocks.js';
import { num, heroLines } from '../format.js';
import { portrait } from '../portraits.js';

/** Heroes roster: stats, passive & ability, unlock condition, select. */
export function heroesScreen(ui, params) {
  const p = ui.app.profile;
  const list = heroList();
  const { el, body } = shell(ui, { title: 'Heroes', subtitle: 'Champions who fight beside your towers and grow stronger in battle', icon: '⚔️', cls: 'heroes' });
  let sel = list.find((d) => d.id === params.id) || currentHero(p) || list[0];
  const listEl = h('div.roster');
  const detail = h('div.hero-detail.panel');
  const max = (k) => Math.max(...list.map((d) => d[k] || 0), 0.001);
  const maxes = { damage: max('damage'), range: max('range'), rate: max('rate'), speed: max('speed') };

  const renderList = () => {
    const cur = currentHero(p);
    mount(
      listEl,
      list.map((d) => {
        const locked = !p.isUnlocked(d.unlock);
        return h(
          'button.roster-item' + (d === sel ? '.on' : '') + (locked ? '.locked' : ''),
          { type: 'button', style: { '--c': d.color || '#5ef2ff' }, onclick: () => ((sel = d), ui.sfx('click'), renderList(), renderDetail()) },
          badge(locked ? '🔒' : d.icon || '🦸', d.color || '#5ef2ff', 'sm'),
          h('span.roster-text', null, h('span.roster-name', null, d.name), h('span.roster-sub', null, locked ? 'Locked' : d.title || '')),
          cur?.id === d.id ? h('span.roster-check', { tip: 'Selected' }, '✓') : null,
        );
      }),
    );
  };

  const statRow = (label, v, maxV, text) => h('div.stat-row', null, h('span.stat-l', null, label), bar(v / maxV, 'gold'), h('span.stat-v', null, text));

  const renderDetail = () => {
    if (!sel) {
      mount(detail, h('p.muted', null, 'No heroes available.'));
      return;
    }
    const d = sel;
    const locked = !p.isUnlocked(d.unlock);
    const cur = currentHero(p);
    const dt = DAMAGE_TYPE_INFO[d.damageType] || DAMAGE_TYPE_INFO.physical;
    const g = d.growth || {};
    const ab = d.ability;
    let startLevel = 1;
    try {
      startLevel = Math.min(d.maxLevel ?? 10, 1 + Math.floor(p.buildMods(null).heroStartLevel || 0));
    } catch {
      /* no meta mods */
    }
    mount(
      detail,
      h(
        'div.hd-top',
        { style: { '--c': d.color || '#5ef2ff' } },
        h('div.hd-portrait', null, portrait('hero', d.id, { size: 168, fallback: d.icon })),
        h(
          'div.hd-titles',
          null,
          h('div.hd-kicker', null, d.title || 'Hero'),
          h('h2.hd-name', null, d.name),
          h(
            'div.hd-tags',
            null,
            pill(`${dt.icon} ${dt.name}`, '', 'Damage type'),
            pill(d.air !== false && d.ground !== false ? 'Ground + Air' : d.air !== false ? 'Air only' : 'Ground only', 'cyan'),
            pill((d.range ?? 2) < 1.5 ? 'Melee' : 'Ranged', '', `Attack range ${num(d.range)}`),
            d.splash ? pill('Splash', 'gold') : null,
          ),
          d.role ? h('div.hd-role', null, d.role) : null,
          h('p.hd-desc', null, d.desc || ''),
        ),
      ),
      h(
        'div.hd-cols',
        null,
        h(
          'div.hd-stats',
          null,
          h('div.sect-label', null, 'Attributes'),
          statRow('Damage', d.damage || 0, maxes.damage, num(d.damage)),
          statRow('Range', d.range || 0, maxes.range, num(d.range)),
          statRow('Attack speed', d.rate || 0, maxes.rate, `${num(d.rate, 2)}/s`),
          statRow('Move speed', d.speed || 0, maxes.speed, num(d.speed)),
          h('div.hd-growth.muted', null, `Per level: +${Math.round((g.damage ?? 0.12) * 100)}% damage${g.rate ? `, +${Math.round(g.rate * 100)}% speed` : ''}${g.range ? `, +${Math.round(g.range * 100)}% range` : ''} · Max level ${d.maxLevel ?? 10}`),
        ),
        h(
          'div.hd-abilities',
          null,
          ab
            ? h(
                'div.ability-card',
                null,
                h('div.ac-icon', null, ab.icon || '✨'),
                h(
                  'div.ac-text',
                  null,
                  h('div.ac-kicker', null, 'Active ability', h('kbd', null, 'R')),
                  h('div.ac-name', null, ab.name),
                  h('div.ac-desc', null, ab.desc || ''),
                  h('div.ac-meta', null, pill(`⏱ ${ab.cooldown}s`, ''), ab.radius ? pill(`◎ ${ab.radius}`, '') : null, pill(ab.targeting === 'self' ? 'Self-cast' : 'Targeted', '')),
                ),
              )
            : null,
          d.passive
            ? h(
                'div.ability-card.passive',
                null,
                h('div.ac-icon', null, d.passive.icon || '🌀'),
                h('div.ac-text', null, h('div.ac-kicker', null, 'Passive'), h('div.ac-name', null, d.passive.name), h('div.ac-desc', null, d.passive.desc || '')),
              )
            : null,
          perksCard(d, startLevel),
        ),
      ),
      numbersCard(d),
      h(
        'div.hd-actions',
        null,
        locked
          ? h('div.lock-note', null, '🔒 ', unlockText(d.unlock))
          : cur?.id === d.id
            ? h('div.selected-note', null, '✓ Selected for battle')
            : h('button.btn.primary.big', { type: 'button', onclick: () => (setHero(p, d.id), ui.sfx('click'), ui.toast(`${d.name} will join your next battle`, 'success'), renderList(), renderDetail()) }, 'Select Hero'),
      ),
    );
  };

  renderList();
  renderDetail();
  body.append(split(listEl, detail, 'heroes-split'));
  return {
    el,
    onKey(e) {
      const dir = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0;
      if (!dir) return false;
      const i = list.indexOf(sel);
      sel = list[(i + dir + list.length) % list.length];
      renderList();
      renderDetail();
      return true;
    },
  };
}

/** level-up perks earned while the hero levels up in battle */
function perksCard(d, startLevel) {
  const perks = (d.perks || []).slice().sort((a, b) => a.level - b.level);
  if (!perks.length) return null;
  return h(
    'div.ability-card.perks',
    null,
    h('div.ac-icon', null, '🎖️'),
    h(
      'div.ac-text',
      null,
      h('div.ac-kicker', null, 'Level-up perks'),
      h(
        'ul.perk-list',
        null,
        perks.map((pk) => h('li' + (pk.level <= startLevel ? '.on' : ''), { tip: pk.level <= startLevel ? 'Active from the start (Seasoned Veteran)' : null }, h('b.perk-lv', null, `Lv ${pk.level}`), ' ', pk.desc)),
      ),
      startLevel > 1 ? h('div.ac-meta.muted', null, `Starts battles at level ${startLevel}`) : null,
    ),
  );
}

/** describe() numbers at level 1 and at max level */
function numbersCard(d) {
  const maxL = d.maxLevel ?? 10;
  const lo = heroLines({ def: d, level: 1 });
  const hi = heroLines({ def: d, level: maxL });
  if (!lo.length && !hi.length) return null;
  const col = (title, lines) => h('div.hn-col', null, h('div.sect-label', null, title), h('ul.sp-lines', null, lines.map((l) => h('li', null, l))));
  return h('div.hd-numbers', null, col('At level 1', lo), col(`At level ${maxL}`, hi));
}
