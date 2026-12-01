import { h } from '../dom.js';
import { ACHIEVEMENTS } from '../../meta/achievements.js';
import { endlessLevels } from '../../data/levels/index.js';
import { GENERAL_TIPS } from '../glossary.js';
import { levelLabel } from '../format.js';
import { dailyApi, openDailyModal, openRandomModal } from './daily.js';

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

  const campaignSub = next ? `${anyProgress ? 'Continue' : 'Begin'} · ${levelLabel(next)} ${next.name}` : 'All levels cleared!';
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
  return {
    el,
    destroy() {
      clearInterval(tipTimer);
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
