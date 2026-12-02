import { h, numText } from '../dom.js';
import { getLevel, levelsOfWorld } from '../../data/levels/index.js';
import { WORLDS } from '../../data/worlds.js';
import { TOWERS } from '../../data/towers.js';
import { DIFFICULTY_INFO, GENERAL_TIPS } from '../glossary.js';
import { formatNumber, formatTime, levelLabel } from '../format.js';
import { diffUnlocks } from '../unlocks.js';
import { pill } from '../components/widgets.js';

/**
 * Victory / defeat overlay. Built from App's 'gameResult' payload.
 */
export function showResult(hud, { result, progress = {}, ctx = {} }) {
  const ui = hud.ui;
  const app = hud.app;
  const p = app.profile;
  const level = hud.game.level;
  const won = !!result.won;
  const mode = ctx.mode || result.mode || 'campaign';
  const endless = mode === 'endless' || !!level.endless;
  const daily = mode === 'daily';
  const random = mode === 'random';
  const world = WORLDS[level.world] || WORLDS[0];
  const st = result.stats || {};
  const unlocks = diffUnlocks(p, ui.unlocksBefore);
  const diffName = DIFFICULTY_INFO[ctx.difficulty || app.settings.difficulty || 'normal']?.name || '';

  // ---------------------------------------------------------------- headline
  let kicker = `${world.icon} ${level.name}${diffName ? ' · ' + diffName : ''}${ctx.heroic ? ' · Heroic' : ''}`;
  let title = won ? 'Victory' : 'Defeat';
  let sub = won ? (result.lives >= result.maxLives ? 'Flawless defense — the Core is untouched!' : 'The Core stands strong.') : `The Core has fallen on wave ${result.wave}${result.totalWaves !== Infinity ? ` of ${result.totalWaves}` : ''}.`;
  if (endless) {
    title = `Wave ${result.wave}`;
    const rec = result.wave > hud.prevEndlessBest;
    sub = rec ? `New record! (previous best: ${hud.prevEndlessBest || '—'})` : `Best: wave ${Math.max(hud.prevEndlessBest, result.wave)}`;
    kicker = `♾️ ${level.name} · Endless`;
  }
  if (daily) kicker = `📅 Daily challenge · ${ctx.dailyKey || ''}`;
  if (random) kicker = `🎲 Random map · ${level.name}`;

  // ---------------------------------------------------------------- stars
  const showStars = won && !endless;
  const starRow = showStars
    ? h(
        'div.res-stars',
        null,
        [0, 1, 2].map((i) => h('span.res-star' + (i < result.stars ? '.on' : ''), { style: { '--d': 0.5 + i * 0.35 + 's' } }, '★')),
        ctx.heroic ? h('span.res-star.heroic.on', { style: { '--d': '1.6s' } }, '✦') : null,
      )
    : null;

  const rewards = [];
  if (progress.newStars > 0) rewards.push(pill(`+${progress.newStars} ★ earned`, 'gold'));
  if (progress.firstClear) rewards.push(pill('First clear!', 'cyan'));
  if (progress.heroicCleared) rewards.push(pill('Heroic conquered!', 'violet'));
  if (won && !progress.newStars && !endless && !daily && !random && (progress.prevStars ?? 0) >= result.stars) rewards.push(pill(`Best: ${'★'.repeat(progress.prevStars || result.stars)}`, ''));
  if (endless && result.wave > hud.prevEndlessBest) rewards.push(pill('🏅 New record', 'gold'));

  // ---------------------------------------------------------------- stats
  const stat = (icon, label, value) => h('div.rs', null, h('span.rs-i', null, icon), h('span.rs-v', null, value), h('span.rs-l', null, label));
  const stats = h(
    'div.res-stats',
    null,
    stat('☠️', 'Enemies slain', formatNumber(st.kills || 0)),
    stat('💰', 'Gold earned', formatNumber(st.goldEarned || 0)),
    stat('💎', 'Lives left', `${result.lives}/${result.maxLives}`),
    stat('🩸', 'Leaked', formatNumber(st.leaked || 0)),
    stat('⏱️', 'Time', formatTime(result.time || 0)),
    stat('🏰', 'Towers built', formatNumber(st.towersBuilt || 0)),
    st.bossKills ? stat('👑', 'Bosses', String(st.bossKills)) : stat('⬆️', 'Upgrades', formatNumber(st.upgrades || 0)),
    stat('⚔️', 'Damage dealt', formatNumber(Math.round(st.damageDealt || 0))),
  );
  const rec = !endless && !daily && !random ? p.levelRecord(level.id) : null;
  const best = rec?.best ? h('div.res-best', null, `Personal best: ${rec.best.lives} lives · ${formatTime(rec.best.time)}`) : null;

  // top towers
  const byTower = Object.entries(st.killsByTower || {}).sort((a, b) => b[1] - a[1])[0];
  const mvp = byTower ? h('div.res-mvp', null, 'MVP tower: ', h('b', null, byTowerName(byTower[0])), ` — ${byTower[1]} kills`) : null;

  const unlockEl = unlocks.length
    ? h(
        'div.res-unlocks',
        null,
        h('div.sect-label.center', null, 'Unlocked'),
        h(
          'div.unlock-row',
          null,
          unlocks.slice(0, 4).map((u, i) => h('div.unlock-card', { style: { '--d': 1.2 + i * 0.15 + 's' } }, h('span.uc-icon', null, u.icon), h('span.uc-k', null, u.kind), h('span.uc-name', null, u.name))),
        ),
      )
    : null;

  const tip = !won ? h('div.res-tip', null, h('span.res-tip-k', null, '💡 Tip'), h('span', null, defeatTip(hud))) : null;

  // ---------------------------------------------------------------- actions
  const next = won && !endless && !daily && !random ? nextLevelOf(level, p) : null;
  const backName = endless ? 'Endless' : daily || random ? 'Menu' : 'Map';
  const actions = [
    h('button.btn.ghost', { type: 'button', onclick: () => (ui.sfx('click'), hud.exitToMenu()) }, backName === 'Menu' ? '☰ Menu' : `🗺️ ${backName}`),
    h('button.btn' + (won && next ? '' : '.primary'), { type: 'button', onclick: () => (ui.sfx('click'), hud.restart()) }, won || endless ? '↻ Replay' : '↻ Retry'),
    next
      ? h(
          'button.btn.primary.big',
          {
            type: 'button',
            onclick: () => {
              ui.sfx('click');
              const opts = { ...(app.levelOpts || {}) };
              delete opts.levelId;
              delete opts.level;
              opts.heroic = false;
              // quitting the next level returns to its own world's map tab
              const rt = ui.returnTo?.name === 'campaign' ? { name: 'campaign', params: { ...(ui.returnTo.params || {}), world: next.world } } : ui.returnTo;
              ui.play(next.id, opts, rt);
            },
          },
          `Next: ${levelLabel(next)} ▶`,
        )
      : null,
  ];

  const el = h(
    'div.result-wrap' + (won ? '.won' : '.lost') + (endless ? '.endless' : ''),
    null,
    h('div.result-rays'),
    h(
      'div.result.panel',
      null,
      h('div.res-kicker', null, kicker),
      h('h1.res-title', null, numText(title)),
      starRow,
      h('div.res-sub', null, sub),
      rewards.length ? h('div.res-rewards', null, rewards) : null,
      stats,
      mvp,
      best,
      unlockEl,
      tip,
      h('div.res-actions', null, actions),
    ),
  );
  ui.layers.overlay.appendChild(el);
  ui.sfx(won ? 'victory' : 'defeat');
  if (showStars) for (let i = 0; i < result.stars; i++) setTimeout(() => ui.sfx('star', { pitch: 1 + i * 0.15 }), 500 + i * 350);
  return {
    el,
    primary: () => (next ? actions[2].click() : actions[1].click()),
    destroy: () => el.remove(),
  };
}

function byTowerName(id) {
  return TOWERS[id]?.name || id;
}

function nextLevelOf(level, p) {
  const list = levelsOfWorld(level.world);
  const i = list.findIndex((l) => l.id === level.id);
  let n = list[i + 1];
  if (!n) n = levelsOfWorld(level.world + 1)[0];
  if (n && p.isLevelUnlocked(n.id)) return getLevel(n.id);
  return null;
}

function defeatTip(hud) {
  const L = hud.leaks;
  if (L.flying > 0 && L.flying >= L.total * 0.3) return 'Flyers slipped through. Ballistae, Frost Spires, Tesla Coils and Rocket Batteries can shoot them down.';
  if (L.stealth > 0) return 'Stealthed enemies got past your defenses. A Beacon reveals them so your towers can fire.';
  if (L.boss > 0) return 'The boss broke through. Save spells for it, set towers to "Strongest" and slow it down.';
  if (L.armored > 0 && L.armored >= L.total * 0.3) return 'Armored enemies shrug off physical damage. Try fire, lightning, poison or arcane towers — or shred their armor.';
  if (L.fast > 0 && L.fast >= L.total * 0.4) return 'Fast enemies outran your towers. Slow them down with Frost Spires or a Gravity Well.';
  return GENERAL_TIPS[Math.floor(Math.random() * GENERAL_TIPS.length)];
}
