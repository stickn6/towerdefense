import * as THREE from 'three';
import { glow, mat } from '../materials.js';
import { ballistaModel } from './towers/ballista.js';
import { cannonModel } from './towers/cannon.js';
import { frostModel } from './towers/frost.js';
import { teslaModel } from './towers/tesla.js';
import { flameModel } from './towers/flame.js';
import { mortarModel } from './towers/mortar.js';
import { prismModel } from './towers/prism.js';
import { venomModel } from './towers/venom.js';
import { mineModel } from './towers/mine.js';
import { beaconModel } from './towers/beacon.js';
import { railgunModel } from './towers/railgun.js';
import { vortexModel } from './towers/vortex.js';
import { missileModel } from './towers/missile.js';

/**
 * TOWER MODELS. TowerModels[towerId] = (tier, branch, def) => THREE.Object3D
 * Contract for the returned object (all optional except the object itself):
 *   userData.turret : Object3D rotated (around Y) to face tower.aim
 *   userData.barrel : Object3D that recoils on fire (moved along -X local briefly)
 *   userData.update(dt, tower, time) : per-frame animation hook
 *   userData.onFire(tower) : called when the tower fires
 *   userData.disabledFx(disabled) : glow parts switch off while the tower is disabled (EMP, frozen)
 * Models are ~0.85 tiles wide, base at y = 0, local +X is "forward" for the turret at yaw 0.
 * The entity view sets turret.rotation.y = -tower.aim (three.js yaw vs sim atan2(dz, dx)).
 * Builders live in ./towers/*.js and use the Kit (./towers/kit.js): static parts are merged per
 * (group, material) and cached per tower/tier/branch, so each tower costs only a few draw calls.
 */
export const TowerModels = Object.create(null);
Object.assign(TowerModels, {
  ballista: ballistaModel,
  cannon: cannonModel,
  frost: frostModel,
  tesla: teslaModel,
  flame: flameModel,
  mortar: mortarModel,
  prism: prismModel,
  venom: venomModel,
  mine: mineModel,
  beacon: beaconModel,
  railgun: railgunModel,
  vortex: vortexModel,
  missile: missileModel,
});

/** generic fallback: stone base + colored turret, grows with tier */
export function genericTower(tier, branch, def) {
  const g = new THREE.Group();
  const color = def.color || '#cccccc';
  const lvl = branch ? 4 : tier;
  const baseH = 0.25 + lvl * 0.08;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, baseH, 8), mat('#b9b2a3'));
  base.position.y = baseH / 2;
  g.add(base);
  const turret = new THREE.Group();
  turret.position.y = baseH;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.36), mat(color));
  head.position.y = 0.16;
  turret.add(head);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.45, 8), mat('#555555', { metalness: 0.5 }));
  barrel.rotation.z = Math.PI / 2;
  barrel.position.set(0.3, 0.18, 0);
  turret.add(barrel);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.07 + lvl * 0.015, 0), glow(color, 2));
  gem.position.set(-0.05, 0.38, 0);
  turret.add(gem);
  g.add(turret);
  g.userData.turret = turret;
  g.userData.barrel = barrel;
  g.userData.update = (dt) => {
    gem.rotation.y += dt * 2;
  };
  return g;
}

export function buildTowerModel(def, tier, branch) {
  const fn = TowerModels[def.id] || genericTower;
  return fn(tier, branch, def);
}
