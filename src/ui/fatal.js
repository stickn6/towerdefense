import { h } from './dom.js';

/**
 * Full-screen start-up failure message (main.js): replaces the endless boot screen when the App cannot be
 * built — most often because no WebGL2 context is available (GraphicsUnavailableError from the Renderer).
 */
export function showStartupError(root, err) {
  document.getElementById('boot')?.remove();
  const gfx = err?.name === 'GraphicsUnavailableError';
  const tips = gfx
    ? h(
        'ul.fatal-list',
        null,
        h('li', null, 'Turn on hardware acceleration ("Use graphics acceleration when available") in your browser settings, then restart the browser.'),
        h('li', null, 'Update your browser and your graphics drivers.'),
        h('li', null, 'Try another browser: Chrome, Edge, Firefox or Safari.'),
      )
    : h('p.fatal-detail', null, String(err?.message || err || 'Unknown error'));
  const el = h(
    'div.fatal-screen',
    { role: 'alert' },
    h(
      'div.fatal-card.panel',
      null,
      h('div.fatal-gem'),
      h('h1.fatal-title', null, gfx ? 'WebGL 2 is not available' : 'Aether Bastion could not start'),
      h('p.fatal-text', null, gfx ? 'Aether Bastion draws its sky islands with WebGL 2, and this browser could not provide it.' : 'Something went wrong while starting the game.'),
      tips,
      h('div.fatal-actions', null, h('button.btn.primary', { type: 'button', onclick: () => window.location.reload() }, '↻ Reload')),
    ),
  );
  root.append(el);
  return el;
}
