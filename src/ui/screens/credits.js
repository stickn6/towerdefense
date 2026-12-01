import { h } from '../dom.js';
import { shell } from './shell.js';
import { TOWERS } from '../../data/towers.js';
import { ENEMIES } from '../../data/enemies.js';
import { LEVELS } from '../../data/levels/index.js';
import { WORLDS } from '../../data/worlds.js';
import { HeroDefs, SpellDefs } from '../../sim/registry.js';
import { formatNumber, formatTime } from '../format.js';

/** Credits + lifetime statistics */
export function creditsScreen(ui) {
  const p = ui.app.profile;
  const st = p.data.stats;
  const { el, body } = shell(ui, { title: 'Credits', icon: '📜', cls: 'credits' });
  const roll = (title, ...lines) => h('div.cr-block', null, h('div.cr-title', null, title), lines.map((l) => h('div.cr-line', null, l)));
  const stat = (icon, label, v) => h('div.cr-stat', null, h('span.cr-stat-i', null, icon), h('span.cr-stat-v', null, v), h('span.cr-stat-l', null, label));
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
        roll('Typography', 'Cinzel & Inter (Google Fonts)'),
        roll(
          'Content',
          `${WORLDS.length} worlds · ${LEVELS.filter((l) => !l.endless).length} levels · ${LEVELS.filter((l) => l.endless).length} endless maps`,
          `${Object.keys(TOWERS).length} towers with ${Object.keys(TOWERS).length * 5} forms · ${Object.keys(ENEMIES).length} enemies`,
          `${Object.keys(HeroDefs).length} heroes · ${Object.keys(SpellDefs).length} spells`,
        ),
        roll('Thank you', 'for defending the Core, warden.'),
      ),
      h(
        'div.credits-stats.panel',
        null,
        h('h3.gl-title', null, 'Your legend'),
        h(
          'div.cr-stats',
          null,
          stat('⚔️', 'Enemies slain', formatNumber(st.kills || 0)),
          stat('👑', 'Bosses felled', formatNumber(st.bossKills || 0)),
          stat('🏰', 'Towers built', formatNumber(st.towersBuilt || 0)),
          stat('💰', 'Gold earned', formatNumber(st.goldEarned || 0)),
          stat('✨', 'Spells cast', formatNumber(st.spellsCast || 0)),
          stat('🏆', 'Victories', formatNumber(st.wins || 0)),
          stat('💀', 'Defeats', formatNumber(st.losses || 0)),
          stat('⏱️', 'Time defending', formatTime(st.playTime || 0)),
          stat('★', 'Stars', String(p.totalStars())),
        ),
      ),
    ),
  );
  return { el };
}
