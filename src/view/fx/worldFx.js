/**
 * FX module (worldFx): biome ambience + world-event weather.
 *
 *  - FxModules 'worldWeather': ambient particle field per biome (theme.weather: pollen | dust | snow | motes | void)
 *    simulated entirely in the vertex shader around the camera target (no per-frame CPU work), plus
 *    small ambient touches: mist at waterfalls, sparks drawn into spawn rifts, motes rising from the core.
 *  - FxHandlers.weather {type, active, intensity, warning?, duration?, dirX?, dirZ?, x?, z?, zone?}
 *      sandstorm | blizzard | gale | bloom / crystalBloom | aurora | darkness | surge / aetherSurge |
 *      riftStorm | voidSurge | shardGale | dustdevil (x, z, zone) | <unknown> (generic storm fallback).
 *    `warning: true` with active:false previews the storm at low intensity; active:false ends it.
 *    Storms ramp fog, lights, sky tint, wind sway (decor) and glow (crystals) smoothly.
 *  - FxHandlers.portal {x, z, color, radius?, duration?, kind?}: a rift tearing open on the ground.
 */
import * as THREE from 'three';
import { FxHandlers, FxModules, ring, bolt, beam } from './Fx.js';
import { envUniforms } from '../map/envMaterial.js';
import { T } from '../../sim/constants.js';
import { GLSL_SAFE_ATAN } from '../shaderGuards.js';

// ====================================================================== GPU particle field
const FIELD_VERT = /* glsl */ `
  attribute vec4 aRand;
  uniform float uTime, uScale, uSize, uOpacity, uTwinkle, uSwirl, uY0, uStretch;
  uniform vec3 uCenter, uBox, uVel, uColorA, uColorB;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float sp = 0.55 + 0.9 * aRand.z;
    vec3 w = position * uBox + uVel * (uTime * sp);
    float ph = aRand.x * 6.2831;
    w.x += sin(uTime * 0.7 + ph) * uSwirl;
    w.z += cos(uTime * 0.55 + ph * 1.3) * uSwirl;
    w.y += sin(uTime * 1.1 + ph * 2.0) * uSwirl * 0.4;
    vec3 origin = vec3(uCenter.x - uBox.x * 0.5, uY0, uCenter.z - uBox.z * 0.5);
    vec3 local = mod(w - origin, uBox);
    vec3 p = origin + local;
    vec3 l = local / uBox;
    vec3 edge = smoothstep(vec3(0.0), vec3(0.08), l) * smoothstep(vec3(1.0), vec3(0.92), l);
    float tw = mix(1.0, 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (2.0 + aRand.y * 3.0) + ph * 7.0)), uTwinkle);
    vColor = mix(uColorA, uColorB, aRand.w);
    vAlpha = uOpacity * edge.x * edge.y * edge.z * tw;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = uSize * (0.45 + aRand.y) * uScale / max(0.1, -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const FIELD_FRAG = /* glsl */ `
  uniform float uSoft;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float a = mix(smoothstep(0.5, 0.32, d), smoothstep(0.5, 0.0, d), uSoft);
    gl_FragColor = vec4(vColor, vAlpha * a);
  }`;

/**
 * @param spec { count, box:[x,y,z], y0, vel:[x,y,z], swirl, size, colors:[a,b], additive, opacity, twinkle, soft }
 */
function makeField(scene, spec, quality = 1) {
  const count = Math.max(8, Math.round(spec.count * quality));
  const pos = new Float32Array(count * 3);
  const rnd = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = Math.random();
    pos[i * 3 + 1] = Math.random();
    pos[i * 3 + 2] = Math.random();
    rnd[i * 4] = Math.random();
    rnd[i * 4 + 1] = Math.random();
    rnd[i * 4 + 2] = Math.random();
    rnd[i * 4 + 3] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rnd, 4));
  const box = spec.box || [30, 7, 24];
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: spec.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uTime: { value: Math.random() * 100 },
      uScale: { value: 800 },
      uSize: { value: spec.size ?? 0.08 },
      uOpacity: { value: 0 },
      uTwinkle: { value: spec.twinkle ?? 0 },
      uSwirl: { value: spec.swirl ?? 0.3 },
      uY0: { value: spec.y0 ?? -0.2 },
      uStretch: { value: 0 },
      uSoft: { value: spec.soft ?? 1 },
      uCenter: { value: new THREE.Vector3() },
      uBox: { value: new THREE.Vector3(...box) },
      uVel: { value: new THREE.Vector3(...(spec.vel || [0, 0, 0])) },
      uColorA: { value: new THREE.Color(spec.colors?.[0] || '#ffffff') },
      uColorB: { value: new THREE.Color(spec.colors?.[1] || spec.colors?.[0] || '#ffffff') },
    },
    vertexShader: FIELD_VERT,
    fragmentShader: FIELD_FRAG,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 18;
  scene.add(points);
  return {
    points,
    u: mat.uniforms,
    maxOpacity: spec.opacity ?? 0.8,
    dispose() {
      scene.remove(points);
      geo.dispose();
      mat.dispose();
    },
  };
}

/** ambient field per biome weather key */
function ambientSpec(theme) {
  const m = theme.motes || ['#ffffff', '#ffffff'];
  switch (theme.weather) {
    case 'pollen':
      return [
        { count: 220, box: [30, 4, 24], y0: 0.05, vel: [0.25, 0.05, 0.1], swirl: 0.45, size: 0.055, colors: m, additive: true, opacity: 0.85, twinkle: 0.4 },
        // fireflies: low, blinking
        { count: 60, box: [28, 1.6, 22], y0: 0.15, vel: [0.05, 0.02, 0.05], swirl: 0.6, size: 0.075, colors: ['#e9ff7a', '#b8ff5a'], additive: true, opacity: 1, twinkle: 1 },
      ];
    case 'dust':
      return [
        { count: 320, box: [32, 5, 26], y0: 0, vel: [0.9, 0.04, 0.25], swirl: 0.35, size: 0.06, colors: m, additive: false, opacity: 0.45, soft: 1 },
        { count: 90, box: [30, 3, 24], y0: 0.1, vel: [0.3, 0.25, 0.1], swirl: 0.2, size: 0.09, colors: ['#fff1c8', '#ffd08a'], additive: true, opacity: 0.35, twinkle: 0.5 },
      ];
    case 'snow':
      return [{ count: 650, box: [30, 8, 24], y0: -0.3, vel: [0.25, -0.75, 0.12], swirl: 0.35, size: 0.065, colors: m, additive: false, opacity: 0.9, soft: 0.35 }];
    case 'motes':
      return [{ count: 260, box: [30, 5, 24], y0: -0.1, vel: [0.04, 0.22, 0.02], swirl: 0.5, size: 0.065, colors: m, additive: true, opacity: 0.95, twinkle: 0.7 }];
    case 'void':
      return [
        { count: 240, box: [30, 6, 24], y0: -0.3, vel: [0.05, 0.35, -0.05], swirl: 0.4, size: 0.06, colors: m, additive: true, opacity: 0.9, twinkle: 0.6 },
        { count: 120, box: [32, 7, 26], y0: 0, vel: [0.02, 0.02, 0.02], swirl: 0.1, size: 0.04, colors: ['#ffffff', '#d8c8ff'], additive: true, opacity: 1, twinkle: 1 },
      ];
    default:
      return [];
  }
}

// ====================================================================== event presets
/**
 * fog: [color, densityMul]  sky: [tint, amount]  dim: light multiplier at full intensity
 * field: particle layer spec    wind: decor sway multiplier    glow: crystal glow boost
 */
function eventPreset(type, theme, d) {
  const sand = theme.style === 'dunes' ? theme.grass : '#e0b070';
  const dir = new THREE.Vector2(d.dirX ?? 1, d.dirZ ?? 0.25);
  if (dir.lengthSq() < 1e-6) dir.set(1, 0);
  dir.normalize();
  switch (type) {
    case 'sandstorm':
      return {
        fog: ['#c98a4a', 6],
        sky: ['#d9985a', 0.6],
        dim: 0.55,
        wind: 3,
        fields: [
          { count: 1600, box: [30, 4, 24], y0: -0.1, vel: [7.5, 0.15, 1.8], swirl: 0.6, size: 0.08, colors: ['#8a5a2a', '#b07a40'], additive: false, opacity: 0.7 },
          { count: 320, box: [32, 3, 26], y0: 0, vel: [11, 0.3, 2.5], swirl: 0.2, size: 0.32, colors: ['#e8c48a', '#a8703a'], additive: false, opacity: 0.22 },
        ],
      };
    case 'blizzard':
      return {
        fog: ['#c9d8f5', 3],
        sky: ['#e8f0ff', 0.5],
        dim: 0.65,
        wind: 2.5,
        fields: [
          { count: 1800, box: [30, 7, 24], y0: -0.3, vel: [4.5, -2.6, 1.2], swirl: 0.5, size: 0.07, colors: ['#ffffff', '#dfeaff'], additive: false, opacity: 0.95, soft: 0.4 },
          { count: 200, box: [32, 4, 26], y0: 0, vel: [8, -0.4, 2], swirl: 0.2, size: 0.25, colors: ['#ffffff', '#e8f0ff'], additive: false, opacity: 0.16 },
        ],
      };
    case 'gale':
      return {
        fog: [theme.fog, 1.4],
        dim: 0.9,
        wind: 4.5,
        fields: [
          { count: 460, box: [30, 3.5, 24], y0: 0.05, vel: [dir.x * 7, 0.4, dir.y * 7], swirl: 0.7, size: 0.1, colors: ['#ffd24a', '#ff8a3a'], additive: false, opacity: 0.95, soft: 0.15 },
          { count: 260, box: [30, 3.5, 24], y0: 0.05, vel: [dir.x * 8, 0.3, dir.y * 8], swirl: 0.6, size: 0.09, colors: ['#c8f07a', '#7acb4a'], additive: false, opacity: 0.95, soft: 0.15 },
          { count: 260, box: [32, 4, 26], y0: 0.2, vel: [dir.x * 13, 0.1, dir.y * 13], swirl: 0.1, size: 0.06, colors: ['#ffffff', '#e8f6ff'], additive: true, opacity: 0.5 },
        ],
      };
    case 'bloom':
    case 'crystalBloom':
      return {
        glow: type === 'crystalBloom' ? 1.9 : 1.2,
        sky: [theme.accent || '#ff9df5', 0.2],
        fields: [
          { count: 520, box: [30, 4, 24], y0: 0.05, vel: [0.35, 0.18, 0.1], swirl: 0.8, size: 0.085, colors: type === 'crystalBloom' ? [theme.foliage, theme.foliage2] : ['#ffb3d9', '#fff3a8'], additive: true, opacity: 1, twinkle: 0.7 },
        ],
      };
    case 'aurora':
      return {
        aurora: 0.6,
        glow: 1.25,
        rim: 1.6,
        sky: ['#7dffd2', 0.06],
        fields: [{ count: 320, box: [30, 6, 24], y0: 0.2, vel: [0.05, 0.25, 0], swirl: 0.6, size: 0.07, colors: ['#7dffd2', '#b88cff'], additive: true, opacity: 0.9, twinkle: 0.8 }],
      };
    case 'darkness':
      return {
        fog: ['#05020c', 1.8],
        sky: ['#140828', 0.6],
        dim: 0.25,
        exposure: 0.8,
        glowPulse: 1,
        fields: [{ count: 200, box: [30, 3, 24], y0: 0, vel: [0, 0.1, 0], swirl: 0.3, size: 0.06, colors: [theme.foliage || '#5ff8ff', theme.foliage2 || '#ff7af0'], additive: true, opacity: 0.9, twinkle: 1 }],
      };
    case 'surge':
    case 'aetherSurge':
      return {
        glow: 2.2,
        glowPulse: 0.6,
        sky: [theme.foliage || '#5ff8ff', 0.25],
        rim: 1.6,
        flashes: 'pulse',
        fields: [{ count: 600, box: [30, 5, 24], y0: -0.1, vel: [0, 1.1, 0], swirl: 0.5, size: 0.075, colors: [theme.foliage || '#5ff8ff', '#ffffff'], additive: true, opacity: 1, twinkle: 0.5 }],
      };
    case 'riftStorm':
    case 'voidSurge':
      return {
        fog: ['#2a0a4a', 2.2],
        sky: ['#c040ff', 0.25],
        dim: 0.7,
        glow: type === 'voidSurge' ? 1.8 : 1.3,
        flashes: 'lightning',
        portals: true,
        fields: [
          { count: 700, box: [30, 6, 24], y0: -0.3, vel: [0.6, 1.4, 0.2], swirl: 0.9, size: 0.07, colors: [theme.foliage || '#ff3fd0', theme.foliage2 || '#6b5cff'], additive: true, opacity: 1, twinkle: 0.6 },
        ],
      };
    case 'shardGale':
      return {
        fog: [theme.fog, 1.6],
        sky: [theme.foliage2 || '#6b5cff', 0.2],
        wind: 3,
        glow: 1.3,
        fields: [
          { count: 650, box: [30, 3.5, 24], y0: 0.1, vel: [dir.x * 8, 0.2, dir.y * 8], swirl: 0.4, size: 0.06, colors: [theme.foliage || '#ff3fd0', theme.foliage2 || '#6b5cff'], additive: true, opacity: 1, twinkle: 0.4, soft: 0.3 },
        ],
      };
    default: {
      // generic storm fallback: tinted particles + a little fog
      const m = theme.motes || [theme.accent || '#ffffff', '#ffffff'];
      return {
        fog: [theme.fog, 1.8],
        dim: 0.85,
        wind: 2,
        fields: [{ count: 700, box: [30, 5, 24], y0: 0, vel: [3, 0.2, 0.8], swirl: 0.5, size: 0.07, colors: m, additive: true, opacity: 0.8, twinkle: 0.3 }],
      };
    }
  }
}

// ====================================================================== weather controller
const _c = new THREE.Color();
const _c2 = new THREE.Color();

const qualityFactor = (q) => (q === 'low' ? 0.4 : q === 'medium' ? 0.7 : 1);

class Weather {
  constructor(fx) {
    this.fx = fx;
    this.map = fx.map;
    this.theme = fx.map?.theme || {};
    this.qualityName = fx.settings?.quality;
    this.quality = qualityFactor(this.qualityName);
    this.time = 0;
    this.ambient = ambientSpec(this.theme).map((s) => makeField(fx.scene, s, this.quality));
    this.events = new Map(); // type -> { preset, fields, cur, target, timer, data }
    this.devils = []; // dust devils
    this.flash = 0;
    this.flashColor = new THREE.Color(1, 1, 1);
    this.boltTimer = 1;
    this.pulseTimer = 0;
    this.ambTimer = 0;
    this.skyAurora0 = this.map?.skyUniforms?.uAurora?.value ?? 0;
    this.ambientFade = 0;
  }

  handle(d) {
    const type = d.type || 'storm';
    if (type === 'dustdevil') return this._devil(d);
    let ev = this.events.get(type);
    const on = !!d.active;
    const level = on ? (d.intensity ?? 1) : d.warning ? Math.max(0.15, (d.intensity ?? 0.3) * 0.6) : 0;
    if (!ev) {
      if (level <= 0) return;
      const preset = eventPreset(type, this.theme, d);
      ev = { type, preset, fields: (preset.fields || []).map((s) => makeField(this.fx.scene, s, this.quality)), cur: 0, target: 0, timer: 0, data: d };
      this.events.set(type, ev);
    } else if (d.dirX !== undefined || d.dirZ !== undefined) {
      // update wind direction of an ongoing gale
      const p = eventPreset(type, this.theme, d);
      ev.preset = p;
      ev.fields.forEach((f, i) => p.fields?.[i] && f.u.uVel.value.set(...p.fields[i].vel));
    }
    ev.target = level;
    ev.data = d;
    ev.timer = on && d.duration ? d.duration + 1.5 : on ? 0 : d.warning ? 12 : 0;
    if (on && type !== 'aurora' && type !== 'bloom' && type !== 'crystalBloom') this.fx.shake?.(0.08);
  }

  _devil(d) {
    const key = d.zone || `${d.x},${d.z}`;
    let dv = this.devils.find((v) => v.key === key);
    if (!d.active) {
      if (dv) dv.target = 0;
      else if (!d.zone) for (const v of this.devils) v.target = 0;
      return;
    }
    if (!dv) {
      const geo = new THREE.CylinderGeometry(0.75, 0.12, 2.6, 14, 4, true);
      geo.translate(0, 1.3, 0);
      const mat = new THREE.MeshBasicMaterial({ color: this.theme.style === 'dunes' ? this.theme.grass : '#d9b27a', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      const inner = new THREE.Mesh(geo, mat);
      inner.scale.set(0.6, 0.9, 0.6);
      mesh.add(inner);
      this.fx.scene.add(mesh);
      dv = { key, zone: d.zone || null, x: d.x ?? 0, z: d.z ?? 0, mesh, inner, mat, geo, cur: 0, target: 1, acc: 0 };
      this.devils.push(dv);
    }
    dv.target = 1;
    if (d.x !== undefined) dv.x = d.x;
    if (d.z !== undefined) dv.z = d.z;
  }

  /** the quality setting changed mid-level: rebuild the particle fields at the new density */
  _setQuality(name) {
    this.qualityName = name;
    this.quality = qualityFactor(name);
    for (const f of this.ambient) f.dispose();
    this.ambient = ambientSpec(this.theme).map((s) => makeField(this.fx.scene, s, this.quality));
    for (const ev of this.events.values()) {
      for (const f of ev.fields) f.dispose();
      ev.fields = (ev.preset.fields || []).map((s) => makeField(this.fx.scene, s, this.quality));
    }
  }

  update(dt) {
    const fx = this.fx;
    if (fx.settings?.quality !== this.qualityName) this._setQuality(fx.settings?.quality);
    this.time += dt;
    const t = this.time;
    const scale = fx.sparks?.material?.uniforms?.scale?.value ?? 800;
    const center = fx.cam?.target;
    // ------------------------------------------------ ambient field (fades in on level start)
    this.ambientFade = Math.min(1, this.ambientFade + dt * 0.5);
    let ambientDamp = 1;
    for (const ev of this.events.values()) if (ev.preset.fields?.length) ambientDamp = Math.min(ambientDamp, 1 - ev.cur * 0.6);
    for (const f of this.ambient) {
      const u = f.u;
      u.uTime.value += dt;
      u.uScale.value = scale;
      if (center) u.uCenter.value.copy(center);
      u.uOpacity.value = f.maxOpacity * this.ambientFade * ambientDamp;
    }
    // ------------------------------------------------ events
    const env = this.map?.env;
    const base = env?.base;
    let fogMul = 1;
    let dim = 1;
    let wind = 1;
    let glow = 1;
    let exposure = 1;
    let rim = 1;
    let aurora = 0;
    let glowPulse = 0;
    let skyAmt = 0;
    _c.set(0, 0, 0);
    let fogW = 0;
    if (base) _c2.copy(base.fogColor);
    const sky = this.map?.skyUniforms;
    for (const [type, ev] of this.events) {
      if (ev.timer > 0) {
        ev.timer -= dt;
        if (ev.timer <= 0) ev.target = 0;
      }
      const rate = ev.target > ev.cur ? 0.7 : 0.45;
      ev.cur += (ev.target - ev.cur) * Math.min(1, dt * rate * 2);
      if (Math.abs(ev.target - ev.cur) < 0.002) ev.cur = ev.target;
      const k = ev.cur;
      const p = ev.preset;
      for (const f of ev.fields) {
        f.u.uTime.value += dt;
        f.u.uScale.value = scale;
        if (center) f.u.uCenter.value.copy(center);
        f.u.uOpacity.value = f.maxOpacity * Math.min(1, k * 1.2);
        f.points.visible = k > 0.003;
      }
      if (p.fog && base) {
        fogMul *= 1 + (p.fog[1] - 1) * k;
        _c2.lerp(_c.set(p.fog[0]), Math.min(1, k * 0.85));
        fogW = Math.max(fogW, k);
      }
      if (p.dim !== undefined) dim *= 1 - (1 - p.dim) * k;
      if (p.wind) wind = Math.max(wind, 1 + (p.wind - 1) * k);
      if (p.glow) glow = Math.max(glow, 1 + (p.glow - 1) * k);
      if (p.exposure) exposure *= 1 - (1 - p.exposure) * k;
      if (p.rim) rim = Math.max(rim, 1 + (p.rim - 1) * k);
      if (p.aurora) aurora = Math.max(aurora, p.aurora * k);
      if (p.glowPulse) glowPulse = Math.max(glowPulse, p.glowPulse * k);
      if (p.sky && sky && k > 0) {
        if (k * p.sky[1] > skyAmt) {
          skyAmt = k * p.sky[1];
          sky.uTint.value.set(p.sky[0]);
        }
      }
      if (k > 0.05) this._eventTick(ev, dt, k);
      if (ev.cur === 0 && ev.target === 0) {
        for (const f of ev.fields) f.dispose();
        this.events.delete(type);
      }
    }
    // crystal pulses: rhythmic glow swell
    if (glowPulse > 0) glow *= 1 + glowPulse * (0.5 + 0.5 * Math.sin(t * 3.2)) * 0.8 - glowPulse * 0.25;
    envUniforms.uWind.value = wind;
    envUniforms.uGlowBoost.value = glow;
    if (base && env) {
      if (env.scene?.fog) {
        env.scene.fog.density = base.fogDensity * fogMul;
        env.scene.fog.color.copy(fogW > 0 ? _c2 : base.fogColor);
      }
      if (env.sun) env.sun.intensity = base.sunIntensity * dim;
      if (env.hemi) env.hemi.intensity = base.hemiIntensity * (0.35 + 0.65 * dim);
      if (env.rim) env.rim.intensity = base.rimIntensity * rim;
      if (env.renderer?.renderer) env.renderer.renderer.toneMappingExposure = base.exposure * exposure;
    }
    if (sky) {
      sky.uTintAmt.value = skyAmt;
      if (sky.uAurora) sky.uAurora.value = this.skyAurora0 + aurora;
      this.flash = Math.max(0, this.flash - dt * 3);
      // sky lightning / pulses are screen flashes too (Settings: Screen flashes)
      sky.uFlash.value.copy(this.flashColor).multiplyScalar(fx.settings?.screenFlash === false ? 0 : this.flash * 0.6);
    }
    this._devils(dt, t);
    this._ambientTouches(dt, t);
  }

  /** per-event extras: lightning, portal swirls, pulses */
  _eventTick(ev, dt, k) {
    const fx = this.fx;
    const p = ev.preset;
    const g = fx.game?.grid;
    if (!g) return;
    if (p.flashes === 'lightning') {
      this.boltTimer -= dt * (0.5 + k);
      if (this.boltTimer <= 0) {
        this.boltTimer = 0.6 + Math.random() * 1.6;
        const x = Math.random() * g.w;
        const z = Math.random() * g.h;
        const col = Math.random() < 0.5 ? this.theme.foliage || '#ff3fd0' : this.theme.foliage2 || '#8f7aff';
        const top = { x: x + (Math.random() - 0.5) * 3, y: 9, z: z - 2 - Math.random() * 2 };
        const mid = { x: (top.x + x) / 2 + (Math.random() - 0.5), y: 4.5, z: (top.z + z) / 2 };
        // thick jagged core (beams) + thin crackle (lines)
        let prev = top;
        for (let s = 1; s <= 6; s++) {
          const f = s / 6;
          const j = s < 6 ? 0.45 : 0;
          const p = { x: top.x + (x - top.x) * f + (Math.random() - 0.5) * j, y: top.y + (0.05 - top.y) * f, z: top.z + (z - top.z) * f + (Math.random() - 0.5) * j };
          beam(fx, prev, p, s % 2 ? '#ffffff' : col, 0.045, 0.22);
          prev = p;
        }
        bolt(fx, [top, mid, { x, y: 0.05, z }], col, 0.3, 0.7);
        bolt(fx, [mid, { x: x + (Math.random() - 0.5) * 2.5, y: 1.5, z: z + (Math.random() - 0.5) * 2.5 }], '#ffffff', 0.18, 0.4);
        ring(fx, x, z, 1.4, col, 0.45);
        fx.sparks.emit({ x, y: 0.15, z, count: 24, color: '#ffffff', color2: col, size: 0.16, life: 0.5, speed: 3.5, gravity: 3 });
        this.flash = 1;
        this.flashColor.set(col);
        fx.shake?.(0.05);
      }
    } else if (p.flashes === 'pulse') {
      this.pulseTimer -= dt;
      if (this.pulseTimer <= 0) {
        this.pulseTimer = 1.1;
        const lights = this.map?.glowLights || [];
        const src = lights.length ? lights.map((l) => l.position) : [];
        const nodes = this.map?.info?.cells?.filter((c) => c.type === T.NODE) || [];
        for (const n of nodes) ring(fx, n.x + 0.5, n.z + 0.5, 1.6, this.theme.foliage || '#5ff8ff', 0.8, 0.06);
        for (const s of src) ring(fx, s.x, s.z, 2.2, this.theme.foliage2 || '#ff7af0', 0.9, 0.06);
        this.flash = 0.35 * k;
        this.flashColor.set(this.theme.foliage || '#5ff8ff');
      }
    }
    if (p.portals && this.map?.portals) {
      ev.portalAcc = (ev.portalAcc || 0) + dt;
      if (ev.portalAcc > 0.06) {
        ev.portalAcc = 0;
        for (const pt of this.map.portalSpots || []) {
          const a = Math.random() * Math.PI * 2;
          const r = 1.2 + Math.random() * 0.6;
          fx.sparks.emit({
            x: pt.x + Math.cos(a) * r,
            y: 0.4 + Math.random() * 1.2,
            z: pt.z + Math.sin(a) * r,
            count: 1,
            color: '#ffffff',
            color2: this.theme.portal || '#ff3fd0',
            size: 0.14,
            life: 0.6,
            speed: 2.4,
            dir: { x: -Math.cos(a), y: 0.1, z: -Math.sin(a) },
            cone: 0.2,
            drag: 0.5,
          });
        }
        if (Math.random() < 0.08) for (const pm of this.map.portals) pm.userData.flare?.();
      }
    }
  }

  _devils(dt, t) {
    const fx = this.fx;
    for (let i = 0; i < this.devils.length; i++) {
      const dv = this.devils[i];
      dv.cur += (dv.target - dv.cur) * Math.min(1, dt * 2);
      if (dv.zone) {
        if (Number.isFinite(dv.zone.x)) dv.x = dv.zone.x;
        if (Number.isFinite(dv.zone.z)) dv.z = dv.zone.z;
      }
      const k = dv.cur;
      dv.mesh.position.set(dv.x, 0, dv.z);
      dv.mesh.rotation.y = t * 4;
      dv.inner.rotation.y = -t * 6;
      const s = 0.6 + 0.4 * k;
      dv.mesh.scale.set(s * (1 + Math.sin(t * 5) * 0.06), k, s);
      dv.mat.opacity = 0.22 * k;
      dv.acc += dt;
      if (dv.acc > 0.035 && k > 0.1) {
        dv.acc = 0;
        const a = t * 7 + Math.random();
        const hgt = Math.random() * 2.2;
        const r = 0.15 + hgt * 0.25;
        fx.smoke.emit({
          x: dv.x + Math.cos(a) * r,
          y: 0.1 + hgt,
          z: dv.z + Math.sin(a) * r,
          count: 2,
          color: this.theme.style === 'dunes' ? this.theme.grass : '#d9b27a',
          color2: '#a77a45',
          size: 0.32,
          life: 1,
          speed: 1.4,
          dir: { x: -Math.sin(a), y: 0.8, z: Math.cos(a) },
          cone: 0.4,
          drag: 1.2,
          grow: 1.2,
        });
      }
      if (dv.target === 0 && dv.cur < 0.01) {
        fx.scene.remove(dv.mesh);
        dv.geo.dispose();
        dv.mat.dispose();
        this.devils.splice(i, 1);
        i--;
      }
    }
  }

  /** small always-on touches: fall mist, rift intake sparks, core motes */
  _ambientTouches(dt) {
    const fx = this.fx;
    const map = this.map;
    if (!map) return;
    this.ambTimer += dt;
    if (this.ambTimer < 0.12) return;
    this.ambTimer = 0;
    const spouts = map.spouts || [];
    if (spouts.length) {
      const s = spouts[Math.floor(Math.random() * spouts.length)];
      const kind = s.kind;
      const y = s.y - 0.5 - Math.random() * 1.5;
      if (kind === 'water' || kind === 'ice') fx.smoke.emit({ x: s.x + s.dx * 0.5, y, z: s.z + s.dz * 0.5, count: 1, color: '#ffffff', color2: '#cfe8ff', size: 0.5, life: 1.4, speed: 0.4, drag: 1, grow: 1.5 });
      else if (kind === 'sand') fx.smoke.emit({ x: s.x + s.dx * 0.4, y, z: s.z + s.dz * 0.4, count: 1, color: this.theme.grass, color2: this.theme.grass2, size: 0.45, life: 1.2, speed: 0.4, drag: 1, grow: 1.4 });
      else fx.sparks.emit({ x: s.x + s.dx * 0.35, y: s.y - 0.2, z: s.z + s.dz * 0.35, count: 2, color: '#ffffff', color2: kind === 'void' ? this.theme.foliage : this.theme.water, size: 0.12, life: 0.9, speed: 0.6, gravity: 1.5 });
    }
    for (const pt of map.portalSpots || []) {
      const a = Math.random() * Math.PI * 2;
      fx.sparks.emit({
        x: pt.x + Math.cos(a) * 0.9,
        y: 0.5 + Math.random() * 0.7,
        z: pt.z + Math.sin(a) * 0.9,
        count: 1,
        color: '#ffffff',
        color2: this.theme.portal || '#c04dff',
        size: 0.09,
        life: 0.5,
        speed: 1.4,
        dir: { x: -Math.cos(a), y: 0.15, z: -Math.sin(a) },
        cone: 0.2,
        drag: 0.6,
      });
    }
    const cs = map.coreSpot;
    if (cs && Math.random() < 0.6) {
      fx.sparks.emit({ x: cs.x + (Math.random() - 0.5) * 0.8, y: 0.6, z: cs.z + (Math.random() - 0.5) * 0.8, count: 1, color: '#ffffff', color2: this.theme.core || '#5ef2ff', size: 0.08, life: 1.4, speed: 0.5, gravity: -0.6, drag: 0.8 });
    }
  }

  dispose() {
    for (const f of this.ambient) f.dispose();
    for (const ev of this.events.values()) for (const f of ev.fields) f.dispose();
    for (const dv of this.devils) {
      this.fx.scene.remove(dv.mesh);
      dv.geo.dispose();
      dv.mat.dispose();
    }
    this.events.clear();
    this.devils = [];
    envUniforms.uWind.value = 1;
    envUniforms.uGlowBoost.value = 1;
  }
}

FxModules.push({
  name: 'worldWeather',
  init(fx) {
    fx.state.worldWeather = new Weather(fx);
  },
  update(fx, dt) {
    fx.state.worldWeather?.update(dt);
  },
  dispose(fx) {
    fx.state.worldWeather?.dispose();
    fx.state.worldWeather = null;
  },
});

FxHandlers.weather = (fx, d) => {
  fx.state.worldWeather?.handle(d || {});
};

// ====================================================================== rift opening
const riftGeo = new THREE.CircleGeometry(1, 40);
riftGeo.userData.shared = true;
const tearGeo = new THREE.CircleGeometry(1, 32);
tearGeo.userData.shared = true;

function riftMaterial(color) {
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uOpen: { value: 0 }, uColor: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uOpen; uniform vec3 uColor; varying vec2 vUv;
      ${GLSL_SAFE_ATAN}
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float a = safeAtan(p.y, p.x);
        float sw = 0.5 + 0.5 * sin(a * 4.0 + r * 12.0 - uTime * 6.0);
        float edge = smoothstep(1.0, 0.8, r);
        float rim = smoothstep(0.7, 0.92, r) * edge;
        float core = smoothstep(0.45, 0.0, r);
        vec3 col = uColor * (0.4 + sw) * edge + uColor * rim * 1.5 + vec3(1.0) * core * 0.35;
        gl_FragColor = vec4(col, edge * (0.35 + 0.65 * sw) * uOpen);
      }`,
  });
  return m;
}

// shader warm-up: the rift material is created per event (see ../warmup.js)
FxModules.push({
  name: 'worldRift',
  warmup() {
    return [new THREE.Mesh(tearGeo, riftMaterial('#ffffff'))];
  },
});

FxHandlers.portal = (fx, d) => {
  const color = d.color || fx.map?.theme?.portal || '#c04dff';
  const radius = d.radius ?? 0.7;
  const life = Math.max(0.6, d.duration ?? 1.6);
  const g = new THREE.Group();
  g.position.set(d.x, 0.06, d.z);
  const discMat = riftMaterial(color);
  const disc = new THREE.Mesh(riftGeo, discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.scale.setScalar(radius);
  g.add(disc);
  const tearMat = riftMaterial(color);
  const tear = new THREE.Mesh(tearGeo, tearMat);
  tear.position.y = radius * 0.9;
  tear.scale.set(radius * 0.35, radius * 0.9, 1);
  g.add(tear);
  fx.addTransient(g, life, (o, t, dt) => {
    const age = t * life;
    const open = Math.min(1, age / 0.25) * Math.min(1, (life - age) / 0.3);
    discMat.uniforms.uTime.value += dt;
    tearMat.uniforms.uTime.value += dt * 1.4;
    discMat.uniforms.uOpen.value = open;
    tearMat.uniforms.uOpen.value = open * 0.9;
    disc.rotation.z += dt * 2;
    disc.scale.setScalar(radius * (0.3 + 0.7 * open));
    tear.scale.set(radius * 0.35 * open, radius * (0.4 + 0.6 * open), 1);
    tear.quaternion.copy(fx.camera.quaternion);
  });
  ring(fx, d.x, d.z, radius * 1.8, color, 0.5, 0.07);
  fx.sparks.emit({ x: d.x, y: 0.3, z: d.z, count: 26, color: '#ffffff', color2: color, size: 0.15, life: 0.6, speed: 2.2, up: 0.8, spread: radius * 0.5 });
};
