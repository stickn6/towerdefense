import { h } from '../dom.js';

/**
 * Small non-blocking notice for a lost WebGL context (app bus 'gfxContext' { state }):
 *   lost     -> "Graphics device reset - recovering..." (a running battle holds meanwhile: App.loop skips the sim)
 *   stuck    -> not back after ~5 s: Reload / "Reload on Low" buttons + a hint (Low quality, or the GPU / driver on Low)
 *   restored -> hidden
 */
export class GfxNotice {
  constructor(root, ui) {
    this.ui = ui;
    this.root = root;
    this.el = null;
  }

  set(state) {
    if (state === 'restored') return this.hide();
    this.hide();
    const app = this.ui.app;
    const stuck = state === 'stuck';
    const reloadLow = () => {
      try {
        app.setSetting('quality', 'low');
      } catch {
        /* reload anyway */
      }
      // a ?quality= session override would win over the saved setting: drop it
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('quality')) {
          url.searchParams.delete('quality');
          window.location.replace(url.toString());
          return;
        }
      } catch {
        /* fall through */
      }
      window.location.reload();
    };
    this.el = h(
      'div.gfx-notice' + (stuck ? '.stuck' : ''),
      { role: 'status' },
      h('div.gfx-notice-row', null, stuck ? h('span.gfx-notice-icon', null, '⚠️') : h('span.gfx-spinner'), h('span', null, stuck ? 'The graphics device did not recover.' : 'Graphics device reset — recovering…')),
      stuck
        ? h(
            'div.gfx-notice-row',
            null,
            h('button.btn.small', { type: 'button', onclick: () => window.location.reload() }, '↻ Reload'),
            app.renderer.quality !== 'low' ? h('button.btn.small.primary', { type: 'button', onclick: reloadLow }, 'Reload on Low quality') : null,
          )
        : null,
      !stuck && app.game ? h('div.gfx-notice-hint', null, 'The battle waits until the picture is back.') : null,
      stuck ? h('div.gfx-notice-hint', null, app.renderer.quality !== 'low' ? 'If this keeps happening, set Graphics quality to Low in Settings.' : 'If this keeps happening, close other tabs or apps that use the GPU, or update the graphics driver.') : null,
    );
    this.root.append(this.el);
  }

  hide() {
    this.el?.remove();
    this.el = null;
  }
}
