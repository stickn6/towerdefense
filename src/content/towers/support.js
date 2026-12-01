import { TowerBehaviors } from '../../sim/registry.js';
import { applyBestBuff, buffable, num, pct } from './common.js';

/**
 * 'support' — Arcane Beacon. Buffs attacking towers whose centre lies within `range`:
 *   buffDamage (+dmg), buffRate (+attack speed), buffRange (+range), buffCrit (+crit chance, additive).
 * Beacon buffs do NOT stack with each other: each tower keeps the strongest beacon value per stat
 * (they do stack with other buff sources such as the Time Distorter, spells and world events).
 *   reveal: stealth enemies in range become targetable (enemy.revealedUntil).
 *   vulnerable: enemies in range take +X damage ('vulnerable' status, Seer's Eye).
 * View state: tower.state.buffed (number of towers buffed last tick), tower.state.revealed.
 */
const SCAN = 0.1;

TowerBehaviors.support = {
  support: true,
  applyBuffs(tower, game) {
    const s = tower.stats;
    const r = (s.range || 0) + 0.05;
    const r2 = r * r;
    let n = 0;
    for (const t of game.towers) {
      if (!buffable(t, tower)) continue;
      const dx = t.x - tower.x;
      const dz = t.z - tower.z;
      if (dx * dx + dz * dz > r2) continue;
      n++;
      applyBestBuff(t, 'beaconDmg', 'damage', s.buffDamage);
      applyBestBuff(t, 'beaconRate', 'rate', s.buffRate);
      applyBestBuff(t, 'beaconRange', 'range', s.buffRange);
      applyBestBuff(t, 'beaconCrit', 'crit', s.buffCrit);
    }
    tower.state.buffed = n;
  },
  update(tower, dt, game) {
    const s = tower.stats;
    const st = tower.state;
    st.scan = (st.scan ?? 0) - dt;
    if (st.scan > 0) return;
    st.scan = SCAN;
    const r = s.range || 0;
    const r2 = r * r;
    const t = game.time;
    let revealed = 0;
    let closest = null;
    let cd = Infinity;
    for (const e of game.enemies) {
      if (!e.alive || e.untargetable) continue;
      const dx = e.x - tower.x;
      const dz = e.z - tower.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > r2) continue;
      if (s.reveal && e.stealth) {
        if (t >= e.revealedUntil) revealed++;
        e.revealedUntil = Math.max(e.revealedUntil, t + 0.35);
      }
      if (s.vulnerable > 0) game.applyStatus(e, 'vulnerable', { amount: s.vulnerable, duration: 0.4 }, tower);
      if (d2 < cd) {
        cd = d2;
        closest = e;
      }
    }
    st.revealed = revealed;
    // the beacon "looks" at the closest enemy (Seer's Eye model follows tower.aim)
    if (closest) tower.aim = Math.atan2(closest.z - tower.z, closest.x - tower.x);
    tower.target = closest;
  },
  describe(tower) {
    const s = tower.stats || {};
    const out = [];
    const parts = [];
    if (s.buffDamage) parts.push(`+${pct(s.buffDamage)} damage`);
    if (s.buffRate) parts.push(`+${pct(s.buffRate)} attack speed`);
    if (s.buffRange) parts.push(`+${pct(s.buffRange)} range`);
    if (s.buffCrit) parts.push(`+${pct(s.buffCrit)} crit`);
    if (parts.length) out.push(`Towers in range: ${parts.join(', ')}`);
    if (s.reveal) out.push('Reveals stealthed enemies in range');
    if (s.vulnerable) out.push(`Enemies in range take +${pct(s.vulnerable)} damage`);
    out.push("Beacon auras don't stack (strongest applies)");
    if (tower.state?.buffed != null) out.push(`Empowering ${num(tower.state.buffed)} tower${tower.state.buffed === 1 ? '' : 's'}`);
    return out;
  },
};
