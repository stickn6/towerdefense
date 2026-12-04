import { h } from '../dom.js';
import { shell } from './shell.js';
import { TOWERS } from '../../data/towers.js';
import { ENEMIES } from '../../data/enemies.js';
import { LEVELS } from '../../data/levels/index.js';
import { WORLDS } from '../../data/worlds.js';
import { HeroDefs, SpellDefs } from '../../sim/registry.js';

/** Credits */
export function creditsScreen(ui) {
  const { el, body } = shell(ui, { title: 'Credits', icon: '📜', cls: 'credits' });
  const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const roll = (title, ...lines) => h('div.cr-block', null, h('div.cr-title', null, title), lines.map((l) => h('div.cr-line', null, l)));
  body.append(
    h(
      'div.credits-wrap',
      null,
      h(
        'div.credits-roll.panel',
        null,
        h('div.cr-logo', null, h('div.logo-top', null, 'Aether'), h('div.logo-main', null, 'Bastion')),
        h('p.cr-tag', null, 'A low-poly sky-island tower defense'),
        roll('Design, code & art', 'Built by a team of Claude agents', 'directed by a lead architect'),
        roll('Engine', 'three.js — WebGL rendering', 'Vite — build tooling', 'Everything else: hand-written vanilla JavaScript'),
        roll('Art direction', 'Flat-shaded low-poly models', 'Procedural islands, skies & weather', 'Emissive aether glow with bloom'),
        roll('Audio', 'Procedural WebAudio synthesis — no samples'),
        roll('Typography', 'Cinzel & Inter — SIL Open Font License'),
        roll(
          'Content',
          `${pl(WORLDS.length, 'world')} · ${pl(LEVELS.filter((l) => !l.endless).length, 'level')} · ${pl(LEVELS.filter((l) => l.endless).length, 'endless map')}`,
          `${Object.keys(TOWERS).length} towers with ${Object.keys(TOWERS).length * 5} forms · ${Object.keys(ENEMIES).length} enemies`,
          `${pl(Object.keys(HeroDefs).length, 'hero').replace('heros', 'heroes')} · ${pl(Object.keys(SpellDefs).length, 'spell')}`,
        ),
        roll('Thank you', 'for defending the Core, warden.'),
        h('button.btn.small.ghost.cr-rec', { type: 'button', onclick: () => ui.go('records') }, '📊 View your records'),
      ),
    ),
  );
  return { el };
}
