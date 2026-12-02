/**
 * Formatting helpers shared by HUD, codex and menus (no DOM).
 */
import { formatNumber, formatTime } from '../core/util.js';
import { TowerBehaviors } from '../sim/registry.js';
import { modFor } from '../sim/Tower.js';
import { NODE_BONUS } from '../sim/constants.js';

export { formatNumber, formatTime };

export function num(v, digits = 1) {
  if (v == null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1000) return formatNumber(v);
  if (a >= 100) return String(Math.round(v));
  const p = Math.pow(10, digits);
  return String(Math.round(v * p) / p);
}

export const pct = (v) => `${Math.round((v ?? 0) * 100)}%`;

/** behaviours that never attack */
export function isPassiveTower(def) {
  return def.behavior === 'economy' || def.behavior === 'support';
}

/** does the tower use a target-selection mode? */
export function usesTargeting(def) {
  return !isPassiveTower(def) && def.behavior !== 'vortex';
}

/** rough sustained single-target damage per second (for comparisons) */
export function estimateDps(stats) {
  if (!stats) return 0;
  if (stats.dps && !(stats.damage > 0)) return stats.dps * (stats.beams || 1);
  const dmg = stats.damage || 0;
  const rate = stats.rate || 0;
  const shots = stats.multishot || 1;
  const crit = 1 + (stats.crit || 0) * ((stats.critMul || 2) - 1);
  return dmg * rate * shots * crit + (stats.dps || 0);
}

/**
 * Key numeric stats of a tower stat block, in display order:
 *   [{ key, label, icon, value, text, better: +1 (higher is better) | -1 }]
 */
export function towerKeyStats(def, stats) {
  const s = stats || {};
  const out = [];
  const push = (key, label, icon, value, text, better = 1) => out.push({ key, label, icon, value, text: text ?? num(value), better });
  if (def.behavior === 'economy') {
    push('income', 'Income / wave', '💰', s.income || 0, `+${num(s.income || 0)}`);
    if (s.interest) push('interest', 'Interest', '🏦', s.interest, pct(s.interest));
    if (s.killBonus) push('killBonus', 'Kill bonus', '🪙', s.killBonus, `+${s.killBonus}`);
    if (s.range) push('range', 'Range', '📡', s.range);
    return out;
  }
  if (def.behavior === 'support') {
    if (s.buffDamage) push('buffDamage', 'Damage aura', '⚔️', s.buffDamage, `+${pct(s.buffDamage)}`);
    if (s.buffRate) push('buffRate', 'Speed aura', '⏱️', s.buffRate, `+${pct(s.buffRate)}`);
    if (s.buffRange) push('buffRange', 'Range aura', '📡', s.buffRange, `+${pct(s.buffRange)}`);
    if (s.buffCrit) push('buffCrit', 'Crit aura', '🎯', s.buffCrit, `+${pct(s.buffCrit)}`);
    push('range', 'Range', '📡', s.range || 0);
    return out;
  }
  if (s.damage > 0) push('damage', 'Damage', '⚔️', s.damage);
  if (s.dps > 0) push('dps', s.damage > 0 ? 'Aura DPS' : 'DPS', '🔥', s.dps);
  if (s.rate > 0 && !(s.dps > 0 && !(s.damage > 0))) push('rate', 'Attacks / s', '⏱️', s.rate, num(s.rate, 2));
  push('range', 'Range', '📡', s.range || 0);
  if (s.splash > 0) push('splash', 'Splash', '💥', s.splash);
  if (s.multishot > 1) push('multishot', 'Projectiles', '🎆', s.multishot, `×${s.multishot}`);
  if (s.chains > 0) push('chains', 'Chain targets', '⛓️', s.chains);
  if (s.beams > 1) push('beams', 'Beams', '🔆', s.beams);
  if (s.crit > 0) push('crit', 'Crit chance', '🎯', s.crit, pct(s.crit));
  if (s.pull > 0) push('pull', 'Pull', '🌀', s.pull);
  const dps = estimateDps(s);
  if (dps > 0 && s.damage > 0) push('edps', 'Est. DPS', '📈', dps);
  return out;
}

/** behaviour describe() lines for a (possibly synthetic) tower; never throws */
export function describeTower(tower) {
  const B = TowerBehaviors[tower.def.behavior];
  if (!B?.describe) return [];
  try {
    const lines = B.describe(tower);
    return Array.isArray(lines) ? lines.filter(Boolean).map(String) : [];
  } catch (err) {
    return [];
  }
}

/** hero def describe() lines for a running Hero or a preview { def, level }; never throws */
export function heroLines(hero) {
  try {
    const lines = hero?.def?.describe?.(hero);
    return Array.isArray(lines) ? lines.filter(Boolean).map(String) : [];
  } catch {
    return [];
  }
}

/** spell def describe(power) lines at a spell power (mods.spellPower); never throws */
export function spellLines(def, power = 1) {
  try {
    const lines = def?.describe?.(power || 1);
    return Array.isArray(lines) ? lines.filter(Boolean).map(String) : [];
  } catch {
    return [];
  }
}

/** stat block of a tower definition at a level: tier 1..3, branch 'a'|'b' */
export function defStats(def, tier, branch = null) {
  const s = { ...def.tiers[Math.min(tier, def.tiers.length) - 1].stats };
  if (branch && def.branches?.[branch]) Object.assign(s, def.branches[branch].stats);
  return s;
}

/**
 * Stats of a placed tower at another tier/branch, run through the same permanent pipeline as
 * Tower.recompute() (meta mods -> power node), leaving out temporary buffs and world effects, so an
 * upgrade preview compares like with like. tier/branch default to the tower's current ones.
 */
export function towerPreviewStats(tower, tier = tower.tier, branch = tower.branch) {
  const s = defStats(tower.def, tier, branch);
  const m = tower.game?.mods || {};
  const type = tower.type ?? tower.def.id;
  let dmgMul = modFor(m.towerDamage, type);
  let rangeMul = modFor(m.towerRange, type);
  const rateMul = modFor(m.towerRate, type);
  if (tower.onNode) {
    dmgMul *= NODE_BONUS.damage;
    rangeMul *= NODE_BONUS.range;
  }
  if (s.damage != null) s.damage *= dmgMul;
  if (s.dps != null) s.dps *= dmgMul;
  if (s.range != null) s.range *= rangeMul;
  if (s.rate != null) s.rate *= rateMul;
  return s;
}

/** compare two stat blocks -> [{label, icon, from, to, up}] for changed key stats */
export function statDeltas(def, from, to) {
  const a = towerKeyStats(def, from);
  const b = towerKeyStats(def, to);
  const out = [];
  for (const sb of b) {
    const sa = a.find((x) => x.key === sb.key);
    if (sb.key === 'edps') continue;
    if (sa && Math.abs((sa.value || 0) - (sb.value || 0)) < 1e-6) continue;
    out.push({ key: sb.key, label: sb.label, icon: sb.icon, from: sa ? sa.text : '—', to: sb.text, up: !sa || sb.value > sa.value });
  }
  return out;
}

export function fmtDuration(sec) {
  return formatTime(sec);
}

/** 'w1l3' -> '1-3' style label for a level */
export function levelLabel(level) {
  if (!level) return '';
  if (level.endless) return '∞';
  return `${(level.world ?? 0) + 1}-${(level.index ?? 0) + 1}`;
}
