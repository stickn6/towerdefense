import { App } from './App.js';

const app = new App(document.getElementById('app'));
// expose for debugging & automated tests (tools/*.mjs use window.__app)
window.__app = app;
