import { App } from './App.js';
import { showStartupError } from './ui/fatal.js';

const root = document.getElementById('app');
try {
  const app = new App(root);
  // expose for debugging & automated tests (tools/*.mjs use window.__app)
  window.__app = app;
} catch (err) {
  // no endless boot screen: explain (WebGL2 missing) and offer a reload
  console.error('[main] start-up failed', err);
  window.__bootError = err;
  showStartupError(root, err);
}
