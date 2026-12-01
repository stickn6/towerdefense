import { h } from '../dom.js';
import { WORLDS } from '../../data/worlds.js';
import { endlessLevels } from '../../data/levels/index.js';
import { shell } from './shell.js';
import { openLevelModal } from './campaign.js';
import { miniMap, enemyStrip } from './levelInfo.js';
import { pill } from '../components/widgets.js';

/** Endless maps list with best waves */
export function endlessScreen(ui) {
  const p = ui.app.profile;
  const list = endlessLevels().sort((a, b) => a.world - b.world);
  const { el, body } = shell(ui, { title: 'Endless', subtitle: 'The swarm never stops. Survive as many waves as you can.', icon: '♾️', cls: 'endless' });
  const totalBest = list.reduce((n, l) => n + (p.data.endless[l.id] || 0), 0);
  const cards = list.map((l) => {
    const w = WORLDS[l.world] || WORLDS[0];
    const unlocked = p.isLevelUnlocked(l.id);
    const best = p.data.endless[l.id] || 0;
    return h(
      'div.endless-big' + (unlocked ? '' : '.locked'),
      { style: { '--sky1': w.theme.skyTop, '--sky2': w.theme.skyBottom, '--acc': w.theme.accent } },
      h('div.eb-map', null, miniMap(l, w), unlocked ? null : h('div.eb-lock', null, '🔒')),
      h(
        'div.eb-info',
        null,
        h('div.eb-world', null, `${w.icon} ${w.name}`),
        h('h3.eb-name', null, l.name),
        h('p.eb-desc', null, unlocked ? l.desc || 'Survive as long as you can.' : `Clear the first three levels of ${w.name} to unlock.`),
        unlocked ? enemyStrip(ui, l, { label: 'Swarm' }) : null,
      ),
      h(
        'div.eb-side',
        null,
        h('div.eb-best', null, h('div.eb-best-n', null, best ? String(best) : '—'), h('div.eb-best-l', null, 'Best wave')),
        h('button.btn.primary', { type: 'button', disabled: !unlocked, onclick: () => openLevelModal(ui, l) }, unlocked ? '▶ Play' : 'Locked'),
      ),
    );
  });
  body.append(
    h('div.endless-head', null, pill(`${list.filter((l) => p.isLevelUnlocked(l.id)).length}/${list.length} maps unlocked`, 'cyan'), totalBest ? pill(`Total best waves: ${totalBest}`, 'gold') : null),
    h('div.endless-list', null, cards.length ? cards : h('p.muted', null, 'No endless maps yet.')),
  );
  return { el };
}
