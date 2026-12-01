import { h, svg, mount } from '../dom.js';
import { WORLDS } from '../../data/worlds.js';
import { levelsOfWorld, endlessLevels } from '../../data/levels/index.js';
import { normalizeWave } from '../../sim/waves.js';
import { stars, toggle, pill } from '../components/widgets.js';
import { tipCard } from '../components/tooltip.js';
import { openModal } from '../components/modal.js';
import { shell } from './shell.js';
import { loadoutRow, difficultyPicker } from './loadout.js';
import { enemyStrip, levelFacts, towerStrip, miniMap } from './levelInfo.js';
import { levelLabel, formatTime } from '../format.js';
import { DIFFICULTY_INFO } from '../glossary.js';

/** map node layout (percent of the map area) for up to 6 levels per world */
const NODE_POS = [
  [9, 70],
  [25, 36],
  [42, 64],
  [58, 30],
  [74, 60],
  [90, 32],
];

/** portrait phones: the road winds downwards instead */
const NODE_POS_V = [
  [28, 9],
  [70, 24],
  [30, 41],
  [70, 57],
  [30, 74],
  [68, 90],
];

export const LEVELS_PER_WORLD = 6;

export function worldStars(profile, w) {
  let got = 0;
  let heroic = 0;
  const list = levelsOfWorld(w);
  for (const l of list) {
    got += profile.stars(l.id);
    if (profile.levelRecord(l.id)?.heroic) heroic++;
  }
  return { got, heroic, max: list.length * 3, count: list.length };
}

function isBossLevel(level) {
  try {
    return (level.waves || []).some((w) => normalizeWave(w).boss);
  } catch {
    return false;
  }
}

/** Campaign world map. params: { world } */
export function campaignScreen(ui, params) {
  const p = ui.app.profile;
  let world = params.world ?? p.nextLevel()?.world ?? 0;
  if (!p.isWorldUnlocked(world)) world = 0;
  const { el, body } = shell(ui, { title: 'Campaign', subtitle: 'Five shattered realms stand between the Hollow and the Core', icon: '🗺️', cls: 'campaign' });
  const tabs = h('nav.world-tabs');
  const mapArea = h('div.world-view');
  body.append(h('div.campaign-layout', null, tabs, mapArea));
  let backdropTimer = null;

  const renderTabs = () => {
    mount(
      tabs,
      WORLDS.map((w, i) => {
        const unlocked = p.isWorldUnlocked(i);
        const count = levelsOfWorld(i).length;
        const st = worldStars(p, i);
        const tab = h(
          'button.world-tab' + (i === world ? '.on' : '') + (unlocked ? '' : '.locked'),
          {
            type: 'button',
            style: { '--acc': w.theme.accent, '--sky1': w.theme.skyTop, '--sky2': w.theme.skyBottom },
            tip: unlocked ? `${w.name} — ${w.subtitle}` : `Locked: clear every level of ${WORLDS[i - 1]?.name || 'the previous world'}`,
            'data-tip-side': 'right',
            onclick: () => {
              if (!unlocked) {
                ui.toast(`Clear ${WORLDS[i - 1]?.name || 'the previous world'} first`, 'error');
                return;
              }
              ui.sfx('click');
              world = i;
              ui.screenParams = { world }; // come back to this world after a level
              renderTabs();
              renderWorld();
              scheduleBackdrop();
            },
          },
          h('span.world-tab-icon', null, unlocked ? w.icon : '🔒'),
          h(
            'span.world-tab-text',
            null,
            h('span.world-tab-num', null, `World ${i + 1}`),
            h('span.world-tab-name', null, w.name),
            unlocked && count ? h('span.world-tab-stars', null, `★ ${st.got}/${st.max}`, st.heroic ? h('span.heroic-n', null, ` ✦${st.heroic}`) : null) : h('span.world-tab-stars.muted', null, count ? 'Locked' : 'Coming soon'),
          ),
        );
        return tab;
      }),
    );
  };

  const renderWorld = () => {
    const POS = window.innerWidth < 700 && window.innerHeight > window.innerWidth ? NODE_POS_V : NODE_POS;
    const w = WORLDS[world];
    const list = levelsOfWorld(world);
    const st = worldStars(p, world);
    const th = w.theme;
    const nodesWrap = h('div.map-nodes');
    const pathSvg = svg('svg', { class: 'map-path', viewBox: '0 0 100 100', preserveAspectRatio: 'none' });
    // full road (faint) through every slot, solid up to the last unlocked node
    let lastOpen = -1;
    list.forEach((l, i) => {
      if (p.isLevelUnlocked(l.id)) lastOpen = i;
    });
    const vertical = POS === NODE_POS_V;
    const road = curve(POS.slice(0, LEVELS_PER_WORLD), vertical);
    pathSvg.append(svg('path', { d: road, class: 'road-bg' }), svg('path', { d: road, class: 'road-dash' }));
    if (lastOpen > 0) pathSvg.append(svg('path', { d: curve(POS.slice(0, lastOpen + 1), vertical), class: 'road-done' }));

    POS.slice(0, LEVELS_PER_WORLD).forEach(([x, y], i) => {
      const l = list[i];
      if (!l) {
        nodesWrap.append(h('div.level-node.placeholder', { style: { left: x + '%', top: y + '%' }, tip: 'More levels are on the way' }, h('span.node-num', null, '·')));
        return;
      }
      const unlocked = p.isLevelUnlocked(l.id);
      const s = p.stars(l.id);
      const rec = p.levelRecord(l.id);
      const isNext = unlocked && !s;
      const boss = isBossLevel(l);
      nodesWrap.append(
        h(
          'button.level-node' + (unlocked ? '' : '.locked') + (s ? '.cleared' : '') + (isNext ? '.next' : '') + (boss ? '.boss' : '') + (rec?.heroic ? '.heroic' : ''),
          {
            type: 'button',
            style: { left: x + '%', top: y + '%', '--i': i },
            tip: () =>
              tipCard({
                title: `${levelLabel(l)} · ${l.name}`,
                icon: boss ? '💀' : w.icon,
                sub: unlocked ? (s ? `Best: ${'★'.repeat(s)}${rec?.heroic ? ' + Heroic' : ''}` : 'Not yet cleared') : 'Locked — clear the previous level',
                lines: [l.desc].filter(Boolean),
              }),
            onclick: () => {
              if (!unlocked) {
                ui.toast('Clear the previous level to unlock', 'error');
                return;
              }
              openLevelModal(ui, l);
            },
          },
          h('span.node-ring'),
          h('span.node-num', null, unlocked ? String(i + 1) : '🔒'),
          boss ? h('span.node-boss', null, '💀') : null,
          h('span.node-stars', null, stars(s, 3, { size: 'sm', heroic: rec?.heroic })),
          h('span.node-name', null, l.name),
        ),
      );
    });

    const endless = endlessLevels().filter((l) => l.world === world);
    const endlessEl = endless.length
      ? h(
          'div.world-endless',
          null,
          endless.map((l) => {
            const unlocked = p.isLevelUnlocked(l.id);
            const best = p.data.endless[l.id] || 0;
            return h(
              'button.endless-card' + (unlocked ? '' : '.locked'),
              {
                type: 'button',
                tip: unlocked ? l.desc : 'Clear the first three levels of this world to unlock',
                onclick: () => (unlocked ? openLevelModal(ui, l) : ui.toast('Clear the first 3 levels of this world to unlock', 'error')),
              },
              h('span.endless-icon', null, unlocked ? '♾️' : '🔒'),
              h('span.endless-text', null, h('span.endless-name', null, l.name), h('span.endless-sub', null, unlocked ? (best ? `Best: wave ${best}` : 'Endless survival') : 'Locked')),
            );
          }),
        )
      : null;

    mount(
      mapArea,
      h(
        'div.world-banner',
        { style: { '--acc': th.accent } },
        h('div.world-banner-icon', null, w.icon),
        h(
          'div.world-banner-text',
          null,
          h('div.world-banner-kicker', null, `World ${world + 1} · ${w.subtitle}`),
          h('h2.world-banner-name', null, w.name),
          h('p.world-banner-desc', null, w.desc),
        ),
        h(
          'div.world-banner-prog',
          null,
          h('div.wbp-stars', null, h('span.gold-text', null, '★'), ` ${st.got} / ${st.max || LEVELS_PER_WORLD * 3}`),
          st.heroic ? h('div.wbp-heroic', null, `✦ ${st.heroic} heroic`) : null,
          h('div.wbp-bar', null, h('div.wbp-fill', { style: { width: `${st.max ? (st.got / st.max) * 100 : 0}%` } })),
        ),
      ),
      h(
        'div.world-map' + (vertical ? '.vertical' : ''),
        { style: { '--sky1': th.skyTop, '--sky2': th.skyBottom, '--grass': th.grass, '--grass2': th.grass2, '--cliff': th.cliff, '--acc': th.accent, '--path': th.path } },
        h('div.map-deco', null, islands()),
        pathSvg,
        nodesWrap,
        list.length === 0 ? h('div.map-empty', null, h('div.map-empty-icon', null, '🛠️'), h('div', null, 'The wardens are still charting these islands.'), h('div.muted', null, 'New levels coming soon.')) : null,
      ),
      endlessEl,
    );
  };

  const scheduleBackdrop = () => {
    clearTimeout(backdropTimer);
    backdropTimer = setTimeout(() => {
      const list = levelsOfWorld(world);
      const lvl = list[Math.min(list.length - 1, 2)];
      const cur = ui.app.backdrop?.game?.level;
      if (lvl && cur && cur.world !== world && !ui.app.game) ui.app.startBackdrop(lvl.id);
    }, 450);
  };

  renderTabs();
  renderWorld();
  scheduleBackdrop();
  return {
    el,
    destroy() {
      clearTimeout(backdropTimer);
    },
    onKey(e) {
      const dir = e.code === 'ArrowDown' || e.code === 'PageDown' ? 1 : e.code === 'ArrowUp' || e.code === 'PageUp' ? -1 : 0;
      if (!dir) return false;
      const n = world + dir;
      if (n >= 0 && n < WORLDS.length && p.isWorldUnlocked(n)) {
        world = n;
        ui.screenParams = { world };
        renderTabs();
        renderWorld();
        scheduleBackdrop();
      }
      return true;
    },
  };
}

/** smooth curve through percentage points (horizontal or vertical tangents) */
function curve(pts, vertical = false) {
  if (!pts.length) return '';
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    if (vertical) {
      const my = (y1 - y0) * 0.5;
      d += ` C ${x0} ${y0 + my}, ${x1} ${y1 - my}, ${x1} ${y1}`;
    } else {
      const mx = (x1 - x0) * 0.5;
      d += ` C ${x0 + mx} ${y0}, ${x1 - mx} ${y1}, ${x1} ${y1}`;
    }
  }
  return d;
}

function islands() {
  const out = [];
  const spots = [
    [6, 18, 1.1],
    [33, 84, 0.8],
    [50, 12, 0.7],
    [68, 86, 1.2],
    [86, 76, 0.7],
    [96, 10, 0.9],
  ];
  for (const [x, y, s] of spots) out.push(h('span.isle', { style: { left: x + '%', top: y + '%', '--s': s } }));
  for (let i = 0; i < 5; i++) out.push(h('span.cloud', { style: { top: 8 + i * 19 + '%', '--d': 40 + i * 13 + 's', '--o': i * -9 + 's' } }));
  return out;
}

// --------------------------------------------------------------------------- level detail
export function openLevelModal(ui, level) {
  const app = ui.app;
  const p = app.profile;
  const w = WORLDS[level.world] || WORLDS[0];
  const rec = p.levelRecord(level.id);
  const s = p.stars(level.id);
  let difficulty = ui.session.difficulty || p.settings.difficulty || 'normal';
  const ch = level.challenge;
  const heroicUnlocked = s >= 3;
  let heroic = !!(ui.session.heroic && heroicUnlocked && ch);
  const dyn = h('div.level-dyn');
  const loadout = loadoutRow(ui);
  const renderDyn = () => {
    const mods = p.buildMods(level, { difficulty, heroic });
    mount(dyn, levelFacts(level, mods), h('div.sect-label', null, 'Towers'), towerStrip(level, mods));
  };
  renderDyn();

  const best = level.endless
    ? h('div.best-row', null, pill(p.data.endless[level.id] ? `Best: wave ${p.data.endless[level.id]}` : 'No record yet', 'gold'))
    : h(
        'div.best-row',
        null,
        stars(s, 3, { size: 'md', heroic: rec?.heroic, showHeroicSlot: !!ch }),
        rec?.best ? pill(`Best: ${rec.best.lives} lives · ${formatTime(rec.best.time)}`, 'cyan') : null,
        rec?.plays ? pill(`${rec.wins || 0}/${rec.plays} wins`, '') : pill('First attempt', ''),
      );

  const heroicEl = ch
    ? h(
        'div.heroic-box' + (heroicUnlocked ? '' : '.locked') + (heroic ? '.on' : ''),
        null,
        h('div.heroic-head', null, h('span.heroic-icon', null, '✦'), h('div.heroic-titles', null, h('div.heroic-k', null, 'Heroic challenge'), h('div.heroic-name', null, ch.name || 'Heroic')),
          heroicUnlocked
            ? toggle(heroic, (v) => {
                heroic = v;
                ui.session.heroic = v;
                heroicEl.classList.toggle('on', v);
                ui.sfx('click');
                renderDyn();
              })
            : pill('🔒 3 ★ required', 'violet')),
        h('div.heroic-desc', null, ch.desc || ''),
        rec?.heroic ? h('div.heroic-done', null, '✦ Completed') : h('div.heroic-reward', null, 'Reward: +1 bonus star'),
      )
    : null;

  const diffDesc = h('div.diff-desc.muted', null, DIFFICULTY_INFO[difficulty]?.desc || '');
  const body = h(
    'div.level-detail',
    null,
    h(
      'div.level-top',
      null,
      miniMap(level, w),
      h(
        'div.level-top-info',
        null,
        h('p.level-desc', null, level.desc || ''),
        best,
        enemyStrip(ui, level),
      ),
    ),
    dyn,
    h('div.sect-label', null, 'Difficulty'),
    h(
      'div.diff-row',
      null,
      difficultyPicker(difficulty, (v) => {
        difficulty = v;
        ui.session.difficulty = v;
        diffDesc.textContent = DIFFICULTY_INFO[v]?.desc || '';
        renderDyn();
      }),
    ),
    diffDesc,
    heroicEl,
    h('div.sect-label', null, 'Loadout'),
    loadout.el,
  );

  openModal(ui, {
    title: level.name,
    subtitle: level.endless ? `${w.icon} ${w.name} · Endless` : `${w.icon} ${w.name} · Level ${levelLabel(level)}`,
    icon: level.endless ? '♾️' : isBossLevel(level) ? '💀' : w.icon,
    cls: 'level-modal',
    body,
    actions: [
      { label: 'Back', cls: 'ghost' },
      {
        label: s ? 'Play Again' : 'Play',
        icon: '⚔️',
        cls: 'primary big',
        onClick: () => {
          const lo = loadout.get();
          ui.play(level.id, { difficulty, heroic: heroic && heroicUnlocked, heroId: lo.heroId, spells: lo.spells });
        },
      },
    ],
    onKey(e) {
      if (e.code === 'Enter') {
        const lo = loadout.get();
        ui.play(level.id, { difficulty, heroic: heroic && heroicUnlocked, heroId: lo.heroId, spells: lo.spells });
        return true;
      }
      return false;
    },
  });
}
