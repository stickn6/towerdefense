import { TowerBehaviors } from '../../sim/registry.js';
import { num, pct } from './common.js';

/**
 * 'economy' — Aether Mine. Does not attack.
 *   income:        gold paid at the START of every wave (so it also pays while waves overlap /
 *                  when waves are called early). Scaled by game.mods.mineIncome (optional number mod).
 *   interest:      Treasury — at every wave CLEAR, pays `interest` x banked gold, capped at interestCap.
 *   killBonus:     Prospector — enemies killed within `range` drop +killBonus gold. Several Prospectors
 *                  covering the same spot do not stack (one bonus per kill).
 * Emits fx 'goldBurst' {x, z, amount} and fx 'text' (+gold). tower.goldEarned tracks the total.
 * View state: tower.state.lastPayout (game time), tower.state.lastAmount.
 */
const hooked = new WeakSet();

function pay(tower, game, amount, reason) {
  amount = Math.round(amount);
  if (amount <= 0) return;
  game.addGold(amount, reason, tower);
  tower.goldEarned = (tower.goldEarned || 0) + amount;
  tower.state.lastPayout = game.time;
  tower.state.lastAmount = amount;
  game.fx('goldBurst', { x: tower.x, z: tower.z, amount, tower });
  game.fx('text', { x: tower.x, y: 1.3, z: tower.z, text: `+${amount}`, color: '#ffd54f', size: amount >= 50 ? 18 : 15 });
}

function hookProspectors(game) {
  if (hooked.has(game)) return;
  hooked.add(game);
  game.on('enemyKilled', ({ enemy: e }) => {
    for (const t of game.towers) {
      const s = t.stats;
      if (!(s.killBonus > 0) || t.def.behavior !== 'economy' || t.disabled) continue;
      const r = s.range || 0;
      if ((e.x - t.x) ** 2 + (e.z - t.z) ** 2 > r * r) continue;
      const amount = Math.round(s.killBonus * (game.mods.bounty ?? 1));
      if (amount <= 0) return;
      game.addGold(amount, 'prospector', t);
      t.goldEarned = (t.goldEarned || 0) + amount;
      game.fx('goldBurst', { x: e.x, z: e.z, amount, small: true, tower: t });
      return;
    }
  });
}

TowerBehaviors.economy = {
  init(tower, game) {
    if (tower.stats.killBonus > 0) hookProspectors(game);
  },
  update(tower, dt, game) {
    // idle: the drill spins in the view. Face the path a little for the Prospector's dish.
    if (tower.stats.killBonus > 0) tower.aim += dt * 0.6;
  },
  onWaveStart(tower, game) {
    if (tower.disabled) return;
    pay(tower, game, (tower.stats.income || 0) * (game.mods.mineIncome ?? 1), 'mine');
  },
  onWaveEnd(tower, game) {
    const s = tower.stats;
    if (!(s.interest > 0)) return;
    const amount = Math.min(s.interestCap ?? 50, Math.floor(Math.max(0, game.gold) * s.interest));
    pay(tower, game, amount, 'interest');
  },
  describe(tower) {
    const s = tower.stats || {};
    const out = [`Income: +${num(s.income || 0)} gold at the start of each wave`];
    if (s.interest) out.push(`Interest: ${pct(s.interest)} of banked gold per cleared wave (max ${s.interestCap ?? 50})`);
    if (s.killBonus) out.push(`Kills within ${num(s.range || 0)} tiles: +${s.killBonus} gold`);
    const cost = tower.totalSpent;
    if (tower.goldEarned != null) out.push(`Earned so far: ${num(tower.goldEarned)}${cost ? ` / ${cost} invested` : ''}`);
    out.push('Does not attack');
    return out;
  },
};
