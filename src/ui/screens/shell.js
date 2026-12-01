import { h } from '../dom.js';

/**
 * Standard menu page frame: header (back, icon + title, star counter, extra actions) + scrollable body.
 *   const { el, body, head } = shell(ui, { title, subtitle, icon, cls, extra: Node })
 */
export function shell(ui, { title, subtitle, icon, cls = '', extra = null, back = true }) {
  const p = ui.app.profile;
  const total = p.totalStars();
  const avail = p.availableStars();
  const starChip = h(
    'div.star-chip',
    { tip: `${total} stars earned · ${avail} available to spend on upgrades` },
    h('span.star-chip-icon', null, '★'),
    h('span.star-chip-num', null, String(total)),
    avail > 0 && avail !== total ? h('span.star-chip-avail', null, `${avail} free`) : null,
  );
  const head = h(
    'header.shell-head',
    null,
    back ? h('button.btn.icon.back-btn', { type: 'button', 'aria-label': 'Back', tip: 'Back (Esc)', onclick: () => ui.back() }, '←') : null,
    h(
      'div.shell-titles',
      null,
      h('h1.shell-title', null, icon ? h('span.shell-icon', null, icon) : null, title),
      subtitle ? h('div.shell-sub', null, subtitle) : null,
    ),
    h('div.shell-extra', null, extra),
    starChip,
  );
  const body = h('div.shell-body');
  const el = h('div.shell' + (cls ? '.' + cls.split(' ').join('.') : ''), null, h('div.shell-vignette'), head, body);
  return { el, body, head };
}

/** two-column master/detail layout helper */
export function split(listEl, detailEl, cls = '') {
  return h('div.split' + (cls ? '.' + cls : ''), null, h('div.split-list', null, listEl), h('div.split-detail', null, detailEl));
}
