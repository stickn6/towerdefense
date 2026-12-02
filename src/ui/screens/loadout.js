import { h, mount } from '../dom.js';
import { HeroDefs, SpellDefs } from '../../sim/registry.js';
import { segmented, badge } from '../components/widgets.js';
import { tipCard } from '../components/tooltip.js';
import { openModal } from '../components/modal.js';
import { DIFFICULTY_INFO } from '../glossary.js';
import { DIFFICULTIES } from '../../sim/constants.js';
import { unlockText } from '../unlocks.js';
import { heroLines, spellLines } from '../format.js';

export const MAX_SPELLS = 3;

export function heroList() {
  return Object.values(HeroDefs);
}
export function spellList() {
  return Object.values(SpellDefs);
}

/** profile's current hero (falls back to the first unlocked hero) */
export function currentHero(profile) {
  const id = profile.data.heroes?.selected;
  if (id && HeroDefs[id] && profile.isUnlocked(HeroDefs[id].unlock)) return HeroDefs[id];
  return heroList().find((d) => profile.isUnlocked(d.unlock)) || null;
}

export function equippedSpells(profile) {
  const list = (profile.data.spells?.equipped || []).filter((id) => SpellDefs[id] && profile.isUnlocked(SpellDefs[id].unlock));
  return list.slice(0, MAX_SPELLS);
}

export function setHero(profile, id) {
  profile.data.heroes = profile.data.heroes || {};
  profile.data.heroes.selected = id;
  profile.save();
}

export function setSpells(profile, ids) {
  profile.data.spells = profile.data.spells || {};
  profile.data.spells.equipped = ids.slice(0, MAX_SPELLS);
  profile.save();
}

export function heroTip(d, profile) {
  const locked = profile && !profile.isUnlocked(d.unlock);
  return tipCard({
    title: `${d.name}${d.title ? ' ' + d.title : ''}`,
    icon: d.icon,
    color: d.color,
    sub: d.role || (d.ability ? `Ability: ${d.ability.name}` : null),
    lines: [d.desc, d.ability ? `Ability — ${d.ability.name}: ${d.ability.desc || ''}` : null, d.passive ? `Passive — ${d.passive.name}: ${d.passive.desc || ''}` : null].filter(Boolean),
    foot: locked ? `🔒 ${unlockText(d.unlock)}` : null,
  });
}

/** spell power from the profile's upgrades (Arcane Focus, ...) for menu previews */
export function profileSpellPower(profile) {
  try {
    return profile?.buildMods(null).spellPower ?? 1;
  } catch {
    return 1;
  }
}

/** spell tooltip; power: mods.spellPower for the numbers (defaults to the profile's upgrades) */
export function spellTip(d, profile, power = null) {
  const locked = profile && !profile.isUnlocked(d.unlock);
  return tipCard({
    title: d.name,
    icon: d.icon,
    color: d.color,
    sub: `Cooldown ${d.cooldown}s${d.radius ? ` · Radius ${d.radius}` : ''}`,
    lines: [d.desc, ...spellLines(d, power ?? profileSpellPower(profile)).map((l) => h('div.tip-dim', null, '• ' + l))],
    foot: locked ? `🔒 ${unlockText(d.unlock)}` : null,
  });
}

/** hero ability tooltip lines (describe() numbers for a running Hero or a preview { def, level }) */
export function heroNumbers(hero) {
  return heroLines(hero).map((l) => h('div.tip-dim', null, '• ' + l));
}

/** difficulty segmented control */
export function difficultyPicker(value, onChange) {
  const opts = Object.keys(DIFFICULTIES).map((id) => ({
    value: id,
    label: DIFFICULTY_INFO[id]?.name || DIFFICULTIES[id].name || id,
    icon: DIFFICULTY_INFO[id]?.icon,
    tip: DIFFICULTY_INFO[id]?.desc,
  }));
  return segmented(opts, value, onChange, 'difficulty');
}

/**
 * Hero + spells quick loadout row. Changes persist to the profile.
 * Returns { el, get(): { heroId, spells } }
 */
export function loadoutRow(ui) {
  const p = ui.app.profile;
  const el = h('div.loadout');
  const render = () => {
    const hero = currentHero(p);
    const spells = equippedSpells(p);
    const heroBtn = h(
      'button.loadout-hero',
      { type: 'button', tip: hero ? () => heroTip(hero, p) : 'No hero available', onclick: () => pickHero(ui, render) },
      hero ? badge(hero.icon || '🦸', hero.color || '#5ef2ff', 'sm') : badge('—', '#556', 'sm'),
      h('span.loadout-text', null, h('span.loadout-k', null, 'Hero'), h('span.loadout-v', null, hero ? hero.name : 'None')),
    );
    const slots = [];
    for (let i = 0; i < MAX_SPELLS; i++) {
      const d = SpellDefs[spells[i]];
      slots.push(
        h(
          'button.loadout-spell' + (d ? '' : '.empty'),
          { type: 'button', tip: d ? () => spellTip(d, p) : 'Empty slot — click to equip a spell', onclick: () => pickSpell(ui, i, render) },
          d ? h('span.loadout-spell-icon', { style: { '--c': d.color || '#c77dff' } }, d.icon) : h('span.loadout-spell-plus', null, '+'),
        ),
      );
    }
    mount(el, heroBtn, h('div.loadout-spells', null, h('span.loadout-k', null, 'Spells'), slots));
  };
  render();
  return {
    el,
    get: () => ({ heroId: currentHero(p)?.id ?? null, spells: equippedSpells(p) }),
  };
}

function pickHero(ui, done) {
  const p = ui.app.profile;
  const cur = currentHero(p);
  const list = heroList();
  const m = openModal(ui, {
    title: 'Choose your Hero',
    icon: '⚔️',
    cls: 'picker',
    body: h(
      'div.pick-grid',
      null,
      list.map((d) => {
        const locked = !p.isUnlocked(d.unlock);
        return h(
          'button.pick-card' + (cur?.id === d.id ? '.on' : '') + (locked ? '.locked' : ''),
          {
            type: 'button',
            disabled: locked,
            tip: () => heroTip(d, p),
            onclick: () => {
              setHero(p, d.id);
              ui.sfx('click');
              m.close();
              done();
            },
          },
          badge(locked ? '🔒' : d.icon || '🦸', d.color || '#5ef2ff', 'lg'),
          h('span.pick-name', null, d.name),
          h('span.pick-sub', null, locked ? unlockText(d.unlock) : d.title || ''),
        );
      }),
    ),
    actions: [{ label: 'Manage heroes', cls: 'ghost', onClick: () => ui.go('heroes') }],
  });
}

function pickSpell(ui, slot, done) {
  const p = ui.app.profile;
  const eq = equippedSpells(p);
  const list = spellList();
  const m = openModal(ui, {
    title: `Spell slot ${slot + 1}`,
    icon: '✨',
    cls: 'picker',
    body: h(
      'div.pick-grid',
      null,
      eq[slot]
        ? h(
            'button.pick-card.clear',
            {
              type: 'button',
              onclick: () => {
                eq.splice(slot, 1);
                setSpells(p, eq);
                m.close();
                done();
              },
            },
            badge('✕', '#ff5a6a', 'lg'),
            h('span.pick-name', null, 'Unequip'),
            h('span.pick-sub', null, ''),
          )
        : null,
      list.map((d) => {
        const locked = !p.isUnlocked(d.unlock);
        const at = eq.indexOf(d.id);
        return h(
          'button.pick-card' + (at === slot ? '.on' : '') + (locked ? '.locked' : ''),
          {
            type: 'button',
            disabled: locked,
            tip: () => spellTip(d, p),
            onclick: () => {
              const next = eq.slice();
              if (at >= 0) next.splice(at, 1, next[slot]);
              next[slot] = d.id;
              setSpells(p, next.filter(Boolean));
              ui.sfx('click');
              m.close();
              done();
            },
          },
          badge(locked ? '🔒' : d.icon, d.color || '#c77dff', 'lg'),
          h('span.pick-name', null, d.name),
          h('span.pick-sub', null, locked ? unlockText(d.unlock) : at >= 0 ? `Equipped (slot ${at + 1})` : `${d.cooldown}s cooldown`),
        );
      }),
    ),
    actions: [{ label: 'Manage spells', cls: 'ghost', onClick: () => ui.go('spells') }],
  });
}
