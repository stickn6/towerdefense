import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { basic, glow, mat, shared } from '../../materials.js';

/**
 * Enemy model kit: tiny DSL to author low-poly creatures as MERGED, VERTEX-COLORED geometries.
 *
 *   const G = cached('scuttler', () => ({
 *     body: build((b) => b.add('ico', '#7a9a3a', [0, 0.4, 0], [0.5, 0.3, 0.4]).mirror('cone4', '#333', [..], ..)),
 *     eyes: build((b) => b.mirror('sph', '#fff', [0.4, 0.5, 0.12], 0.06)),
 *   }));
 *
 * - Static parts of a creature are merged into ONE geometry with per-vertex colors (one draw call),
 *   animated limbs are separate (shared) geometries; glowing bits use a cached glow() material.
 * - All geometries are built once per enemy type and marked shared() (models are pooled & reused).
 * - Model units: rig.scale = def.size * UNIT. A size-1 creature is ~1 unit long/tall (~0.5 tiles).
 */
export const UNIT = 0.56;

// ------------------------------------------------------------------ unit shapes
const SHAPES = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  ico: () => new THREE.IcosahedronGeometry(1, 0),
  ico1: () => new THREE.IcosahedronGeometry(1, 1),
  oct: () => new THREE.OctahedronGeometry(1, 0),
  tet: () => new THREE.TetrahedronGeometry(1, 0),
  dod: () => new THREE.DodecahedronGeometry(1, 0),
  sph: () => new THREE.SphereGeometry(1, 8, 6),
  sphLo: () => new THREE.SphereGeometry(1, 6, 4),
  dome: () => new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
  cone3: () => new THREE.ConeGeometry(1, 1, 3),
  cone4: () => new THREE.ConeGeometry(1, 1, 4),
  cone5: () => new THREE.ConeGeometry(1, 1, 5),
  cone6: () => new THREE.ConeGeometry(1, 1, 6),
  cone8: () => new THREE.ConeGeometry(1, 1, 8),
  cyl4: () => new THREE.CylinderGeometry(1, 1, 1, 4),
  cyl5: () => new THREE.CylinderGeometry(1, 1, 1, 5),
  cyl6: () => new THREE.CylinderGeometry(1, 1, 1, 6),
  cyl8: () => new THREE.CylinderGeometry(1, 1, 1, 8),
  frus5: () => new THREE.CylinderGeometry(0.6, 1, 1, 5),
  frus6: () => new THREE.CylinderGeometry(0.6, 1, 1, 6),
  frus8: () => new THREE.CylinderGeometry(0.6, 1, 1, 8),
  torus: () => new THREE.TorusGeometry(1, 0.18, 5, 14),
  ring: () => new THREE.TorusGeometry(1, 0.06, 3, 24),
  // flat ground ring (XZ plane), outer radius 1
  flatRing: () => new THREE.RingGeometry(0.965, 1, 48, 1).rotateX(-Math.PI / 2),
  disc: () => new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2),
  // flat wing blade: triangle in the XZ plane (root at origin, tip along +Z), 2-sided via thickness
  blade: () => {
    const g = new THREE.CylinderGeometry(0, 1, 1, 3, 1);
    g.rotateX(Math.PI / 2);
    g.scale(1, 0.06, 1);
    g.translate(0, 0, 0.5);
    return g;
  },
  // feather/leaf: flattened diamond along +Z from origin
  leaf: () => {
    const g = new THREE.OctahedronGeometry(0.5, 0);
    g.scale(0.5, 0.08, 1);
    g.translate(0, 0, 0.5);
    return g;
  },
};

const unitCache = new Map();
function unitGeo(name) {
  let g = unitCache.get(name);
  if (!g) {
    const make = SHAPES[name];
    if (!make) throw new Error('kit: unknown shape ' + name);
    g = make();
    g.deleteAttribute('uv');
    if (g.index) g = g.toNonIndexed();
    unitCache.set(name, g);
  }
  return g;
}

// ------------------------------------------------------------------ builder
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _v = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

const asVec = (v, d) => (v == null ? [d, d, d] : typeof v === 'number' ? [v, v, v] : v);

export class Builder {
  constructor(seed = 1) {
    this.parts = [];
    this.seed = seed;
  }

  /** add a unit shape: position p [x,y,z], scale s (number|[x,y,z]), rotation r [rx,ry,rz] (radians) */
  add(shape, color, p = 0, s = 1, r = 0, jitter = 0.07) {
    const pp = asVec(p, 0);
    const ss = asVec(s, 1);
    const rr = asVec(r, 0);
    _e.set(rr[0], rr[1], rr[2]);
    _q.setFromEuler(_e);
    _m.compose(_p.set(pp[0], pp[1], pp[2]), _q, _s.set(ss[0], ss[1], ss[2]));
    return this.addMatrix(shape, color, _m, jitter);
  }

  /** a limb segment: unit shape stretched from point a to point c (its local Y axis), thickness r */
  seg(shape, color, a, c, r = 0.05, jitter = 0.07) {
    _v.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const len = _v.length() || 0.001;
    _v.multiplyScalar(1 / len);
    _q.setFromUnitVectors(_up, _v);
    const rr = asVec(r, 0.05);
    _m.compose(_p.set((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2), _q, _s.set(rr[0], len, rr[2]));
    return this.addMatrix(shape, color, _m, jitter);
  }

  /** seg() plus its z-mirror */
  mseg(shape, color, a, c, r, jitter) {
    this.seg(shape, color, a, c, r, jitter);
    return this.seg(shape, color, [a[0], a[1], -a[2]], [c[0], c[1], -c[2]], r, jitter);
  }

  /** a two-segment insect/spider leg from hip (x,y,z) out to a foot on the ground */
  leg(color, x, y, z, { reach = 0.28, knee = 0.12, r = 0.035, fwd = 0 } = {}) {
    const side = z >= 0 ? 1 : -1;
    const k = [x + fwd * 0.5, y + knee, z + side * reach * 0.6];
    const f = [x + fwd, 0, z + side * reach];
    this.seg('cyl4', color, [x, y, z], k, r);
    return this.seg('cyl4', color, k, f, r * 0.75);
  }

  addMatrix(shape, color, matrix, jitter = 0.07) {
    const g = unitGeo(shape).clone();
    g.applyMatrix4(matrix);
    _c.set(color);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 3) {
      // per-triangle brightness jitter for a hand-made faceted look
      this.seed = (this.seed * 16807) % 2147483647;
      const k = 1 + ((this.seed / 2147483647) * 2 - 1) * jitter;
      for (let v = 0; v < 3 && i + v < n; v++) {
        col[(i + v) * 3] = _c.r * k;
        col[(i + v) * 3 + 1] = _c.g * k;
        col[(i + v) * 3 + 2] = _c.b * k;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
    return this;
  }

  /** add the shape and its mirror across the XY plane (z -> -z): symmetric creature parts */
  mirror(shape, color, p = 0, s = 1, r = 0, jitter) {
    const pp = asVec(p, 0);
    const rr = asVec(r, 0);
    this.add(shape, color, pp, s, rr, jitter);
    return this.add(shape, color, [pp[0], pp[1], -pp[2]], s, [-rr[0], -rr[1], rr[2]], jitter);
  }

  build() {
    const g = this.parts.length === 1 ? this.parts[0] : mergeGeometries(this.parts, false);
    for (const p of this.parts) if (p !== g) p.dispose();
    this.parts = [];
    g.computeBoundingSphere();
    return shared(g);
  }
}

/** build a merged geometry with a builder callback */
export function build(fn, seed = 7) {
  const b = new Builder(seed);
  fn(b);
  return b.build();
}

const typeCache = new Map();
/** per-type geometry set, built once: cached('scuttler', () => ({ body: build(...), ... })) */
export function cached(key, make) {
  let v = typeCache.get(key);
  if (!v) typeCache.set(key, (v = make()));
  return v;
}

// ------------------------------------------------------------------ colors & materials
/**
 * lightness-shifted color as THREE.Color. dl in -1..1: negative values scale lightness down
 * proportionally (keeps dark palettes from going black), positive values move towards white.
 */
const _hsl = { h: 0, s: 0, l: 0 };
export function sh(color, dl = 0, ds = 0) {
  const c = new THREE.Color(color);
  if (dl || ds) {
    c.getHSL(_hsl);
    const l = dl < 0 ? _hsl.l * Math.max(0, 1 + dl * 1.7) : _hsl.l + (1 - _hsl.l) * Math.min(1, dl * 1.4);
    c.setHSL(_hsl.h, Math.max(0, Math.min(1, _hsl.s + ds)), l);
  }
  return c;
}
/** mix two colors */
export function mix(a, b, t) {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

/** the shared vertex-colored body material */
export const VC = () => mat('#ffffff', { vertexColors: true });
export const VCmetal = () => mat('#ffffff', { vertexColors: true, metalness: 0.3, roughness: 0.45 });
export const VCglass = (opacity = 0.55) => mat('#ffffff', { vertexColors: true, transparent: true, opacity, roughness: 0.2, metalness: 0.1, depthWrite: false });
export const GLOW = (color, intensity = 2.4) => glow(color, intensity);
/** translucent emissive (ghosts, auras) */
export const ETHER = (color, opacity = 0.5, intensity = 1.4) =>
  mat(color, { emissive: color, emissiveIntensity: intensity, transparent: true, opacity, depthWrite: false, roughness: 0.6 });

/** additive unlit glow for ground auras / rings (never casts shadows: see finish({ noShadow })) */
export const AURA = (color, opacity = 0.3) => basic(color, { transparent: true, opacity, additive: true, depthWrite: false, side: THREE.DoubleSide });

// ghost variants for stealth (shared per source material, never disposed: they belong to the cache)
const ghostCache = new Map();
export function ghostOf(m) {
  let g = ghostCache.get(m);
  if (!g) {
    g = m.clone();
    g.transparent = true;
    g.opacity = Math.min(m.opacity ?? 1, 1) * 0.22;
    g.depthWrite = false;
    g.userData.shared = true;
    ghostCache.set(m, g);
  }
  return g;
}

// ------------------------------------------------------------------ instance helpers
export function mesh(geo, material, parent = null, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  if (parent) parent.add(m);
  return m;
}

export function group(parent = null, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (parent) parent.add(g);
  return g;
}

/**
 * Create the model root. Returns { root, body } where `body` is scaled by def.size * UNIT;
 * author everything inside `body` in model units.
 */
export function rig(def, extra = 1) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar((def.size ?? 1) * UNIT * extra);
  root.add(body);
  root.userData.scale = (def.size ?? 1) * UNIT * extra;
  root.userData.boss = !!def.boss;
  return { root, body };
}

/**
 * Material switcher that cooperates with the stealth look: models that swap materials at runtime
 * (phase, enrage, adapt...) must use look.set(mesh, material) so hidden units stay translucent.
 */
export class Look {
  constructor(root) {
    this.meshes = [];
    this.hidden = false;
    root.traverse((o) => {
      if (o.isMesh) {
        o.userData.baseMat = o.material;
        this.meshes.push(o);
      }
    });
  }

  set(m, material) {
    if (m.userData.baseMat === material) return;
    m.userData.baseMat = material;
    m.material = this.hidden ? ghostOf(material) : material;
  }

  setHidden(h) {
    this.hidden = h;
    for (const m of this.meshes) m.material = h ? ghostOf(m.userData.baseMat) : m.userData.baseMat;
  }
}

/**
 * Finalize a model: height (model units), per-frame update(dt, e, t, st) with per-instance state
 * object `st` (reset on reuse), optional reset(st, e).
 *   st.walk accumulates with the enemy's actual speed (freezes when stunned, speeds up when hasted).
 */
export function finish(root, { height, update, reset, walkRate = 6, noShadow = null } = {}) {
  const look = new Look(root);
  // glowing / translucent bits never cast shadows (saves a shadow-pass draw call per part)
  const quiet = noShadow ? noShadow.slice() : [];
  for (const m of look.meshes) {
    const mt = m.material;
    if ((mt.emissiveIntensity >= 1.2 || mt.transparent || mt.isMeshBasicMaterial) && !quiet.includes(m)) quiet.push(m);
  }
  // regular enemies: only the largest solid part casts a shadow. Limb / wing / armour-plate shadows are
  // lost inside the body's at this scale, and every caster is one more shadow-pass draw per enemy.
  // Bosses keep their full silhouette.
  if (!root.userData.boss) {
    root.updateMatrixWorld(true);
    let best = null;
    let bestR = -1;
    for (const m of look.meshes) {
      if (quiet.includes(m)) continue;
      const g = m.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const r = g.boundingSphere.radius * m.matrixWorld.getMaxScaleOnAxis();
      if (r > bestR) {
        bestR = r;
        best = m;
      }
    }
    for (const m of look.meshes) if (m !== best && !quiet.includes(m)) quiet.push(m);
  }
  noShadow = quiet;
  const s = root.userData.scale || UNIT;
  const st = { walk: 0, t: 0, seed: 0 };
  root.userData.height = (height ?? 1.2) * s;
  root.userData.look = look;
  root.userData.setHidden = (h) => look.setHidden(h);
  root.userData.reset = (e) => {
    for (const m of noShadow) m.castShadow = false;
    st.walk = (e.id * 1.37) % 6.283;
    st.seed = ((e.id * 9301 + 49297) % 233280) / 233280;
    st.t = 0;
    if (reset) reset(st, e);
  };
  root.userData.update = (dt, e, t) => {
    st.walk += dt * (e.speed / Math.max(0.4, e.size)) * walkRate;
    st.t = t;
    update?.(dt, e, t, st, look);
  };
  return root;
}

// ------------------------------------------------------------------ common anim helpers
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** smooth approach (frame-rate independent) */
export const damp = (cur, target, rate, dt) => cur + (target - cur) * Math.min(1, rate * dt);
