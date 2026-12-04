/**
 * Registers FX modules. Each module adds handlers to FxHandlers / GameEventFx (see ./Fx.js).
 *   effects.js  — generic effects + status visuals + weather framework (FX pass)
 *   towerFx.js  — tower-specific effects (towers pass)
 *   enemyFx.js  — enemy/boss ability effects (enemies pass)
 *   heroFx.js   — hero & spell effects (heroes pass)
 *   worldFx.js  — world events / weather per biome (levels pass)
 */
import './Fx.js';
import './effects.js';
import './towerFx.js';
import './enemyFx.js';
import './heroFx.js';
import './worldFx.js';
