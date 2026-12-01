import * as THREE from 'three';
import { glow, mat } from '../materials.js';
import { shared } from '../materials.js';

/**
 * PROJECTILE MODELS. ProjectileModels[visual.model] = (visual) => THREE.Object3D
 * The model points along local +X; the view orients it along the projectile velocity.
 * visual = { model, color, size, trail? }. Models are pooled per (model,color,size) key, so
 * builders must not rely on per-instance state beyond what userData.reset() restores.
 */
export const ProjectileModels = Object.create(null);

const G = {};
const geo = (key, make) => G[key] || (G[key] = shared(make()));

ProjectileModels.orb = (v) => {
  const m = new THREE.Mesh(
    geo('orb', () => new THREE.IcosahedronGeometry(0.09, 1)),
    glow(v.color || '#ffffff', 3),
  );
  m.scale.setScalar(v.size ?? 1);
  return m;
};

ProjectileModels.arrow = (v) => {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(
    geo('arrowShaft', () => new THREE.CylinderGeometry(0.018, 0.018, 0.42, 4).rotateZ(Math.PI / 2)),
    mat('#8d6e63'),
  );
  const tip = new THREE.Mesh(
    geo('arrowTip', () => new THREE.ConeGeometry(0.045, 0.12, 4).rotateZ(-Math.PI / 2).translate(0.25, 0, 0)),
    mat(v.color || '#dddddd', { metalness: 0.6 }),
  );
  g.add(shaft, tip);
  g.scale.setScalar(v.size ?? 1);
  return g;
};

ProjectileModels.shell = (v) => {
  const m = new THREE.Mesh(geo('shell', () => new THREE.SphereGeometry(0.1, 8, 6)), mat(v.color || '#333', { metalness: 0.4, roughness: 0.4 }));
  m.scale.setScalar(v.size ?? 1);
  return m;
};

ProjectileModels.shard = (v) => {
  const m = new THREE.Mesh(
    geo('shard', () => new THREE.OctahedronGeometry(0.09, 0).scale(2, 0.6, 0.6)),
    glow(v.color || '#aef0ff', 2),
  );
  m.scale.setScalar(v.size ?? 1);
  return m;
};

ProjectileModels.glob = (v) => {
  const m = new THREE.Mesh(geo('glob', () => new THREE.IcosahedronGeometry(0.08, 0)), glow(v.color || '#8cff5a', 1.6));
  m.scale.setScalar(v.size ?? 1);
  return m;
};

ProjectileModels.missile = (v) => {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    geo('missileBody', () => new THREE.CylinderGeometry(0.04, 0.04, 0.26, 6).rotateZ(Math.PI / 2)),
    mat('#e0e0e0', { metalness: 0.5 }),
  );
  const nose = new THREE.Mesh(
    geo('missileNose', () => new THREE.ConeGeometry(0.04, 0.1, 6).rotateZ(-Math.PI / 2).translate(0.18, 0, 0)),
    mat(v.color || '#ef5350'),
  );
  const flame = new THREE.Mesh(
    geo('missileFlame', () => new THREE.ConeGeometry(0.035, 0.12, 6).rotateZ(Math.PI / 2).translate(-0.18, 0, 0)),
    glow('#ffb74d', 4),
  );
  g.add(body, nose, flame);
  g.scale.setScalar(v.size ?? 1);
  return g;
};

export function buildProjectileModel(visual) {
  const fn = ProjectileModels[visual.model] || ProjectileModels.orb;
  return fn(visual);
}
