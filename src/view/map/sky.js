import * as THREE from 'three';
import { envMaterial } from './envMaterial.js';
import { GeoBatch, trs } from './batch.js';
import { paint } from './decor.js';
import { makeBoardOcclusionTest } from './viewFilter.js';
import { GLSL_SAFE_ATAN } from '../shaderGuards.js';

/**
 * Sky dome: a camera-centred sphere with a procedural gradient (zenith / horizon band / abyss),
 * sun glow, starfield, aurora curtains, nebula and a cloud sea far below the islands.
 * The default camera looks DOWN at the board, so the "horizon" (theme.sky.horizonY, sine of the
 * elevation) is placed below the geometric horizon where the backdrop is actually visible.
 * Features are compiled in with #defines so each biome only pays for what it uses.
 */
export function buildSky(theme) {
  const s = theme.sky || {};
  const col = (c, d) => new THREE.Color(c || d);
  const sunDir = new THREE.Vector3(...(s.sunDir || [0.4, -0.3, -0.85])).normalize();
  const defines = {};
  if (s.stars) defines.USE_STARS = '';
  if (s.aurora) defines.USE_AURORA = '';
  if (s.nebula) defines.USE_NEBULA = '';
  if (s.cloudSea) defines.USE_CLOUDSEA = '';
  if (s.sunSize > 0) defines.USE_SUNDISC = '';
  if (s.moon) defines.USE_MOON = '';
  const uniforms = {
    uZenith: { value: col(s.zenith, theme.skyTop) },
    uHorizon: { value: col(s.horizon, theme.skyBottom) },
    uAbyss: { value: col(s.abyss, theme.skyTop) },
    uHorizonY: { value: s.horizonY ?? -0.45 },
    uSunDir: { value: sunDir },
    uSunColor: { value: col(s.sunColor, theme.sun) },
    uSunSize: { value: s.sunSize ?? 0.04 },
    uSunGlow: { value: s.sunGlow ?? 0.8 },
    uStars: { value: s.stars ?? 0 },
    uStarColor: { value: col(s.starColor, '#ffffff') },
    uAurora: { value: s.aurora ?? 0 },
    uAur1: { value: col(s.aurora1, '#3dffb0') },
    uAur2: { value: col(s.aurora2, '#a05cff') },
    uNebula: { value: s.nebula ?? 0 },
    uNeb1: { value: col(s.nebula1, '#2b1bb0') },
    uNeb2: { value: col(s.nebula2, '#e0208f') },
    uCloudSea: { value: s.cloudSea ?? 0 },
    uCloudColor: { value: col(s.cloudColor, '#ffffff') },
    uMoonDir: { value: new THREE.Vector3(...(s.moon?.dir || [0, 1, 0])).normalize() },
    uMoonSize: { value: s.moon?.size ?? 0.03 },
    uMoonColor: { value: col(s.moon?.color, '#f4f0ff') },
    uTime: { value: 0 },
    uFlash: { value: new THREE.Color(0, 0, 0) }, // additive flash (lightning, surges)
    uTint: { value: new THREE.Color(1, 1, 1) }, // multiplicative tint (storms, darkness)
    uTintAmt: { value: 0 },
  };
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    defines,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith, uHorizon, uAbyss, uSunColor, uStarColor, uAur1, uAur2, uNeb1, uNeb2, uCloudColor, uFlash, uTint;
      uniform vec3 uSunDir, uMoonDir, uMoonColor;
      uniform float uMoonSize;
      uniform float uHorizonY, uSunSize, uSunGlow, uStars, uAurora, uNebula, uCloudSea, uTime, uTintAmt;
      varying vec3 vDir;
      ${GLSL_SAFE_ATAN}

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      float vnoise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) {
        float a = 0.5, s = 0.0;
        for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; }
        return s;
      }

      void main() {
        vec3 d = normalize(vDir);
        float e = d.y - uHorizonY;
        vec3 col;
        if (e > 0.0) col = mix(uHorizon, uZenith, pow(smoothstep(0.0, 1.0 - uHorizonY, e), 0.55));
        else col = mix(uHorizon, uAbyss, pow(smoothstep(0.0, 0.38, -e), 0.6));
        col += uHorizon * 0.12 * exp(-abs(e) * 12.0);

        // sun glow (+ disc)
        float sd = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (pow(sd, 6.0) * 0.12 + pow(sd, 40.0) * 0.3 + pow(sd, 400.0) * 0.45) * uSunGlow;
        #ifdef USE_SUNDISC
          float disc = smoothstep(cos(uSunSize), cos(uSunSize * 0.8), sd);
          col = mix(col, uSunColor * 1.35, disc);
        #endif

        #ifdef USE_MOON
        {
          float md = dot(d, uMoonDir);
          float disc = smoothstep(cos(uMoonSize), cos(uMoonSize * 0.92), md);
          // crescent: subtract a disc offset away from the sun side
          // a moon straight overhead has no "side" (cross() = 0, normalize(0) = NaN): use +X there
          vec3 side = cross(uMoonDir, vec3(0.0, 1.0, 0.0));
          side = dot(side, side) > 1e-8 ? normalize(side) : vec3(1.0, 0.0, 0.0);
          vec3 off = normalize(uMoonDir + side * uMoonSize * 0.9);
          float shadow = smoothstep(cos(uMoonSize * 0.95), cos(uMoonSize * 0.85), dot(d, off));
          col += uMoonColor * pow(max(md, 0.0), 900.0) * 0.35;
          col = mix(col, uMoonColor * 1.3, disc * (1.0 - shadow * 0.85));
        }
        #endif

        #ifdef USE_NEBULA
        {
          vec3 q = d * 2.2 + vec3(0.0, 0.0, uTime * 0.004);
          float n = fbm(q);
          float n2 = fbm(q * 2.1 + 5.0);
          float neb = smoothstep(0.42, 0.85, n) * (0.55 + 0.9 * n2);
          vec3 nc = mix(uNeb1, uNeb2, smoothstep(0.35, 0.75, n2));
          col += nc * neb * uNebula * 0.9;
          col += uNeb2 * pow(smoothstep(0.62, 0.9, n), 3.0) * uNebula * 0.6;
        }
        #endif

        #ifdef USE_AURORA
        {
          float az = safeAtan(d.x, d.z);
          float centre = uHorizonY - 0.16 + 0.06 * sin(az * 3.0 + uTime * 0.12) + 0.035 * sin(az * 7.0 - uTime * 0.09);
          float dist = d.y - centre;
          float curtain = smoothstep(-0.025, 0.0, dist) * exp(-max(dist, 0.0) * 5.0);
          float rays = 0.55 + 0.45 * sin(az * 38.0 + sin(az * 9.0 + uTime * 0.35) * 3.0);
          float sector = smoothstep(-0.2, 0.5, -d.z);
          float shimmer = 0.75 + 0.25 * sin(uTime * 0.6 + az * 2.0);
          vec3 ac = mix(uAur1, uAur2, smoothstep(0.0, 0.3, dist));
          col += ac * curtain * rays * sector * shimmer * uAurora * 1.1;
        }
        #endif

        #ifdef USE_STARS
        {
          vec3 p = d * 160.0;
          vec3 cell = floor(p);
          float h = hash3(cell);
          float thr = 1.0 - 0.06 * uStars;
          if (h > thr) {
            vec3 jitter = vec3(hash3(cell + 3.1), hash3(cell + 7.7), hash3(cell + 1.3)) * 0.6 + 0.2;
            float dd = length(fract(p) - jitter);
            float tw = 0.55 + 0.45 * sin(uTime * (1.5 + h * 3.0) + h * 60.0);
            float star = smoothstep(0.16, 0.0, dd) * tw * (0.6 + (h - thr) / (1.0 - thr));
            float vis = smoothstep(uHorizonY - 0.55, uHorizonY + 0.05, d.y) * 0.6 + 0.4;
            col += uStarColor * star * 1.6 * vis;
          }
        }
        #endif

        #ifdef USE_CLOUDSEA
        if (e < 0.02) {
          float depth = max(-d.y, 0.05);
          vec2 pl = d.xz / depth * 2.2;
          vec2 drift = vec2(uTime * 0.03, uTime * 0.012);
          float n = fbm(vec3(pl + drift, 0.5));
          float cov = smoothstep(0.38, 0.62, n);
          float lit = fbm(vec3(pl * 1.0 + drift + vec2(0.18, 0.12), 0.5));
          float fade = smoothstep(0.02, 0.2, -e) * (1.0 - smoothstep(0.75, 1.0, -d.y) * 0.4);
          vec3 cc = mix(uCloudColor, uCloudColor * mix(uAbyss, vec3(1.0), 0.55), smoothstep(0.35, 0.7, lit));
          col = mix(col, cc, cov * fade * uCloudSea);
        }
        #endif

        col = mix(col, col * uTint, uTintAmt);
        col += uFlash;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), m);
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  sky.name = 'skyDome';
  return sky;
}

/**
 * Low-poly cloud puffs in one InstancedMesh (lit, flat-shaded) drifting below / around the island.
 * Returns { mesh, update(dt) } or null when the biome has no clouds.
 */
export function buildClouds(theme, rng, w, h) {
  const c = theme.clouds;
  if (!c) return null;
  // a few puff variants baked into one geometry each cloud instance uses
  const puff = new THREE.IcosahedronGeometry(1, 1);
  const shade = new THREE.Color(c.shade || c.color);
  const top = new THREE.Color(c.color);
  // a single "cloud" geometry: 5 puffs, bottoms shaded
  const batch = new GeoBatch();
  const base = paint(puff.clone(), '#ffffff');
  // shade vertices by height for a soft underside
  const cAttr = base.attributes.color;
  const pAttr = base.attributes.position;
  const tmp = new THREE.Color();
  for (let i = 0; i < pAttr.count; i++) {
    const k = THREE.MathUtils.clamp(pAttr.getY(i) * 0.5 + 0.5, 0, 1);
    tmp.copy(shade).lerp(top, Math.pow(k, 0.8));
    cAttr.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  const puffs = [
    [0, 0, 0, 1.25],
    [1.3, -0.15, 0.2, 0.95],
    [-1.25, -0.2, -0.1, 0.9],
    [0.55, 0.35, -0.35, 0.85],
    [-0.5, 0.25, 0.4, 0.8],
    [2.2, -0.3, -0.2, 0.6],
  ];
  for (const [x, y, z, s] of puffs) batch.add(base, trs(x, y, z, 0, [s * 1.2, s * 0.75, s]));
  const geo = batch.build();
  base.dispose();
  puff.dispose();
  const material = envMaterial({ transparent: c.opacity < 1, opacity: c.opacity ?? 1, roughness: 1, depthWrite: c.opacity >= 1 });
  const count = c.count ?? 14;
  const mesh = new THREE.InstancedMesh(geo, material, count);
  mesh.frustumCulled = false;
  const data = [];
  const span = Math.max(w, h);
  const cx = w / 2;
  const cz = h / 2;
  const occludes = makeBoardOcclusionTest(w, h);
  for (let i = 0; i < count; i++) {
    let d = null;
    for (let tries = 0; tries < 20; tries++) {
      const angle = rng.next() * Math.PI * 2;
      const r = span * rng.range(0.7, 2.4);
      const s = rng.range(0.8, 1.9) * (r > span * 1.5 ? 1.5 : 1);
      d = {
        x: cx + Math.cos(angle) * r,
        y: -rng.range(6, 15) - (r > span * 1.4 ? 5 : 0) - Math.max(0, Math.sin(angle)) * 6,
        z: cz + Math.sin(angle) * r,
        s,
        ry: rng.next() * Math.PI,
        speed: rng.range(0.12, 0.35),
        phase: rng.next() * 6.28,
      };
      d.x0 = d.x;
      // clouds sway around their anchor (+-3 along x), so test both ends
      if (!occludes(d.x - 3, d.y, d.z, s * 2.5) && !occludes(d.x + 3, d.y, d.z, s * 2.5)) break;
      d.y -= 12;
    }
    data.push(d);
  }
  const m4 = new THREE.Matrix4();
  let time = 0;
  const write = () => {
    for (let i = 0; i < count; i++) {
      const d = data[i];
      m4.copy(trs(d.x, d.y, d.z, d.ry, d.s));
      mesh.setMatrixAt(i, m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  write();
  let acc = 0;
  return {
    mesh,
    update(dt) {
      time += dt;
      for (const d of data) d.x = d.x0 + Math.sin(time * d.speed * 0.08 + d.phase) * 3;
      acc += dt;
      if (acc > 0.05) {
        acc = 0;
        write();
      }
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}
