#!/usr/bin/env node
/**
 * Headless browser driver: starts a Vite dev server, opens the game in Chromium (WebGL via
 * SwiftShader), optionally runs a script in the page, takes screenshots, and reports console errors.
 *
 * Usage:
 *   node tools/shot.mjs [--port 5173] [--out screenshots/shot.png] [--wait 2500]
 *                       [--eval "<js using window.__app>"] [--evalFile path.js]
 *                       [--then "<js>" --wait2 2000 --out2 screenshots/b.png] [--size 1400x850] [--mobile]
 * Exit code 1 when the page logged errors (console.error / pageerror).
 *
 * Page-side helpers: window.__app (App instance). Examples:
 *   --eval "__app.startLevel('w1l1'); __app.game.gold = 5000;"
 *   --eval "const g=__app.game; g.build('cannon',4,3); g.callNextWave(); __app.setSpeed(3)"
 */
import { createServer } from 'vite';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : def;
};
const flag = (name) => args.includes('--' + name);

const port = parseInt(opt('port', '5173'), 10);
const out = opt('out', 'screenshots/shot.png');
const wait = parseInt(opt('wait', '2500'), 10);
let evalSrc = opt('eval', '');
const evalFile = opt('evalFile', '');
if (evalFile) evalSrc = readFileSync(evalFile, 'utf8');
const thenSrc = opt('then', '');
const wait2 = parseInt(opt('wait2', '2000'), 10);
const out2 = opt('out2', 'screenshots/shot2.png');
const [vw, vh] = opt('size', '1400x850').split('x').map(Number);

const server = await createServer({ root, server: { port, strictPort: false, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const context = await browser.newContext(
  flag('mobile') ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { viewport: { width: vw, height: vh }, deviceScaleFactor: 1 },
);
const page = await context.newPage();
const errors = [];
page.on('console', (m) => {
  const t = m.type();
  if (t === 'error') errors.push('console.error: ' + m.text());
  else if (t === 'warning' && !/GPU stall|Automatic fallback|WebGL/i.test(m.text())) console.log('[warn]', m.text());
  else if (t === 'log' && m.text().startsWith('[test]')) console.log(m.text());
});
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack || '')));

let code = 0;
try {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__app, null, { timeout: 15000 });
  await page.waitForTimeout(800);
  if (evalSrc) {
    const r = await page.evaluate(`(async () => { const app = window.__app; ${evalSrc} })()`);
    if (r !== undefined) console.log('[eval result]', typeof r === 'string' ? r : JSON.stringify(r, null, 1));
  }
  await page.waitForTimeout(wait);
  mkdirSync(dirname(resolve(root, out)), { recursive: true });
  await page.screenshot({ path: resolve(root, out) });
  console.log('screenshot ->', out);
  if (thenSrc) {
    const r = await page.evaluate(`(async () => { const app = window.__app; ${thenSrc} })()`);
    if (r !== undefined) console.log('[then result]', typeof r === 'string' ? r : JSON.stringify(r, null, 1));
    await page.waitForTimeout(wait2);
    await page.screenshot({ path: resolve(root, out2) });
    console.log('screenshot ->', out2);
  }
  const fps = await page.evaluate(() => Math.round(window.__app.fps));
  console.log('fps ~', fps, '(software rendering; real GPUs are much faster)');
} catch (err) {
  console.error('driver error:', err.message);
  code = 2;
}
if (errors.length) {
  console.log('\n=== PAGE ERRORS ===');
  for (const e of errors) console.log(e);
  code = code || 1;
}
await browser.close();
await server.close();
process.exit(code);
