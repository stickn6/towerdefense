import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { compose, at, warp } from './decor.js';
import { envMaterial } from './envMaterial.js';
import { GLSL_SAFE_ATAN } from '../shaderGuards.js';

/**
 * Landmarks: the spawn rift (portal), the Aether Core and power-node markers.
 * Each builder returns a Group with userData.update(dt, t) and owns its (non-cached) materials;
 * call userData.dispose() to free them.
 */

// ---------------------------------------------------------------------------- swirl shader
function swirlMaterial(color, opts = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true, // additive: no back-then-front double draw
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uColor2: { value: new THREE.Color(opts.color2 || '#ffffff') },
      uOpen: { value: 1 },
      uIntensity: { value: opts.intensity ?? 1 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uOpen, uIntensity; uniform vec3 uColor, uColor2; varying vec2 vUv;
      ${GLSL_SAFE_ATAN}
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float a = safeAtan(p.y, p.x);
        float sw = sin(a * 3.0 + r * 10.0 - uTime * 4.0) * 0.5 + 0.5;
        float sw2 = sin(a * 5.0 - r * 14.0 - uTime * 2.6) * 0.5 + 0.5;
        float edge = smoothstep(1.0, 0.72, r);
        float core = smoothstep(0.55, 0.0, r);
        float ringGlow = smoothstep(0.7, 0.95, r) * smoothstep(1.0, 0.93, r);
        vec3 col = uColor * (0.35 + sw * 0.9 + sw2 * 0.5) * edge;
        col += uColor2 * core * (0.55 + 0.45 * sin(uTime * 3.0));
        col += uColor * ringGlow * 1.6;
        float alpha = edge * (0.45 + 0.55 * max(sw, core)) * uOpen;
        gl_FragColor = vec4(col * uIntensity, alpha);
      }`,
  });
}

/** vertical fading light shaft (additive), base at y=0 */
function shaftMaterial(color, strength = 0.6) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true, // additive: no back-then-front double draw
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uStrength: { value: strength } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime, uStrength; varying vec2 vUv;
      void main(){
        // vUv.y > 1 on MSAA edge pixels (extrapolated varying): pow() of a negative base is NaN on D3D
        float fade = pow(max(1.0 - vUv.y, 0.0), 1.6);
        float bands = 0.75 + 0.25 * sin(vUv.y * 18.0 - uTime * 3.0 + vUv.x * 6.2831);
        gl_FragColor = vec4(uColor * uStrength * bands, fade * uStrength);
      }`,
  });
}

// ---------------------------------------------------------------------------- portal
export function makePortal(theme) {
  const color = theme.portal || '#c04dff';
  const g = new THREE.Group();
  const owned = [];
  const own = (m) => (owned.push(m), m);
  const stone = theme.style === 'void' || theme.style === 'crystal' ? '#1c1430' : '#3a3346';
  const env = own(envMaterial({ roughness: 0.85 }));

  // base platform + rune ring + horns (one merged env mesh, glow via vertex attribute)
  const parts = [
    [at(new THREE.CylinderGeometry(0.66, 0.78, 0.14, 8), 0, 0.0, 0), stone],
    [at(new THREE.CylinderGeometry(0.5, 0.6, 0.06, 8), 0, 0.09, 0), '#2a2236'],
    [at(new THREE.RingGeometry(0.5, 0.58, 24), 0, 0.125, 0, -Math.PI / 2), color, 2.2],
  ];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    parts.push([at(new THREE.BoxGeometry(0.06, 0.012, 0.16), Math.cos(a) * 0.68, 0.075, Math.sin(a) * 0.68, 0, -a, 0), color, 1.8]);
  }
  for (const side of [-1, 1]) {
    // curved horn of stacked, tilted blocks
    let x = side * 0.62;
    let y = 0.1;
    for (let k = 0; k < 6; k++) {
      const hh = 0.24 - k * 0.018;
      const tilt = -side * (0.12 + k * 0.17);
      const r = 0.1 - k * 0.012;
      parts.push([warp(at(new THREE.CylinderGeometry(r * 0.8, r, hh, 5), x, y + hh / 2, 0, 0, 0, tilt), 0.08, k + side * 3), stone]);
      if (k % 2 === 1) parts.push([at(new THREE.BoxGeometry(0.02, hh * 0.7, 0.02), x - side * 0.02, y + hh / 2, r * 0.82, 0, 0, tilt), color, 2.4]);
      x += Math.sin(-tilt) * hh;
      y += Math.cos(tilt) * hh;
    }
    parts.push([at(new THREE.OctahedronGeometry(0.07, 0), x, y + 0.06, 0, 0, 0, 0, [1, 1.7, 1]), color, 2.6]);
  }
  const frame = new THREE.Mesh(compose(parts), env);
  frame.castShadow = true;
  frame.receiveShadow = true;
  g.add(frame);

  // the rift itself
  const swirl = own(swirlMaterial(color, { color2: '#ffffff', intensity: 1.2 }));
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), swirl);
  disc.scale.set(1, 1.35, 1);
  disc.position.y = 0.78;
  g.add(disc);
  const ringMat = own(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 2.4, roughness: 0.4, flatShading: true }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.035, 6, 32), ringMat);
  ring.scale.set(1, 1.35, 1);
  ring.position.y = 0.78;
  g.add(ring);
  // orbiting shards
  const shardGeo = new THREE.OctahedronGeometry(0.055, 0);
  const shards = [];
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(shardGeo, ringMat);
    s.scale.set(0.7, 1.6, 0.7);
    g.add(s);
    shards.push(s);
  }
  // ground glow
  const glowDisc = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), own(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })));
  glowDisc.rotation.x = -Math.PI / 2;
  glowDisc.position.y = 0.02;
  g.add(glowDisc);

  let flare = 0;
  g.userData.flare = () => (flare = 1);
  g.userData.update = (dt, t) => {
    swirl.uniforms.uTime.value = t;
    flare = Math.max(0, flare - dt * 1.5);
    swirl.uniforms.uIntensity.value = 1.1 + flare * 1.5 + Math.sin(t * 2.2) * 0.1;
    ring.rotation.z = t * 0.6;
    ringMat.emissiveIntensity = 2.2 + Math.sin(t * 3) * 0.4 + flare * 2;
    glowDisc.material.opacity = 0.18 + Math.sin(t * 2) * 0.05 + flare * 0.3;
    for (let i = 0; i < shards.length; i++) {
      const a = t * 1.4 + (i / shards.length) * Math.PI * 2;
      shards[i].position.set(Math.cos(a) * 0.72, 0.78 + Math.sin(a) * 0.9, Math.sin(a * 2) * 0.12);
      shards[i].rotation.y = t * 3 + i;
    }
  };
  g.userData.dispose = () => {
    for (const m of owned) m.dispose();
  };
  return g;
}

// ---------------------------------------------------------------------------- Aether Core
/**
 * Floating crystal on a rune pedestal. userData: update(dt,t), pulse() (leak flash), setHealth(frac).
 * Health drives cracks (3 stages), dimming, colour shift toward amber/red, orbiting shards and the light.
 */
export function makeCore(theme) {
  const coreCol = new THREE.Color(theme.core || '#5ef2ff');
  const g = new THREE.Group();
  const owned = [];
  const own = (m) => (owned.push(m), m);
  const marble = theme.style === 'void' || theme.style === 'crystal' ? '#5a5478' : theme.style === 'dunes' ? '#c9a676' : theme.style === 'frost' ? '#a8b6d6' : '#b3aa96';
  const marble2 = new THREE.Color(marble).offsetHSL(0, 0, -0.12);
  const env = own(envMaterial({ roughness: 0.7 }));
  const runeHex = '#' + coreCol.getHexString();

  const parts = [
    [at(new THREE.CylinderGeometry(0.78, 0.9, 0.16, 8), 0, 0.02, 0), marble2],
    [at(new THREE.CylinderGeometry(0.62, 0.72, 0.16, 8), 0, 0.18, 0), marble],
    [at(new THREE.CylinderGeometry(0.38, 0.5, 0.22, 8), 0, 0.37, 0), marble2],
    [at(new THREE.CylinderGeometry(0.42, 0.38, 0.06, 8), 0, 0.51, 0), marble],
    [at(new THREE.RingGeometry(0.5, 0.58, 32), 0, 0.262, 0, -Math.PI / 2), runeHex, 0.9],
    [at(new THREE.RingGeometry(0.26, 0.32, 24), 0, 0.545, 0, -Math.PI / 2), runeHex, 1.0],
  ];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    parts.push([at(new THREE.BoxGeometry(0.1, 0.05, 0.014), Math.cos(a) * 0.69, 0.18, Math.sin(a) * 0.69, 0, -a + Math.PI / 2, 0), runeHex, 0.9]);
  }
  // four pylons with floating mini crystals
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const x = Math.cos(a) * 0.78;
    const z = Math.sin(a) * 0.78;
    parts.push([at(new THREE.CylinderGeometry(0.05, 0.08, 0.5, 6), x, 0.3, z), marble]);
    parts.push([at(new THREE.CylinderGeometry(0.075, 0.06, 0.05, 6), x, 0.57, z), marble2]);
    parts.push([at(new THREE.OctahedronGeometry(0.06, 0), x, 0.72, z, 0, 0, 0, [1, 1.6, 1]), runeHex, { glow: 1.5, bob: 0.04 }]);
  }
  const ped = new THREE.Mesh(compose(parts), env);
  ped.castShadow = true;
  ped.receiveShadow = true;
  g.add(ped);

  // main crystal
  const crystalMat = own(new THREE.MeshStandardMaterial({ color: coreCol.clone().multiplyScalar(0.4), emissive: coreCol, emissiveIntensity: 0.85, roughness: 0.25, metalness: 0.1, flatShading: true }));
  const crystal = new THREE.Group();
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), crystalMat);
  gem.scale.set(1, 1.7, 1);
  gem.castShadow = true;
  crystal.add(gem);
  crystal.position.y = 1.3;
  g.add(crystal);

  // cracks: dark jagged lines on the octahedron faces, revealed in 3 stages (one merged mesh per stage)
  const crackMat = own(new THREE.MeshStandardMaterial({ color: '#12060e', emissive: '#ff3a2a', emissiveIntensity: 0, roughness: 0.6, flatShading: true }));
  const crackParts = [[], [], []];
  const faceNormals = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) faceNormals.push(new THREE.Vector3(sx, sy, sz).normalize());
  const up = new THREE.Vector3(0, 1, 0);
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const basis = new THREE.Matrix4();
  faceNormals.forEach((n, fi) => {
    const center = n.clone().multiplyScalar(0.36 / Math.sqrt(3) + 0.006);
    const t1 = new THREE.Vector3().crossVectors(n, Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize();
    const t2 = new THREE.Vector3().crossVectors(n, t1).normalize();
    // two branches from near the face centre
    for (let b = 0; b < 2; b++) {
      let p = center.clone().addScaledVector(t1, (rnd() - 0.5) * 0.04);
      let ang = rnd() * Math.PI * 2 + b * Math.PI;
      for (let k = 0; k < 4; k++) {
        ang += (rnd() - 0.5) * 1.4;
        const len = 0.045 + rnd() * 0.04;
        const dir = t1.clone().multiplyScalar(Math.cos(ang)).addScaledVector(t2, Math.sin(ang));
        const q = p.clone().addScaledVector(dir, len);
        if (q.distanceTo(center) > 0.14) break;
        const seg = new THREE.BoxGeometry(len + 0.01, 0.026, 0.02 - k * 0.003);
        basis.makeBasis(dir, n.clone().cross(dir).normalize(), n);
        seg.applyMatrix4(basis);
        seg.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
        crackParts[(fi + b) % 3].push(seg);
        p = q;
      }
    }
  });
  const crackStages = crackParts.map((list) => {
    const m = new THREE.Mesh(mergeGeometries(list, false), crackMat);
    for (const gg of list) gg.dispose();
    m.visible = false;
    gem.add(m);
    return m;
  });

  // halo rings
  const haloMat = own(new THREE.MeshStandardMaterial({ color: coreCol, emissive: coreCol, emissiveIntensity: 1.0, roughness: 0.4, transparent: true, opacity: 0.9 }));
  const halo1 = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.022, 6, 40), haloMat);
  const halo2 = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.016, 6, 40), haloMat);
  g.add(halo1, halo2);
  // orbiting shards
  const shardGeo = new THREE.OctahedronGeometry(0.07, 0);
  const shards = [];
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(shardGeo, crystalMat);
    s.scale.set(0.8, 1.8, 0.8);
    g.add(s);
    shards.push(s);
  }
  // light shaft + point light
  const shaftMat = own(shaftMaterial(coreCol, 0.35));
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 4.5, 16, 1, true), shaftMat);
  shaft.position.y = 0.55 + 2.25;
  g.add(shaft);
  const light = new THREE.PointLight(coreCol, 2, 4.5, 1.8);
  light.position.y = 1.3;
  g.add(light);
  // shockwave ring for leaks
  const waveMat = own(new THREE.MeshBasicMaterial({ color: '#ff4a5a', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
  const wave = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), waveMat);
  wave.rotation.x = -Math.PI / 2;
  wave.position.y = 0.3;
  g.add(wave);

  const base = coreCol.clone();
  const amber = new THREE.Color('#ffb347');
  const red = new THREE.Color('#ff3a3a');
  const healthCol = coreCol.clone();
  const tmp = new THREE.Color();
  let health = 1;
  let shownHealth = 1;
  let pulse = 0;
  let wavet = 1;

  g.userData.pulse = () => {
    pulse = 1;
    wavet = 0;
  };
  g.userData.setHealth = (f) => {
    health = THREE.MathUtils.clamp(Number.isFinite(f) ? f : 1, 0, 1);
  };
  g.userData.update = (dt, t) => {
    shownHealth += (health - shownHealth) * Math.min(1, dt * 4);
    const hp = shownHealth;
    // colour: cyan -> amber (50%) -> red (15%)
    if (hp > 0.5) healthCol.copy(base);
    else if (hp > 0.15) healthCol.copy(amber).lerp(base, (hp - 0.15) / 0.35);
    else healthCol.copy(red).lerp(amber, hp / 0.15);
    const flicker = hp < 0.3 ? 0.75 + 0.25 * Math.sin(t * 23) * Math.sin(t * 7.3) : 1;
    const dim = (0.55 + 0.45 * hp) * flicker;
    pulse = Math.max(0, pulse - dt * 1.6);
    tmp.copy(healthCol).lerp(red, pulse * 0.85);
    crystalMat.color.copy(tmp).multiplyScalar(0.4);
    crystalMat.emissive.copy(tmp);
    crystalMat.emissiveIntensity = 0.85 * dim + pulse * 2;
    haloMat.color.copy(tmp).multiplyScalar(0.4);
    haloMat.emissive.copy(tmp);
    haloMat.opacity = 0.35 + 0.6 * hp;
    shaftMat.uniforms.uColor.value.copy(tmp);
    shaftMat.uniforms.uStrength.value = 0.07 + 0.16 * hp + pulse * 0.35;
    shaftMat.uniforms.uTime.value = t;
    light.color.copy(tmp);
    light.intensity = (0.8 + 1.2 * hp) * flicker + pulse * 4;
    crackStages[0].visible = hp < 0.75;
    crackStages[1].visible = hp < 0.5;
    crackStages[2].visible = hp < 0.25;
    crackMat.emissiveIntensity = hp < 0.5 ? (0.5 - hp) * 5 * (0.7 + 0.3 * Math.sin(t * 6)) : 0;
    // motion
    const wob = hp < 0.25 ? Math.sin(t * 9) * 0.03 : 0;
    crystal.position.y = 1.3 + Math.sin(t * 1.6) * 0.08 * (0.4 + 0.6 * hp);
    crystal.rotation.y += dt * (0.4 + 0.8 * hp);
    crystal.rotation.z = wob;
    const s = 1 + pulse * 0.22;
    crystal.scale.set(s, s, s);
    halo1.position.y = halo2.position.y = crystal.position.y;
    halo1.rotation.set(Math.PI / 2 + Math.sin(t * 0.7) * 0.35, t * 0.5, 0);
    halo2.rotation.set(Math.PI / 2 + Math.cos(t * 0.9) * 0.45, -t * 0.8, Math.PI / 3);
    const nShards = Math.ceil(hp * 3 - 0.01);
    for (let i = 0; i < shards.length; i++) {
      const sh = shards[i];
      sh.visible = i < nShards;
      const a = t * 1.1 + (i / 3) * Math.PI * 2;
      sh.position.set(Math.cos(a) * 0.85, crystal.position.y + Math.sin(a * 2 + i) * 0.18, Math.sin(a) * 0.85);
      sh.rotation.y = t * 2 + i;
    }
    // leak shockwave
    if (wavet < 1) {
      wavet = Math.min(1, wavet + dt * 1.8);
      const k = 1 - (1 - wavet) * (1 - wavet);
      wave.scale.setScalar(0.3 + k * 2.6);
      waveMat.opacity = 0.9 * (1 - wavet);
    } else waveMat.opacity = 0;
  };
  g.userData.dispose = () => {
    for (const m of owned) m.dispose();
  };
  g.userData.light = light;
  return g;
}

// ---------------------------------------------------------------------------- power nodes
/**
 * All node markers: one merged rune plate mesh + instanced floating crystals + additive beams.
 * The floating crystal/beam fade out while a tower stands on the node (the ring stays visible).
 */
export function makeNodes(nodes, theme, game) {
  const g = new THREE.Group();
  if (!nodes.length) {
    g.userData.update = () => {};
    g.userData.dispose = () => {};
    return g;
  }
  const accent = theme.accent || '#ffe27a';
  const owned = [];
  const own = (m) => (owned.push(m), m);
  const env = own(envMaterial({ roughness: 0.6 }));
  const plateParts = [];
  const slate = theme.style === 'frost' ? '#3a4470' : theme.style === 'dunes' ? '#6a3a24' : '#2a2238';
  for (const [x, z] of nodes) {
    const cx = x + 0.5;
    const cz = z + 0.5;
    plateParts.push([at(new THREE.CylinderGeometry(0.47, 0.49, 0.03, 8), cx, 0.012, cz, 0, Math.PI / 8, 0), slate]);
    plateParts.push([at(new THREE.RingGeometry(0.36, 0.44, 8), cx, 0.03, cz, -Math.PI / 2, 0, Math.PI / 8), accent, 1.5]);
    plateParts.push([at(new THREE.RingGeometry(0.17, 0.21, 8), cx, 0.03, cz, -Math.PI / 2, 0, 0), accent, 1.3]);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      plateParts.push([at(new THREE.OctahedronGeometry(0.055, 0), cx + Math.cos(a) * 0.4, 0.04, cz + Math.sin(a) * 0.4, 0, 0, 0, [1, 0.5, 1]), accent, 1.8]);
      plateParts.push([at(new THREE.BoxGeometry(0.11, 0.01, 0.025), cx + Math.cos(a) * 0.28, 0.031, cz + Math.sin(a) * 0.28, 0, -a, 0), accent, 1.3]);
    }
  }
  const plates = new THREE.Mesh(compose(plateParts), env);
  plates.receiveShadow = true;
  g.add(plates);

  const gemMat = own(new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.3, roughness: 0.3, flatShading: true }));
  const gems = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.13, 0), gemMat, nodes.length);
  gems.frustumCulled = false;
  g.add(gems);
  const beamMat = own(shaftMaterial(accent, 0.22));
  const beamGeo = new THREE.CylinderGeometry(0.16, 0.3, 2.2, 12, 1, true);
  beamGeo.translate(0, 1.1, 0);
  const beams = nodes.map(([x, z]) => {
    const b = new THREE.Mesh(beamGeo, beamMat);
    b.position.set(x + 0.5, 0, z + 0.5);
    g.add(b);
    return b;
  });
  const vis = nodes.map(() => 1);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  g.userData.update = (dt, t) => {
    beamMat.uniforms.uTime.value = t;
    gemMat.emissiveIntensity = 1.2 + Math.sin(t * 3) * 0.35;
    for (let i = 0; i < nodes.length; i++) {
      const [x, z] = nodes[i];
      const occupied = !!game.grid.getOccupant(x, z);
      vis[i] += ((occupied ? 0 : 1) - vis[i]) * Math.min(1, dt * 5);
      const k = vis[i];
      e.set(0, t * 1.5 + i, 0);
      q.setFromEuler(e);
      p.set(x + 0.5, 0.62 + Math.sin(t * 2 + i * 1.7) * 0.07, z + 0.5);
      s.set(k, 1.7 * k, k);
      m4.compose(p, q, s);
      gems.setMatrixAt(i, m4);
      beams[i].visible = k > 0.02;
      beams[i].scale.set(1, Math.max(0.01, k), 1);
    }
    gems.instanceMatrix.needsUpdate = true;
  };
  g.userData.dispose = () => {
    for (const m of owned) m.dispose();
  };
  return g;
}

