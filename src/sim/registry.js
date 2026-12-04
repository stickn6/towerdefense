/**
 * Plugin registries. Content modules (src/content/**) register behaviours here as a side effect
 * of being imported (see src/content/index.js). The simulation looks them up by name from data defs.
 *
 * TowerBehaviors[name] = {
 *   support?: boolean,                         // if true, applyBuffs() runs before other towers update
 *   init?(tower, game),                        // after build (and again after each upgrade)
 *   applyBuffs?(tower, game),                  // support phase: mutate other towers' `buffs`
 *   update(tower, dt, game),                   // main logic (targeting, firing)
 *   onUpgrade?(tower, game),
 *   onSell?(tower, game),
 *   onWaveStart?(tower, game, waveIndex),
 *   onWaveEnd?(tower, game, waveIndex),
 *   describe?(tower) -> string[]              // extra stat lines for the UI
 * }
 *
 * EnemyAbilities[name] = {
 *   init?(enemy, params, game),
 *   update?(enemy, dt, game, params),
 *   onDamage?(enemy, amount, type, source, game, params) -> number   // return modified damage
 *   onDeath?(enemy, game, params, killer),
 *   onLeak?(enemy, game, params),
 * }
 *
 * StatusTypes[name] = {
 *   stack(enemy, st, params, source, game),   // merge a new application into state `st`
 *   update?(enemy, st, dt, game),             // per tick; set modifiers (enemy.speedMul etc.)
 *   end?(enemy, st, game),
 *   onDeath?(enemy, st, game),
 * }
 *
 * ProjectileTypes[name] = {
 *   init?(p, game),
 *   update(p, dt, game),                      // must eventually set p.alive = false
 * }
 *
 * WorldEvents[name] = {                       // level/world mechanics (sandstorms, portals, ...)
 *   init?(game, params), update?(game, dt, params), onWaveStart?(game, i, params)
 * }
 */
export const TowerBehaviors = Object.create(null);
export const EnemyAbilities = Object.create(null);
export const StatusTypes = Object.create(null);
export const ProjectileTypes = Object.create(null);
export const WorldEvents = Object.create(null);

/** Heroes and spells are defined fully in content modules (data + logic together). */
export const HeroDefs = Object.create(null);
export const SpellDefs = Object.create(null);

const warned = new Set();
export function warnOnce(key, msg) {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(msg);
}
