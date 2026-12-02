import { h, isTouch } from '../dom.js';
import { ACHIEVEMENTS } from '../../meta/achievements.js';
import { endlessLevels } from '../../data/levels/index.js';
import { GENERAL_TIPS } from '../glossary.js';
import { levelLabel } from '../format.js';
import { dailyApi, openDailyModal, openRandomModal } from './daily.js';
import { openModal } from '../components/modal.js';
import { openLevelModal } from './campaign.js';

/** Title / main menu over the live attract-mode backdrop. */
export function titleScreen(ui) {
  const app = ui.app;
  const p = app.profile;
  const next = p.nextLevel();
  const total = p.totalStars();
  const avail = p.availableStars();
  const achDone = ACHIEVEMENTS.filter((a) => p.data.achievements[a.id]).length;
  const anyEndless = endlessLevels().some((l) => p.isLevelUnlocked(l.id));
  const { hasDaily, hasRandom, todayKey } = dailyApi();
  const todayRec = hasDaily ? p.data.daily[todayKey()] : null;
  const anyProgress = Object.keys(p.data.levels).length > 0;

  const main = (icon, label, sub, onClick, cls = '', disabled = false, tip = null) =>
    h(
      'button.menu-btn' + (cls ? '.' + cls : ''),
      { type: 'button', disabled, tip, onclick: () => (ui.sfx('click'), onClick()) },
      h('span.menu-btn-icon', null, icon),
      h('span.menu-btn-text', null, h('span.menu-btn-label', null, label), sub ? h('span.menu-btn-sub', null, sub) : null),
      h('span.menu-btn-arrow', null, '›'),
    );
  const tile = (icon, label, onClick, badgeText = null, tip = null) =>
    h(
      'button.tile-btn',
      { type: 'button', tip, onclick: () => (ui.sfx('click'), onClick()) },
      h('span.tile-icon', null, icon),
      h('span.tile-label', null, label),
      badgeText ? h('span.tile-badge', null, badgeText) : null,
    );

  const campaignSub = next ? `${anyProgress ? 'Continue' : 'Begin'} · ${levelLabel(next)} ${next.name}` : clearedSub(p);
  const tipIdx = Math.floor(Math.random() * GENERAL_TIPS.length);
  const tipEl = h('div.title-tip', null, h('span.title-tip-k', null, 'Tip'), h('span.title-tip-t', null, GENERAL_TIPS[tipIdx]));
  let tipN = tipIdx;
  const tipTimer = setInterval(() => {
    tipN = (tipN + 1) % GENERAL_TIPS.length;
    tipEl.classList.remove('swap');
    void tipEl.offsetWidth;
    tipEl.classList.add('swap');
    tipEl.lastChild.textContent = GENERAL_TIPS[tipN];
  }, 9000);

  const el = h(
    'div.title',
    null,
    h('div.title-vignette'),
    h(
      'div.title-col',
      null,
      h(
        'div.logo',
        null,
        h('div.logo-gem', null, h('span'), h('span'), h('span')),
        h('div.logo-words', null, h('div.logo-top', null, 'Aether'), h('div.logo-main', null, 'Bastion')),
        h('div.logo-tag', null, 'Hold the sky. Defend the Core.'),
      ),
      h(
        'nav.menu-main',
        null,
        main('🗺️', 'Campaign', campaignSub, () => ui.go('campaign', next ? { world: next.world } : null), 'primary'),
        main('♾️', 'Endless', anyEndless ? 'How long can you hold?' : 'Clear 3 levels of a world to unlock', () => ui.go('endless')),
        hasDaily
          ? main('📅', 'Daily Challenge', todayRec ? (todayRec.won ? 'Conquered today ✓' : `Best today: wave ${todayRec.wave}`) : `Today's mutators await · ${todayKey()}`, () => openDailyModal(ui), todayRec?.won ? 'done' : '')
          : null,
        hasRandom ? main('🎲', 'Random Map', 'A procedurally generated battlefield', () => openRandomModal(ui)) : null,
      ),
      h(
        'div.menu-tiles',
        null,
        tile('⚔️', 'Heroes', () => ui.go('heroes')),
        tile('✨', 'Spells', () => ui.go('spells')),
        tile('⭐', 'Upgrades', () => ui.go('upgrades'), avail > 0 ? String(avail) : null, avail > 0 ? `${avail} stars to spend` : null),
        tile('📖', 'Codex', () => ui.go('codex')),
        tile('🏆', 'Feats', () => ui.go('achievements'), null, `Achievements: ${achDone}/${ACHIEVEMENTS.length}`),
        tile('📊', 'Records', () => ui.go('records')),
        tile('⚙️', 'Settings', () => ui.go('settings')),
        tile('📜', 'Credits', () => ui.go('credits')),
      ),
    ),
    h(
      'div.title-corner',
      null,
      h('div.star-total', { tip: `${total} stars earned · ${avail} unspent` }, h('span.star-total-icon', null, '★'), h('span.star-total-num', null, String(total)), h('span.star-total-l', null, 'Stars')),
    ),
    h('div.title-foot', null, tipEl, h('div.title-ver', null, 'v1.0 · Aether Bastion')),
  );
  // first launch: a short welcome & how-to-play
  const welcomeTimer = !anyProgress && !p.hasSeen('tips', 'welcome') ? setTimeout(() => ui.screen?.el === el && !ui.modals.length && showWelcome(ui, next), 1100) : null;
  return {
    el,
    destroy() {
      clearInterval(tipTimer);
      clearTimeout(welcomeTimer);
    },
    onKey(e) {
      if (e.code === 'Enter') {
        ui.go('campaign', next ? { world: next.world } : null);
        return true;
      }
      return false;
    },
  };
}

/** campaign button subtitle once every level has been cleared */
function clearedSub(p) {
  const cp = p.campaignProgress();
  if (cp.stars < cp.max) return `All levels cleared · ${cp.stars}/${cp.max} ★`;
  if (cp.heroic < cp.heroicMax) return `All levels cleared · Heroic ${cp.heroic}/${cp.heroicMax}`;
  return 'Campaign mastered!';
}

function showWelcome(ui, first) {
  const p = ui.app.profile;
  const step = (icon, title, text) => h('div.welcome-step', null, h('span.ws-icon', null, icon), h('div', null, h('div.ws-title', null, title), h('div.ws-text', null, text)));
  openModal(ui, {
    title: 'Welcome, Warden',
    subtitle: 'The sky-islands need a defender',
    icon: '💎',
    cls: 'welcome',
    body: h(
      'div.welcome-body',
      null,
      h('p.modal-text', null, 'The Hollow swarm is marching on the last Aether Core. Raise towers along their road, upgrade them into mighty specialists, and lead a hero into battle. Every victory earns stars for permanent upgrades.'),
      ...(isTouch()
        ? [
            step('🏹', 'Build', 'Tap a tower card in the bottom bar, then tap a grass tile. Glowing power nodes boost towers.'),
            step('⬆️', 'Upgrade', 'Tap a tower to upgrade it. At tier 3 choose one of two specializations.'),
            step('⚔️', 'Defend', 'Tap Start when ready, and Call Wave early for bonus gold. Spell buttons and your hero portrait turn the tide.'),
            step('👆', 'Look around', 'Drag to pan, pinch to zoom. Long-press a card or button for details.'),
          ]
        : [
            step('🏹', 'Build', 'Pick a tower from the bottom bar (or press 1–0), then click a grass tile. Glowing power nodes boost towers.'),
            step('⬆️', 'Upgrade', 'Click a tower to upgrade it. At tier 3 choose one of two specializations.'),
            step('⚔️', 'Defend', 'Press Start when ready. Call waves early with N for bonus gold. Spells (Z X C) and your hero (R) turn the tide.'),
          ]),
    ),
    actions: [
      { label: 'Explore first', cls: 'ghost' },
      {
        label: 'Begin the Campaign',
        icon: '⚔️',
        cls: 'primary big',
        onClick: () => {
          ui.go('campaign', first ? { world: first.world } : null);
          if (first) setTimeout(() => openLevelModal(ui, first), 350);
        },
      },
    ],
    onClose: () => p.markSeen('tips', 'welcome'),
  });
}
