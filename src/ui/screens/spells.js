import { h, mount } from '../dom.js';
import { SpellDefs } from '../../sim/registry.js';
import { shell } from './shell.js';
import { spellList, equippedSpells, setSpells, MAX_SPELLS, spellTip, profileSpellPower } from './loadout.js';
import { spellLines } from '../format.js';
import { pill } from '../components/widgets.js';
import { unlockText } from '../unlocks.js';

const SLOT_KEYS = ['Z', 'X', 'C'];

/** Spell loadout: equip up to 3 spells. */
export function spellsScreen(ui) {
  const p = ui.app.profile;
  const list = spellList();
  const { el, body } = shell(ui, { title: 'Spells', subtitle: `Equip up to ${MAX_SPELLS} spells — cast them in battle with Z, X and C`, icon: '✨', cls: 'spells' });
  let slot = Math.min(equippedSpells(p).length, MAX_SPELLS - 1);
  const slotsEl = h('div.spell-slots');
  const grid = h('div.spell-grid');

  const power = profileSpellPower(p);
  const render = () => {
    const eq = equippedSpells(p);
    if (slot >= MAX_SPELLS) slot = 0;
    mount(
      slotsEl,
      Array.from({ length: MAX_SPELLS }, (_, i) => {
        const d = SpellDefs[eq[i]];
        return h(
          'button.spell-slot' + (i === slot ? '.on' : '') + (d ? '' : '.empty'),
          {
            type: 'button',
            style: d ? { '--c': d.color || '#c77dff' } : null,
            tip: d ? () => spellTip(d, p) : 'Empty slot',
            onclick: () => {
              ui.sfx('click');
              if (slot === i && d) {
                eq.splice(i, 1);
                setSpells(p, eq);
              }
              slot = i;
              render();
            },
          },
          h('span.slot-key', null, SLOT_KEYS[i]),
          h('span.slot-icon', null, d ? d.icon : '+'),
          h('span.slot-name', null, d ? d.name : 'Empty'),
          d && slot === i ? h('span.slot-hint', null, 'click again to remove') : null,
        );
      }),
    );
    mount(
      grid,
      list.map((d) => {
        const locked = !p.isUnlocked(d.unlock);
        const at = eq.indexOf(d.id);
        return h(
          'button.spell-card' + (locked ? '.locked' : '') + (at >= 0 ? '.equipped' : ''),
          {
            type: 'button',
            disabled: locked,
            style: { '--c': d.color || '#c77dff' },
            onclick: () => {
              if (locked) return;
              ui.sfx('click');
              // equipped -> unequip; free slot -> append; full -> replace the selected slot
              const next = eq.slice();
              if (at >= 0) next.splice(at, 1);
              else if (next.length < MAX_SPELLS) next.push(d.id);
              else next[slot] = d.id;
              setSpells(p, next);
              if (next.length < MAX_SPELLS) slot = next.length;
              render();
            },
          },
          h('div.sc-icon', null, locked ? '🔒' : d.icon),
          h('div.sc-name', null, d.name),
          h('div.sc-meta', null, pill(`⏱ ${d.cooldown}s`, ''), d.radius ? pill(`◎ ${d.radius}`, '') : null, at >= 0 ? pill(`Slot ${SLOT_KEYS[at]}`, 'cyan') : null),
          h('div.sc-desc', null, locked ? unlockText(d.unlock) : d.desc || ''),
          !locked && spellLines(d, power).length ? h('ul.sc-lines', null, spellLines(d, power).map((l) => h('li', null, l))) : null,
        );
      }),
    );
  };
  render();
  body.append(h('div.spells-wrap', null, h('div.sect-label.center', null, 'Equipped'), slotsEl, h('div.sect-label.center', null, 'Spellbook'), grid));
  return { el };
}
