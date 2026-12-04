import * as THREE from 'three';
import { T } from '../../sim/constants.js';
import { DIRS4 } from './terrain.js';

/**
 * Animated water (one merged mesh for every water tile) with shoreline foam, caustic ripples and
 * glints, plus falls (water / sand / ice / light / void) pouring off the island edge.
 * Shaders support scene fog. Shared time uniform is driven by MapView.update().
 */
export const waterUniforms = { uTime: { value: 0 } };

const NOISE = /* glsl */ `
  float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float wNoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`;

function waterMaterial(theme) {
  const glowy = theme.style === 'crystal' || theme.style === 'void';
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uShallow: { value: new THREE.Color(theme.water) },
      uDeep: { value: new THREE.Color(theme.waterDeep || theme.water) },
      uFoam: { value: new THREE.Color(theme.foam || '#ffffff') },
      uGlow: { value: theme.waterGlow ?? (glowy ? 0.2 : 0.0) },
      uSun: { value: new THREE.Color(theme.sun || '#ffffff') },
      uSpeed: { value: theme.style === 'frost' ? 0.45 : 1 },
    },
  ]);
  uniforms.uTime = waterUniforms.uTime;
  return new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float shore;
      uniform float uTime;
      uniform float uSpeed;
      varying float vShore;
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vShore = shore;
        vec3 transformed = position;
        float t = uTime * uSpeed;
        transformed.y += (sin(t * 1.6 + position.x * 1.9 + position.z * 1.3) * 0.5 + sin(t * 2.3 - position.x * 2.7 + position.z * 2.1) * 0.5) * 0.012 * smoothstep(0.0, 0.25, shore);
        vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uShallow, uDeep, uFoam, uSun;
      uniform float uTime, uGlow, uSpeed;
      varying float vShore;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      ${NOISE}
      void main() {
        float t = uTime * uSpeed;
        vec2 p = vWorld.xz;
        float n1 = wNoise(p * 2.3 + vec2(t * 0.35, t * 0.22));
        float n2 = wNoise(p * 4.1 - vec2(t * 0.28, -t * 0.31));
        float waves = n1 * 0.6 + n2 * 0.4;
        vec3 col = mix(uShallow, uDeep, smoothstep(0.05, 0.55, vShore) * 0.85);
        col = mix(col, col * 0.82, smoothstep(0.45, 0.7, waves));
        // caustic ridges
        float ridge = 1.0 - abs(waves * 2.0 - 1.0);
        col += uShallow * pow(max(ridge, 0.0), 6.0) * 0.35;
        // glints
        float g = wNoise(p * 11.0 + vec2(t * 0.9, -t * 0.7));
        col += uSun * smoothstep(0.9, 0.98, g) * 0.45 * (0.6 + 0.4 * sin(t * 3.0 + p.x * 4.0));
        // shoreline foam: solid band + travelling ripple line
        float edge = 0.06 + 0.035 * wNoise(p * 6.0 + t * 0.6);
        float foam = 1.0 - smoothstep(edge * 0.55, edge, vShore);
        float ph = fract(t * 0.22);
        float ring = smoothstep(0.028, 0.0, abs(vShore - (0.08 + ph * 0.3))) * (1.0 - ph) * step(0.5, wNoise(p * 5.0 + 3.0));
        col = mix(col, uFoam, clamp(max(foam * 0.85, ring * 0.4), 0.0, 1.0));
        col += uShallow * uGlow * (0.35 + 0.4 * ridge);
        float alpha = mix(0.95, 0.98, foam);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

/**
 * @returns {{ mesh: THREE.Mesh|null, falls: THREE.Mesh|null, spouts: {x,y,z,dx,dz,kind}[], dispose() }}
 */
export function buildWater(info, theme, rng, Y) {
  const { g, cells, land } = info;
  const waterCells = cells.filter((c) => c.type === T.WATER);
  const isWater = (x, z) => g.inBounds(x, z) && g.get(x, z) === T.WATER;
  const disposables = [];
  let mesh = null;

  if (waterCells.length) {
    const S = 4; // subdivisions per tile
    const vertsPerTile = S * S * 6;
    const pos = new Float32Array(waterCells.length * vertsPerTile * 3);
    const shore = new Float32Array(waterCells.length * vertsPerTile);
    let o = 0;
    const shoreAt = (px, pz, cx, cz) => {
      let best = 1;
      for (let oz = -1; oz <= 1; oz++)
        for (let ox = -1; ox <= 1; ox++) {
          const nx = cx + ox;
          const nz = cz + oz;
          if (isWater(nx, nz)) continue;
          // land or the island edge both count as shore
          const ddx = Math.max(nx - px, 0, px - (nx + 1));
          const ddz = Math.max(nz - pz, 0, pz - (nz + 1));
          best = Math.min(best, Math.hypot(ddx, ddz));
        }
      return best;
    };
    for (const c of waterCells) {
      for (let i = 0; i < S; i++)
        for (let k = 0; k < S; k++) {
          const x0 = c.x + i / S;
          const x1 = c.x + (i + 1) / S;
          const z0 = c.z + k / S;
          const z1 = c.z + (k + 1) / S;
          const quad = [
            [x0, z0],
            [x0, z1],
            [x1, z0],
            [x1, z0],
            [x0, z1],
            [x1, z1],
          ];
          for (const [x, z] of quad) {
            pos[o * 3] = x;
            pos[o * 3 + 1] = Y.WATER;
            pos[o * 3 + 2] = z;
            shore[o] = shoreAt(x, z, c.x, c.z);
            o++;
          }
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('shore', new THREE.BufferAttribute(shore, 1));
    geo.computeBoundingSphere();
    const m = waterMaterial(theme);
    mesh = new THREE.Mesh(geo, m);
    mesh.renderOrder = 2;
    disposables.push(geo, m);
  }

  // ------------------------------------------------ falls
  const fallStyle = theme.fall || 'water';
  const spouts = [];
  for (const c of waterCells) {
    for (const [dx, dz] of DIRS4) {
      if (land(c.x + dx, c.z + dz)) continue;
      spouts.push({ x: c.x + 0.5 + dx * 0.5, z: c.z + 0.5 + dz * 0.5, dx, dz, width: 0.92, y: Y.WATER, kind: fallStyle === 'sand' ? 'water' : fallStyle });
    }
  }
  if (fallStyle === 'sand' || fallStyle === 'void') {
    // spill streams at random lip spots (prefer sides facing the default camera: +z, +-x)
    const lip = [];
    for (const c of cells) {
      if (c.type === T.WATER || c.type === T.PATH) continue;
      for (const [dx, dz] of DIRS4) if (!land(c.x + dx, c.z + dz) && dz >= 0) lip.push({ c, dx, dz });
    }
    rng.shuffle(lip);
    const n = Math.min(lip.length, fallStyle === 'sand' ? rng.int(3, 4) : rng.int(3, 5));
    for (let i = 0; i < n; i++) {
      const { c, dx, dz } = lip[i];
      const t = rng.range(-0.25, 0.25);
      spouts.push({ x: c.x + 0.5 + dx * 0.5 + (dz ? t : 0), z: c.z + 0.5 + dz * 0.5 + (dx ? t : 0), dx, dz, width: rng.range(0.35, 0.6), y: -0.02, kind: fallStyle });
    }
  }
  let falls = null;
  if (spouts.length) {
    const kinds = { water: 0, sand: 1, ice: 2, light: 3, void: 4 };
    const ROWS = 14;
    const positions = [];
    const uvs = [];
    const kindAttr = [];
    const idx = [];
    let base = 0;
    for (const s of spouts) {
      const len = rng.range(5, 8) * (s.kind === 'sand' ? 0.9 : 1);
      const ax = s.dz !== 0 ? 1 : 0; // along-lip axis
      const az = s.dx !== 0 ? 1 : 0;
      for (let r = 0; r <= ROWS; r++) {
        const v = r / ROWS;
        const y = s.y - v * v * len * 0.25 - v * len * 0.75;
        const outward = 0.04 + Math.sqrt(v) * 0.55 + v * 0.2;
        const halfW = (s.width / 2) * (1 + v * 0.5);
        for (const side of [-1, 1]) {
          positions.push(s.x + ax * side * halfW + s.dx * outward, y, s.z + az * side * halfW + s.dz * outward);
          uvs.push(side < 0 ? 0 : 1, v * len);
          kindAttr.push(kinds[s.kind] ?? 0, len);
        }
        if (r < ROWS) {
          const a = base + r * 2;
          idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
      base += (ROWS + 1) * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('kind', new THREE.Float32BufferAttribute(kindAttr, 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const additive = fallStyle === 'light' || fallStyle === 'void';
    const uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uWater: { value: new THREE.Color(theme.water) },
        uFoam: { value: new THREE.Color(theme.foam || '#ffffff') },
        uSand: { value: new THREE.Color(theme.grass) },
        uSand2: { value: new THREE.Color(theme.grass2) },
        uVoid: { value: new THREE.Color(theme.foliage || theme.water) },
      },
    ]);
    uniforms.uTime = waterUniforms.uTime;
    const m = new THREE.ShaderMaterial({
      uniforms,
      fog: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: additive, // additive streams are order-free: one pass for both faces
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: /* glsl */ `
        attribute vec2 kind;
        varying vec2 vUv;
        varying vec2 vKind;
        #include <fog_pars_vertex>
        void main() {
          vUv = uv; vKind = kind;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uWater, uFoam, uSand, uSand2, uVoid;
        uniform float uTime;
        varying vec2 vUv;
        varying vec2 vKind;
        #include <fog_pars_fragment>
        ${NOISE}
        void main() {
          float k = vKind.x;
          float len = vKind.y;
          float v = vUv.y / len;               // 0 top .. 1 bottom
          float speed = k > 1.5 && k < 2.5 ? 0.15 : (k > 0.5 && k < 1.5 ? 1.6 : 2.4);
          vec2 q = vec2(vUv.x * 5.0, vUv.y * 1.4 - uTime * speed);
          float n = wNoise(q) * 0.6 + wNoise(q * 2.3 + 4.0) * 0.4;
          float streak = smoothstep(0.35, 0.8, n);
          float sideFade = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
          float fade = (1.0 - smoothstep(0.35, 1.0, v)) * sideFade;
          vec3 col; float a;
          if (k < 0.5) {            // water
            col = mix(uWater, uFoam, 0.35 + streak * 0.65);
            a = (0.55 + 0.45 * streak) * fade;
            a = max(a, smoothstep(0.08, 0.0, v) * sideFade);
          } else if (k < 1.5) {     // sand
            col = mix(uSand2, uSand, streak) * (0.85 + 0.25 * n);
            a = (0.45 + 0.55 * streak) * fade * (1.0 - v * 0.4);
          } else if (k < 2.5) {     // frozen fall
            col = mix(uWater, vec3(1.0), 0.45 + 0.4 * streak);
            a = (0.75 + 0.2 * streak) * (1.0 - smoothstep(0.5, 1.0, v)) * sideFade;
            col += uWater * 0.25;
          } else if (k < 3.5) {     // liquid light
            col = mix(uWater, uFoam, streak) * (1.1 + streak);
            a = (0.35 + 0.65 * streak) * fade;
          } else {                  // void energy
            col = mix(uVoid, uFoam, streak * 0.5) * (1.0 + streak * 1.5);
            a = (0.25 + 0.75 * streak) * fade * (0.6 + 0.4 * sin(uTime * 3.0 + vUv.y));
          }
          gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    falls = new THREE.Mesh(geo, m);
    falls.renderOrder = 3;
    falls.frustumCulled = false;
    disposables.push(geo, m);
  }

  return {
    mesh,
    falls,
    spouts,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
