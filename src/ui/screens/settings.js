import { h } from '../dom.js';
import { shell } from './shell.js';
import { slider, toggle, segmented } from '../components/widgets.js';
import { openModal, confirmModal } from '../components/modal.js';
import { difficultyPicker } from './loadout.js';
import { openGraphicsInfo } from './graphicsInfo.js';

const QUALITY_LABEL = { low: 'Low', medium: 'Medium', high: 'High' };

/** hint under the Quality row: what actually runs when a ?quality= link or the device limits it (or both) */
function qualityHint(app) {
  const r = app.renderer;
  const link = app.qualityOverride ? `From the link: ${QUALITY_LABEL[app.qualityOverride]}, for this visit only. ` : '';
  if (r.quality !== r.requestedQuality) {
    const why = r.capReason === 'no-float-color-buffer' ? "This device can't run the glow effects" : "The graphics driver couldn't set up the effects";
    return `${link}${why}, so ${QUALITY_LABEL[r.quality]} is used.`;
  }
  if (link) return `${link}Choose a quality to save it.`;
  return 'Shadows, bloom glow and resolution';
}

/**
 * Settings panel (used by the Settings screen and the in-game pause menu).
 * opts.inGame: hide the destructive data section.
 */
export function settingsPanel(ui, opts = {}) {
  const app = ui.app;
  const s = app.settings;
  const set = (k, v) => app.setSetting(k, v);
  const row = (label, control, hint = null) => h('div.set-row', null, h('div.set-label', null, h('div.set-name', null, label), hint ? h('div.set-hint', null, hint) : null), h('div.set-control', null, control));
  const section = (title, icon, ...rows) => h('section.set-sec.panel', null, h('h3.set-title', null, h('span', null, icon), title), rows);
  let sfxTimer = null;
  const volume = (key) =>
    slider(s[key] ?? 0.8, (v) => {
      // app.setSetting emits settingsChanged, which re-applies the live volumes (and mute) in the audio engine
      set(key, v);
      clearTimeout(sfxTimer);
      if (key !== 'musicVolume') sfxTimer = setTimeout(() => ui.sfx('click'), 80);
    });

  const audio = section(
    'Audio',
    '🔊',
    row('Master volume', volume('masterVolume')),
    row('Music', volume('musicVolume')),
    row('Sound effects', volume('sfxVolume')),
    row('Mute all', toggle(s.muted, (v) => set('muted', v)), 'Also: press M in battle'),
  );
  const qualitySeg = segmented(
    [
      { value: 'low', label: 'Low', tip: 'No shadows or bloom — best for older devices' },
      { value: 'medium', label: 'Medium' },
      { value: 'high', label: 'High', tip: 'Shadows, bloom and full resolution' },
    ],
    app.qualityOverride || s.quality || 'high',
    (v) => set('quality', v), // the qualityChanged listener below refreshes the hint
  );
  const qualityRow = row('Quality', qualitySeg, qualityHint(app));
  // follow every change of the quality that runs, automatic ones too (self-check / device-reset step-downs, caps).
  // The owner calls panel.dispose() when it drops the panel (Settings screen destroy, in-game modal onClose); a panel
  // that left the page without it still unsubscribes on the first event after that.
  const offQuality = app.bus.on('qualityChanged', () => {
    if (!qualityRow.isConnected) return offQuality();
    qualitySeg.setValue(app.qualityOverride || app.settings.quality || 'high');
    const hint = qualityRow.querySelector('.set-hint');
    if (hint) hint.textContent = qualityHint(app);
  });
  const gfx = section(
    'Graphics',
    '🎨',
    qualityRow,
    row('Screen shake', toggle(s.screenShake !== false, (v) => set('screenShake', v))),
    row('Screen flashes', toggle(s.screenFlash !== false, (v) => set('screenFlash', v)), 'Lightning, boss deaths and damage pulses — turn off if flashing light bothers you'),
    row('Light flashes', toggle(s.fxLights !== false, (v) => set('fxLights', v)), 'Dynamic lights from explosions (High quality)'),
    row('Damage numbers', toggle(s.damageNumbers !== false, (v) => set('damageNumbers', v)), 'Critical hits and big blows'),
    row('Floating gold', toggle(s.floatingGold !== false, (v) => set('floatingGold', v)), 'Bounty popups on kills'),
    row('Graphics info', h('button.btn.small', { type: 'button', onclick: () => openGraphicsInfo(ui) }, 'ⓘ Show'), 'GPU, quality and recent problems — copy it into a bug report'),
  );
  const play = section(
    'Gameplay',
    '⚔️',
    row('Default difficulty', difficultyPicker(s.difficulty || 'normal', (v) => set('difficulty', v))),
    row('Auto-start waves', toggle(!!s.autoStartWaves, (v) => set('autoStartWaves', v)), 'Calls each next wave as soon as the countdown begins (early bonus included)'),
    row('Tutorial tips', toggle(s.tutorial !== false, (v) => set('tutorial', v)), 'Show hints in the first levels'),
    !opts.inGame
      ? row(
          'Replay tips',
          h(
            'button.btn.small',
            {
              type: 'button',
              onclick: () => {
                app.profile.data.seen.tips = {};
                app.profile.save();
                ui.toast('Tutorial tips will show again', 'success');
              },
            },
            '↺ Reset tips',
          ),
        )
      : null,
  );
  const data = opts.inGame
    ? null
    : section(
        'Save data',
        '💾',
        row('Export progress', h('button.btn.small', { type: 'button', onclick: () => exportSave(ui) }, '⬆ Export'), 'Copy a backup code of your save'),
        row('Import progress', h('button.btn.small', { type: 'button', onclick: () => importSave(ui) }, '⬇ Import'), 'Restore from a backup code'),
        row(
          'Reset progress',
          h(
            'button.btn.small.danger',
            {
              type: 'button',
              onclick: () =>
                confirmModal(ui, {
                  title: 'Erase all progress?',
                  text: 'Stars, unlocks, upgrades, records and achievements will be permanently deleted. Settings are kept. This cannot be undone.',
                  yes: 'Erase everything',
                  danger: true,
                  onYes: () => {
                    app.profile.reset();
                    ui.toast('Progress erased', 'success');
                    ui.go('title');
                  },
                }),
            },
            '🗑 Reset',
          ),
          'Start over from the very first island',
        ),
      );
  const panel = h('div.settings-panel', null, audio, gfx, play, data);
  panel.dispose = offQuality;
  return panel;
}

function exportSave(ui) {
  const code = ui.app.profile.export();
  const ta = h('textarea.code-box', { readonly: true, rows: 6 }, code);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      ui.toast('Save code copied to clipboard', 'success');
    } catch {
      ta.select();
      ui.toast('Select the code and copy it manually', 'info');
    }
  };
  openModal(ui, {
    title: 'Export save',
    icon: '💾',
    body: h('div', null, h('p.modal-text', null, 'Keep this code somewhere safe. Paste it into Import on any device to restore your progress.'), ta),
    actions: [
      { label: 'Close', cls: 'ghost' },
      {
        label: 'Download',
        onClick: () => {
          const blob = new Blob([code], { type: 'text/plain' });
          const a = h('a', { href: URL.createObjectURL(blob), download: `aether-bastion-${new Date().toISOString().slice(0, 10)}.save.txt` });
          document.body.appendChild(a);
          a.click();
          setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 500);
          return false;
        },
      },
      { label: 'Copy', cls: 'primary', onClick: () => (copy(), false) },
    ],
  });
  setTimeout(() => ta.select(), 50);
}

function importSave(ui) {
  const ta = h('textarea.code-box', { rows: 6, placeholder: 'Paste your save code here…' });
  openModal(ui, {
    title: 'Import save',
    icon: '💾',
    body: h('div', null, h('p.modal-text', null, 'This replaces your current progress with the imported save.'), ta),
    actions: [
      { label: 'Cancel', cls: 'ghost' },
      {
        label: 'Import',
        cls: 'primary',
        onClick: () => {
          try {
            ui.app.profile.import(ta.value.trim());
            const s = ui.app.settings;
            ui.app.setSetting('quality', s.quality || 'high');
            ui.toast('Save imported!', 'success');
            ui.go('title');
          } catch (err) {
            ui.toast('That save code is not valid', 'error');
            return false;
          }
        },
      },
    ],
  });
  setTimeout(() => ta.focus(), 50);
}

export function settingsScreen(ui) {
  const { el, body } = shell(ui, { title: 'Settings', icon: '⚙️', cls: 'settings' });
  const panel = settingsPanel(ui);
  body.append(panel);
  return { el, destroy: () => panel.dispose() };
}
