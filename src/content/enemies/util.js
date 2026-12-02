import { ENEMIES } from '../../data/enemies.js';
import { FLY_HEIGHT } from '../../sim/constants.js';
import { DEBUFFS } from '../../sim/statuses.js';
import { EnemyAbilities, StatusTypes } from '../../sim/registry.js';

/**
 * Shared helpers for enemy abilities (headless: no DOM / three.js; randomness via game.rng only).
 *
 * Conventions used by every ability module:
 *   - per-instance state lives on the ability instance object `ab` (a copy made per enemy)
 *   - view-facing state lives on `e.state` (numbers/flags read by models & fx)
 *   - cooldowns tick with `e.state.abilityRate` (boss phases / enrage speed every ability up)
 */

/** hard cap so summoners can never flood the simulation */
export const MAX_ENEMIES = 420;

/**
 * Run an ability's init() if the Game has not done so yet. Hooks such as onDamage/onDeath can fire
 * before the enemy's first update (e.g. a split child caught in the same splash), so every hook
 * calls this first. Mirrors the lazy init in Game._updateEnemies (sets ab._init).
 */
export function ensureInit(e, ab, game) {
  if (ab._init) return;
  ab._init = true;
  EnemyAbilities[ab.id]?.init?.(e, ab, game);
}

/** advance an ability cooldown stored in ab.t; true when it reached zero */
export function tick(ab, dt, e) {
  ab.t -= dt * (e.state.abilityRate || 1);
  return ab.t <= 0;
}

/** can this enemy act right now? (not stunned / burrowed / reviving) */
export function canAct(e) {
  return e.alive && !e.stunned && !e.untargetable;
}

/** the hp multiplier this enemy was spawned with (wave scaling, endless depth...) */
export function hpMulOf(e) {
  const base = e.def.hp * (e.game.mods.enemyHp || 1);
  return base > 0 ? e.maxHp / base : 1;
}

export function yOf(e) {
  return e.flying ? FLY_HEIGHT : 0.4 * Math.max(0.7, e.size || 1);
}

/**
 * Spawn a child enemy belonging to the parent's wave (keeps wave-clear bookkeeping intact).
 * o: { dist?, offset?, hpMul?, bountyMul?, lane? }
 */
export function spawnChild(game, parent, id, o = {}) {
  if (game.enemies.length >= MAX_ENEMIES || !ENEMIES[id]) return null;
  const def = ENEMIES[id];
  let dist = o.dist ?? parent.dist;
  // a different path type (flyer dropping ground units) is resolved by spawnEnemy via `parent`
  const samePath = !!def.flying === !!parent.flying;
  if (samePath) dist = Math.max(0, Math.min(parent.path.length - 0.15, dist));
  const child = game.spawnEnemy(id, {
    lane: o.lane ?? parent.lane,
    wave: parent.wave,
    parent,
    parentId: parent.id,
    dist: samePath ? dist : undefined,
    offset: o.offset,
    hpMul: o.hpMul ?? 1,
  });
  if (!child) return null;
  if (o.bountyMul != null) child.bounty = Math.max(0, Math.round(child.bounty * o.bountyMul));
  child.state.spawnedBy = parent.type;
  return child;
}

/** spawn `count` children spread around (behind) the parent; returns the spawned list */
export function spawnAround(game, parent, id, count, o = {}) {
  const out = [];
  const behind = o.behind ?? 0.25;
  const spread = o.spread ?? 0.3;
  for (let i = 0; i < count; i++) {
    const off = Math.max(-0.38, Math.min(0.38, parent.offset + (game.rng.next() * 2 - 1) * spread));
    const c = spawnChild(game, parent, id, {
      dist: parent.dist - behind * (0.4 + i * 0.6) + (o.ahead ?? 0),
      offset: off,
      hpMul: o.hpMul,
      bountyMul: o.bountyMul,
    });
    if (c) out.push(c);
  }
  return out;
}

/** towers within radius of (x, z) */
export function towersInRadius(game, x, z, r) {
  const out = [];
  const r2 = r * r;
  for (const t of game.towers) if ((t.x - x) ** 2 + (t.z - z) ** 2 <= r2) out.push(t);
  return out;
}

/** remove all debuffs from an enemy (calls end hooks). Returns how many were removed. */
export function cleanseDebuffs(e, game) {
  let n = 0;
  for (const id of DEBUFFS) {
    const st = e.statuses[id];
    if (!st) continue;
    StatusTypes[id]?.end?.(e, st, game);
    delete e.statuses[id];
    n++;
  }
  return n;
}

/**
 * Dramatic boss line: fx 'bossMessage' (banner + world text) and game event 'bossPhase'.
 *   fx data: { enemy, x, z, name, text, color, phase, intro? } (intro: the boss's arrival line, which the HUD announces)
 */
export function bossMessage(game, e, text, color = '#ffd54f', phase = e.state.phase || 0, extra = null) {
  game.fx('bossMessage', { enemy: e, x: e.x, z: e.z, name: e.def.name, text, color, phase, boss: e.boss, ...extra });
  game.emit('bossPhase', { enemy: e, phase, text });
}

/** small floating word above an enemy, throttled per enemy+key */
export function enemyText(game, e, key, text, color, every = 2.5, size = 14) {
  const k = '_txt_' + key;
  if (e.state[k] != null && game.time - e.state[k] < every) return;
  e.state[k] = game.time;
  game.fx('text', { x: e.x, y: yOf(e) + 0.7, z: e.z, text, color, size });
}

export function pos3(e, out = {}) {
  out.x = e.x;
  out.y = yOf(e);
  out.z = e.z;
  return out;
}
