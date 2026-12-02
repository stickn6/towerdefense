import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glow, mat, shared } from '../../materials.js';

/**
 * Tower model kit: cached low-poly primitives + a builder that MERGES static parts per
 * (parent group, material) into one mesh. Merged geometries are cached per model key
 * (tower id + tier + branch), so 60 towers cost a handful of draw calls each and
 * rebuilding an upgraded tower is cheap. Animated parts are ordinary meshes (k.mesh()).
 */

// ------------------------------------------------------------------ geometry cache
const GEO = new Map();

/** normalise a primitive for merging: non-indexed, position + normal only */
function prep(g) {
  let out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  for (const name of Object.keys(out.attributes)) if (name !== 'position' && name !== 'normal') out.deleteAttribute(name);
  if (!out.attributes.normal) out.computeVertexNormals();
  return shared(out);
}

export function geo(key, make) {
  let g = GEO.get(key);
  if (!g) GEO.set(key, (g = prep(make())));
  return g;
}

const f = (v) => Math.round(v * 1000);
export const G = {
  box: (w, h, d) => geo(`box${f(w)},${f(h)},${f(d)}`, () => new THREE.BoxGeometry(w, h, d)),
  cyl: (rt, rb, h, s = 8, open = false) => geo(`cyl${f(rt)},${f(rb)},${f(h)},${s},${open}`, () => new THREE.CylinderGeometry(rt, rb, h, s, 1, open)),
  cone: (r, h, s = 8) => geo(`cone${f(r)},${f(h)},${s}`, () => new THREE.ConeGeometry(r, h, s)),
  sphere: (r, ws = 8, hs = 6) => geo(`sph${f(r)},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs)),
  hemi: (r, ws = 10, hs = 4) => geo(`hemi${f(r)},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, Math.PI / 2)),
  ico: (r, d = 0) => geo(`ico${f(r)},${d}`, () => new THREE.IcosahedronGeometry(r, d)),
  oct: (r) => geo(`oct${f(r)}`, () => new THREE.OctahedronGeometry(r, 0)),
  dodeca: (r) => geo(`dod${f(r)}`, () => new THREE.DodecahedronGeometry(r, 0)),
  tetra: (r) => geo(`tet${f(r)}`, () => new THREE.TetrahedronGeometry(r, 0)),
  torus: (r, t, rs = 6, ts = 16, arc = Math.PI * 2) => geo(`tor${f(r)},${f(t)},${rs},${ts},${f(arc)}`, () => new THREE.TorusGeometry(r, t, rs, ts, arc)),
  /** horizontal torus (lying flat on XZ) */
  ring: (r, t, rs = 5, ts = 18) => geo(`ringf${f(r)},${f(t)},${rs},${ts}`, () => new THREE.TorusGeometry(r, t, rs, ts).rotateX(Math.PI / 2)),
  /** cylinder lying along local +X (barrels, rails) */
  tube: (rt, rb, len, s = 8) => geo(`tube${f(rt)},${f(rb)},${f(len)},${s}`, () => new THREE.CylinderGeometry(rt, rb, len, s).rotateZ(-Math.PI / 2)),
  /** prism with n sides (crystals) stretched in Y */
  crystal: (r, h, n = 6) =>
    geo(`crys${f(r)},${f(h)},${n}`, () => {
      const g = new THREE.CylinderGeometry(0, r, h * 0.3, n).translate(0, h * 0.35, 0);
      const mid = new THREE.CylinderGeometry(r, r, h * 0.4, n);
      const bot = new THREE.CylinderGeometry(r, 0, h * 0.3, n).translate(0, -h * 0.35, 0);
      const m = mergeGeometries([g.toNonIndexed(), mid.toNonIndexed(), bot.toNonIndexed()]);
      g.dispose();
      mid.dispose();
      bot.dispose();
      return m;
    }),
};

// ------------------------------------------------------------------ palette
/** global emissive scale for tower glows (bloom is strong on bright colours) */
const GLOW_SCALE = 0.62;
export const M = {
  stone: () => mat('#b3ab9c'),
  stoneDark: () => mat('#857e72'),
  stoneLight: () => mat('#d8d0c0'),
  wood: () => mat('#9a6f45'),
  woodDark: () => mat('#5e4230'),
  woodLight: () => mat('#c08a55'),
  iron: () => mat('#4b5058', { metalness: 0.45, roughness: 0.55 }),
  ironDark: () => mat('#2f3237', { metalness: 0.45, roughness: 0.55 }),
  steel: () => mat('#9aa3ad', { metalness: 0.55, roughness: 0.4 }),
  gold: () => mat('#e2b33f', { metalness: 0.65, roughness: 0.35 }),
  copper: () => mat('#c47a48', { metalness: 0.6, roughness: 0.4 }),
  brass: () => mat('#caa055', { metalness: 0.6, roughness: 0.4 }),
  cloth: (c) => mat(c, { side: THREE.DoubleSide }),
  paint: (c) => mat(c),
  metal: (c) => mat(c, { metalness: 0.5, roughness: 0.45 }),
  glow: (c, i = 2.2) => glow(c, Math.round(i * GLOW_SCALE * 100) / 100),
  /** softer emissive (lit surfaces that glow a little without blooming hard) */
  emit: (c, i = 0.6) => mat(c, { emissive: c, emissiveIntensity: i, roughness: 0.5 }),
  glass: (c, o = 0.55) => mat(c, { transparent: true, opacity: o, emissive: c, emissiveIntensity: 0.6, roughness: 0.15, depthWrite: false }),
};

// ------------------------------------------------------------------ builder
const MERGED = new Map(); // modelKey -> [{ slot, material, geometry }]
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

export class Kit {
  /**
   * @param key unique model key (e.g. 'cannon|3|a'); static geometry merged per key is cached
   */
  constructor(key) {
    this.key = key;
    this.root = new THREE.Group();
    this.groups = [this.root];
    this.parts = []; // { slot, material, geometry, matrix }
    this.cached = MERGED.get(key) || null;
    this.glows = []; // meshes hidden while the tower is disabled
  }

  /** new sub-group (pivot) under `parent` at (x,y,z) */
  group(parent = this.root, x = 0, y = 0, z = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    this.groups.push(g);
    return g;
  }

  /** static part merged into its parent: add(parent, geometry, material, [x,y,z], [rx,ry,rz], [sx,sy,sz]) */
  add(parent, geometry, material, p = null, r = null, s = null) {
    if (this.cached) return this;
    const slot = this.groups.indexOf(parent);
    if (slot < 0) throw new Error('Kit.add: unknown parent group');
    _p.set(p ? p[0] : 0, p ? p[1] : 0, p ? p[2] : 0);
    _e.set(r ? r[0] : 0, r ? r[1] : 0, r ? r[2] : 0);
    _q.setFromEuler(_e);
    if (typeof s === 'number') _s.set(s, s, s);
    else _s.set(s ? s[0] : 1, s ? s[1] : 1, s ? s[2] : 1);
    this.parts.push({ slot, material, geometry, matrix: new THREE.Matrix4().compose(_p, _q, _s) });
    return this;
  }

  /** animated part: a real mesh */
  mesh(parent, geometry, material, p = null, r = null, s = null) {
    const m = new THREE.Mesh(geometry, material);
    if (p) m.position.set(p[0], p[1], p[2]);
    if (r) m.rotation.set(r[0], r[1], r[2]);
    if (s != null) typeof s === 'number' ? m.scale.setScalar(s) : m.scale.set(s[0], s[1], s[2]);
    parent.add(m);
    if (material.emissiveIntensity > 0.9 || material.blending === THREE.AdditiveBlending) this.glows.push(m);
    return m;
  }

  /** invisible marker (e.g. the muzzle point: root.userData.muzzle) */
  marker(parent, x = 0, y = 0, z = 0) {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  }

  /** merge static parts (or reuse the cached merge) and return the root object */
  finish() {
    let chunks = this.cached;
    if (!chunks) {
      // Bucket static parts per group: plain opaque materials are baked into vertex colours and
      // share one 'matte' or one 'metal' material; emissive / transparent materials keep their own.
      const bySlot = new Map();
      for (const p of this.parts) {
        const b = bucketOf(p.material);
        const k = p.slot + '|' + (b || p.material.uuid);
        let e = bySlot.get(k);
        if (!e) bySlot.set(k, (e = { slot: p.slot, material: b ? BUCKET_MATS[b]() : p.material, baked: !!b, list: [] }));
        const g = p.geometry.clone().applyMatrix4(p.matrix);
        if (e.baked) bakeColor(g, p.material.color);
        e.list.push(g);
      }
      chunks = [];
      for (const e of bySlot.values()) {
        const merged = e.list.length === 1 ? e.list[0] : mergeGeometries(e.list);
        if (merged !== e.list[0]) for (const g of e.list) g.dispose();
        merged.computeBoundingSphere();
        chunks.push({ slot: e.slot, material: e.material, geometry: shared(merged) });
      }
      MERGED.set(this.key, chunks);
    }
    for (const c of chunks) {
      const g = this.groups[c.slot];
      if (!g) continue;
      const m = new THREE.Mesh(c.geometry, c.material);
      g.add(m);
      if (c.material.emissiveIntensity > 0.9 && c.material.emissive?.getHex()) {
        this.glows.push(m);
        m.userData.noShadow = true;
      }
    }
    const glows = this.glows;
    const ud = this.root.userData;
    const root = this.root;
    // tiny parts (studs, gems, small rockets) cast shadows nobody can see; each caster costs one
    // shadow-pass draw per tower. The pedestal / turret / barrel chunks keep the silhouette.
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || o.userData.noShadow) return;
      const g = o.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      if (g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() < SMALL_CASTER) o.userData.noShadow = true;
    });
    ud.disabledFx = (disabled) => {
      if (!ud._shadowFixed) {
        // EntityViews enables shadows on every mesh after building; glows/sparks needn't cast any
        ud._shadowFixed = true;
        root.traverse((o) => {
          if (o.isMesh && (o.userData.noShadow || glows.includes(o))) o.castShadow = false;
        });
      }
      if (disabled === ud._disabled) return;
      ud._disabled = disabled;
      for (const m of glows) if (!m.userData.flash) m.visible = !disabled;
    };
    return this.root;
  }

  /**
   * Animated cloud of identical small parts in ONE draw call (sparks, flames, bubbles).
   * Update with setInst(mesh, i, x, y, z, sx, sy, sz, ry) then mesh.instanceMatrix.needsUpdate = true.
   */
  instanced(parent, geometry, material, count) {
    const m = new THREE.InstancedMesh(geometry, material, count);
    m.frustumCulled = false;
    m.userData.noShadow = true;
    parent.add(m);
    if (material.emissiveIntensity > 0.9) this.glows.push(m);
    for (let i = 0; i < count; i++) setInst(m, i, 0, 0, 0, 1, 1, 1, 0);
    return m;
  }
}

/** world bounding radius (tiles) under which a tower part does not cast a shadow */
const SMALL_CASTER = 0.08;

const _im = new THREE.Matrix4();
const _iq = new THREE.Quaternion();
const _ie = new THREE.Euler();
const _ip = new THREE.Vector3();
const _is = new THREE.Vector3();
/** set one instance transform (scale 0 hides it) */
export function setInst(mesh, i, x, y, z, sx, sy, sz, ry = 0) {
  _ip.set(x, y, z);
  _ie.set(0, ry, 0);
  _iq.setFromEuler(_ie);
  _is.set(sx, sy, sz);
  mesh.setMatrixAt(i, _im.compose(_ip, _iq, _is));
}

const BUCKET_MATS = {
  matte: () => mat('#ffffff', { vertexColors: true, roughness: 0.85, metalness: 0.05 }),
  metal: () => mat('#ffffff', { vertexColors: true, roughness: 0.45, metalness: 0.5 }),
};
/** 'matte' | 'metal' for plain opaque materials, null for materials that must stay separate */
function bucketOf(m) {
  if (!m.isMeshStandardMaterial || m.transparent || m.vertexColors) return null;
  if (m.emissive && m.emissive.getHex() !== 0 && m.emissiveIntensity > 0) return null;
  return m.metalness >= 0.3 ? 'metal' : 'matte';
}
function bakeColor(g, color) {
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = color.r;
    arr[i * 3 + 1] = color.g;
    arr[i * 3 + 2] = color.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

/** level 1..4 from (tier, branch) */
export const lvlOf = (tier, branch) => (branch ? 4 : tier);

/**
 * Standard pedestal shared by most towers. style: 'stone' | 'metal' | 'wood' | 'dark' | 'crystal'
 * Grows with level: L2 metal band, L3 gold trim + corner studs, L4 accent rune ring.
 * Tier pips (small gold studs at the front) show the upgrade level at a glance. Returns top height.
 */
export function pedestal(k, level, opts = {}) {
  const style = opts.style || 'stone';
  const accent = opts.accent || '#ffd54f';
  const r = opts.radius ?? 0.42;
  const h = opts.height ?? 0.16 + level * 0.025;
  const body = style === 'metal' ? M.iron() : style === 'dark' ? mat('#3d3a48') : style === 'wood' ? M.stoneDark() : style === 'crystal' ? mat('#8d86a8') : M.stone();
  const top = style === 'metal' ? M.steel() : style === 'dark' ? mat('#57526a') : style === 'wood' ? M.wood() : style === 'crystal' ? mat('#b2abc9') : M.stoneLight();
  const root = k.root;
  // footing
  k.add(root, G.cyl(r * 0.98, r, 0.06, 8), M.stoneDark(), [0, 0.03, 0]);
  k.add(root, G.cyl(r * 0.88, r * 0.96, h, 8), body, [0, 0.06 + h / 2, 0], [0, Math.PI / 8, 0]);
  k.add(root, G.cyl(r * 0.9, r * 0.9, 0.04, 8), top, [0, 0.06 + h + 0.02, 0], [0, Math.PI / 8, 0]);
  const topY = 0.06 + h + 0.04;
  if (level >= 2) k.add(root, G.cyl(r * 0.97, r * 0.97, 0.035, 8), style === 'metal' ? M.ironDark() : M.iron(), [0, 0.06 + h * 0.45, 0], [0, Math.PI / 8, 0]);
  if (level >= 3) {
    k.add(root, G.torus(r * 0.86, 0.022, 4, 8), M.gold(), [0, topY - 0.01, 0], [Math.PI / 2, 0, Math.PI / 8]);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      k.add(root, G.box(0.09, h + 0.06, 0.09), style === 'metal' ? M.steel() : M.stoneLight(), [Math.cos(a) * r * 0.86, 0.06 + (h + 0.06) / 2, Math.sin(a) * r * 0.86], [0, -a, 0]);
      k.add(root, G.oct(0.045), M.gold(), [Math.cos(a) * r * 0.86, 0.06 + h + 0.1, Math.sin(a) * r * 0.86]);
    }
  }
  if (level >= 4) k.add(root, G.ring(r * 0.99, 0.014, 4, 24), M.glow(accent, 1.1), [0, 0.1, 0]);
  // tier pips on the front-right face (always visible from the default camera)
  const pips = Math.min(level, 3);
  for (let i = 0; i < pips; i++) {
    const a = Math.PI * 0.5 + (i - (pips - 1) / 2) * 0.32;
    k.add(root, G.oct(0.03), level >= 4 ? M.glow(accent, 1.4) : M.gold(), [Math.cos(a) * r * 0.93, 0.06 + h * 0.6, Math.sin(a) * r * 0.93]);
  }
  return topY;
}

/** simple per-model flash helper: a glow mesh that pops on fire and fades */
export function flasher(mesh, peak = 1.6, decay = 9) {
  mesh.visible = false;
  mesh.userData.flash = true;
  let v = 0;
  return {
    fire() {
      v = 1;
      mesh.visible = true;
    },
    update(dt) {
      if (v <= 0) return;
      v = Math.max(0, v - dt * decay);
      mesh.visible = v > 0.02;
      mesh.scale.setScalar(0.4 + v * peak);
    },
  };
}
