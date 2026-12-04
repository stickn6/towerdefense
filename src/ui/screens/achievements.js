import { h, mount } from '../dom.js';
import { ACHIEVEMENTS, ACHIEVEMENT_CATEGORIES } from '../../meta/achievements.js';
import { shell } from './shell.js';
import { bar, segmented } from '../components/widgets.js';
import { formatNumber } from '../format.js';
import { titleCase } from '../glossary.js';

/**
 * Progress of an achievement if its definition (or the tracker) exposes one:
 *   def.progress(profile, app) -> 0..1 | { value, target }      or      app.achievements.progress(id | def)
 *   or def.stat + def.target (reads profile.data.stats[stat])
 * Returns { frac, text } or null.
 */
export function achievementProgress(app, def) {
  let r = null;
  try {
    if (typeof def.progress === 'function') r = def.progress(app.profile, app);
    else if (typeof app.achievements?.progress === 'function') r = app.achievements.progress(def.id, def);
    else if (def.stat && def.target) r = { value: app.profile.data.stats?.[def.stat] || 0, target: def.target };
  } catch {
    r = null;
  }
  if (r == null) return null;
  if (typeof r === 'number') return { frac: Math.max(0, Math.min(1, r)), text: `${Math.round(r * 100)}%` };
  if (typeof r === 'object' && r.target > 0) {
    const v = Math.min(r.value || 0, r.target);
    return { frac: v / r.target, text: `${formatNumber(v)} / ${formatNumber(r.target)}` };
  }
  return null;
}

/** Achievements grid with unlocked state, progress and rewards. */
export function achievementsScreen(ui) {
  const app = ui.app;
  const p = app.profile;
  let filter = 'all';
  const done = ACHIEVEMENTS.filter((a) => p.data.achievements[a.id]).length;
  const grid = h('div.ach-grid');
  const filt = segmented(
    [
      { value: 'all', label: 'All' },
      { value: 'done', label: 'Unlocked' },
      { value: 'todo', label: 'Locked' },
    ],
    filter,
    (v) => {
      filter = v;
      render();
    },
  );
  const { el, body } = shell(ui, { title: 'Feats', subtitle: `${done} of ${ACHIEVEMENTS.length} achievements unlocked`, icon: '🏆', cls: 'achievements', extra: filt });
  const total = bar(ACHIEVEMENTS.length ? done / ACHIEVEMENTS.length : 0, 'gold');
  body.append(h('div.ach-summary', null, h('span.ach-sum-n', null, `${Math.round((done / Math.max(1, ACHIEVEMENTS.length)) * 100)}%`), total), grid);

  const render = () => {
    const list = ACHIEVEMENTS.filter((a) => {
      const got = !!p.data.achievements[a.id];
      return filter === 'all' || (filter === 'done' ? got : !got);
    }).sort((a, b) => !!p.data.achievements[b.id] - !!p.data.achievements[a.id]);
    const card = (a) => {
      const at = p.data.achievements[a.id];
      const hidden = a.hidden && !at;
      const prog = !at && !hidden ? achievementProgress(app, a) : null;
      return h(
        'div.ach-card' + (at ? '.done' : '') + (hidden ? '.hidden' : ''),
        null,
        h('div.ach-card-icon', null, hidden ? '❔' : a.icon || '🏆'),
        h(
          'div.ach-card-text',
          null,
          h('div.ach-card-name', null, hidden ? 'Hidden feat' : a.name),
          h('div.ach-card-desc', null, hidden ? 'Keep playing to discover this achievement.' : a.desc),
          prog ? h('div.ach-prog', null, bar(prog.frac, 'gold'), h('span.ach-prog-t', null, prog.text)) : null,
          at ? h('div.ach-date', null, `Unlocked ${new Date(at).toLocaleDateString()}`) : null,
        ),
        a.reward?.stars ? h('div.ach-card-reward' + (at ? '.got' : ''), { tip: 'Reward' }, `+${a.reward.stars}★`) : null,
      );
    };
    if (!list.length) {
      mount(grid, h('p.muted', null, 'Nothing here yet.'));
      return;
    }
    // sections in the meta layer's fixed category order (names + icons); unknown ids go last
    const known = new Set(ACHIEVEMENT_CATEGORIES.map((c) => c.id));
    const cats = ACHIEVEMENT_CATEGORIES.map((c) => ({ id: c.id, title: `${c.icon} ${c.name}` }));
    for (const a of list) {
      const id = a.category || '';
      if (!known.has(id)) {
        known.add(id);
        cats.push({ id, title: titleCase(id || 'General') });
      }
    }
    const sections = cats.map((c) => ({ ...c, items: list.filter((a) => (a.category || '') === c.id) })).filter((c) => c.items.length);
    if (sections.length <= 1) {
      mount(grid, list.map(card));
      return;
    }
    mount(
      grid,
      sections.map((c) => h('section.ach-cat', null, h('div.sect-label', null, c.title), h('div.ach-cat-grid', null, c.items.map(card)))),
    );
  };
  render();
  return { el };
}
