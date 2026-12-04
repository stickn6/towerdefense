import { h, mount, isTouch } from '../dom.js';
import { TOWERS, TOWER_ORDER } from '../../data/towers.js';
import { ENEMIES } from '../../data/enemies.js';
import { WORLDS } from '../../data/worlds.js';
import { DAMAGE_TYPES, DAMAGE_TYPE_INFO, NODE_BONUS } from '../../sim/constants.js';
import { shell } from './shell.js';
import { segmented, pill } from '../components/widgets.js';
import { towerKeyStats, describeTower, defStats, num, pct } from '../format.js';
import { enemyIcon, abilityInfo, STATUS_INFO, DAMAGE_DESC } from '../glossary.js';
import { portrait } from '../portraits.js';

/** Codex: towers (all tiers & branches), enemies (unlocked when seen), glossary. params: { tab, id } */
export function codexScreen(ui, params) {
  const p = ui.app.profile;
  let tab = params.tab || 'towers';
  const content = h('div.codex-content');
  const seenCount = Object.keys(ENEMIES).filter((id) => p.hasSeen('enemies', id)).length;
  const tabs = segmented(
    [
      { value: 'towers', label: 'Towers', icon: '🏰' },
      { value: 'enemies', label: `Bestiary ${seenCount}/${Object.keys(ENEMIES).length}`, icon: '👾' },
      { value: 'glossary', label: 'Mechanics', icon: '📘' },
    ],
    tab,
    (v) => {
      tab = v;
      ui.sfx('click');
      render();
    },
    'codex-tabs',
  );
  const { el, body } = shell(ui, { title: 'Codex', subtitle: 'Everything a warden should know', icon: '📖', cls: 'codex', extra: tabs });
  body.append(content);
  let towerSel = params.tab === 'towers' && TOWERS[params.id] ? params.id : TOWER_ORDER[0];
  let enemySel = params.tab === 'enemies' && ENEMIES[params.id] ? params.id : null;

  const render = () => {
    if (tab === 'towers') renderTowers();
    else if (tab === 'enemies') renderEnemies();
    else renderGlossary();
  };

  // ---------------------------------------------------------------- towers
  const renderTowers = () => {
    const list = h(
      'div.codex-list',
      null,
      TOWER_ORDER.filter((id) => TOWERS[id]).map((id) => {
        const d = TOWERS[id];
        return h(
          'button.codex-item' + (id === towerSel ? '.on' : ''),
          { type: 'button', style: { '--c': d.color }, onclick: () => ((towerSel = id), ui.sfx('click'), renderTowers()) },
          h('span.ci-icon', null, d.icon),
          h('span.ci-name', null, d.name),
          d.hotkey ? h('kbd', null, d.hotkey.toUpperCase()) : null,
        );
      }),
    );
    mount(content, h('div.split.codex-split', null, h('div.split-list', null, list), h('div.split-detail', null, towerDetail(TOWERS[towerSel]))));
  };

  const towerDetail = (d) => {
    const dt = DAMAGE_TYPE_INFO[d.damageType] || DAMAGE_TYPE_INFO.physical;
    const passive = d.behavior === 'economy' || d.behavior === 'support';
    let cum = 0;
    const tiers = d.tiers.map((t, i) => {
      cum += t.cost;
      return levelCard(d, `Tier ${i + 1}`, t.name || d.name, t.cost, cum, defStats(d, i + 1), i + 1, null, null);
    });
    const branches = ['a', 'b'].map((k) => {
      const b = d.branches?.[k];
      if (!b) return null;
      return levelCard(d, `Path ${k.toUpperCase()}`, b.name, b.cost, cum + b.cost, defStats(d, 3, k), 3, k, b.desc);
    });
    return h(
      'div.codex-detail.panel',
      null,
      h(
        'div.cd-head',
        { style: { '--c': d.color } },
        portrait('tower', d.id, { size: 120, fallback: d.icon, tier: 3 }),
        h(
          'div.cd-titles',
          null,
          h('h2.cd-name', null, d.name),
          h('div.cd-role', null, d.role),
          h(
            'div.cd-tags',
            null,
            passive ? pill('Non-attacking', '') : pill(`${dt.icon} ${dt.name}`, '', DAMAGE_DESC[d.damageType]),
            !passive ? pill(d.targets?.air && d.targets?.ground ? 'Ground + Air' : d.targets?.air ? 'Air only' : 'Ground only', d.targets?.air ? 'cyan' : '') : null,
            d.hotkey ? pill(`Hotkey ${d.hotkey.toUpperCase()}`, '') : null,
            d.limit ? pill(`Max ${d.limit} per map`, 'red') : null,
            pill(`💰 ${d.tiers[0].cost}`, 'gold'),
          ),
          h('p.cd-desc', null, d.desc),
        ),
      ),
      h('div.sect-label', null, 'Upgrade path'),
      h('div.tier-track', null, tiers),
      h('div.sect-label', null, 'Specializations (choose one at tier 3)'),
      h('div.branch-track', null, branches),
    );
  };

  const levelCard = (d, kicker, name, cost, total, stats, tier, branch, desc) => {
    const fake = { def: d, stats, tier, branch, level: branch ? 4 : tier, state: {}, totalSpent: total };
    const lines = describeTower(fake);
    return h(
      'div.level-card' + (branch ? '.branch' : ''),
      null,
      h('div.lc-head', null, portrait('tower', d.id, { size: 54, fallback: d.icon, tier, branch }), h('div', null, h('div.lc-kicker', null, kicker), h('div.lc-name', null, name))),
      h('div.lc-cost', null, `💰 ${cost}`, h('span.muted', null, ` · total ${total}`)),
      desc ? h('div.lc-desc', null, desc) : null,
      h(
        'div.lc-stats',
        null,
        towerKeyStats(d, stats).map((s) => h('div.lc-stat', null, h('span', null, `${s.icon} ${s.label}`), h('b', null, s.text))),
      ),
      lines.length ? h('ul.lc-lines', null, lines.map((l) => h('li', null, l))) : null,
    );
  };

  // ---------------------------------------------------------------- enemies
  const renderEnemies = () => {
    const groups = WORLDS.map((w, i) => ({ w, list: Object.values(ENEMIES).filter((e) => (e.world ?? 0) === i) }));
    const grid = h(
      'div.bestiary',
      null,
      groups.map(({ w, list }) =>
        list.length
          ? h(
              'section.best-group',
              null,
              h('div.sect-label', null, `${w.icon} ${w.name}`),
              h(
                'div.best-grid',
                null,
                list.map((e) => {
                  const seen = p.hasSeen('enemies', e.id);
                  return h(
                    'button.best-card' + (seen ? '' : '.unseen') + (e.boss ? '.boss' : '') + (enemySel === e.id ? '.on' : ''),
                    { type: 'button', style: { '--c': e.color || '#999' }, onclick: () => ((enemySel = e.id), ui.sfx('click'), renderEnemies()) },
                    portrait('enemy', e.id, { size: 64, fallback: seen ? enemyIcon(e.id) : '?', silhouette: !seen }),
                    h('span.bc-name', null, seen ? e.name : '???'),
                    e.boss ? h('span.bc-boss', null, 'BOSS') : null,
                  );
                }),
              ),
            )
          : null,
      ),
    );
    const detail = enemySel ? enemyDetail(ENEMIES[enemySel]) : h('div.codex-detail.panel.empty', null, h('div.empty-icon', null, '👁️'), h('p', null, 'Select a creature to study it.'), h('p.muted', null, 'Enemies are revealed in the bestiary once you meet them in battle.'));
    mount(content, h('div.split.bestiary-split', null, h('div.split-list', null, grid), h('div.split-detail', null, detail)));
  };

  const enemyDetail = (e) => {
    if (!p.hasSeen('enemies', e.id))
      return h(
        'div.codex-detail.panel.empty',
        null,
        portrait('enemy', e.id, { size: 140, fallback: '?', silhouette: true }),
        h('h3', null, 'Unknown creature'),
        h('p.muted', null, `Encountered in ${WORLDS[e.world ?? 0]?.name || 'the campaign'}. Meet it in battle to reveal its secrets.`),
      );
    const traits = [];
    if (e.boss) traits.push(pill('Boss', 'red'));
    if (e.flying) traits.push(pill('Flying', 'cyan', 'Ignores the road. Only anti-air towers can hit it.'));
    if (e.stealth) traits.push(pill('Stealth', 'violet', 'Invisible until revealed by a Beacon.'));
    if (e.shield) traits.push(pill(`Shield ${e.shield}`, 'cyan'));
    if (e.armor >= 0.3) traits.push(pill('Armored', 'gold'));
    if (e.ccResist) traits.push(pill(`CC resist ${pct(e.ccResist)}`, ''));
    for (const im of e.immune || []) traits.push(pill(`Immune: ${STATUS_INFO[im]?.name || im}`, 'red'));
    const resRows = DAMAGE_TYPES.filter((t) => t !== 'true').map((t) => {
      const info = DAMAGE_TYPE_INFO[t];
      const v = t === 'physical' ? e.armor || 0 : e.resist?.[t] || 0;
      return h(
        'div.res-row' + (v < 0 ? '.weak' : v > 0 ? '.strong' : ''),
        null,
        h('span.res-l', { style: { color: info.color } }, `${info.icon} ${info.name}`),
        h('div.res-bar', null, h('div.res-fill', { style: { width: `${Math.min(100, Math.abs(v) * 100)}%`, background: v < 0 ? '#6bff9a' : info.color } })),
        h('span.res-v', null, v === 0 ? '—' : v < 0 ? `+${Math.round(-v * 100)}% dmg` : `-${Math.round(v * 100)}%`),
      );
    });
    return h(
      'div.codex-detail.panel',
      null,
      h(
        'div.cd-head',
        { style: { '--c': e.color } },
        portrait('enemy', e.id, { size: 130, fallback: enemyIcon(e.id) }),
        h('div.cd-titles', null, h('div.cd-kicker', null, `${WORLDS[e.world ?? 0]?.icon || ''} ${WORLDS[e.world ?? 0]?.name || ''}`), h('h2.cd-name', null, e.name), h('div.cd-tags', null, traits), h('p.cd-desc', null, e.desc || '')),
      ),
      h(
        'div.enemy-stats',
        null,
        stat('❤️', 'Health', num(e.hp)),
        stat('👣', 'Speed', num(e.speed, 2)),
        stat('🛡️', 'Armor', pct(e.armor || 0)),
        stat('💰', 'Bounty', String(e.bounty)),
        stat('💎', 'Life cost', String(e.lifeCost ?? 1)),
        e.boss || e.xp ? stat('✨', 'Hero XP', String(e.xp ?? Math.max(1, Math.round(e.hp / 12)))) : null,
      ),
      h('div.sect-label', null, 'Resistances'),
      h('div.res-table', null, resRows),
      e.abilities?.length
        ? h(
            'div',
            null,
            h('div.sect-label', null, 'Abilities'),
            h(
              'div.ability-list',
              null,
              e.abilities.map((a) => {
                const ai = abilityInfo(a);
                return h('div.ab-item', null, h('span.ab-icon', null, ai.icon), h('div', null, h('div.ab-name', null, ai.name), ai.text ? h('div.ab-text', null, ai.text) : null));
              }),
            ),
          )
        : null,
      e.counter ? h('div.counter-tip', null, h('span', null, '💡 '), e.counter) : null,
      p.data.stats.killsByType?.[e.id] ? h('div.muted.small', null, `Defeated ${p.data.stats.killsByType[e.id]} times.`) : null,
    );
  };

  const stat = (icon, label, value) => h('div.es', null, h('span.es-icon', null, icon), h('span.es-v', null, value), h('span.es-l', null, label));

  // ---------------------------------------------------------------- glossary
  const renderGlossary = () => {
    mount(
      content,
      h(
        'div.glossary',
        null,
        h(
          'section.panel.gl-sec',
          null,
          h('h3.gl-title', null, 'Damage types'),
          h(
            'div.gl-grid',
            null,
            DAMAGE_TYPES.map((t) => {
              const i = DAMAGE_TYPE_INFO[t];
              return h('div.gl-item', { style: { '--c': i.color } }, h('span.gl-icon', null, i.icon), h('div', null, h('div.gl-name', null, i.name), h('div.gl-desc', null, DAMAGE_DESC[t] || '')));
            }),
          ),
        ),
        h(
          'section.panel.gl-sec',
          null,
          h('h3.gl-title', null, 'Status effects'),
          h(
            'div.gl-grid',
            null,
            Object.entries(STATUS_INFO).map(([, s]) => h('div.gl-item', { style: { '--c': s.color } }, h('span.gl-icon', null, s.icon), h('div', null, h('div.gl-name', null, s.name), h('div.gl-desc', null, s.desc)))),
          ),
        ),
        h(
          'section.panel.gl-sec',
          null,
          h('h3.gl-title', null, 'Battlefield'),
          h(
            'div.gl-grid',
            null,
            [
              ['💠', 'Power nodes', `Glowing tiles. Towers built on them deal +${Math.round((NODE_BONUS.damage - 1) * 100)}% damage and gain +${Math.round((NODE_BONUS.range - 1) * 100)}% range.`],
              ['🛡️', 'Armor', 'Reduces physical damage by its percentage. Shred and armor pierce cut through it.'],
              ['🔵', 'Shields', 'Absorb damage before health. Some recharge if left alone.'],
              ['🪽', 'Flying', 'Flyers ignore the road and can only be hit by anti-air towers, heroes and spells.'],
              ['🌫️', 'Stealth', 'Invisible enemies cannot be targeted until a Beacon or spell reveals them. Splash still hurts them.'],
              ['👑', 'Bosses', 'Huge health pools, special phases and crowd-control resistance. They cost many lives if they leak.'],
              ['⏩', 'Early waves', 'Call the next wave before the countdown ends for bonus gold.'],
              ['★', 'Stars', 'Win with 90%+ lives for 3 stars. Heroic challenges grant a bonus star. Spend stars on upgrades.'],
            ].map(([icon, name, desc]) => h('div.gl-item', null, h('span.gl-icon', null, icon), h('div', null, h('div.gl-name', null, name), h('div.gl-desc', null, desc)))),
          ),
        ),
        h(
          'section.panel.gl-sec',
          null,
          h('h3.gl-title', null, 'Controls'),
          isTouch()
            ? h(
                'div.keys-grid',
                null,
                [
                  ['Tap card + tap tile', 'Build a tower'],
                  ['Tap tower', 'Upgrade, sell, targeting'],
                  ['Tap portrait, tap map', 'Move your hero'],
                  ['Tap spell + tap map', 'Cast a spell'],
                  ['Drag', 'Pan camera'],
                  ['Pinch', 'Zoom'],
                  ['Long-press', 'Details'],
                ].map(([k, v]) => h('div.key-row', null, h('span.key-k', null, h('b', null, k)), h('span.key-v', null, v))),
              )
            : h(
                'div.keys-grid',
                null,
                [
                  ['1-0 - = B', 'Build towers'],
                  ['Z X C', 'Cast spells'],
                  ['R', 'Hero ability'],
                  ['H', 'Select hero'],
                  ['U', 'Upgrade selected'],
                  ['Del', 'Sell selected'],
                  ['T', 'Cycle targeting'],
                  ['N', 'Call next wave'],
                  ['F', 'Cycle game speed'],
                  ['Space', 'Pause'],
                  ['Esc', 'Cancel / menu'],
                  ['WASD', 'Pan camera'],
                  ['Q E', 'Rotate camera'],
                  ['Wheel', 'Zoom'],
                  ['Shift+click', 'Keep building'],
                  ['Right-click', 'Cancel'],
                ].map(([k, v]) => h('div.key-row', null, h('span.key-k', null, k.split(' ').map((x) => h('kbd', null, x))), h('span.key-v', null, v))),
              ),
        ),
      ),
    );
  };

  render();
  return { el };
}

