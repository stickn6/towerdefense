/**
 * Tower behaviours. Each module registers into TowerBehaviors (src/sim/registry.js).
 * The core 'projectile' behaviour lives in src/sim/towerHelpers.js; the modules below implement:
 *   shooter.js  'ballista' 'artillery' 'frost' 'venom' 'rocket'  (projectile towers + branch mechanics)
 *   chain.js    'chain'    Tesla Coil
 *   flame.js    'flame'    Flame Brazier
 *   beam.js     'beam'     Prism Lens
 *   support.js  'support'  Arcane Beacon
 *   economy.js  'economy'  Aether Mine
 *   rail.js     'rail'     Railgun
 *   vortex.js   'vortex'   Gravity Well
 * common.js adds the 'timer' & 'bomb' projectile types and the 'inferno' & 'plague' marker statuses.
 */
import './common.js';
import './shooter.js';
import './chain.js';
import './flame.js';
import './beam.js';
import './support.js';
import './economy.js';
import './rail.js';
import './vortex.js';
