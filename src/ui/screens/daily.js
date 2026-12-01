import { h, mount } from '../dom.js';
import * as daily from '../../data/daily.js';
import { WORLDS } from '../../data/worlds.js';
import { openModal } from '../components/modal.js';
import { pill, segmented } from '../components/widgets.js';
import { loadoutRow, difficultyPicker } from './loadout.js';
import { enemyStrip, levelFacts, miniMap } from './levelInfo.js';

/** feature detection: the levels pass writes the procedural generator in parallel */
const DAILY = Object.assign({}, daily); // plain object: optional exports are looked up at runtime

export function dailyApi() {
  const gen = DAILY.generateDaily;
  const rnd = DAILY.generateRandomLevel;
  const todayKey = typeof DAILY.todayKey === 'function' ? DAILY.todayKey : () => new Date().toISOString().slice(0, 10);
  return { hasDaily: typeof gen === 'function', hasRandom: typeof rnd === 'function', todayKey, generateDaily: gen, generateRandomLevel: rnd };
}

export function openDailyModal(ui) {
  const api = dailyApi();
  const p = ui.app.profile;
  const key = api.todayKey();
  let d;
  try {
    d = api.generateDaily(key);
  } catch (err) {
    console.error('[UI] daily generation failed', err);
    ui.toast('The daily challenge could not be generated', 'error');
    return;
  }
  const level = d.level;
  const rec = p.data.daily[key];
  const world = WORLDS[level.world] || WORLDS[0];
  const loadout = loadoutRow(ui);
  const streak = dailyStreak(p, key, api.todayKey);
  const body = h(
    'div.level-detail.daily',
    null,
    h(
      'div.daily-hero',
      { style: { '--sky1': world.theme.skyTop, '--sky2': world.theme.skyBottom, '--acc': world.theme.accent } },
      h('div.daily-date', null, formatDate(key)),
      h('div.daily-name', null, level.name),
      h('div.daily-world', null, `${world.icon} ${world.name}`),
    ),
    h('div.preview-map', null, miniMap(level, world)),
    level.desc ? h('p.level-desc', null, level.desc) : null,
    h('div.sect-label', null, 'Mutators'),
    h(
      'div.mutators',
      null,
      (d.mutators || []).map((m) => h('div.mutator', null, h('span.mutator-icon', null, m.icon || '☢️'), h('div', null, h('div.mutator-name', null, m.name), h('div.mutator-desc', null, m.desc)))),
    ),
    levelFacts(level, p.buildMods(level, { difficulty: 'normal', extra: d.extraMods })),
    enemyStrip(ui, level),
    h(
      'div.daily-rec',
      null,
      rec ? pill(rec.won ? 'Conquered today' : `Best: wave ${rec.wave}`, rec.won ? 'green' : 'gold') : pill('Not attempted today', ''),
      streak > 1 ? pill(`🔥 ${streak}-day streak`, 'gold') : null,
    ),
    h('div.sect-label', null, 'Loadout'),
    loadout.el,
  );
  openModal(ui, {
    title: 'Daily Challenge',
    subtitle: 'A new battlefield and mutators every day — same for every warden.',
    icon: '📅',
    cls: 'level-modal',
    body,
    actions: [
      { label: 'Close', cls: 'ghost' },
      {
        label: rec ? 'Try Again' : 'Accept Challenge',
        icon: '⚔️',
        cls: 'primary big',
        onClick: () => {
          const lo = loadout.get();
          ui.play(level.id, { level, mode: 'daily', dailyKey: key, extraMods: d.extraMods, difficulty: 'normal', heroId: lo.heroId, spells: lo.spells }, { name: 'title' });
        },
      },
    ],
  });
}

function dailyStreak(p, key, todayKey) {
  let n = 0;
  const d = new Date(key + 'T12:00:00Z');
  for (let i = 0; i < 365; i++) {
    const k = todayKey(d);
    if (p.data.daily[k]?.won) n++;
    else if (i > 0) break;
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return n;
}

function formatDate(key) {
  try {
    const d = new Date(key + 'T12:00:00Z');
    return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  } catch {
    return key;
  }
}

/** Random map: seed + world theme -> generateRandomLevel(seed, { world }) */
export function openRandomModal(ui) {
  const api = dailyApi();
  if (!api.hasRandom) return;
  const p = ui.app.profile;
  let seed = Math.floor(Math.random() * 1e9);
  let world = 0;
  let difficulty = p.settings.difficulty || 'normal';
  let level = null;
  const preview = h('div.random-preview');
  const seedInput = h('input.text-input', {
    type: 'text',
    value: String(seed),
    inputmode: 'numeric',
    onchange: (e) => {
      seed = parseInt(e.target.value, 10) || 0;
      regen();
    },
  });
  const regen = () => {
    try {
      const r = api.generateRandomLevel(seed, { world, difficulty });
      level = r?.level || r;
      if (!level || !level.paths) throw new Error('generator returned no level');
      if (!level.id) level.id = 'random-' + seed;
      const w = WORLDS[level.world ?? world] || WORLDS[0];
      mount(
        preview,
        h('div.daily-hero', { style: { '--sky1': w.theme.skyTop, '--sky2': w.theme.skyBottom, '--acc': w.theme.accent } }, h('div.daily-date', null, `Seed ${seed}`), h('div.daily-name', null, level.name || 'Uncharted Isle'), h('div.daily-world', null, `${w.icon} ${w.name}`)),
        h('div.preview-map', null, miniMap(level, w)),
        levelFacts(level, p.buildMods(level, { difficulty })),
        enemyStrip(ui, level),
      );
    } catch (err) {
      console.error('[UI] random map generation failed', err);
      level = null;
      mount(preview, h('p.muted', null, 'This seed could not be generated. Try another one.'));
    }
  };
  const worldSeg = segmented(
    WORLDS.map((w, i) => ({ value: i, label: w.name.replace(/^The\s+/, '').split(' ')[0], icon: w.icon, tip: w.name })),
    world,
    (v) => {
      world = v;
      regen();
    },
    'worlds',
  );
  const loadout = loadoutRow(ui);
  regen();
  openModal(ui, {
    title: 'Random Map',
    subtitle: 'Procedurally generated islands. Results are not recorded in the campaign.',
    icon: '🎲',
    cls: 'level-modal',
    body: h(
      'div.level-detail',
      null,
      h('div.sect-label', null, 'Biome'),
      worldSeg,
      h(
        'div.seed-row',
        null,
        h('span.sect-label', null, 'Seed'),
        seedInput,
        h(
          'button.btn.small',
          {
            type: 'button',
            onclick: () => {
              seed = Math.floor(Math.random() * 1e9);
              seedInput.value = String(seed);
              regen();
            },
          },
          '🎲 Reroll',
        ),
      ),
      preview,
      h('div.sect-label', null, 'Difficulty'),
      difficultyPicker(difficulty, (v) => {
        difficulty = v;
        regen();
      }),
      h('div.sect-label', null, 'Loadout'),
      loadout.el,
    ),
    actions: [
      { label: 'Close', cls: 'ghost' },
      {
        label: 'Play',
        icon: '▶',
        cls: 'primary big',
        onClick: () => {
          if (!level) return false;
          const lo = loadout.get();
          ui.play(level.id, { level, mode: 'random', difficulty, heroId: lo.heroId, spells: lo.spells, seed }, { name: 'title' });
        },
      },
    ],
  });
}
