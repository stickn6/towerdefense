import { h } from '../dom.js';
import { shell } from './shell.js';
import { WORLDS } from '../../data/worlds.js';
import { TOWERS } from '../../data/towers.js';
import { ENEMIES } from '../../data/enemies.js';
import { levelsOfWorld, endlessLevels } from '../../data/levels/index.js';
import { stars, bar } from '../components/widgets.js';
import { enemyIcon } from '../glossary.js';
import { formatNumber, formatTime, levelLabel } from '../format.js';

/** Records: lifetime statistics, campaign bests, endless bests, daily history, favourite towers. */
export function recordsScreen(ui) {
  const p = ui.app.profile;
  const st = p.data.stats;
  const { el, body } = shell(ui, { title: 'Records', subtitle: 'Your legend across the sky-islands', icon: '📊', cls: 'records' });
  const stat = (icon, label, v) => h('div.cr-stat', null, h('span.cr-stat-i', null, icon), h('span.cr-stat-v', null, v), h('span.cr-stat-l', null, label));

  const lifetime = h(
    'section.panel.rec-sec',
    null,
    h('h3.gl-title', null, 'Lifetime'),
    h(
      'div.cr-stats.rec-stats',
      null,
      stat('⚔️', 'Enemies slain', formatNumber(st.kills || 0)),
      stat('👑', 'Bosses felled', formatNumber(st.bossKills || 0)),
      stat('🏰', 'Towers built', formatNumber(st.towersBuilt || 0)),
      stat('💰', 'Gold earned', formatNumber(st.goldEarned || 0)),
      stat('✨', 'Spells cast', formatNumber(st.spellsCast || 0)),
      stat('🏆', 'Victories', formatNumber(st.wins || 0)),
      stat('💀', 'Defeats', formatNumber(st.losses || 0)),
      stat('🩸', 'Leaked', formatNumber(st.leaked || 0)),
      stat('⏱️', 'Time defending', formatTime(st.playTime || 0)),
      stat('★', 'Stars', String(p.totalStars())),
    ),
  );

  const top = (obj, n) =>
    Object.entries(obj || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, n);
  const towerTop = top(st.killsByTower, 5);
  const enemyTop = top(st.killsByType, 5);
  const maxT = towerTop[0]?.[1] || 1;
  const maxE = enemyTop[0]?.[1] || 1;
  const favourites = h(
    'section.panel.rec-sec',
    null,
    h('h3.gl-title', null, 'Favourites'),
    h('div.sect-label', null, 'Deadliest towers'),
    towerTop.length
      ? h(
          'div.rank-list',
          null,
          towerTop.map(([id, n]) => h('div.rank-row', null, h('span.rank-i', null, TOWERS[id]?.icon || '🏰'), h('span.rank-n', null, TOWERS[id]?.name || id), bar(n / maxT, 'gold'), h('b.rank-v', null, formatNumber(n)))),
        )
      : h('p.muted.small', null, 'Win some battles to see your best towers.'),
    h('div.sect-label', null, 'Most slain foes'),
    enemyTop.length
      ? h(
          'div.rank-list',
          null,
          enemyTop.map(([id, n]) => h('div.rank-row', null, h('span.rank-i', null, enemyIcon(id)), h('span.rank-n', null, ENEMIES[id]?.name || id), bar(n / maxE, 'red'), h('b.rank-v', null, formatNumber(n)))),
        )
      : h('p.muted.small', null, 'No foes slain yet.'),
  );

  const campaign = h(
    'section.panel.rec-sec.rec-wide',
    null,
    h('h3.gl-title', null, 'Campaign'),
    WORLDS.map((w, i) => {
      const list = levelsOfWorld(i);
      if (!list.length) return null;
      return h(
        'div.rec-world',
        null,
        h('div.sect-label', null, `${w.icon} ${w.name}`),
        h(
          'table.rec-table',
          null,
          h('tbody', null,
            list.map((l) => {
              const r = p.levelRecord(l.id);
              return h(
                'tr' + (r?.stars ? '' : '.dim'),
                null,
                h('td.rt-l', null, levelLabel(l)),
                h('td.rt-n', null, l.name),
                h('td.rt-s', null, stars(r?.stars || 0, 3, { size: 'sm', heroic: r?.heroic, showHeroicSlot: !!l.challenge })),
                h('td.rt-b', null, r?.best ? `${r.best.lives} ❤ · ${formatTime(r.best.time)}` : '—'),
                h('td.rt-p', null, r?.plays ? `${r.wins || 0}/${r.plays}` : ''),
              );
            }),
          ),
        ),
      );
    }),
  );

  const endless = endlessLevels();
  const dailyKeys = Object.keys(p.data.daily || {}).sort().reverse().slice(0, 10);
  const other = h(
    'section.panel.rec-sec',
    null,
    h('h3.gl-title', null, 'Endless & Daily'),
    h('div.sect-label', null, 'Endless — best wave'),
    endless.length
      ? h('div.rank-list', null, endless.map((l) => h('div.rank-row', null, h('span.rank-i', null, WORLDS[l.world]?.icon || '♾️'), h('span.rank-n', null, l.name), h('b.rank-v', null, p.data.endless[l.id] ? `Wave ${p.data.endless[l.id]}` : '—'))))
      : h('p.muted.small', null, 'No endless maps.'),
    h('div.sect-label', null, 'Recent daily challenges'),
    dailyKeys.length
      ? h('div.rank-list', null, dailyKeys.map((k) => h('div.rank-row', null, h('span.rank-i', null, p.data.daily[k].won ? '✅' : '📅'), h('span.rank-n', null, k), h('b.rank-v', null, p.data.daily[k].won ? 'Conquered' : `Wave ${p.data.daily[k].wave}`))))
      : h('p.muted.small', null, 'No daily challenges attempted yet.'),
  );

  body.append(h('div.records-grid', null, lifetime, favourites, campaign, other));
  return { el };
}
