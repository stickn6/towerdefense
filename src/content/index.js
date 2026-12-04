/**
 * Registers all gameplay content (behaviours, abilities, heroes, spells, world events).
 * Import this once before creating a Game (App and headless tools both do).
 */
import '../sim/statuses.js';
import '../sim/Projectile.js';
import '../sim/towerHelpers.js';
import './towers/index.js';
import './enemies/index.js';
import './heroes.js';
import './spells.js';
import './worldEvents/index.js';
