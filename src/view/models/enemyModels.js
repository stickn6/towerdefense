import * as THREE from 'three';
import { glow, mat, shared } from '../materials.js';
import { VALE_MODELS } from './enemies/vale.js';
import { DUNES_MODELS } from './enemies/dunes.js';
import { FROST_MODELS } from './enemies/frost.js';
import { CRYSTAL_MODELS } from './enemies/crystal.js';
import { VOID_MODELS } from './enemies/void.js';

/**
 * ENEMY MODELS. EnemyModels[enemyId] = (def) => THREE.Object3D
 * Contract:
 *   - model faces local +X (the entity view rotates it to the movement direction)
 *   - feet at y = 0 (flyers too: the view lifts them to FLY_HEIGHT)
 *   - overall size roughly def.size tiles (scuttler ~0.4 tiles wide)
 *   - userData.update(dt, enemy, time): optional per-frame animation (walk cycle, wings, ...)
 *   - userData.height: height of the model top (health bar placement), default 0.8 * size
 *   - userData.setHidden(bool): optional custom look for unrevealed stealth units
 *     (default: the view makes the model semi-transparent via a per-model material swap)
 *   - userData.reset(enemy): optional, called when a pooled model is (re)assigned to an enemy
 * PERFORMANCE: models are pooled per enemy type and reused. Build geometries ONCE per type
 * (cache them in a module-level map and mark them with shared()) and use cached materials
 * from ../materials.js. Do not keep per-enemy state in closures that survives reuse without
 * resetting it in update().
 *
 * The real models live in ./enemies/*.js (one file per world) and are authored with the kit in
 * ./enemies/kit.js: merged vertex-colored static bodies + a few animated limbs per creature, so a
 * typical enemy costs 3-7 draw calls. Per-instance animation state is reset via userData.reset.
 */
export const EnemyModels = Object.create(null);
Object.assign(EnemyModels, VALE_MODELS, DUNES_MODELS, FROST_MODELS, CRYSTAL_MODELS, VOID_MODELS);

/** generic fallback: blob body with eyes and legs (used for enemy ids without a dedicated model) */
const geoCache = new Map();
function cachedGeo(key, make) {
  let g = geoCache.get(key);
  if (!g) geoCache.set(key, (g = shared(make())));
  return g;
}

export function genericEnemy(def) {
  const g = new THREE.Group();
  const s = (def.size ?? 1) * 0.3;
  const body = new THREE.Mesh(cachedGeo('body' + s, () => new THREE.IcosahedronGeometry(s, 1)), mat(def.color || '#999999'));
  body.position.y = s * 1.05;
  body.scale.set(1.15, 0.9, 1);
  g.add(body);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(cachedGeo('eye' + s, () => new THREE.SphereGeometry(s * 0.16, 6, 4)), glow(def.boss ? '#ff3d3d' : '#fff59d', 2));
    eye.position.set(s * 0.85, s * 1.25, side * s * 0.35);
    g.add(eye);
  }
  const legs = [];
  if (!def.flying) {
    for (let i = 0; i < 4; i++) {
      const leg = new THREE.Mesh(cachedGeo('leg' + s, () => new THREE.CylinderGeometry(s * 0.09, s * 0.06, s * 0.7, 5)), mat('#3e3e3e'));
      leg.position.set((i < 2 ? 1 : -1) * s * 0.45, s * 0.35, (i % 2 ? 1 : -1) * s * 0.5);
      g.add(leg);
      legs.push(leg);
    }
  } else {
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(cachedGeo('wing' + s, () => new THREE.ConeGeometry(s * 0.4, s * 1.4, 3)), mat(def.color || '#999', { side: THREE.DoubleSide }));
      wing.rotation.x = (side * Math.PI) / 2;
      wing.position.set(0, s * 1.2, side * s * 0.9);
      g.add(wing);
      legs.push(wing);
    }
  }
  g.userData.height = s * 2.2;
  g.userData.update = (dt, e, t) => {
    const k = t * 10 * (e.baseSpeed || 1) + e.id;
    if (def.flying) {
      for (let i = 0; i < legs.length; i++) legs[i].rotation.x = ((i ? 1 : -1) * Math.PI) / 2 + Math.sin(k * 1.5) * 0.5 * (i ? 1 : -1);
    } else {
      body.position.y = s * 1.05 + Math.abs(Math.sin(k)) * s * 0.12;
      for (let i = 0; i < legs.length; i++) legs[i].rotation.z = Math.sin(k + (i % 2) * Math.PI) * 0.5;
    }
  };
  return g;
}

export function buildEnemyModel(def) {
  const fn = EnemyModels[def.id] || genericEnemy;
  return fn(def);
}
