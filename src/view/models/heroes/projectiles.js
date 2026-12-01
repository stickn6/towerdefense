import * as THREE from 'three';
import { glow, mat, shared } from '../../materials.js';
import { ProjectileModels } from '../projectileModels.js';

/**
 * Hero & spell projectile models (registered into ProjectileModels; pooled by the entity view).
 * All point along local +X. Trails are drawn by heroFx ('heroTrails' module) from visual.heroTrail.
 *   heroArrow     Lyra's luminous leaf-tipped arrow
 *   heroFireball  Seraphine's fireball (white-hot core in a licking flame shell)
 *   heroVoidBolt  Vex's void bolt (black core, spinning violet ring)
 *   heroArcane    Arcane Barrage missile (magenta star with a halo)
 */
const G = {};
const geo = (key, make) => G[key] || (G[key] = shared(make()));
const X = (g) => g.rotateZ(-Math.PI / 2);

function spin(root, child, rate, axis = 'x') {
  root.userData.update = (dt) => {
    child.rotation[axis] += dt * rate;
  };
}

ProjectileModels.heroArrow = (v) => {
  const g = new THREE.Group();
  const c = v.color || '#69f0ae';
  g.add(new THREE.Mesh(geo('hArrowShaft', () => X(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 5))), mat('#d7ccc8')));
  g.add(new THREE.Mesh(geo('hArrowTip', () => new THREE.OctahedronGeometry(0.05, 0).scale(1.6, 0.55, 0.9).translate(0.24, 0, 0)), glow(c, 2.4)));
  const fl = geo('hArrowFletch', () => new THREE.OctahedronGeometry(0.05, 0).scale(1.4, 0.15, 0.7).translate(-0.18, 0, 0));
  const fm = glow(c, 1.2);
  for (let i = 0; i < 2; i++) {
    const f = new THREE.Mesh(fl, fm);
    f.rotation.x = (i * Math.PI) / 2;
    g.add(f);
  }
  g.scale.setScalar(v.size ?? 1);
  return g;
};

ProjectileModels.heroFireball = (v) => {
  const g = new THREE.Group();
  const c = v.color || '#ff7a2e';
  const shell = new THREE.Group();
  g.add(shell);
  shell.add(new THREE.Mesh(geo('hFireCore', () => new THREE.IcosahedronGeometry(0.07, 1)), glow('#fff3c4', 3)));
  const outer = new THREE.Mesh(
    geo('hFireOuter', () => new THREE.IcosahedronGeometry(0.11, 0)),
    mat(c, { emissive: c, emissiveIntensity: 1.8, transparent: true, opacity: 0.75, depthWrite: false }),
  );
  shell.add(outer);
  const tail = new THREE.Mesh(geo('hFireTail', () => X(new THREE.ConeGeometry(0.09, 0.3, 6)).rotateZ(Math.PI).translate(-0.16, 0, 0)), mat(c, { emissive: c, emissiveIntensity: 1.4, transparent: true, opacity: 0.55, depthWrite: false }));
  g.add(tail);
  g.scale.setScalar(v.size ?? 1);
  let t = Math.random() * 6;
  g.userData.update = (dt) => {
    t += dt;
    shell.rotation.x += dt * 9;
    shell.rotation.y += dt * 5;
    const k = 1 + Math.sin(t * 30) * 0.12;
    outer.scale.set(k, 2 - k, k);
    tail.scale.set(1 + Math.sin(t * 24) * 0.2, 1, 1);
  };
  return g;
};

ProjectileModels.heroVoidBolt = (v) => {
  const g = new THREE.Group();
  const c = v.color || '#c77dff';
  const inner = new THREE.Group();
  g.add(inner);
  inner.add(new THREE.Mesh(geo('hVoidCore', () => new THREE.IcosahedronGeometry(0.055, 0)), mat('#12001f', { roughness: 0.3 })));
  inner.add(new THREE.Mesh(geo('hVoidRing', () => new THREE.TorusGeometry(0.085, 0.014, 4, 14).rotateY(Math.PI / 2)), glow(c, 2.6)));
  inner.add(new THREE.Mesh(geo('hVoidHalo', () => new THREE.IcosahedronGeometry(0.09, 0)), mat(c, { emissive: c, emissiveIntensity: 1.2, transparent: true, opacity: 0.35, depthWrite: false })));
  g.scale.setScalar(v.size ?? 1);
  spin(g, inner, 12);
  return g;
};

ProjectileModels.heroArcane = (v) => {
  const g = new THREE.Group();
  const c = v.color || '#e040fb';
  const inner = new THREE.Group();
  g.add(inner);
  inner.add(new THREE.Mesh(geo('hArcCore', () => new THREE.OctahedronGeometry(0.06, 0).scale(1.6, 1, 1)), glow('#ffd6ff', 3)));
  inner.add(new THREE.Mesh(geo('hArcStar', () => new THREE.OctahedronGeometry(0.1, 0).scale(0.4, 1, 1)), glow(c, 2.2)));
  g.scale.setScalar(v.size ?? 1);
  spin(g, inner, 16);
  return g;
};
