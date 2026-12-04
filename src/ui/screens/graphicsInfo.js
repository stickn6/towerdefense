import { h } from '../dom.js';
import { openModal } from '../components/modal.js';
import { version as APP_VERSION } from '../../../package.json';

/**
 * Settings > Graphics > Graphics info: what the renderer runs on and how it has behaved this session
 * (GPU, WebGL, quality, pixel ratio, MSAA, float colour buffers, context losses, self-check, step-downs,
 * recent errors). graphicsReport(app) is the plain-text version the Copy button puts on the clipboard.
 */
const yes = (b) => (b ? 'yes' : 'no');
const secs = (ms) => (ms / 1000).toFixed(1) + ' s';
const LABEL = { low: 'Low', medium: 'Medium', high: 'High' };
const label = (q) => LABEL[q] || q;
/** self-check reasons in player words (the report keeps the raw ones) */
const PLAIN = { 'non-finite scene': 'corrupted picture', 'black scene': 'black picture', 'black output': 'black picture' };
const plainReasons = (reasons) => [...new Set(reasons.map((r) => PLAIN[r] || r))].join(', ');

/** keyboard hint for a manual copy: long-press on touch screens, Cmd+C on Apple keyboards, Ctrl+C elsewhere */
function copyHint() {
  try {
    if (window.matchMedia?.('(hover: none) and (pointer: coarse)').matches) return 'Long-press the selected text and choose Copy';
  } catch {
    /* no media queries: assume a keyboard */
  }
  const platform = navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '';
  return /mac|iphone|ipad/i.test(platform) ? 'Select the text and press ⌘C to copy it' : 'Select the text and press Ctrl+C to copy it';
}

/**
 * whether the self-check is running now: it needs the post chain (not on Low, not while the context is lost), and it
 * turns itself off when its probe cannot be read back on this device
 */
function selfCheckState(g) {
  if (!g.selfCheck.enabled) return g.selfCheck.disabledReason ? "off (it couldn't read its results on this device)" : 'off';
  if (g.contextLost) return 'waiting for the graphics device';
  return g.post ? 'on' : 'off (Low quality)';
}

export function graphicsReport(app) {
  const g = app.renderer.graphicsInfo();
  const c = g.caps;
  const diag = app.diag;
  const gpu = c.unmaskedRenderer ? `${c.unmaskedRenderer} (${c.unmaskedVendor || c.vendor})` : `${c.renderer} (${c.vendor}) [unmasked name not available]`;
  const quality =
    `${g.quality}` +
    (g.quality !== g.requestedQuality ? ` (requested ${g.requestedQuality}; capped: ${g.capReason || g.qualityCap})` : '') +
    (app.qualityOverride ? ` [?quality=${app.qualityOverride} for this session]` : '') +
    ` · saved setting ${app.settings.quality}`;
  const sc = g.selfCheck;
  const l = sc.last;
  const last = l
    ? `last @${secs(l.t)} on ${l.quality}: scene non-finite ${l.hdr.bad}, black ${l.hdr.dark}, lum ${l.hdr.lum} · output black ${l.ldr.dark}, lum ${l.ldr.lum}` +
      (l.reasons.length ? ' · BAD: ' + l.reasons.join(', ') : ' · ok')
    : 'no check yet';
  const rf = sc.lastReadFailure;
  const probe =
    `probe failures ${sc.probeFailures}` +
    (rf ? ` (last @${secs(rf.t)} on ${rf.quality}: ${rf.why})` : '') +
    (sc.disabledReason ? ` · TURNED OFF: ${sc.disabledReason}` : '');
  const events = diag.events.slice(-12).map((e) => `  ${secs(e.t).padStart(8)}  ${e.kind}${Object.keys(e.detail || {}).length ? ' ' + JSON.stringify(e.detail) : ''}`);
  const steps = diag.events.filter((e) => e.kind === 'stepDown').map((e) => `${e.detail.from} -> ${e.detail.to} (${e.detail.reason})`);
  const errors = diag.errors
    .slice()
    .reverse()
    .map((e) => `  [${e.where}] ${e.message} x${e.count} (last @${secs(e.last)})${e.stack ? '\n      ' + e.stack : ''}`);
  const lines = [
    `Aether Bastion ${APP_VERSION} — graphics report (${new Date().toISOString()})`,
    `GPU: ${gpu}`,
    `WebGL: ${c.version || '?'} · ${c.webgl2 ? 'WebGL 2' : 'not WebGL 2'} · ${c.glsl || ''}`,
    `Quality: ${quality}`,
    `Pixel ratio: ${g.pixelRatio} (device ${g.devicePixelRatio}) · drawing buffer ${g.drawingBuffer.w}x${g.drawingBuffer.h} · CSS ${g.css.w}x${g.css.h}`,
    `MSAA: scene target ${g.msaa}x · MAX_SAMPLES ${c.maxSamples} · RGBA16F sample counts [${c.halfFloatSamples.join(', ')}] · max texture ${c.maxTextureSize}`,
    `Float colour buffers: EXT_color_buffer_float ${yes(c.colorBufferFloat)} · EXT_color_buffer_half_float ${yes(c.colorBufferHalfFloat)}`,
    `Post-processing: ${g.post ? 'on' : 'off'} · NaN firewall ${g.firewall ? 'on' : 'OFF'}`,
    `Context: lost ${g.stats.contextLost}x, restored ${g.stats.contextRestored}x${g.contextLost ? ' · LOST NOW' : ''} · target fallbacks ${g.stats.fboFallbacks}`,
    `Self-check: ${selfCheckState(g)} · ${sc.checks} checks · failures ${g.stats.selfCheckFailures} · ${probe} · ${last}`,
    `Quality step-downs: ${steps.length ? steps.join('; ') : 'none'}`,
    `Recent events:${events.length ? '\n' + events.join('\n') : ' none'}`,
    `Recent errors:${errors.length ? '\n' + errors.join('\n') : ' none'}`,
    `User agent: ${typeof navigator !== 'undefined' ? navigator.userAgent : '?'}`,
  ];
  return lines.join('\n');
}

/** copy text: Clipboard API, else a selected textarea + execCommand('copy'), else ask to copy by hand */
async function copyText(ui, text, ta) {
  try {
    await navigator.clipboard.writeText(text);
    ui.toast('Graphics info copied to the clipboard', 'success');
    return;
  } catch {
    /* denied or unavailable: fall back */
  }
  try {
    ta.focus();
    ta.select();
    if (document.execCommand?.('copy')) {
      ui.toast('Graphics info copied to the clipboard', 'success');
      return;
    }
  } catch {
    /* fall through */
  }
  ta.focus();
  ta.select();
  ui.toast(copyHint(), 'info', 3600);
}

/** the summary's Self-check row: the live state, and the last result with the quality it was measured at */
function selfCheckSummary(g) {
  const sc = g.selfCheck.last;
  const state = selfCheckState(g);
  if (state !== 'on') {
    // not checking now (Low, device lost): an earlier problem is history, so say where it happened
    const past = sc && sc.reasons.length ? ` · last problem on ${label(sc.quality)}: ${plainReasons(sc.reasons)}` : '';
    return state + past;
  }
  if (!sc) return 'starting…';
  const where = sc.quality !== g.quality ? ` on ${label(sc.quality)}` : '';
  return (sc.reasons.length ? `problem${where}: ${plainReasons(sc.reasons)}` : `picture OK${where}`) + ` · ${g.selfCheck.checks} checks`;
}

export function openGraphicsInfo(ui) {
  const app = ui.app;
  const g = app.renderer.graphicsInfo();
  const c = g.caps;
  const text = graphicsReport(app);
  const item = (k, v) => h('div.gi-row', null, h('span.gi-key', null, k), h('span.gi-val', null, v));
  const summary = h(
    'div.gi-grid',
    null,
    item('GPU', c.unmaskedRenderer || c.renderer || '?'),
    item('WebGL', `${c.webgl2 ? 'WebGL 2' : 'WebGL ?'} · MSAA ${g.msaa}x (max ${c.maxSamples})`),
    item('Quality', label(g.quality) + (g.quality === g.requestedQuality ? '' : ` · limited from ${label(g.requestedQuality)}`) + (app.qualityOverride ? ' · from the link, this visit only' : '')),
    item('Resolution', `${g.drawingBuffer.w}×${g.drawingBuffer.h} · pixel ratio ${g.pixelRatio}`),
    item('Float buffers', c.floatColorBuffer ? 'yes' : 'no (effects limited)'),
    item('Device resets', `${g.stats.contextLost} lost · ${g.stats.contextRestored} restored`),
    item('Self-check', selfCheckSummary(g)),
    item('Errors', app.diag.errors.length ? `${app.diag.errors.length} recent (see below)` : 'none'),
  );
  const ta = h('textarea.code-box.gi-report', { readonly: true, rows: 9, spellcheck: false }, text);
  openModal(ui, {
    title: 'Graphics info',
    icon: '🖥️',
    cls: 'gfx-info-modal',
    body: h('div', null, h('p.modal-text', null, 'Include this when you report a display problem (black or frozen screen, flicker).'), summary, ta),
    actions: [
      { label: 'Close', cls: 'ghost' },
      { label: 'Copy', cls: 'primary', onClick: () => (copyText(ui, ta.value, ta), false) },
    ],
  });
}
