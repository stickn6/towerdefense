import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glow, mat } from '../materials.js';
import { shared } from '../materials.js';

/**
 * PROJECTILE MODELS. ProjectileModels[visual.model] = (visual) => THREE.Object3D
 * The model points along local +X; the view orients it along the projectile velocity.
 * visual = { model, color, size, fxTrail? }. Models are pooled per (model,color,size) key, so
 * builders must not rely on per-instance state beyond what userData.update() recomputes.
 * Spinning parts live in a child group (the view overwrites the root orientation every frame).
 * visual.fxTrail ('smoke' | 'fire' | 'fuse' | 'streak' | 'toxic' | 'frost') is rendered by towerFx.
 *
 * Models: orb arrow lance shell clusterShell spikeShell bomblet mortarShell canister shard glob acid
 *         missile minimissile warhead none
 * Draw calls: the plain (non-emissive) parts of a model are merged into vertex-coloured meshes, one per
 * finish (matte / metal; staticParts(): cached per key + colour); only glowing / animated parts stay separate.
 */
export const ProjectileModels = Object.create(null);

const G = {};
const geo = (key, make) => G[key] || (G[key] = shared(make()));
const X = (g) => g.rotateZ(-Math.PI / 2); // Y-up primitive -> along +X

const _c = new THREE.Color();
const _e = new THREE.Euler();
/** part transform: [x, y, z] translation, [rx, ry, rz] rotation */
const T = (p = null, r = null) => {
  const m = new THREE.Matrix4();
  if (r) m.makeRotationFromEuler(_e.set(r[0], r[1], r[2]));
  if (p) m.setPosition(p[0], p[1], p[2]);
  return m;
};
/** vertex-coloured materials for merged parts: matte or metallic */
const VC = () => mat('#ffffff', { vertexColors: true });
const VC_METAL = () => mat('#ffffff', { vertexColors: true, metalness: 0.5, roughness: 0.4 });
const METAL = true; // part flag: merge onto the metallic material

/** merge parts into one geometry with baked vertex colours (cached per key) */
function mergedParts(key, parts) {
  return geo(key, () => {
    const list = parts.map(([pg, color, m]) => {
      const c = pg.index ? pg.toNonIndexed() : pg.clone();
      for (const name of Object.keys(c.attributes)) if (name !== 'position' && name !== 'normal') c.deleteAttribute(name);
      if (m) c.applyMatrix4(m);
      _c.set(color);
      const n = c.attributes.position.count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([_c.r, _c.g, _c.b], i * 3);
      c.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return c;
    });
    const merged = mergeGeometries(list);
    for (const c of list) c.dispose();
    return merged;
  });
}

/**
 * The static parts of a model: parts = [[geometry, cssColor, Matrix4 | null?, METAL?], ...]. Parts of the
 * same finish merge into one mesh (cached per key; include the colours that vary per visual in the key),
 * so a model costs one draw per finish it uses. Returns that mesh, or a group of the two.
 */
function staticParts(key, parts) {
  const metal = parts.filter((p) => p[3]);
  const matte = parts.filter((p) => !p[3]);
  const meshes = [];
  if (matte.length) meshes.push(new THREE.Mesh(mergedParts('static|' + key + '|p', matte), VC()));
  if (metal.length) meshes.push(new THREE.Mesh(mergedParts('static|' + key + '|m', metal), VC_METAL()));
  if (meshes.length === 1) return meshes[0];
  const g = new THREE.Group();
  g.add(...meshes);
  return g;
}

/** spin a child group around the flight axis (and optionally tumble) */
function spinner(root, child, rate, tumble = 0) {
  root.userData.update = (dt) => {
    child.rotation.x += dt * rate;
    if (tumble) child.rotation.z += dt * tumble;
  };
}

ProjectileModels.none = () => {
  const g = new THREE.Group();
  g.visible = false;
  return g;
};

ProjectileModels.orb = (v) => {
  const m = new THREE.Mesh(geo('orb', () => new THREE.IcosahedronGeometry(0.09, 1)), glow(v.color || '#ffffff', 3));
  m.scale.setScalar(v.size ?? 1);
  return m;
};

/** ballista bolt: shaft, steel head, red fletching */
ProjectileModels.arrow = (v) => {
  const g = new THREE.Group();
  const spin = new THREE.Group();
  g.add(spin);
  const tip = v.color || '#dddddd';
  const fl = geo('arrowFletch', () => new THREE.BoxGeometry(0.11, 0.07, 0.006).translate(-0.19, 0, 0));
  spin.add(
    staticParts('arrow|' + tip, [
      [geo('arrowShaft', () => X(new THREE.CylinderGeometry(0.02, 0.02, 0.46, 5))), '#a1784f'],
      [geo('arrowTip', () => X(new THREE.ConeGeometry(0.05, 0.14, 4)).translate(0.29, 0, 0)), tip, null, METAL],
      ...[0, 1, 2].map((i) => [fl, '#c62828', T(null, [(i / 3) * Math.PI * 2, 0, 0])]),
    ]),
  );
  g.scale.setScalar(v.size ?? 1);
  spinner(g, spin, 14);
  return g;
};

/** marksman lance: long silver bolt with a glowing tip */
ProjectileModels.lance = (v) => {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo('lanceShaft', () => X(new THREE.CylinderGeometry(0.018, 0.014, 0.6, 5))), mat('#cfd8dc', { metalness: 0.7, roughness: 0.3 })));
  g.add(new THREE.Mesh(geo('lanceTip', () => X(new THREE.ConeGeometry(0.045, 0.18, 4)).translate(0.38, 0, 0)), glow(v.color || '#b3f0ff', 2.2)));
  g.add(new THREE.Mesh(geo('lanceGlow', () => X(new THREE.CylinderGeometry(0.035, 0.0, 0.5, 6)).translate(-0.05, 0, 0)), glow(v.color || '#b3f0ff', 1.2)));
  g.scale.setScalar(v.size ?? 1);
  return g;
};

/** iron cannonball with a glowing fuse */
ProjectileModels.shell = (v) => {
  const g = new THREE.Group();
  const spin = new THREE.Group();
  g.add(spin);
  spin.add(
    staticParts('shell', [
      [geo('shell', () => new THREE.IcosahedronGeometry(0.1, 1)), '#2b2b30', null, METAL],
      [geo('shellFuse', () => new THREE.CylinderGeometry(0.015, 0.015, 0.06, 4).translate(0, 0.11, 0)), '#6d4c41'],
    ]),
  );
  spin.add(new THREE.Mesh(geo('shellSpark', () => new THREE.OctahedronGeometry(0.03, 0).translate(0, 0.15, 0)), glow(v.color || '#ffb74d', 3)));
  g.scale.setScalar(v.size ?? 1);
  spinner(g, spin, 0, 5);
  return g;
};

/** cluster shell: segmented casing with orange bomblet caps */
ProjectileModels.clusterShell = (v) => {
  const g = new THREE.Group();
  const spin = new THREE.Group();
  g.add(spin);
  spin.add(new THREE.Mesh(geo('clShell', () => new THREE.IcosahedronGeometry(0.1, 1)), mat('#3a3a40', { metalness: 0.5, roughness: 0.4 })));
  // the six bomblet caps share their (emissive) material: one merged mesh
  const caps = geo('clCaps', () => {
    const list = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      list.push(new THREE.SphereGeometry(0.035, 6, 4).translate(Math.cos(a) * 0.08, Math.sin(a) * 0.08, (i % 2 ? 1 : -1) * 0.03));
    }
    const m = mergeGeometries(list);
    for (const g of list) g.dispose();
    return m;
  });
  spin.add(new THREE.Mesh(caps, mat('#ff9100', { emissive: '#ff6d00', emissiveIntensity: 0.6 })));
  g.scale.setScalar(v.size ?? 1);
  spinner(g, spin, 6, 4);
  return g;
};

/** shrapnel shell: spiked iron ball */
ProjectileModels.spikeShell = (v) => {
  const g = new THREE.Group();
  const spin = new THREE.Group();
  g.add(spin);
  const spike = geo('spSpike', () => new THREE.ConeGeometry(0.025, 0.08, 4).translate(0, 0.11, 0));
  const dirs = [
    [0, 0, 0],
    [Math.PI, 0, 0],
    [Math.PI / 2, 0, 0],
    [-Math.PI / 2, 0, 0],
    [0, 0, Math.PI / 2],
    [0, 0, -Math.PI / 2],
  ];
  spin.add(
    staticParts('spikeShell', [[geo('spShell', () => new THREE.IcosahedronGeometry(0.095, 0)), '#3c3f46', null, METAL], ...dirs.map((r) => [spike, '#b0bec5', T(null, r), METAL])]),
  );
  spin.add(new THREE.Mesh(geo('spGlow', () => new THREE.OctahedronGeometry(0.04, 0)), glow(v.color || '#ffd180', 2)));
  g.scale.setScalar(v.size ?? 1);
  spinner(g, spin, 4, 6);
  return g;
};

/** cluster bomblet: small orange bomb with fins */
ProjectileModels.bomblet = (v) => {
  const g = new THREE.Group();
  const spin = new THREE.Group();
  g.add(spin);
  spin.add(new THREE.Mesh(geo('bomblet', () => new THREE.IcosahedronGeometry(0.05, 0)), mat('#ff8f00', { emissive: '#ff6d00', emissiveIntensity: 0.5 })));
  spin.add(new THREE.Mesh(geo('bombletFin', () => new THREE.BoxGeometry(0.05, 0.01, 0.07).translate(-0.05, 0, 0)), mat('#4e342e')));
  g.scale.setScalar(v.size ?? 1);
  spinner(g, spin, 12, 8);
  return g;
};

/** mortar shell: finned teardrop */
ProjectileModels.mortarShell = (v) => {
  const g = new THREE.Group();
  const fin = geo('mShellFin', () => new THREE.BoxGeometry(0.08, 0.12, 0.008).translate(-0.1, 0, 0));
  g.add(
    staticParts('mortarShell', [
      [geo('mShellBody', () => X(new THREE.CylinderGeometry(0.07, 0.05, 0.16, 8))), '#4a4f56', null, METAL],
      ...[0, 1].map((i) => [fin, '#33363c', T(null, [(i * Math.PI) / 2, 0, 0]), METAL]),
    ]),
  );
  g.add(new THREE.Mesh(geo('mShellNose', () => X(new THREE.ConeGeometry(0.07, 0.1, 8)).translate(0.13, 0, 0)), mat(v.color || '#ff9e40', { emissive: v.color || '#ff9e40', emissiveIntensity: 0.4 })));
  g.scale.setScalar(v.size ?? 1);
  return g;
};

/** napalm canister: striped fuel drum with a hot glowing core */
ProjectileModels.canister = (v) => {
  const g = new THREE.Group();
  const spin = new THREE.Group();
  g.add(spin);
  spin.add(
    staticParts('canister', [
      [geo('canBody', () => X(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 8))), '#d84315', null, METAL],
      [geo('canBand', () => X(new THREE.CylinderGeometry(0.073, 0.073, 0.04, 8))), '#fdd835'],
    ]),
  );
  spin.add(new THREE.Mesh(geo('canCap', () => X(new THREE.CylinderGeometry(0.05, 0.05, 0.24, 8))), glow(v.color || '#ff6d00', 2.2)));
  g.scale.setScalar(v.size ?? 1);
  spinner(g, spin, 9);
  return g;
};

/** ice shard: spinning crystal */
ProjectileModels.shard = (v) => {
  const g = new THREE.Group();
  const spin = new THREE.Group();
  g.add(spin);
  spin.add(new THREE.Mesh(geo('shard', () => new THREE.OctahedronGeometry(0.09, 0).scale(2.1, 0.6, 0.6)), glow(v.color || '#aef0ff', 0.9)));
  spin.add(new THREE.Mesh(geo('shardFlake', () => new THREE.OctahedronGeometry(0.05, 0).scale(0.6, 1.8, 0.6)), mat('#e0f7ff', { emissive: '#b3ecff', emissiveIntensity: 0.35 })));
  g.scale.setScalar(v.size ?? 1);
  spinner(g, spin, 10);
  return g;
};

/** venom glob: wobbling blob with a bright core */
function blob(v, keyCore) {
  const g = new THREE.Group();
  const outer = new THREE.Mesh(geo('globOuter', () => new THREE.IcosahedronGeometry(0.085, 1)), mat(v.color || '#8cff5a', { emissive: v.color || '#8cff5a', emissiveIntensity: 0.45, transparent: true, opacity: 0.8, roughness: 0.2 }));
  const core = new THREE.Mesh(geo(keyCore, () => new THREE.IcosahedronGeometry(0.045, 0)), glow(v.color || '#8cff5a', 2));
  g.add(outer, core);
  g.scale.setScalar(v.size ?? 1);
  let t = Math.random() * 6;
  g.userData.update = (dt) => {
    t += dt * 14;
    outer.scale.set(1.25 + Math.sin(t) * 0.12, 0.85 - Math.sin(t) * 0.1, 0.9 + Math.cos(t) * 0.1);
  };
  return g;
}
ProjectileModels.glob = (v) => blob(v, 'globCore');
ProjectileModels.acid = (v) => {
  const g = blob(v, 'acidCore');
  const drip = new THREE.Mesh(geo('acidDrip', () => new THREE.ConeGeometry(0.03, 0.08, 5).rotateZ(Math.PI / 2).translate(-0.1, 0, 0)), glow(v.color || '#e6ff3d', 1.3));
  g.add(drip);
  return g;
};

/** rocket: metal body, matte coloured nose and fins (+ extra matte parts), flickering exhaust */
function rocket(v, s, key, extra = []) {
  const g = new THREE.Group();
  const c = v.color || '#ef5350';
  const fin = geo(key + 'Fin', () => new THREE.BoxGeometry(0.07 * s, 0.1 * s, 0.006).translate(-0.11 * s, 0, 0));
  g.add(
    staticParts(key + '|' + c, [
      [geo(key + 'Body', () => X(new THREE.CylinderGeometry(0.04 * s, 0.04 * s, 0.26 * s, 6))), '#eceff1', null, METAL],
      [geo(key + 'Nose', () => X(new THREE.ConeGeometry(0.04 * s, 0.11 * s, 6)).translate(0.185 * s, 0, 0)), c],
      ...[0, 1].map((i) => [fin, c, T(null, [(i * Math.PI) / 2, 0, 0])]),
      ...extra,
    ]),
  );
  const flame = new THREE.Mesh(geo(key + 'Flame', () => X(new THREE.ConeGeometry(0.035 * s, 0.16 * s, 6)).rotateZ(Math.PI).translate(-0.2 * s, 0, 0)), glow('#ffb74d', 2.8));
  g.add(flame);
  g.scale.setScalar(v.size ?? 1);
  let t = Math.random() * 6;
  g.userData.update = (dt) => {
    t += dt * 40;
    const k = 0.8 + Math.sin(t) * 0.25;
    flame.scale.set(k, 1, 1);
  };
  return g;
}
ProjectileModels.missile = (v) => rocket(v, 1, 'msl');
ProjectileModels.minimissile = (v) => rocket(v, 0.7, 'mini');

/** doomsday warhead: huge bomb with hazard stripes */
ProjectileModels.warhead = (v) =>
  rocket({ ...v, color: '#d32f2f' }, 2.1, 'war', [
    [geo('warBand', () => X(new THREE.CylinderGeometry(0.087, 0.087, 0.06, 6)).translate(0.05, 0, 0)), '#fdd835'],
    [geo('warBand2', () => X(new THREE.CylinderGeometry(0.087, 0.087, 0.03, 6)).translate(-0.05, 0, 0)), '#212121'],
  ]);

export function buildProjectileModel(visual) {
  const fn = ProjectileModels[visual.model] || ProjectileModels.orb;
  return fn(visual);
}
