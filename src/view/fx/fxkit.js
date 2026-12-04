import * as THREE from 'three';
import { GLSL_SAFE_ATAN } from '../shaderGuards.js';

/**
 * FX kit: pooled, allocation-free building blocks shared by every FX module.
 *
 *   rgb(css)                     cached THREE.Color for a css string (never mutate the result)
 *   fxGeo(name)                  shared geometries (ground plane, billboard quad, ico spheres, dome, rays)
 *   MeshPool                     per-Fx pool of transient meshes, each with its OWN material instance
 *                                (programs are shared, materials are reused instead of re-allocated)
 *   KINDS                        factories for pooled meshes: ground disc/ring/sigil/portal, billboard
 *                                glow/flare, faceted fireball, shock dome, light rays, ribbon (beams/bolts)
 *   Ribbon                       camera-facing glowing strip made of independent segments (beams, bolts)
 *   DecalLayer                   one InstancedMesh of fading ground decals (scorch marks, splats, frost)
 *   LightPool                    a fixed number of point lights (constant light count = no shader recompiles)
 *   jagged(...)                  lightning polyline generator (midpoint displacement) into a Float32Array
 *
 * All shaders include tone mapping + color space chunks so they look right both through the
 * post-processing composer (linear render target) and when rendering straight to the canvas (low quality).
 */

// ------------------------------------------------------------------ colors
const colorCache = new Map();
/** cached THREE.Color from a css string / hex number. Shared: do not mutate. */
export function rgb(c) {
  if (c && c.isColor) return c;
  const key = c ?? '#ffffff';
  let v = colorCache.get(key);
  if (!v) {
    v = new THREE.Color(key);
    colorCache.set(key, v);
  }
  return v;
}

// ------------------------------------------------------------------ geometries
const geos = Object.create(null);
function sharedGeo(g) {
  g.userData.shared = true;
  return g;
}

/** deterministic pseudo random for geometry building */
function prng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export function fxGeo(name) {
  let g = geos[name];
  if (g) return g;
  switch (name) {
    case 'ground': // 2x2 plane in XZ (uv 0..1), centred: scale = radius
      g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
      break;
    case 'quad': // 2x2 billboard quad facing +Z
      g = new THREE.PlaneGeometry(2, 2);
      break;
    case 'ico0':
      g = new THREE.IcosahedronGeometry(1, 0);
      break;
    case 'ico1':
      g = new THREE.IcosahedronGeometry(1, 1);
      break;
    case 'fire': {
      // non-indexed ico with one random value per triangle (facet dissolve)
      g = new THREE.IcosahedronGeometry(1, 1);
      if (g.index) g = g.toNonIndexed();
      const n = g.attributes.position.count;
      const r = new Float32Array(n);
      const rnd = prng(4242);
      for (let i = 0; i < n; i += 3) r[i] = r[i + 1] = r[i + 2] = 0.02 + rnd() * 0.98;
      g.setAttribute('aRand', new THREE.BufferAttribute(r, 1));
      break;
    }
    case 'dome':
      g = new THREE.SphereGeometry(1, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      break;
    case 'rays': {
      // long thin 3-sided spikes bursting out of the origin (upper hemisphere biased)
      const rnd = prng(1337);
      const parts = [];
      const up = new THREE.Vector3(0, 1, 0);
      const dir = new THREE.Vector3();
      const q = new THREE.Quaternion();
      for (let i = 0; i < 14; i++) {
        const c = new THREE.ConeGeometry(0.07 + rnd() * 0.06, 1, 3, 1, true);
        c.translate(0, -0.5, 0);
        c.rotateX(Math.PI); // base at origin, tip at +Y (length 1)
        const a = rnd() * Math.PI * 2;
        const el = 0.15 + rnd() * 1.2;
        dir.set(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).normalize();
        q.setFromUnitVectors(up, dir);
        c.applyQuaternion(q);
        c.scale(0.6 + rnd() * 0.6, 0.6 + rnd() * 0.6, 0.6 + rnd() * 0.6);
        parts.push(c.index ? c.toNonIndexed() : c);
      }
      let n = 0;
      for (const p of parts) n += p.attributes.position.count;
      const pos = new Float32Array(n * 3);
      let o = 0;
      for (const p of parts) {
        pos.set(p.attributes.position.array, o);
        o += p.attributes.position.array.length;
        p.dispose();
      }
      g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      break;
    }
    case 'shard': // ice crystal cluster (status: frozen)
      {
        const parts = [];
        const spec = [
          [0, 0.38, 0, 0.17, 0.48, 0, 0],
          [0.2, 0.26, 0.1, 0.11, 0.34, 0.5, 0.2],
          [-0.18, 0.24, 0.12, 0.1, 0.3, -0.45, 0.3],
          [0.05, 0.22, -0.21, 0.12, 0.3, 0.25, -0.5],
          [-0.12, 0.3, -0.14, 0.09, 0.38, -0.2, -0.3],
        ];
        for (const [x, y, z, r, h, tz, tx] of spec) {
          const s = new THREE.OctahedronGeometry(1, 0);
          s.scale(r, h, r);
          s.rotateZ(tz * 0.7);
          s.rotateX(tx * 0.7);
          s.translate(x, y, z);
          parts.push(s);
        }
        g = mergeNonIndexed(parts);
      }
      break;
    case 'star': {
      // flat 5-point star (XY plane) with a little thickness, for stun orbits
      const shape = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.42 : 1;
        const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g = new THREE.ExtrudeGeometry(shape, { depth: 0.25, bevelEnabled: false });
      g.translate(0, 0, -0.125);
      break;
    }
    case 'chevron': {
      // downward pointing marker (vulnerable)
      const shape = new THREE.Shape();
      shape.moveTo(-1, 0.6);
      shape.lineTo(0, -0.6);
      shape.lineTo(1, 0.6);
      shape.lineTo(0.55, 0.6);
      shape.lineTo(0, -0.05);
      shape.lineTo(-0.55, 0.6);
      shape.closePath();
      g = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
      g.translate(0, 0, -0.1);
      break;
    }
    default:
      g = new THREE.BoxGeometry(1, 1, 1);
  }
  geos[name] = sharedGeo(g);
  return g;
}

function mergeNonIndexed(list) {
  const flat = list.map((g) => {
    g.deleteAttribute('uv');
    return g.index ? g.toNonIndexed() : g;
  });
  let n = 0;
  for (const g of flat) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of flat) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

// ------------------------------------------------------------------ shaders
const OUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

const GROUND_VS = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

/** ground effects: 0 soft disc, 1 soft ring, 2 rune sigil, 3 portal swirl, 4 shock ring (sharp front + trail) */
const GROUND_FS = /* glsl */ `
  uniform vec3 uColor; uniform vec3 uColor2; uniform float uOpacity; uniform float uMode; uniform float uThick;
  uniform float uTime; uniform float uInner; uniform float uBright;
  varying vec2 vUv;
  ${GLSL_SAFE_ATAN}
  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;
    float thick = max(uThick, 0.001);
    float a = 0.0;
    vec3 col = uColor;
    if (uMode < 0.5) {
      float k = 1.0 - r;
      a = k * k * (0.4 + 0.6 * k);
    } else if (uMode < 1.5) {
      float c = 1.0 - thick;
      float d = abs(r - c) / thick;
      a = max(0.0, 1.0 - d);
      a = a * a;
      a += uInner * (1.0 - r) * (1.0 - r);
      col = mix(uColor2, uColor, clamp(a, 0.0, 1.0));
    } else if (uMode < 2.5) {
      float ang = safeAtan(vUv.y, vUv.x);
      float ring1 = 1.0 - smoothstep(0.0, 0.035, abs(r - 0.93));
      float ring2 = 1.0 - smoothstep(0.0, 0.025, abs(r - 0.68));
      float band = step(0.7, r) * step(r, 0.9);
      float runes = band * step(0.55, fract((ang + uTime) * 3.8197)) * step(0.3, fract(r * 9.0 + (ang + uTime) * 1.2)) * 0.75;
      float tri1 = 1.0 - smoothstep(0.0, 0.03, abs(r * cos(mod(ang - uTime * 0.6, 2.0944) - 1.0472) - 0.34));
      a = max(max(ring1, ring2), runes);
      a = max(a, tri1 * step(r, 0.69));
      a += (1.0 - r) * 0.18;
    } else if (uMode < 3.5) {
      float ang = safeAtan(vUv.y, vUv.x);
      float arms = sin(ang * 3.0 + r * 9.0 - uTime * 5.0) * 0.5 + 0.5;
      float edge = 1.0 - smoothstep(0.75, 1.0, r);
      a = edge * (0.55 + 0.45 * arms);
      col = mix(uColor2, uColor, smoothstep(0.15, 0.95, r) * (0.5 + 0.5 * arms));
    } else {
      float c = 1.0 - thick;
      float front = 1.0 - smoothstep(0.0, thick * 0.35, abs(r - c));
      float trail = smoothstep(c - thick * 3.0, c, r) * step(r, c) * 0.45;
      a = front + trail;
      col = mix(uColor, vec3(1.0), front * 0.6);
    }
    if (a <= 0.004) discard;
    gl_FragColor = vec4(col * uBright, clamp(a, 0.0, 1.0) * uOpacity);
    ${OUT}
  }`;

const BILL_VS = GROUND_VS;
/** billboard glow: 0 soft glow, 1 flare (glow + 4 rays), 2 shock sphere ring */
const BILL_FS = /* glsl */ `
  uniform vec3 uColor; uniform float uOpacity; uniform float uMode; uniform float uBright; uniform float uRot;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv;
    float r = length(p);
    if (r > 1.0) discard;
    float glow = pow(max(1.0 - r, 0.0), 2.6) * 0.8;
    float core = pow(max(0.0, 1.0 - r * 3.2), 2.0);
    float a = glow + core;
    if (uMode > 0.5 && uMode < 1.5) {
      float c = cos(uRot), s = sin(uRot);
      vec2 q = abs(vec2(c * p.x - s * p.y, s * p.x + c * p.y));
      float rays = max(0.0, 1.0 - q.x * 14.0) * (1.0 - q.y) + max(0.0, 1.0 - q.y * 14.0) * (1.0 - q.x);
      a += rays * 0.9;
    } else if (uMode > 1.5) {
      a = pow(max(smoothstep(0.55, 0.97, r) * (1.0 - smoothstep(0.97, 1.0, r)), 0.0), 1.5) * 1.4 + glow * 0.15;
    }
    vec3 col = mix(uColor, vec3(1.0), clamp(core * 0.8, 0.0, 1.0)) * uBright;
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * uOpacity);
    ${OUT}
  }`;

/** faceted fireball: heat ramp (hot core -> color -> cool smoke) with flat facets via derivatives */
const FIRE_VS = /* glsl */ `
  uniform float uSeed;
  attribute float aRand;
  varying vec3 vView; varying vec3 vObj; varying float vRand;
  void main() {
    vec3 p = position;
    float n = sin(p.x * 4.3 + uSeed) * sin(p.y * 3.7 + uSeed * 1.7) * sin(p.z * 5.1 + uSeed * 2.3);
    p *= 1.0 + n * 0.28;
    vObj = p;
    vRand = aRand;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vView = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
/** uDissolve 0..1 discards whole facets (per-triangle random) for a stylised break-up */
const FIRE_FS = /* glsl */ `
  uniform vec3 uHot; uniform vec3 uMid; uniform vec3 uCool; uniform float uHeat; uniform float uOpacity; uniform float uDissolve;
  varying vec3 vView; varying vec3 vObj; varying float vRand;
  void main() {
    if (vRand < uDissolve) discard;
    // facet normal from derivatives; a degenerate (zero) cross product must not normalize() to NaN
    vec3 n = cross(dFdx(vView), dFdy(vView));
    float facing = abs(n.z) / max(length(n), 1e-20);
    float h = clamp(uHeat * (0.72 + 0.5 * facing) + (vRand - 0.5) * 0.3 + vObj.y * 0.08, 0.0, 1.6);
    vec3 col = h > 0.5 ? mix(uMid, uHot, min(1.0, (h - 0.5) / 0.6)) : mix(uCool, uMid, h / 0.5);
    col *= 1.0 + max(0.0, h - 0.75) * 1.4;
    gl_FragColor = vec4(col, uOpacity);
    ${OUT}
  }`;

/** fresnel shell (shock dome / bubble / light rays): bright at the silhouette */
const SHELL_VS = /* glsl */ `
  varying vec3 vN; varying vec3 vV; varying float vLen;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    vLen = length(position);
    gl_Position = projectionMatrix * mv;
  }`;
const SHELL_FS = /* glsl */ `
  uniform vec3 uColor; uniform float uOpacity; uniform float uBright; uniform float uMode;
  varying vec3 vN; varying vec3 vV; varying float vLen;
  void main() {
    float a;
    if (uMode > 0.5) {
      a = pow(max(1.0 - smoothstep(0.0, 1.0, vLen), 0.0), 1.6) * 0.9;
    } else {
      // vN can interpolate to ~0 and |vV| > 1 under MSAA extrapolation: keep f >= 0 and finite
      float f = 1.0 - abs(dot(vN, vV)) * inversesqrt(max(dot(vN, vN), 1e-12));
      a = pow(max(f, 0.0), 3.0) * 1.1 + 0.02;
    }
    gl_FragColor = vec4(uColor * uBright, clamp(a, 0.0, 1.0) * uOpacity);
    ${OUT}
  }`;

/** ribbon: camera-facing strip, soft glowing edges + white hot core */
const RIBBON_VS = /* glsl */ `
  attribute float aSide;
  varying float vSide;
  void main() {
    vSide = aSide;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const RIBBON_FS = /* glsl */ `
  uniform vec3 uColor; uniform float uOpacity; uniform float uCore; uniform float uBright;
  varying float vSide;
  void main() {
    // |vSide| > 1 on MSAA edge pixels (extrapolated varying): pow() of a negative base is NaN on D3D
    float d = abs(vSide);
    float core = 1.0 - smoothstep(0.0, 0.32, d);
    float glow = pow(max(1.0 - d, 0.0), 1.8);
    vec3 col = uColor * glow * uBright + vec3(1.0) * core * uCore;
    gl_FragColor = vec4(col, clamp(glow * 0.85 + core, 0.0, 1.0) * uOpacity);
    ${OUT}
  }`;

function shaderMat(vs, fs, uniforms, { additive = true, depthTest = true, side = THREE.DoubleSide } = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: vs,
    fragmentShader: fs,
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest,
    side,
    // every kind is either additive (order-free) or a flat ground quad: one pass for both faces instead
    // of three's back-then-front double draw of transparent DoubleSide objects
    forceSinglePass: true,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

const u = (v) => ({ value: v });

/**
 * Pooled mesh kinds. Each factory returns a Mesh whose material is owned by the mesh (pooled with it).
 * Common uniforms: uColor, uOpacity, uBright (HDR multiplier: >1 feeds the bloom).
 */
export const KINDS = {
  groundAdd: () => groundMesh(true),
  groundNorm: () => groundMesh(false),
  bill: () => {
    const m = new THREE.Mesh(fxGeo('quad'), shaderMat(BILL_VS, BILL_FS, { uColor: u(new THREE.Color()), uOpacity: u(1), uMode: u(0), uBright: u(1), uRot: u(0) }));
    m.renderOrder = 22;
    return m;
  },
  fireball: () => {
    const m = new THREE.Mesh(
      fxGeo('fire'),
      shaderMat(FIRE_VS, FIRE_FS, { uHot: u(new THREE.Color()), uMid: u(new THREE.Color()), uCool: u(new THREE.Color()), uHeat: u(1), uOpacity: u(1), uSeed: u(0), uDissolve: u(0) }, { additive: false, side: THREE.FrontSide }),
    );
    m.renderOrder = 19.5; // after smoke (19): fire core reads over its own smoke
    return m;
  },
  dome: () => {
    const m = new THREE.Mesh(fxGeo('dome'), shaderMat(SHELL_VS, SHELL_FS, { uColor: u(new THREE.Color()), uOpacity: u(1), uBright: u(1), uMode: u(0) }));
    m.renderOrder = 21;
    return m;
  },
  bubble: () => {
    const m = new THREE.Mesh(fxGeo('ico1'), shaderMat(SHELL_VS, SHELL_FS, { uColor: u(new THREE.Color()), uOpacity: u(1), uBright: u(1), uMode: u(0) }));
    m.renderOrder = 21;
    return m;
  },
  rays: () => {
    const m = new THREE.Mesh(fxGeo('rays'), shaderMat(SHELL_VS.replace('normalize(normalMatrix * normal)', 'vec3(0.0, 0.0, 1.0)'), SHELL_FS, { uColor: u(new THREE.Color()), uOpacity: u(1), uBright: u(1), uMode: u(1) }));
    m.renderOrder = 23;
    return m;
  },
  ribbon: () => new Ribbon(),
  // plain additive meshes for the most frequent short-lived effects (expanding ground rings, chain
  // segments): pooled with their own material, so an effect no longer allocates (and disposes) a
  // MeshBasicMaterial. Set material.color / opacity per use.
  addRing: () => basicAddMesh('addRing', () => new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2)),
  addThinRing: () => basicAddMesh('addThinRing', () => new THREE.RingGeometry(0.95, 1, 64).rotateX(-Math.PI / 2)),
  addCyl: () => basicAddMesh('addCyl', () => new THREE.CylinderGeometry(1, 1, 1, 8, 1, true)),
};

const _basicGeo = {};
function basicAddMesh(key, makeGeo) {
  let g = _basicGeo[key];
  if (!g) {
    g = _basicGeo[key] = makeGeo();
    g.userData.shared = true;
  }
  const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true });
  return new THREE.Mesh(g, mat);
}

function groundMesh(additive) {
  const m = new THREE.Mesh(
    fxGeo('ground'),
    shaderMat(
      GROUND_VS,
      GROUND_FS,
      { uColor: u(new THREE.Color()), uColor2: u(new THREE.Color()), uOpacity: u(1), uMode: u(0), uThick: u(0.12), uTime: u(0), uInner: u(0), uBright: u(1) },
      { additive },
    ),
  );
  m.renderOrder = additive ? 16 : 15;
  return m;
}

// ------------------------------------------------------------------ mesh pool
/** pool of transient fx meshes (per Fx instance). get(kind) -> mesh (added to scene); release(mesh). */
export class MeshPool {
  constructor(scene) {
    this.scene = scene;
    this.free = Object.create(null);
    this.live = 0;
  }

  get(kind) {
    const list = this.free[kind];
    let m = list && list.pop();
    if (!m) {
      m = KINDS[kind]();
      m.userData.fxKind = kind;
      m.frustumCulled = false;
    }
    m.visible = true;
    m.position.set(0, 0, 0);
    m.rotation.set(0, 0, 0);
    m.scale.set(1, 1, 1);
    this.live++;
    return m;
  }

  release(m) {
    this.live--;
    if (m.parent) m.parent.remove(m);
    const kind = m.userData.fxKind;
    const list = this.free[kind] || (this.free[kind] = []);
    if (list.length < 96) list.push(m);
    else disposeMesh(m);
  }

  dispose() {
    for (const k in this.free) for (const m of this.free[k]) disposeMesh(m);
    this.free = Object.create(null);
  }
}

function disposeMesh(m) {
  if (m.isRibbon) return m.disposeRibbon();
  if (m.geometry && !m.geometry.userData?.shared) m.geometry.dispose();
  m.material?.dispose?.();
}

// ------------------------------------------------------------------ ribbon (beams & bolts)
const MAX_SEG = 160;
const _ra = new THREE.Vector3();
const _rb = new THREE.Vector3();
const _rd = new THREE.Vector3();
const _rv = new THREE.Vector3();
const _rs = new THREE.Vector3();

/** camera-facing glow strip built from independent segments. begin(cam) -> seg()... -> end() */
export class Ribbon extends THREE.Mesh {
  constructor() {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(MAX_SEG * 6 * 3);
    const side = new Float32Array(MAX_SEG * 6);
    for (let i = 0; i < MAX_SEG; i++) side.set([-1, 1, 1, -1, 1, -1], i * 6);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    geo.setDrawRange(0, 0);
    super(geo, shaderMat(RIBBON_VS, RIBBON_FS, { uColor: u(new THREE.Color()), uOpacity: u(1), uCore: u(1), uBright: u(1.6) }));
    this.isRibbon = true;
    this.renderOrder = 24;
    this.frustumCulled = false;
    this.pos = pos;
    this.n = 0;
    this.cam = new THREE.Vector3();
  }

  begin(camPos) {
    this.cam.copy(camPos);
    this.n = 0;
    return this;
  }

  /** add one segment a->b with half-width w (world units) */
  seg(ax, ay, az, bx, by, bz, w) {
    if (this.n >= MAX_SEG) return this;
    _ra.set(ax, ay, az);
    _rb.set(bx, by, bz);
    _rd.subVectors(_rb, _ra);
    const len = _rd.length();
    if (len < 1e-5) return this;
    _rd.multiplyScalar(1 / len);
    // slight overlap at joints
    _ra.addScaledVector(_rd, -w * 0.4);
    _rb.addScaledVector(_rd, w * 0.4);
    _rv.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5).sub(this.cam);
    _rs.crossVectors(_rd, _rv).normalize().multiplyScalar(w);
    const p = this.pos;
    let o = this.n * 18;
    // a-s, a+s, b+s | a-s, b+s, b-s
    p[o++] = _ra.x - _rs.x; p[o++] = _ra.y - _rs.y; p[o++] = _ra.z - _rs.z;
    p[o++] = _ra.x + _rs.x; p[o++] = _ra.y + _rs.y; p[o++] = _ra.z + _rs.z;
    p[o++] = _rb.x + _rs.x; p[o++] = _rb.y + _rs.y; p[o++] = _rb.z + _rs.z;
    p[o++] = _ra.x - _rs.x; p[o++] = _ra.y - _rs.y; p[o++] = _ra.z - _rs.z;
    p[o++] = _rb.x + _rs.x; p[o++] = _rb.y + _rs.y; p[o++] = _rb.z + _rs.z;
    p[o++] = _rb.x - _rs.x; p[o++] = _rb.y - _rs.y; p[o++] = _rb.z - _rs.z;
    this.n++;
    return this;
  }

  /** add a polyline stored as xyz triplets in arr[0 .. count*3) */
  line(arr, count, w, taper = 0) {
    for (let i = 0; i < count - 1; i++) {
      const k = i * 3;
      const ww = taper ? w * (1 - (taper * i) / Math.max(1, count - 1)) : w;
      this.seg(arr[k], arr[k + 1], arr[k + 2], arr[k + 3], arr[k + 4], arr[k + 5], ww);
    }
    return this;
  }

  end() {
    this.geometry.setDrawRange(0, this.n * 6);
    this.geometry.attributes.position.needsUpdate = true;
    return this;
  }

  disposeRibbon() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/**
 * Lightning polyline from a to b with midpoint displacement. Writes xyz triplets into `out`
 * (Float32Array, size >= (2^depth + 1) * 3) and returns the point count.
 */
export function jagged(out, ax, ay, az, bx, by, bz, amp, depth = 4) {
  const n = (1 << depth) + 1;
  out[0] = ax;
  out[1] = ay;
  out[2] = az;
  const l = (n - 1) * 3;
  out[l] = bx;
  out[l + 1] = by;
  out[l + 2] = bz;
  let step = n - 1;
  let a = amp;
  while (step > 1) {
    const half = step >> 1;
    for (let i = half; i < n - 1; i += step) {
      const p = (i - half) * 3;
      const q = (i + half) * 3;
      const m = i * 3;
      out[m] = (out[p] + out[q]) * 0.5 + (Math.random() - 0.5) * a;
      out[m + 1] = (out[p + 1] + out[q + 1]) * 0.5 + (Math.random() - 0.5) * a;
      out[m + 2] = (out[p + 2] + out[q + 2]) * 0.5 + (Math.random() - 0.5) * a;
    }
    step = half;
    a *= 0.55;
  }
  return n;
}

// ------------------------------------------------------------------ ground decals
const DECAL_VS = /* glsl */ `
  attribute float aAlpha; attribute float aSeed; attribute vec3 aColor; attribute float aKind;
  varying vec2 vUv; varying float vAlpha; varying float vSeed; varying vec3 vColor; varying float vKind;
  void main() {
    vUv = uv * 2.0 - 1.0;
    vAlpha = aAlpha; vSeed = aSeed; vColor = aColor; vKind = aKind;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }`;
const DECAL_FS = /* glsl */ `
  varying vec2 vUv; varying float vAlpha; varying float vSeed; varying vec3 vColor; varying float vKind;
  ${GLSL_SAFE_ATAN}
  void main() {
    float r = length(vUv);
    float ang = safeAtan(vUv.y, vUv.x);
    float edge = 0.78 + 0.12 * sin(ang * 5.0 + vSeed * 6.3) + 0.07 * sin(ang * 11.0 + vSeed * 17.0) + 0.04 * sin(ang * 23.0 + vSeed * 3.0);
    float a;
    vec3 col = vColor;
    if (vKind < 0.5) {
      // scorch: dark burnt centre, sooty rays
      a = 1.0 - smoothstep(edge * 0.35, edge, r);
      float rays = 0.5 + 0.5 * sin(ang * 9.0 + vSeed * 4.0);
      a *= 0.75 + 0.25 * rays;
      col *= 0.6 + 0.4 * smoothstep(0.0, edge, r);
    } else if (vKind < 1.5) {
      // splat: blob + droplets
      a = 1.0 - smoothstep(edge * 0.6, edge * 0.75, r);
      vec2 d = vUv * 3.0 + vSeed * 7.0;
      vec2 cell = floor(d);
      vec2 f = fract(d) - 0.5;
      float h = fract(sin(dot(cell, vec2(12.9898, 78.233)) + vSeed) * 43758.5453);
      float drop = step(0.72, h) * (1.0 - smoothstep(0.12, 0.22, length(f))) * step(r, 1.0);
      a = max(a, drop);
      col *= 0.85 + 0.25 * (1.0 - smoothstep(0.0, edge * 0.6, r));
    } else {
      // frost / slime patch: soft with a bright rim
      a = (1.0 - smoothstep(edge * 0.5, edge, r)) * 0.7 + smoothstep(edge * 0.7, edge * 0.92, r) * (1.0 - smoothstep(edge * 0.92, edge, r)) * 0.5;
    }
    if (a * vAlpha <= 0.004) discard;
    gl_FragColor = vec4(col, a * vAlpha);
    ${OUT}
  }`;

const _dm = new THREE.Matrix4();
const _dq = new THREE.Quaternion();
const _dp = new THREE.Vector3();
const _ds = new THREE.Vector3();
const _dy = new THREE.Vector3(0, 1, 0);

/** fading ground decals in one draw call. add(x, z, radius, color, kind 0 scorch|1 splat|2 patch, life, alpha) */
export class DecalLayer {
  constructor(scene, cap = 96) {
    this.cap = cap;
    const geo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.alpha = new Float32Array(cap);
    this.seed = new Float32Array(cap);
    this.color = new Float32Array(cap * 3);
    this.kind = new Float32Array(cap);
    geo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(this.seed, 1));
    geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(this.color, 3));
    geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(this.kind, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: DECAL_VS,
      fragmentShader: DECAL_FS,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.count = 0;
    this.items = []; // { i, age, life, a0 }
    this.next = 0;
    this.used = 0;
    this.life = new Float32Array(cap);
    this.age = new Float32Array(cap);
    this.a0 = new Float32Array(cap);
    scene.add(this.mesh);
  }

  add(x, z, radius, color, kind = 0, life = 6, alpha = 0.7, y = 0.012) {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    if (this.used < this.cap) this.used++;
    _dq.setFromAxisAngle(_dy, Math.random() * Math.PI * 2);
    _dm.compose(_dp.set(x, y + i * 0.00005, z), _dq, _ds.set(radius, 1, radius));
    this.mesh.setMatrixAt(i, _dm);
    const c = rgb(color);
    this.color[i * 3] = c.r;
    this.color[i * 3 + 1] = c.g;
    this.color[i * 3 + 2] = c.b;
    this.seed[i] = Math.random() * 10;
    this.kind[i] = kind;
    this.life[i] = life;
    this.age[i] = 0;
    this.a0[i] = alpha;
    this.alpha[i] = alpha;
    this.mesh.count = this.used;
    this.mesh.instanceMatrix.needsUpdate = true;
    const g = this.mesh.geometry;
    g.attributes.aSeed.needsUpdate = true;
    g.attributes.aColor.needsUpdate = true;
    g.attributes.aKind.needsUpdate = true;
  }

  update(dt) {
    if (!this.used) return;
    for (let i = 0; i < this.used; i++) {
      if (this.alpha[i] <= 0) continue;
      this.age[i] += dt;
      const t = this.age[i] / this.life[i];
      this.alpha[i] = t >= 1 ? 0 : this.a0[i] * (t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4);
    }
    this.mesh.geometry.attributes.aAlpha.needsUpdate = true;
  }

  clear() {
    this.alpha.fill(0);
    this.used = 0;
    this.next = 0;
    this.mesh.count = 0;
  }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

// ------------------------------------------------------------------ point light pool
/** a fixed set of point lights (always in the scene, intensity 0 when idle: no shader recompiles) */
export class LightPool {
  constructor(scene, count = 2) {
    this.lights = [];
    for (let i = 0; i < count; i++) {
      const l = new THREE.PointLight('#ffffff', 0, 6, 1.6);
      l.castShadow = false;
      l.userData.t = 1;
      l.userData.life = 1;
      l.userData.peak = 0;
      scene.add(l);
      this.lights.push(l);
    }
  }

  /** flash a light at x,y,z: radius (distance), peak intensity, life (s) */
  flash(x, y, z, color, intensity = 6, distance = 5, life = 0.35) {
    if (!this.lights.length) return;
    // take the weakest light
    let best = this.lights[0];
    for (const l of this.lights) if (l.intensity < best.intensity) best = l;
    if (best.intensity > intensity) return;
    best.position.set(x, y, z);
    best.color.copy(rgb(color));
    best.distance = distance;
    best.userData.peak = intensity;
    best.userData.life = life;
    best.userData.t = 0;
    best.intensity = intensity;
  }

  update(dt) {
    for (const l of this.lights) {
      const d = l.userData;
      if (d.t >= 1) {
        l.intensity = 0;
        continue;
      }
      d.t = Math.min(1, d.t + dt / d.life);
      const k = 1 - d.t;
      l.intensity = d.peak * k * k;
    }
  }

  dispose() {
    for (const l of this.lights) {
      l.parent?.remove(l);
      l.dispose?.();
    }
    this.lights.length = 0;
  }
}
