import { h } from '../dom.js';

/**
 * Modal dialogs on the overlay layer.
 *   const m = openModal(ui, { title, icon, cls, body: Node|Node[], actions: [{ label, cls, icon, onClick(m) -> false keeps open }],
 *                             dismissable = true, onClose })
 *   m.close()
 * Escape / backdrop click close the top-most dismissable modal (UI routes the key).
 */
export function openModal(ui, opts) {
  const close = () => {
    if (m.closed) return;
    m.closed = true;
    const i = ui.modals.indexOf(m);
    if (i >= 0) ui.modals.splice(i, 1);
    // the modal underneath becomes visible again
    ui.modals[ui.modals.length - 1]?.el.classList.remove('covered');
    m.el.classList.add('closing');
    setTimeout(() => m.el.remove(), 180);
    opts.onClose?.(m);
  };
  const actions = (opts.actions || []).map((a) =>
    h(
      'button.btn' + (a.cls ? '.' + a.cls.split(' ').join('.') : ''),
      {
        type: 'button',
        disabled: a.disabled,
        tip: a.tip,
        onclick: () => {
          ui.sfx('click');
          const r = a.onClick?.(m);
          if (r !== false) close();
        },
      },
      a.icon ? h('span.btn-icon', null, a.icon) : null,
      a.label,
    ),
  );
  const card = h(
    'div.modal.panel' + (opts.cls ? '.' + opts.cls.split(' ').join('.') : ''),
    { role: 'dialog', 'aria-modal': 'true' },
    opts.title
      ? h(
          'div.modal-head',
          null,
          opts.icon ? h('span.modal-icon', null, opts.icon) : null,
          h('div.modal-titles', null, h('h2.modal-title', null, opts.title), opts.subtitle ? h('div.modal-sub', null, opts.subtitle) : null),
          opts.dismissable !== false ? h('button.btn.icon.ghost.modal-x', { type: 'button', 'aria-label': 'Close', onclick: () => (ui.sfx('click'), close()) }, '✕') : null,
        )
      : null,
    h('div.modal-body', null, opts.body),
    actions.length ? h('div.modal-actions', null, actions) : null,
  );
  const el = h('div.modal-wrap', {
    onpointerdown: (e) => {
      if (e.target === el && opts.dismissable !== false) close();
    },
  });
  el.appendChild(card);
  const m = { el, card, close, closed: false, dismissable: opts.dismissable !== false, opts };
  // stacked dialogs (settings / confirm over the pause menu): hide the one underneath, the panels are translucent
  ui.modals[ui.modals.length - 1]?.el.classList.add('covered');
  ui.modals.push(m);
  ui.layers.overlay.appendChild(el);
  ui.sfx('open');
  return m;
}

/** yes/no confirmation */
export function confirmModal(ui, { title, text, yes = 'Confirm', no = 'Cancel', danger = false, icon = '⚠️', onYes }) {
  return openModal(ui, {
    title,
    icon,
    cls: 'confirm',
    body: h('p.modal-text', null, text),
    actions: [
      { label: no, cls: 'ghost' },
      { label: yes, cls: danger ? 'danger' : 'primary', onClick: () => onYes?.() },
    ],
  });
}
