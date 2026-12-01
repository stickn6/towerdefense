/**
 * Enemy abilities. Each module registers into EnemyAbilities (src/sim/registry.js).
 *   defense.js   shieldRegen regen phase adapt crystalShield reflect shell revive
 *   support.js   healAura warcry summon cloakAura cleanse   (+ status 'cloak')
 *   movement.js  burrow dash blink frenzy enrage
 *   death.js     split empOnDeath stealGold dropPods
 *   bosses.js    freezeTowers bombTowers stormStrike hydraHeads phases
 */
import './defense.js';
import './support.js';
import './movement.js';
import './death.js';
import './bosses.js';
