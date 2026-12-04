import * as THREE from 'three';
import { FxHandlers, FxModules, GameEventFx, additiveMat, bolt, ring } from './Fx.js';
import { FLY_HEIGHT } from '../../sim/constants.js';
import { glow, mat } from '../materials.js';
import { groundGlow } from './effects.js';

/**
 * FX module (heroFx): hero & spell visuals. Reads game state only (never mutates the sim).
 *
 *  fx kinds (hero):  heroChain heroStrike tempest stormBolt earthshatter huntMark phoenixDive frostBurst
 *                    implode voidBurst voidCurse mineDrop
 *  fx kinds (spell): meteor (override) meteorImpact frostNova stormChain goldRush timeWarp overcharge
 *                    healLight barricadeRise miasma arcaneSigil sentinelDrop sentinelLand blackHoleOpen
 *                    blackHoleCollapse
 *  game events:      heroLevelUp (override) heroAbility heroAttack spellCast
 *  modules:          heroZones   persistent visuals per zone `visual.kind` (tempest rubble emberWake firestorm
 *                                blizzard voidMine meteorTarget crater barricade miasma sentinel blackHole)
 *                    heroAuras   per-hero ambience (charge sparks, chill snow, embers, aura motes on buffed
 *                                towers, Hunter's Mark reticle, Implosion Curse runes)
 *                    heroTrails  projectile trails for visual.heroTrail ('leaf' | 'void' | 'arcane')
 *                    spellGlobal Time Warp tint + ripples, Overcharge sparks on every tower
 */

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const P = (o) => o; // reusable particle option objects (emit() reads them synchronously)

// ====================================================================== shared resources
const GEO = {};
const geo = (key, make) => {
  let g = GEO[key];
  if (!g) {
    g = GEO[key] = make();
    g.userData.shared = true;
  }
  return g;
};
const unitCyl = () => geo('cyl', () => new THREE.CylinderGeometry(1, 1, 1, 12, 1, true));
const unitSphere = () => geo('sph', () => new THREE.IcosahedronGeometry(1, 2));
const unitIco = () => geo('ico', () => new THREE.IcosahedronGeometry(1, 0));
const unitRing = () => geo('ring', () => new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2));
const thinRing = () => geo('thinRing', () => new THREE.RingGeometry(0.95, 1, 64).rotateX(-Math.PI / 2));
const unitDisc = () => geo('disc', () => new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2));
const spikeGeo = () => geo('spike', () => new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0));
const crystalGeo = () => geo('crystal', () => new THREE.OctahedronGeometry(1, 0).scale(0.45, 1, 0.45));
const rockGeo = () => geo('rock', () => new THREE.DodecahedronGeometry(1, 0));
const coinGeo = () => geo('coin', () => new THREE.CylinderGeometry(0.1, 0.1, 0.03, 12).rotateX(Math.PI / 2));

/** per-effect material (disposed with the transient) */
const addM = (color, opacity = 1) => additiveMat(color, opacity);
/** normal-blended; flat (discs/rings) draws both faces in one pass, closed shapes keep back-then-front */
const solidM = (color, opacity = 1, flat = false) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: flat });
const sharedMat = (m) => {
  m.userData.shared = true;
  return m;
};
const MATS = {};
const cachedMat = (key, make) => MATS[key] || (MATS[key] = sharedMat(make()));

/** expanding sphere flash */
function flash(fx, x, y, z, radius, color, life = 0.3, opacity = 0.9) {
  // front faces only + damped opacity: big additive spheres under bloom white out the screen otherwise
  const m = new THREE.Mesh(unitSphere(), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  const op = opacity * 0.5;
  const rad = radius * 0.8;
  m.position.set(x, y, z);
  fx.addTransient(m, life, (o, t) => {
    o.scale.setScalar(rad * (0.3 + 0.7 * Math.sqrt(t)));
    o.material.opacity = op * (1 - t) * (1 - t);
  });
  return m;
}

/** flat ground ring that expands (wider band than Fx.ring) */
function wave(fx, x, z, radius, color, life = 0.6, { y = 0.06, opacity = 0.85, thin = false, from = 0.1 } = {}) {
  // pooled mesh + material (fxkit kinds): one of the most frequent effects
  const m = fx.spawn(thin ? 'addThinRing' : 'addRing', life, (o, t) => {
    const k = 1 - (1 - t) * (1 - t);
    o.scale.setScalar(from + (radius - from) * k);
    o.material.opacity = opacity * (1 - t);
  });
  m.material.color.set(color);
  m.material.opacity = opacity;
  m.position.set(x, y, z);
  m.scale.setScalar(from);
  return m;
}

/** vertical pillar of light */
function pillar(fx, x, z, radius, height, color, life = 1, opacity = 0.6) {
  const g = new THREE.Group();
  opacity *= 0.6;
  const outer = new THREE.Mesh(unitCyl(), addM(color, opacity));
  outer.scale.set(radius, height, radius);
  outer.position.y = height / 2;
  const inner = new THREE.Mesh(unitCyl(), addM('#ffffff', opacity));
  inner.scale.set(radius * 0.35, height, radius * 0.35);
  inner.position.y = height / 2;
  g.add(outer, inner);
  g.position.set(x, 0, z);
  fx.addTransient(g, life, (o, t) => {
    const k = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
    outer.material.opacity = opacity * k;
    inner.material.opacity = opacity * k * 1.2;
    const w = 0.4 + 0.6 * Math.min(1, t * 6);
    outer.scale.x = outer.scale.z = radius * w * (1 + t * 0.3);
  });
  return g;
}

/** a glowing tube between two points (thick lightning / streaks) */
const _Y = new THREE.Vector3(0, 1, 0);
const _d = new THREE.Vector3();
function tube(fx, a, b, radius, color, life, opacity = 0.8) {
  const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 0.001;
  const m = new THREE.Mesh(unitCyl(), addM(color, opacity));
  m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  _d.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
  m.quaternion.setFromUnitVectors(_Y, _d);
  m.scale.set(radius, len, radius);
  fx.addTransient(m, life, (o, t) => {
    o.material.opacity = opacity * (1 - t);
    o.scale.x = o.scale.z = radius * (1 - t * 0.5);
  });
  return m;
}

const yOfE = (e) => (e.flying ? FLY_HEIGHT : 0.35 * Math.max(0.7, e.size || 1));
const mapCenter = (fx) => ({ x: fx.game.grid.w / 2, z: fx.game.grid.h / 2 });

// ====================================================================== HERO: Kael
FxHandlers.heroChain = (fx, d) => {
  const pts = d.points;
  if (!pts || pts.length < 2) return;
  const c = d.color2 || '#ffe95c';
  bolt(fx, pts, d.color || c, d.big ? 0.28 : 0.18, d.big ? 0.22 : 0.14);
  if (d.big) {
    bolt(fx, pts, c, 0.32, 0.3);
    for (let i = 0; i < pts.length - 1; i++) tube(fx, pts[i], pts[i + 1], 0.05, c, 0.25, 0.6);
  }
  const p0 = pts[0];
  fx.sparks.emit({ x: p0.x, y: p0.y, z: p0.z, count: d.big ? 14 : 5, color: '#ffffff', color2: c, size: 0.13, life: 0.25, speed: 2 });
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    fx.sparks.emit({ x: p.x, y: p.y, z: p.z, count: d.big ? 10 : 5, color: '#ffffff', color2: c, size: d.big ? 0.17 : 0.12, life: 0.3, speed: 2.4 });
    if (d.big) flash(fx, p.x, p.y, p.z, 0.35, c, 0.22);
  }
  if (d.big) fx.shake(0.05);
};

FxHandlers.tempest = (fx, d) => {
  const c = d.color || '#ffe95c';
  wave(fx, d.x, d.z, d.radius * 1.15, c, 0.55);
  wave(fx, d.x, d.z, d.radius * 0.8, '#ffffff', 0.4, { thin: true });
  bolt(fx, [{ x: d.x + 0.3, y: 3.4, z: d.z - 0.2 }, { x: d.x - 0.15, y: 1.7, z: d.z + 0.1 }, { x: d.x, y: 0.05, z: d.z }], '#ffffff', 0.3, 0.45);
  flash(fx, d.x, 0.4, d.z, 0.9, c, 0.3, 0.6);
  fx.sparks.emit({ x: d.x, y: 0.2, z: d.z, count: 40, color: '#ffffff', color2: c, size: 0.18, life: 0.5, speed: d.radius * 2.6, up: 0.3, upBias: 0.1, drag: 3 });
};

FxHandlers.stormBolt = (fx, d) => {
  const c = d.color || '#ffe95c';
  const top = { x: (d.cx ?? d.x) + rand(-0.6, 0.6), y: 2.4, z: (d.cz ?? d.z) + rand(-0.6, 0.6) };
  const mid = { x: (top.x + d.x) / 2 + rand(-0.3, 0.3), y: (top.y + d.y) / 2, z: (top.z + d.z) / 2 + rand(-0.3, 0.3) };
  const end = { x: d.x, y: d.y ?? 0.05, z: d.z };
  bolt(fx, [top, mid, end], '#ffffff', 0.22, 0.35);
  bolt(fx, [top, mid, end], c, 0.3, 0.5);
  tube(fx, top, end, 0.04, c, 0.18, 0.5);
  fx.sparks.emit({ x: d.x, y: end.y, z: d.z, count: 14, color: '#ffffff', color2: c, size: 0.15, life: 0.35, speed: 3 });
  ring(fx, d.x, d.z, 0.6, c, 0.3);
  const st = fx.state.heroFx;
  if (st) st.stormFlash = 1;
};

// ====================================================================== HERO: Brann
FxHandlers.heroStrike = (fx, d) => {
  const c = d.color || '#ffffff';
  if (d.style === 'smash') {
    const r = Math.max(0.5, d.radius || 0.7);
    wave(fx, d.x, d.z, r * 1.2, c, 0.35, { opacity: 0.7 });
    fx.smoke.emit({ x: d.x, y: 0.08, z: d.z, count: 8, color: '#d7ccc8', color2: '#8d6e63', size: 0.3, life: 0.7, speed: r * 2.2, up: 0.1, upBias: 0.05, drag: 3, grow: 1.2 });
    fx.smoke.emit({ x: d.x, y: 0.05, z: d.z, count: 6, color: '#8d8f94', color2: '#5f6168', size: 0.09, life: 0.6, speed: 2.4, up: 1.4, upBias: 0.5, gravity: 7, drag: 1 });
    fx.sparks.emit({ x: d.x, y: 0.15, z: d.z, count: 8, color: '#fff3c4', color2: c, size: 0.12, life: 0.3, speed: 2.5 });
    fx.shake(0.06);
    return;
  }
  fx.sparks.emit({ x: d.x, y: (d.y ?? 0) + 0.4, z: d.z, count: 8, color: '#ffffff', color2: c, size: 0.15, life: 0.3, speed: 2.5 });
};

FxHandlers.earthshatter = (fx, d) => {
  const r = d.radius ?? 2;
  const c = d.color || '#ffb74d';
  wave(fx, d.x, d.z, r * 1.2, c, 0.6);
  wave(fx, d.x, d.z, r * 0.9, '#ffffff', 0.4, { thin: true });
  flash(fx, d.x, 0.2, d.z, 0.9, c, 0.25, 0.6);
  // rock spikes erupting in two rings
  const sm = cachedMat('stoneSpike', () => mat('#8d8f94'));
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(-0.15, 0.15);
    const rr = (i % 2 ? 0.55 : 0.85) * r * rand(0.85, 1.05);
    const s = rand(0.12, 0.2);
    const h = rand(0.35, 0.6);
    const m = new THREE.Mesh(spikeGeo(), sm);
    m.position.set(d.x + Math.cos(a) * rr, 0, d.z + Math.sin(a) * rr);
    m.rotation.set(Math.sin(a) * 0.35, rand(0, TAU), -Math.cos(a) * 0.35);
    m.castShadow = true;
    const delay = (rr / r) * 0.12;
    fx.addTransient(
      m,
      1.3,
      (o, t) => {
        const tt = t * 1.3 - delay;
        const up = tt < 0 ? 0 : tt < 0.12 ? tt / 0.12 : tt < 0.9 ? 1 : Math.max(0, 1 - (tt - 0.9) / 0.35);
        o.scale.set(s * Math.max(0.01, up), h * Math.max(0.01, up), s * Math.max(0.01, up));
      },
      { dispose: false },
    );
  }
  fx.smoke.emit({ x: d.x, y: 0.1, z: d.z, count: 22, color: '#d7ccc8', color2: '#6d4c41', size: 0.55, life: 1.1, speed: r * 2.4, up: 0.1, upBias: 0.05, drag: 3, grow: 1.3, spread: 0.3 });
  fx.smoke.emit({ x: d.x, y: 0.1, z: d.z, count: 18, color: '#8d8f94', color2: '#4e342e', size: 0.12, life: 0.9, speed: 3.5, up: 1.5, upBias: 0.6, gravity: 8, drag: 0.8 });
};

// ====================================================================== HERO: Lyra
FxHandlers.huntMark = (fx, d) => {
  const c = d.color || '#69f0ae';
  if (d.killed) {
    flash(fx, d.x, d.y + 0.2, d.z, 0.5, c, 0.3);
    fx.sparks.emit({ x: d.x, y: d.y + 0.3, z: d.z, count: 22, color: '#fff59d', color2: c, size: 0.15, life: 0.7, speed: 2.4, up: 1, upBias: 0.4, gravity: 3 });
    if (d.gold) fx.text.spawn(d.x, d.y + 0.9, d.z, `+${d.gold} 🎯`, { color: '#ffd54f', size: 16, cls: 'gold' });
    return;
  }
  fx.sparks.emit({ x: d.x, y: d.y + 0.6, z: d.z, count: 12, color: '#ffffff', color2: c, size: 0.12, life: 0.45, speed: 1.6 });
  fx.text.spawn(d.x, d.y + 1, d.z, 'Marked!', { color: c, size: 14 });
};

// ====================================================================== HERO: Seraphine
FxHandlers.phoenixDive = (fx, d) => {
  const a = d.from;
  const b = d.to;
  const c = d.color || '#ff7a2e';
  const dur = d.duration ?? 0.32;
  tube(fx, a, { x: b.x, y: 0.3, z: b.z }, 0.12, c, dur + 0.25, 0.55);
  tube(fx, a, { x: b.x, y: 0.3, z: b.z }, 0.04, '#fff3c4', dur + 0.15, 0.9);
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.min(30, 6 + Math.round(len * 5));
  for (let i = 0; i < n; i++) {
    const t = i / n;
    fx.sparks.emit({ x: a.x + (b.x - a.x) * t, y: a.y + (0.3 - a.y) * t, z: a.z + (b.z - a.z) * t, count: 2, color: '#fff3c4', color2: c, size: 0.28, life: 0.6, speed: 0.6, gravity: -1, drag: 1.5, grow: 0.6 });
  }
  // the impact itself arrives with the sim's explosion; add a delayed fire ring + wing flare
  const holder = new THREE.Group();
  fx.addTransient(holder, dur + 0.6, (o, t) => {
    const tt = t * (dur + 0.6);
    if (tt >= dur && !o.userData.done) {
      o.userData.done = true;
      wave(fx, b.x, b.z, (d.radius ?? 1.6) * 1.2, c, 0.6);
      wave(fx, b.x, b.z, (d.radius ?? 1.6) * 0.7, '#fff3c4', 0.4, { thin: true });
      flash(fx, b.x, 0.4, b.z, 1.3, c, 0.35, 0.8);
      fx.sparks.emit({ x: b.x, y: 0.3, z: b.z, count: 50, color: '#fff3c4', color2: c, size: 0.25, life: 0.8, speed: 4, up: 0.9, upBias: 0.4, gravity: 1.5, drag: 2 });
      for (const s of [-1, 1]) {
        // a flaring pair of fire "wings" at the impact
        for (let k = 0; k < 6; k++) {
          const ang = 0.3 + k * 0.18;
          fx.sparks.emit({ x: b.x, y: 0.5, z: b.z, count: 3, color: '#ffd54f', color2: '#ff3d00', size: 0.3, life: 0.6, speed: 3.5, dir: { x: Math.cos(ang) * 0.3, y: Math.sin(ang), z: s * Math.cos(ang) }, cone: 0.15, drag: 2.5, gravity: -0.5 });
        }
      }
    }
  });
};

// ====================================================================== HERO: Ysolde
FxHandlers.frostBurst = (fx, d) => {
  const c = d.color || '#8fe3ff';
  const r = d.radius ?? 2;
  const y = d.y ?? 0.2;
  if (d.small) {
    fx.sparks.emit({ x: d.x, y, z: d.z, count: 14, color: '#ffffff', color2: c, size: 0.13, life: 0.45, speed: 2 });
    flash(fx, d.x, y, d.z, 0.35, c, 0.25, 0.7);
    shards(fx, d.x, y, d.z, 5, 0.6, 0.08);
    return;
  }
  wave(fx, d.x, d.z, r * 1.1, c, 0.6);
  wave(fx, d.x, d.z, r * 0.7, '#ffffff', 0.45, { thin: true });
  flash(fx, d.x, 0.3, d.z, 1, '#e1f5fe', 0.3, 0.6);
  fx.sparks.emit({ x: d.x, y: 0.3, z: d.z, count: 50, color: '#ffffff', color2: c, size: 0.17, life: 0.8, speed: r * 2.6, up: 0.3, upBias: 0.1, drag: 3 });
  shards(fx, d.x, 0.2, d.z, 12, r * 1.2, 0.12);
};

/** ice shards flying outward and falling */
function shards(fx, x, y, z, n, speed, size) {
  const m = cachedMat('iceShard', () => mat('#e1f5fe', { emissive: '#8fe3ff', emissiveIntensity: 0.9, roughness: 0.2 }));
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU);
    const vx = Math.cos(a) * speed * rand(0.6, 1.2);
    const vz = Math.sin(a) * speed * rand(0.6, 1.2);
    const vy = rand(1.2, 2.6);
    const s = size * rand(0.6, 1.3);
    const o = new THREE.Mesh(crystalGeo(), m);
    o.scale.setScalar(s);
    fx.addTransient(
      o,
      0.7,
      (ob, t, dt) => {
        const tt = t * 0.7;
        ob.position.set(x + vx * tt, Math.max(0.03, y + vy * tt - 5 * tt * tt), z + vz * tt);
        ob.rotation.x += dt * 9;
        ob.rotation.z += dt * 7;
        ob.scale.setScalar(s * (t > 0.7 ? (1 - t) / 0.3 : 1));
      },
      { dispose: false },
    );
  }
}

// ====================================================================== HERO: Vex
function implosion(fx, x, y, z, r, c) {
  const core = new THREE.Mesh(unitSphere(), addM(c, 0.8));
  core.position.set(x, y, z);
  fx.addTransient(core, 0.45, (o, t) => {
    // collapse, then burst
    const s = t < 0.5 ? r * 0.8 * (1 - t * 1.8) : r * 0.9 * ((t - 0.5) / 0.5);
    o.scale.setScalar(Math.max(0.02, s));
    o.material.opacity = t < 0.5 ? 0.35 + t : 0.85 * (1 - (t - 0.5) / 0.5);
  });
  const dark = new THREE.Mesh(unitSphere(), solidM('#12001f', 0.85));
  dark.position.set(x, y, z);
  fx.addTransient(dark, 0.3, (o, t) => {
    o.scale.setScalar(Math.max(0.02, r * 0.35 * (1 - t)));
    o.material.opacity = 0.85 * (1 - t);
  });
  // motes sucked in
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    const rr = r * rand(0.8, 1.1);
    fx.sparks.emit({ x: x + Math.cos(a) * rr, y: y + rand(-0.2, 0.3), z: z + Math.sin(a) * rr, count: 1, color: '#ffffff', color2: c, size: 0.14, life: 0.3, speed: rr * 3.2, dir: { x: -Math.cos(a), y: 0, z: -Math.sin(a) }, cone: 0.1, drag: 0.5 });
  }
  const st = fx.state.heroFx;
  if (st) st.pending.push({ at: fx.time + 0.16, fn: () => {
      wave(fx, x, z, r * 1.25, c, 0.45);
      fx.sparks.emit({ x, y, z, count: 26, color: '#ffffff', color2: c, size: 0.16, life: 0.5, speed: r * 3.5, drag: 2.5 });
    } });
}

FxHandlers.implode = (fx, d) => implosion(fx, d.x, d.y ?? 0.4, d.z, d.radius ?? 1.3, d.color || '#c77dff');
FxHandlers.voidBurst = (fx, d) => {
  implosion(fx, d.x, 0.3, d.z, d.radius ?? 1.1, d.color || '#c77dff');
  fx.smoke.emit({ x: d.x, y: 0.2, z: d.z, count: 8, color: '#4a148c', color2: '#12001f', size: 0.4, life: 0.9, speed: 1.4, up: 0.4, drag: 2, grow: 1.4 });
  fx.shake(0.12);
};
FxHandlers.voidCurse = (fx, d) => {
  fx.sparks.emit({ x: d.x, y: (d.y ?? 0.4) + 0.3, z: d.z, count: 10, color: '#ffffff', color2: d.color || '#c77dff', size: 0.13, life: 0.4, speed: 1.4 });
};

FxHandlers.mineDrop = (fx, d) => {
  const a = d.from;
  const b = d.to;
  const life = (d.delay ?? 0.2) + 0.3;
  const m = new THREE.Mesh(geo('mineBody', () => new THREE.IcosahedronGeometry(0.07, 0)), glow(d.color || '#c77dff', 1.6));
  fx.addTransient(
    m,
    life,
    (o, t) => {
      o.position.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + Math.sin(t * Math.PI) * 0.9, a.z + (b.z - a.z) * t);
      o.rotation.x += 0.3;
      if (t > 0.98) fx.sparks.emit({ x: b.x, y: 0.15, z: b.z, count: 6, color: '#ffffff', color2: d.color || '#c77dff', size: 0.1, life: 0.3, speed: 1.2 });
    },
    { dispose: false },
  );
};

// ====================================================================== SPELLS
FxHandlers.meteor = (fx, d) => {
  const delay = d.delay ?? 0.9;
  const c = d.color || '#ff7a2e';
  // landing telegraph (contract: meteor is self-contained). The Meteor spell draws its own target through
  // the 'meteorTarget' zone visual and opts out with marker:false; Starfall and others rely on this one.
  if (d.marker !== false) {
    const r = d.radius ?? 1.5;
    groundGlow(fx, d.x, d.z, r, c, delay, { opacity: 0.35, grow: true });
    groundGlow(fx, d.x, d.z, r, c, delay, { opacity: 0.9, mode: 1, thick: 0.08, pulse: 22 });
  }
  const g = new THREE.Group();
  const rock = new THREE.Mesh(rockGeo(), cachedMat('meteorRock', () => mat('#4e342e', { emissive: '#bf360c', emissiveIntensity: 1.2 })));
  rock.scale.setScalar(0.38);
  const shell = new THREE.Mesh(unitIco(), addM(c, 0.55));
  shell.scale.setScalar(0.55);
  const core = new THREE.Mesh(unitSphere(), addM('#fff3c4', 0.7));
  core.scale.setScalar(0.3);
  g.add(rock, shell, core);
  const sx = d.x - 5;
  const sy = 11;
  const sz = d.z - 3;
  fx.addTransient(g, delay, (o, t, dt) => {
    const e = t * t;
    o.position.set(sx + (d.x - sx) * e, sy + (0.3 - sy) * e, sz + (d.z - sz) * e);
    rock.rotation.x += dt * 6;
    rock.rotation.y += dt * 4;
    shell.rotation.z -= dt * 5;
    shell.scale.setScalar(0.55 + Math.sin(t * 60) * 0.05);
    const p = o.position;
    fx.sparks.emit({ x: p.x, y: p.y, z: p.z, count: 4, color: '#fff3c4', color2: '#ff3d00', size: 0.5, life: 0.5, speed: 0.6, drag: 1, grow: 0.5 });
    fx.smoke.emit({ x: p.x, y: p.y, z: p.z, count: 1, color: '#5d4037', color2: '#212121', size: 0.6, life: 1.2, speed: 0.2, grow: 1.5 });
  });
};

FxHandlers.meteorImpact = (fx, d) => {
  const r = d.radius ?? 1.6;
  const c = d.color || '#ff7a2e';
  flash(fx, d.x, 0.4, d.z, r * 0.9, '#fff3c4', 0.3, 0.9);
  flash(fx, d.x, 0.3, d.z, r * 1.3, c, 0.5, 0.5);
  wave(fx, d.x, d.z, r * 1.6, c, 0.7);
  wave(fx, d.x, d.z, r * 1.1, '#ffffff', 0.4, { thin: true });
  pillar(fx, d.x, d.z, r * 0.45, 3.5, c, 0.6, 0.55);
  fx.sparks.emit({ x: d.x, y: 0.3, z: d.z, count: 90, color: '#fff3c4', color2: c, size: 0.3, life: 0.9, speed: r * 3.6, up: 0.9, upBias: 0.3, gravity: 3, drag: 2 });
  fx.smoke.emit({ x: d.x, y: 0.3, z: d.z, count: 26, color: '#6d4c41', color2: '#212121', size: 0.8, life: 1.8, speed: r * 1.5, up: 0.6, upBias: 0.3, gravity: -0.4, drag: 1.4, grow: 1.6 });
  // debris rocks
  const rm = cachedMat('debris', () => mat('#3e2723', { emissive: '#ff5722', emissiveIntensity: 0.6 }));
  for (let i = 0; i < 10; i++) {
    const a = rand(0, TAU);
    const sp = rand(1.5, 3.5);
    const vy = rand(2.5, 4.5);
    const s = rand(0.05, 0.12);
    const o = new THREE.Mesh(rockGeo(), rm);
    o.scale.setScalar(s);
    fx.addTransient(
      o,
      0.9,
      (ob, t, dt) => {
        const tt = t * 0.9;
        ob.position.set(d.x + Math.cos(a) * sp * tt, Math.max(0.04, 0.3 + vy * tt - 6 * tt * tt), d.z + Math.sin(a) * sp * tt);
        ob.rotation.x += dt * 8;
      },
      { dispose: false },
    );
  }
};

FxHandlers.frostNova = (fx, d) => {
  const r = d.radius ?? 2.4;
  const c = d.color || '#8fe3ff';
  const dur = d.duration ?? 2.6;
  wave(fx, d.x, d.z, r * 1.1, c, 0.7);
  wave(fx, d.x, d.z, r * 0.8, '#ffffff', 0.5, { thin: true });
  flash(fx, d.x, 0.3, d.z, r * 0.8, '#e1f5fe', 0.35, 0.6);
  fx.sparks.emit({ x: d.x, y: 0.3, z: d.z, count: 80, color: '#ffffff', color2: c, size: 0.2, life: 1, speed: r * 2.8, up: 0.35, upBias: 0.1, drag: 3 });
  // frost decal
  const decal = new THREE.Mesh(unitDisc(), solidM('#d6f2ff', 0.3, true));
  decal.position.set(d.x, 0.035, d.z);
  fx.addTransient(decal, dur + 0.8, (o, t) => {
    const tt = t * (dur + 0.8);
    o.scale.setScalar(r * Math.min(1, tt * 5));
    o.material.opacity = 0.3 * (tt > dur ? 1 - (tt - dur) / 0.8 : 1);
  });
  // ice spikes erupting and shattering when the freeze ends
  const im = cachedMat('novaIce', () => mat('#e1f5fe', { emissive: '#4fc3f7', emissiveIntensity: 0.7, roughness: 0.15, transparent: true, opacity: 0.9 }));
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rand(-0.2, 0.2);
    const rr = r * rand(0.25, 0.95);
    const h = rand(0.25, 0.55);
    const s = rand(0.08, 0.14);
    const o = new THREE.Mesh(crystalGeo(), im);
    o.position.set(d.x + Math.cos(a) * rr, 0, d.z + Math.sin(a) * rr);
    o.rotation.set(rand(-0.3, 0.3), rand(0, TAU), rand(-0.3, 0.3));
    const delay = (rr / r) * 0.18;
    fx.addTransient(
      o,
      dur,
      (ob, t) => {
        const tt = t * dur - delay;
        const up = tt < 0 ? 0 : Math.min(1, tt / 0.12);
        const k = Math.max(0.01, up);
        ob.scale.set(s * k, h * k, s * k);
        ob.position.y = h * 0.5 * k - 0.05;
        if (t > 0.98 && !ob.userData.burst) {
          ob.userData.burst = true;
          fx.sparks.emit({ x: ob.position.x, y: 0.2, z: ob.position.z, count: 5, color: '#ffffff', color2: c, size: 0.12, life: 0.4, speed: 1.8 });
        }
      },
      { dispose: false },
    );
  }
};

FxHandlers.stormChain = (fx, d) => {
  const pts = d.points;
  if (!pts || pts.length < 2) return;
  const c = d.color || '#ffe95c';
  // the sky bolt
  tube(fx, pts[0], pts[1], 0.12, c, 0.35, 0.7);
  tube(fx, pts[0], pts[1], 0.04, '#ffffff', 0.25, 1);
  bolt(fx, [pts[0], pts[1]], '#ffffff', 0.35, 0.6);
  flash(fx, pts[1].x, pts[1].y, pts[1].z, 0.9, c, 0.3);
  wave(fx, pts[1].x, pts[1].z, 1.2, c, 0.45);
  // the chain
  const chain = pts.slice(1);
  bolt(fx, chain, '#ffffff', 0.3, 0.25);
  bolt(fx, chain, c, 0.4, 0.4);
  for (let i = 0; i < chain.length - 1; i++) tube(fx, chain[i], chain[i + 1], 0.07, c, 0.35, 0.7);
  for (const p of chain) {
    fx.sparks.emit({ x: p.x, y: p.y, z: p.z, count: 10, color: '#ffffff', color2: c, size: 0.16, life: 0.4, speed: 2.6 });
    flash(fx, p.x, p.y, p.z, 0.4, c, 0.2);
  }
};

FxHandlers.goldRush = (fx, d) => {
  const n = 26;
  const cm = cachedMat('coin', () => mat('#ffd54f', { emissive: '#ffb300', emissiveIntensity: 0.9, metalness: 0.7, roughness: 0.3 }));
  for (let i = 0; i < n; i++) {
    const a = rand(0, TAU);
    const rr = Math.sqrt(Math.random()) * 2.4;
    const x = d.x + Math.cos(a) * rr;
    const z = d.z + Math.sin(a) * rr;
    const delay = rand(0, 0.8);
    const spin = rand(6, 12);
    const o = new THREE.Mesh(coinGeo(), cm);
    o.visible = false;
    fx.addTransient(
      o,
      2,
      (ob, t, dt) => {
        const tt = t * 2 - delay;
        if (tt < 0) return;
        ob.visible = true;
        const fall = Math.min(1, tt / 0.6);
        let y = 5 * (1 - fall * fall) + 0.08;
        if (fall >= 1) {
          const b = tt - 0.6;
          y = 0.08 + Math.max(0, Math.sin(b * 9) * 0.25 * Math.exp(-b * 5));
          if (!ob.userData.landed) {
            ob.userData.landed = true;
            fx.sparks.emit({ x, y: 0.15, z, count: 4, color: '#fff59d', color2: '#ffa000', size: 0.12, life: 0.4, speed: 1.4 });
          }
        }
        ob.position.set(x, y, z);
        ob.rotation.y += dt * spin;
        ob.scale.setScalar(t > 0.85 ? Math.max(0.01, (1 - t) / 0.15) : 1);
      },
      { dispose: false },
    );
  }
  pillar(fx, d.x, d.z, 0.8, 4, '#ffd54f', 1.2, 0.35);
  wave(fx, d.x, d.z, 2.6, '#ffd54f', 0.8);
  fx.sparks.emit({ x: d.x, y: 1.5, z: d.z, count: 60, color: '#fff59d', color2: '#ffa000', size: 0.17, life: 1.3, speed: 2.5, up: 1, upBias: 0.6, gravity: 3, spread: 1 });
  fx.text.spawn(d.x, 1.6, d.z, `+${d.amount || 0} 💰`, { color: '#ffd54f', size: 24, cls: 'gold', life: 1.6, rise: 1 });
  const st = fx.state.heroFx;
  if (st) st.goldRushUntil = fx.game.time + (d.duration ?? 12);
};

FxHandlers.timeWarp = (fx, d) => {
  const st = fx.state.heroFx;
  if (!st) return;
  const c = d.color || '#7c9cff';
  const m = mapCenter(fx);
  const big = Math.max(fx.game.grid.w, fx.game.grid.h) * 0.75;
  for (let i = 0; i < 3; i++) {
    st.pending.push({ at: fx.time + i * 0.25, fn: () => wave(fx, m.x, m.z, big, i ? '#ffffff' : c, 1.4, { thin: true, opacity: 0.7 }) });
  }
  st.timeWarpUntil = fx.game.time + (d.duration ?? 6);
  st.timeWarpDur = d.duration ?? 6;
  // clock face on the ground at the map centre
  if (!st.clock) {
    const g = new THREE.Group();
    const face = new THREE.Mesh(thinRing(), addM(c, 0.5));
    face.scale.setScalar(2.4);
    const inner = new THREE.Mesh(thinRing(), addM('#ffffff', 0.35));
    inner.scale.setScalar(1.7);
    g.add(face, inner);
    const tickGeo = geo('tick', () => new THREE.BoxGeometry(0.06, 0.01, 0.3));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const t = new THREE.Mesh(tickGeo, face.material);
      t.position.set(Math.cos(a) * 2.1, 0, Math.sin(a) * 2.1);
      t.rotation.y = -a + Math.PI / 2;
      g.add(t);
    }
    const handGeo = geo('hand', () => new THREE.BoxGeometry(1.6, 0.01, 0.07).translate(0.8, 0, 0));
    const hand = new THREE.Mesh(handGeo, inner.material);
    const hand2 = new THREE.Mesh(handGeo, face.material);
    hand2.scale.set(0.65, 1, 1.4);
    g.add(hand, hand2);
    g.userData = { face, inner, hand, hand2 };
    g.position.set(m.x, 0.07, m.z);
    fx.scene.add(g);
    st.clock = g;
  }
  fx.text.spawn(m.x, 1.5, m.z, 'TIME WARP', { color: '#c5d3ff', size: 22, life: 1.6 });
};

FxHandlers.overcharge = (fx, d) => {
  const st = fx.state.heroFx;
  const c = d.color || '#80deea';
  for (const t of fx.game.towers) {
    wave(fx, t.x, t.z, 0.8, c, 0.5, { thin: true });
    bolt(fx, [{ x: t.x + rand(-0.4, 0.4), y: 4, z: t.z + rand(-0.4, 0.4) }, { x: t.x, y: 1, z: t.z }], '#ffffff', 0.25, 0.3);
    fx.sparks.emit({ x: t.x, y: 0.9, z: t.z, count: 10, color: '#ffffff', color2: c, size: 0.15, life: 0.6, speed: 1.6, up: 1, upBias: 0.4 });
  }
  if (st) st.overUntil = fx.game.time + (d.duration ?? 8);
  fx.text.spawn(d.x, 1.6, d.z, 'OVERCHARGE!', { color: c, size: 20, life: 1.4 });
};

FxHandlers.healLight = (fx, d) => {
  const c = d.color || '#fff59d';
  const r = d.radius ?? 3;
  pillar(fx, d.x, d.z, 0.55, 7, c, 1.6, 0.5);
  pillar(fx, d.x, d.z, 0.2, 7, '#ffffff', 1.2, 0.6);
  wave(fx, d.x, d.z, r, c, 0.8);
  wave(fx, d.x, d.z, r * 0.7, '#ffffff', 0.6, { thin: true });
  fx.sparks.emit({ x: d.x, y: 0.3, z: d.z, count: 50, color: '#ffffff', color2: c, size: 0.18, life: 1.6, speed: 1.4, dir: { x: 0, y: 1, z: 0 }, cone: 0.9, gravity: -0.8, drag: 0.6, spread: 0.8 });
  fx.sparks.emit({ x: d.x, y: 0.3, z: d.z, count: 40, color: '#ffffff', color2: c, size: 0.15, life: 0.7, speed: r * 2.6, up: 0.2, upBias: 0.05, drag: 3 });
  fx.map?.pulseCore?.();
  if (d.lives > 0) fx.text.spawn(d.x, 2, d.z, `+${d.lives} ❤`, { color: '#ff8a80', size: 24, life: 1.6, rise: 1 });
};

FxHandlers.barricadeRise = (fx, d) => {
  const c = d.color || '#4dd0e1';
  wave(fx, d.x, d.z, (d.radius ?? 1.1) * 1.3, c, 0.5);
  fx.sparks.emit({ x: d.x, y: 0.2, z: d.z, count: 30, color: '#ffffff', color2: c, size: 0.16, life: 0.6, speed: 2.5, up: 1, upBias: 0.4 });
  fx.smoke.emit({ x: d.x, y: 0.1, z: d.z, count: 10, color: '#d7ccc8', color2: '#8d6e63', size: 0.4, life: 0.8, speed: 1.8, up: 0.1, drag: 3, grow: 1.2 });
};

FxHandlers.miasma = (fx, d) => {
  const c = d.color || '#8cff5a';
  wave(fx, d.x, d.z, (d.radius ?? 1.8) * 1.1, c, 0.6);
  fx.smoke.emit({ x: d.x, y: 0.3, z: d.z, count: 20, color: '#9ccc65', color2: '#33691e', size: 0.7, life: 1.4, speed: 2.2, up: 0.2, drag: 2, grow: 1.4 });
};

FxHandlers.arcaneSigil = (fx, d) => {
  const c = d.color || '#e040fb';
  const r = d.radius ?? 1.2;
  const life = (d.duration ?? 1.3) + 0.4;
  const g = new THREE.Group();
  const m1 = addM(c, 0.8);
  const m2 = addM('#ffd6ff', 0.6);
  const outer = new THREE.Mesh(thinRing(), m1);
  outer.scale.setScalar(r);
  const inner = new THREE.Mesh(thinRing(), m2);
  inner.scale.setScalar(r * 0.72);
  g.add(outer, inner);
  const star = new THREE.Group();
  const barGeo = geo('sigilBar', () => new THREE.BoxGeometry(1, 0.01, 0.035));
  for (let i = 0; i < 5; i++) {
    const a1 = (i / 5) * TAU;
    const a2 = ((i + 2) / 5) * TAU;
    const x1 = Math.cos(a1) * r * 0.72;
    const z1 = Math.sin(a1) * r * 0.72;
    const x2 = Math.cos(a2) * r * 0.72;
    const z2 = Math.sin(a2) * r * 0.72;
    const b = new THREE.Mesh(barGeo, m1);
    b.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
    b.scale.x = Math.hypot(x2 - x1, z2 - z1);
    b.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    star.add(b);
  }
  g.add(star);
  g.position.set(d.x, d.y ?? 3.6, d.z);
  fx.addTransient(g, life, (o, t, dt) => {
    const k = t < 0.15 ? t / 0.15 : t > 0.8 ? (1 - t) / 0.2 : 1;
    o.scale.setScalar(0.3 + 0.7 * Math.min(1, t * 6));
    m1.opacity = 0.8 * k;
    m2.opacity = 0.6 * k;
    star.rotation.y += dt * 2.5;
    inner.rotation.y -= dt * 1.5;
    if (Math.random() < 0.5) fx.sparks.emit({ x: d.x + rand(-r, r), y: o.position.y, z: d.z + rand(-r, r), count: 1, color: '#ffffff', color2: c, size: 0.13, life: 0.5, speed: 0.4 });
  });
  // a beam of light down to the ground area
  wave(fx, d.x, d.z, 3, c, 0.7, { thin: true });
};

FxHandlers.sentinelDrop = (fx, d) => {
  const c = d.color || '#80d8ff';
  const delay = d.delay ?? 0.6;
  tube(fx, { x: d.x, y: 9, z: d.z }, { x: d.x, y: 0.2, z: d.z }, 0.08, c, delay + 0.2, 0.35);
  const mk = new THREE.Mesh(thinRing(), addM(c, 0.8));
  mk.position.set(d.x, 0.06, d.z);
  fx.addTransient(mk, delay, (o, t) => {
    o.scale.setScalar(1.2 - t * 0.8);
    o.material.opacity = 0.4 + 0.5 * Math.abs(Math.sin(t * 12));
  });
};

FxHandlers.sentinelLand = (fx, d) => {
  const c = d.color || '#80d8ff';
  wave(fx, d.x, d.z, (d.radius ?? 1) * 1.4, c, 0.5);
  flash(fx, d.x, 0.3, d.z, 0.7, c, 0.25, 0.7);
  fx.smoke.emit({ x: d.x, y: 0.1, z: d.z, count: 16, color: '#d7ccc8', color2: '#78909c', size: 0.45, life: 0.9, speed: 2.4, up: 0.1, upBias: 0.05, drag: 3, grow: 1.3 });
  fx.sparks.emit({ x: d.x, y: 0.2, z: d.z, count: 24, color: '#ffffff', color2: c, size: 0.14, life: 0.5, speed: 3, up: 0.8, upBias: 0.3, gravity: 3 });
};

FxHandlers.blackHoleOpen = (fx, d) => {
  const c = d.color || '#b388ff';
  flash(fx, d.x, 0.6, d.z, 1, '#ffffff', 0.25, 0.8);
  wave(fx, d.x, d.z, d.radius ?? 2.2, c, 0.5, { thin: true });
};

FxHandlers.blackHoleCollapse = (fx, d) => {
  const c = d.color || '#b388ff';
  const r = d.radius ?? 2.2;
  implosion(fx, d.x, 0.6, d.z, r, c);
  flash(fx, d.x, 0.6, d.z, r * 0.8, '#ffffff', 0.35, 0.8);
  wave(fx, d.x, d.z, r * 1.6, c, 0.8);
  pillar(fx, d.x, d.z, 0.35, 6, c, 0.6, 0.6);
  fx.sparks.emit({ x: d.x, y: 0.6, z: d.z, count: 70, color: '#ffffff', color2: c, size: 0.2, life: 0.8, speed: r * 3.4, up: 0.4, upBias: 0.1, drag: 2.5 });
};

// ====================================================================== game events
GameEventFx.heroLevelUp = (fx, { hero: h, level }) => {
  const c = h.def.color || '#ffd54f';
  pillar(fx, h.x, h.z, 0.45, 3.2, '#ffd54f', 1.3, 0.55);
  wave(fx, h.x, h.z, 1.4, '#fff59d', 0.7);
  wave(fx, h.x, h.z, 0.9, c, 0.5, { thin: true });
  fx.sparks.emit({ x: h.x, y: 0.4, z: h.z, count: 50, color: '#fff59d', color2: c, size: 0.18, life: 1.2, speed: 1.6, gravity: -2, spread: 0.3 });
  fx.text.spawn(h.x, 1.6, h.z, `Level ${level ?? h.level}!`, { color: '#fff59d', size: 20, life: 1.4 });
  const perk = (h.def.perks || []).find((p) => p.level === (level ?? h.level));
  if (perk) fx.text.spawn(h.x, 1.25, h.z, perk.desc, { color: c, size: 13, life: 2, rise: 0.5 });
};

GameEventFx.heroAbility = (fx, { hero: h }) => {
  const c = h.def.color || '#ffffff';
  wave(fx, h.x, h.z, 0.9, c, 0.45, { thin: true });
  fx.sparks.emit({ x: h.x, y: 0.5, z: h.z, count: 22, color: '#ffffff', color2: c, size: 0.15, life: 0.6, speed: 1.6, up: 1, upBias: 0.5, spread: 0.2 });
  if (h.def.ability?.name) fx.text.spawn(h.x, 1.4, h.z, h.def.ability.name, { color: c, size: 15, life: 1.1 });
};

const atkFlash = P({ x: 0, y: 0, z: 0, count: 5, color: '#ffffff', color2: '#ffffff', size: 0.12, life: 0.2, speed: 1.2 });
GameEventFx.heroAttack = (fx, { hero: h }) => {
  const id = h.def.id;
  if (id === 'brann' || id === 'kael') return; // strike / chain fx already cover these
  const ca = Math.cos(h.aim);
  const sa = Math.sin(h.aim);
  atkFlash.x = h.x + ca * 0.3;
  atkFlash.z = h.z + sa * 0.3;
  atkFlash.y = h.y + (h.def.muzzleHeight ?? 0.8);
  atkFlash.color2 = h.def.color || '#ffffff';
  atkFlash.count = id === 'seraphine' ? 8 : 4;
  fx.sparks.emit(atkFlash);
};

// instant spells whose own fx handler already prints a big title at the same spot (timeWarp, overcharge)
const OWN_TITLE_SPELLS = new Set(['timeWarp', 'overcharge']);

GameEventFx.spellCast = (fx, { def, x, z }) => {
  if (!def || OWN_TITLE_SPELLS.has(def.id)) return;
  const c = def.color || '#ffffff';
  let px = x;
  let pz = z;
  if (def.targeting !== 'point' || px == null) {
    const e = fx.game.paths[0].end;
    px = e.x;
    pz = e.z;
  }
  fx.text.spawn(px, 2.2, pz, `${def.icon || ''} ${def.name}`, { color: c, size: 16, life: 1.3, rise: 0.6 });
};

// ====================================================================== module: zone visuals
const flameOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#fff3c4', color2: '#ff3d00', size: 0.22, life: 0.55, speed: 0.8, dir: { x: 0, y: 1, z: 0 }, cone: 0.5, gravity: -0.8, drag: 1.5, grow: 0.6 });
const snowOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#b3e5fc', size: 0.1, life: 1, speed: 1.6, dir: { x: 1, y: -0.2, z: 0 }, cone: 0.4, drag: 0.4 });
const mistOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#e3f2fd', color2: '#90caf9', size: 0.6, life: 1.6, speed: 0.4, drag: 1, grow: 1.2, gravity: -0.05 });
const gasOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#8bc34a', color2: '#33691e', size: 0.85, life: 2.2, speed: 0.25, drag: 0.8, grow: 1.4, gravity: -0.08 });
const bubbleOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#ccff90', color2: '#64dd17', size: 0.12, life: 1.1, speed: 0.6, dir: { x: 0, y: 1, z: 0 }, cone: 0.3, drag: 0.6 });
const emberOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#ffcc80', color2: '#ff3d00', size: 0.09, life: 1, speed: 0.6, dir: { x: 0, y: 1, z: 0 }, cone: 0.6, drag: 0.5 });
const voidOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#b388ff', size: 0.13, life: 0.6, speed: 2, dir: { x: 1, y: 0, z: 0 }, cone: 0.05, drag: 0.2 });
const rainOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#e3f2fd', color2: '#90caf9', size: 0.07, life: 0.35, speed: 9, dir: { x: 0.15, y: -1, z: 0 }, cone: 0.05, drag: 0 });
const crystalOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#4dd0e1', size: 0.1, life: 0.8, speed: 0.4, dir: { x: 0, y: 1, z: 0 }, cone: 0.4, drag: 0.5 });

/** emit `rate` particles per second (fractional rates accumulate randomly) */
function rateCount(rate, dt) {
  const n = rate * dt;
  let k = Math.floor(n);
  if (Math.random() < n - k) k++;
  return k;
}

const ZONE_VIS = {
  tempest: {
    create(fx, z) {
      const g = new THREE.Group();
      const m = new THREE.MeshStandardMaterial({ color: '#2b3138', emissive: z.visual.fx || '#ffe95c', emissiveIntensity: 0, roughness: 1, flatShading: true, transparent: true, opacity: 0.85 });
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU;
        const rr = i === 0 ? 0 : z.radius * rand(0.25, 0.45);
        const puff = new THREE.Mesh(unitIco(), m);
        puff.position.set(Math.cos(a) * rr, rand(-0.08, 0.12), Math.sin(a) * rr);
        puff.scale.set(rand(0.32, 0.48), rand(0.18, 0.28), rand(0.32, 0.48));
        g.add(puff);
      }
      g.position.set(z.x, 2.3, z.z);
      g.userData.mat = m;
      return g;
    },
    update(fx, g, z, dt) {
      const st = fx.state.heroFx;
      const life = z.age / z.duration;
      const k = life < 0.1 ? life / 0.1 : life > 0.85 ? (1 - life) / 0.15 : 1;
      g.scale.setScalar(0.4 + 0.6 * k);
      g.rotation.y += dt * 0.4;
      g.userData.mat.opacity = 0.85 * k;
      g.userData.mat.emissiveIntensity = Math.max(0, (st.stormFlash || 0) * 0.45);
      for (let i = rateCount(60 * z.radius, dt); i > 0; i--) {
        const a = rand(0, TAU);
        const r = Math.sqrt(Math.random()) * z.radius;
        rainOpt.x = z.x + Math.cos(a) * r;
        rainOpt.z = z.z + Math.sin(a) * r;
        rainOpt.y = 2.3;
        fx.sparks.emit(rainOpt);
      }
    },
    dispose(g) {
      g.userData.mat.dispose();
    },
  },
  rubble: {
    create(fx, z) {
      const g = new THREE.Group();
      const m = cachedMat('rubble', () => mat('#8d8f94'));
      for (let i = 0; i < 16; i++) {
        const a = rand(0, TAU);
        const r = Math.sqrt(Math.random()) * z.radius;
        const o = new THREE.Mesh(rockGeo(), m);
        o.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r);
        o.scale.set(rand(0.06, 0.12), rand(0.04, 0.08), rand(0.06, 0.12));
        o.rotation.set(rand(0, 3), rand(0, 3), 0);
        o.castShadow = true;
        g.add(o);
      }
      const crack = new THREE.Mesh(unitDisc(), solidM('#4e342e', 0.35, true));
      crack.scale.setScalar(z.radius);
      crack.position.y = 0.025;
      g.add(crack);
      g.userData.crack = crack;
      g.position.set(z.x, 0, z.z);
      return g;
    },
    update(fx, g, z) {
      const life = z.age / z.duration;
      g.position.y = life > 0.8 ? -((life - 0.8) / 0.2) * 0.12 : 0;
      g.userData.crack.material.opacity = 0.35 * (life > 0.8 ? (1 - life) / 0.2 : 1);
    },
    dispose(g) {
      g.userData.crack.material.dispose();
    },
  },
  emberWake: {
    create() {
      return null;
    },
    update(fx, g, z, dt) {
      const life = z.age / z.duration;
      for (let i = rateCount(24 * (1 - life * 0.7), dt); i > 0; i--) {
        const a = rand(0, TAU);
        const r = Math.sqrt(Math.random()) * z.radius * 0.9;
        flameOpt.x = z.x + Math.cos(a) * r;
        flameOpt.z = z.z + Math.sin(a) * r;
        flameOpt.y = 0.05;
        flameOpt.size = rand(0.14, 0.24);
        fx.sparks.emit(flameOpt);
      }
    },
  },
  firestorm: {
    create() {
      return null;
    },
    update(fx, g, z, dt) {
      const life = z.age / z.duration;
      for (let i = rateCount(z.radius * z.radius * 26 * (1 - life * 0.5), dt); i > 0; i--) {
        const a = rand(0, TAU);
        const r = Math.sqrt(Math.random()) * z.radius;
        flameOpt.x = z.x + Math.cos(a) * r;
        flameOpt.z = z.z + Math.sin(a) * r;
        flameOpt.y = 0.05;
        flameOpt.size = rand(0.2, 0.34);
        fx.sparks.emit(flameOpt);
      }
      // swirling embers
      for (let i = rateCount(10, dt); i > 0; i--) {
        const a = fx.time * 3 + rand(0, TAU);
        emberOpt.x = z.x + Math.cos(a) * z.radius * 0.8;
        emberOpt.z = z.z + Math.sin(a) * z.radius * 0.8;
        emberOpt.y = 0.2;
        fx.sparks.emit(emberOpt);
      }
    },
  },
  blizzard: {
    create(fx, z) {
      const g = new THREE.Group();
      const frost = new THREE.Mesh(unitDisc(), solidM('#e8f8ff', 0.0, true));
      frost.scale.setScalar(z.radius);
      frost.position.y = 0.035;
      g.add(frost);
      g.userData.frost = frost;
      g.position.set(z.x, 0, z.z);
      return g;
    },
    update(fx, g, z, dt) {
      const life = z.age / z.duration;
      g.userData.frost.material.opacity = 0.35 * Math.min(1, z.age * 3) * (life > 0.85 ? (1 - life) / 0.15 : 1);
      for (let i = rateCount(z.radius * z.radius * 14, dt); i > 0; i--) {
        const a = rand(0, TAU);
        const r = Math.sqrt(Math.random()) * z.radius;
        snowOpt.x = z.x + Math.cos(a) * r;
        snowOpt.z = z.z + Math.sin(a) * r;
        snowOpt.y = rand(0.2, 1.6);
        snowOpt.dir.x = -Math.sin(a) * 1.5; // swirl
        snowOpt.dir.z = Math.cos(a) * 1.5;
        fx.sparks.emit(snowOpt);
      }
      for (let i = rateCount(z.radius * 2.5, dt); i > 0; i--) {
        mistOpt.x = z.x + rand(-0.7, 0.7) * z.radius;
        mistOpt.z = z.z + rand(-0.7, 0.7) * z.radius;
        mistOpt.y = 0.25;
        fx.smoke.emit(mistOpt);
      }
    },
    dispose(g) {
      g.userData.frost.material.dispose();
    },
  },
  voidMine: {
    create(fx, z) {
      const g = new THREE.Group();
      const c = (z.visual.fx || z.visual.color) || '#c77dff';
      const core = new THREE.Mesh(geo('mineCore', () => new THREE.IcosahedronGeometry(0.08, 0)), cachedMat('mineCore', () => mat('#1a0026', { roughness: 0.3, metalness: 0.4 })));
      const ringM = new THREE.Mesh(geo('mineRing', () => new THREE.TorusGeometry(0.11, 0.015, 4, 16).rotateX(Math.PI / 2)), glow(c, 2.2));
      const light = new THREE.Mesh(geo('mineLight', () => new THREE.IcosahedronGeometry(0.03, 0)), glow('#ff80ff', 3));
      light.position.y = 0.09;
      const pad = new THREE.Mesh(thinRing(), addM(c, 0.4));
      pad.scale.setScalar(0.3);
      pad.position.y = -0.08;
      g.add(core, ringM, light, pad);
      g.userData = { ringM, light, pad };
      g.position.set(z.x, 0.12, z.z);
      g.visible = false;
      return g;
    },
    update(fx, g, z, dt) {
      g.visible = z.age >= (z.armAt ?? 0.4) - 0.05;
      if (!g.visible) return;
      const u = g.userData;
      u.ringM.rotation.y += dt * 4;
      g.position.y = 0.12 + Math.sin(fx.time * 3 + z.id) * 0.02;
      u.light.visible = Math.sin(fx.time * 8 + z.id) > 0;
      u.pad.material.opacity = 0.25 + 0.2 * Math.sin(fx.time * 4 + z.id);
      const life = z.age / z.duration;
      if (life > 0.9) g.scale.setScalar(Math.max(0.01, (1 - life) / 0.1));
    },
    dispose(g) {
      g.userData.pad.material.dispose();
    },
  },
  meteorTarget: {
    create(fx, z) {
      const g = new THREE.Group();
      const c = (z.visual.fx || z.visual.color) || '#ff7a2e';
      const outer = new THREE.Mesh(thinRing(), addM(c, 0.9));
      outer.scale.setScalar(z.radius);
      const inner = new THREE.Mesh(unitRing(), addM('#ff3d00', 0.7));
      const cross = new THREE.Group();
      const barGeo = geo('crossBar', () => new THREE.BoxGeometry(1, 0.01, 0.05));
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(barGeo, outer.material);
        const a = (i / 4) * TAU;
        b.position.set(Math.cos(a) * z.radius * 0.75, 0, Math.sin(a) * z.radius * 0.75);
        b.scale.x = z.radius * 0.4;
        b.rotation.y = -a;
        cross.add(b);
      }
      g.add(outer, inner, cross);
      g.position.set(z.x, 0.07, z.z);
      g.userData = { outer, inner, cross };
      return g;
    },
    update(fx, g, z, dt) {
      const t = Math.min(1, z.age / z.duration);
      const u = g.userData;
      u.inner.scale.setScalar(Math.max(0.05, z.radius * (1 - t)));
      u.cross.rotation.y += dt * 3;
      u.outer.material.opacity = 0.5 + 0.4 * Math.abs(Math.sin(fx.time * 14));
    },
    dispose(g) {
      g.userData.outer.material.dispose();
      g.userData.inner.material.dispose();
    },
  },
  crater: {
    create(fx, z) {
      const g = new THREE.Group();
      const scorch = new THREE.Mesh(unitDisc(), solidM('#1b0f0a', 0.75, true));
      scorch.scale.setScalar(z.radius * 1.15);
      scorch.position.y = 0.032;
      const lava = new THREE.Mesh(unitRing(), addM('#ff6d00', 0.8));
      lava.scale.setScalar(z.radius * 0.7);
      lava.position.y = 0.04;
      const glowDisc = new THREE.Mesh(unitDisc(), addM('#ff3d00', 0.5));
      glowDisc.scale.setScalar(z.radius * 0.5);
      glowDisc.position.y = 0.038;
      g.add(scorch, lava, glowDisc);
      g.position.set(z.x, 0, z.z);
      g.userData = { scorch, lava, glowDisc };
      return g;
    },
    update(fx, g, z, dt) {
      const life = z.age / z.duration;
      const u = g.userData;
      const k = 1 - life;
      u.lava.material.opacity = 0.8 * k * (0.8 + 0.2 * Math.sin(fx.time * 9));
      u.glowDisc.material.opacity = 0.5 * k;
      u.scorch.material.opacity = 0.75 * Math.min(1, (1 - life) * 3);
      for (let i = rateCount(18 * k, dt); i > 0; i--) {
        const a = rand(0, TAU);
        const r = Math.sqrt(Math.random()) * z.radius * 0.8;
        emberOpt.x = z.x + Math.cos(a) * r;
        emberOpt.z = z.z + Math.sin(a) * r;
        emberOpt.y = 0.08;
        fx.sparks.emit(emberOpt);
      }
    },
    dispose(g) {
      for (const k of ['scorch', 'lava', 'glowDisc']) g.userData[k].material.dispose();
    },
  },
  barricade: {
    create(fx, z) {
      const g = new THREE.Group();
      const c = (z.visual.fx || z.visual.color) || '#4dd0e1';
      const cm = new THREE.MeshStandardMaterial({ color: '#b2ebf2', emissive: c, emissiveIntensity: 0.9, roughness: 0.2, flatShading: true, transparent: true, opacity: 0.88 });
      const crystals = [];
      const n = 11;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rand(-0.12, 0.12);
        const r = z.radius * rand(0.78, 0.95);
        const o = new THREE.Mesh(crystalGeo(), cm);
        o.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
        o.rotation.set(Math.cos(a) * 0.25, rand(0, TAU), -Math.sin(a) * 0.25);
        o.userData.h = rand(0.35, 0.6);
        o.userData.s = rand(0.12, 0.18);
        o.castShadow = true;
        g.add(o);
        crystals.push(o);
      }
      for (let i = 0; i < 4; i++) {
        const o = new THREE.Mesh(crystalGeo(), cm);
        o.position.set(rand(-0.35, 0.35) * z.radius, 0, rand(-0.35, 0.35) * z.radius);
        o.rotation.y = rand(0, TAU);
        o.userData.h = rand(0.45, 0.7);
        o.userData.s = rand(0.14, 0.2);
        g.add(o);
        crystals.push(o);
      }
      const wall = new THREE.Mesh(unitCyl(), addM(c, 0.25));
      wall.scale.set(z.radius, 0.5, z.radius);
      wall.position.y = 0.25;
      g.add(wall);
      g.position.set(z.x, 0, z.z);
      g.userData = { crystals, cm, wall };
      return g;
    },
    update(fx, g, z) {
      const u = g.userData;
      const t = z.age;
      const end = z.duration - z.age;
      const up = Math.min(1, t / 0.25) * (end < 0.3 ? Math.max(0.01, end / 0.3) : 1);
      for (const o of u.crystals) {
        const k = Math.max(0.01, up);
        o.scale.set(o.userData.s * k, o.userData.h * k, o.userData.s * k);
        o.position.y = o.userData.h * 0.45 * k - 0.04;
      }
      u.wall.material.opacity = (0.18 + 0.08 * Math.sin(fx.time * 6)) * up;
      u.cm.emissiveIntensity = 0.7 + 0.3 * Math.sin(fx.time * 4);
      if (Math.random() < 0.3) {
        crystalOpt.x = z.x + rand(-1, 1) * z.radius;
        crystalOpt.z = z.z + rand(-1, 1) * z.radius;
        crystalOpt.y = 0.3;
        fx.sparks.emit(crystalOpt);
      }
    },
    dispose(g, fx, z) {
      g.userData.cm.dispose();
      g.userData.wall.material.dispose();
      fx.sparks.emit({ x: z.x, y: 0.3, z: z.z, count: 30, color: '#ffffff', color2: (z.visual.fx || z.visual.color) || '#4dd0e1', size: 0.15, life: 0.6, speed: 2.5, up: 0.8, upBias: 0.3, gravity: 3 });
    },
  },
  miasma: {
    create(fx, z) {
      const g = new THREE.Group();
      const pool = new THREE.Mesh(unitDisc(), solidM('#558b2f', 0, true));
      pool.scale.setScalar(z.radius);
      pool.position.y = 0.033;
      const glowRing = new THREE.Mesh(unitRing(), addM((z.visual.fx || z.visual.color) || '#8cff5a', 0));
      glowRing.scale.setScalar(z.radius);
      glowRing.position.y = 0.04;
      g.add(pool, glowRing);
      g.position.set(z.x, 0, z.z);
      g.userData = { pool, glowRing };
      return g;
    },
    update(fx, g, z, dt) {
      const life = z.age / z.duration;
      const k = life > 0.85 ? (1 - life) / 0.15 : Math.min(1, z.age * 3);
      g.userData.pool.material.opacity = 0.3 * k;
      g.userData.glowRing.material.opacity = (0.25 + 0.1 * Math.sin(fx.time * 3)) * k;
      for (let i = rateCount(z.radius * z.radius * 9 * k, dt); i > 0; i--) {
        const a = rand(0, TAU);
        const r = Math.sqrt(Math.random()) * z.radius * 0.85;
        gasOpt.x = z.x + Math.cos(a) * r;
        gasOpt.z = z.z + Math.sin(a) * r;
        gasOpt.y = rand(0.15, 0.7);
        fx.smoke.emit(gasOpt);
      }
      for (let i = rateCount(z.radius * 6 * k, dt); i > 0; i--) {
        const a = rand(0, TAU);
        const r = Math.sqrt(Math.random()) * z.radius;
        bubbleOpt.x = z.x + Math.cos(a) * r;
        bubbleOpt.z = z.z + Math.sin(a) * r;
        bubbleOpt.y = 0.1;
        fx.sparks.emit(bubbleOpt);
      }
    },
    dispose(g) {
      g.userData.pool.material.dispose();
      g.userData.glowRing.material.dispose();
    },
  },
  sentinel: {
    create(fx, z) {
      const g = makeSentinel((z.visual.fx || z.visual.color) || '#80d8ff');
      g.position.set(z.x, 8, z.z);
      return g;
    },
    update(fx, g, z, dt) {
      const u = g.userData;
      const drop = z.visual.drop ?? 0.6;
      if (z.age < drop) {
        const t = z.age / drop;
        g.position.y = 8 * (1 - t * t);
        fx.sparks.emit({ x: z.x, y: g.position.y + 0.3, z: z.z, count: 2, color: '#ffffff', color2: (z.visual.fx || z.visual.color) || '#80d8ff', size: 0.2, life: 0.4, speed: 0.3 });
      } else g.position.y = 0;
      u.head.rotation.y = -(z.aim ?? 0);
      if (z.firedAt != null && z.firedAt !== u.lastFire && z.firedAt > 0) {
        u.lastFire = z.firedAt;
        u.recoil = 1;
      }
      u.recoil = Math.max(0, (u.recoil || 0) - dt * 8);
      u.barrel.position.x = 0.12 - u.recoil * 0.06;
      u.crystal.rotation.y += dt * 3;
      const end = z.duration - z.age;
      if (end < 0.4) g.scale.setScalar(Math.max(0.01, end / 0.4));
    },
    dispose(g, fx, z) {
      fx.smoke.emit({ x: z.x, y: 0.3, z: z.z, count: 12, color: '#cfd8dc', color2: '#78909c', size: 0.4, life: 0.8, speed: 1.4, grow: 1.2 });
    },
  },
  blackHole: {
    create(fx, z) {
      const g = new THREE.Group();
      const c = (z.visual.fx || z.visual.color) || '#b388ff';
      const core = new THREE.Mesh(unitSphere(), cachedMat('bhCore', () => new THREE.MeshBasicMaterial({ color: '#05000a' })));
      core.scale.setScalar(0.32);
      // event-horizon glow: a camera-facing ring around the black core (keeps the centre black)
      const rim = new THREE.Mesh(geo('bhRim', () => new THREE.RingGeometry(0.3, 0.52, 40)), addM(c, 0.8));
      const disc = new THREE.Mesh(geo('bhDisc', () => new THREE.RingGeometry(0.45, 1.15, 48, 1).rotateX(-Math.PI / 2)), addM('#7c4dff', 0.28));
      const disc2 = new THREE.Mesh(geo('bhDisc2', () => new THREE.RingGeometry(0.42, 0.62, 40, 1).rotateX(-Math.PI / 2)), addM('#e1bee7', 0.3));
      const swirl = new THREE.Mesh(geo('bhSwirl', () => new THREE.RingGeometry(0.7, 0.78, 40, 1, 0, Math.PI * 1.2).rotateX(-Math.PI / 2)), addM(c, 0.45));
      swirl.rotation.x = 0.35;
      disc.rotation.x = 0.35;
      disc2.rotation.x = 0.35;
      const lens = new THREE.Mesh(thinRing(), addM(c, 0.3));
      lens.scale.setScalar(z.radius);
      lens.position.y = -0.56;
      g.add(core, rim, disc, disc2, swirl, lens);
      g.position.set(z.x, 0.6, z.z);
      g.userData = { core, rim, disc, disc2, swirl, lens };
      return g;
    },
    update(fx, g, z, dt) {
      const u = g.userData;
      const t = z.age;
      const end = z.duration - z.age;
      const k = Math.min(1, t / 0.35) * (end < 0.25 ? Math.max(0.02, end / 0.25) : 1);
      g.scale.setScalar(k);
      u.lens.scale.setScalar(z.radius / Math.max(0.02, k));
      u.disc.rotation.y += dt * 4;
      u.disc2.rotation.y -= dt * 6;
      u.swirl.rotation.y += dt * 7;
      u.rim.quaternion.copy(fx.camera.quaternion);
      u.rim.scale.setScalar(1 + Math.sin(fx.time * 12) * 0.06);
      // matter spiralling in
      for (let i = rateCount(40, dt); i > 0; i--) {
        const a = rand(0, TAU);
        const r = z.radius * rand(0.7, 1.05);
        const inX = -Math.cos(a);
        const inZ = -Math.sin(a);
        voidOpt.x = z.x + Math.cos(a) * r;
        voidOpt.z = z.z + Math.sin(a) * r;
        voidOpt.y = rand(0.2, 1.0);
        voidOpt.dir.x = inX + inZ * 0.9;
        voidOpt.dir.y = (0.6 - voidOpt.y) * 0.6;
        voidOpt.dir.z = inZ - inX * 0.9;
        voidOpt.speed = r * 2.2;
        voidOpt.life = 0.55;
        fx.sparks.emit(voidOpt);
      }
    },
    dispose(g) {
      const u = g.userData;
      for (const k of ['rim', 'disc', 'disc2', 'swirl', 'lens']) u[k].material.dispose();
    },
  },
};

/** the Skyguard Sentinel turret (cached geometries / materials) */
function makeSentinel(c) {
  const g = new THREE.Group();
  const stone = mat('#90a4ae');
  const dark = mat('#455a64', { metalness: 0.4, roughness: 0.5 });
  const brass = mat('#c9a227', { metalness: 0.6, roughness: 0.35 });
  const base = new THREE.Mesh(geo('sentBase', () => new THREE.CylinderGeometry(0.26, 0.32, 0.18, 8)), stone);
  base.position.y = 0.09;
  const post = new THREE.Mesh(geo('sentPost', () => new THREE.CylinderGeometry(0.08, 0.12, 0.42, 8)), dark);
  post.position.y = 0.38;
  const runeRing = new THREE.Mesh(geo('sentRing', () => new THREE.TorusGeometry(0.27, 0.025, 4, 20).rotateX(Math.PI / 2)), glow(c, 2));
  runeRing.position.y = 0.17;
  const head = new THREE.Group();
  head.position.y = 0.62;
  const body = new THREE.Mesh(geo('sentBody', () => new THREE.BoxGeometry(0.3, 0.14, 0.2)), dark);
  const bowGeo = geo('sentBow', () => new THREE.TorusGeometry(0.22, 0.022, 4, 12, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2));
  const bow = new THREE.Mesh(bowGeo, brass);
  bow.position.x = 0.05;
  const barrel = new THREE.Mesh(geo('sentBarrel', () => new THREE.CylinderGeometry(0.03, 0.035, 0.36, 6).rotateZ(-Math.PI / 2)), brass);
  barrel.position.x = 0.12;
  const crystal = new THREE.Mesh(geo('sentCrystal', () => new THREE.OctahedronGeometry(0.06, 0).scale(1, 1.6, 1)), glow(c, 2.6));
  crystal.position.set(-0.08, 0.13, 0);
  head.add(body, bow, barrel, crystal);
  g.add(base, post, runeRing, head);
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  g.userData = { head, barrel, crystal, recoil: 0, lastFire: -1 };
  return g;
}

FxModules.push({
  name: 'heroZones',
  init(fx) {
    fx.state.heroZones = { map: new Map(), seen: new Set() };
  },
  update(fx, dt) {
    const st = fx.state.heroZones;
    if (!st) return;
    const seen = st.seen;
    seen.clear();
    for (const z of fx.game.zones) {
      if (!z.alive) continue;
      const V = ZONE_VIS[z.visual?.kind];
      if (!V) continue;
      seen.add(z.id);
      let rec = st.map.get(z.id);
      if (!rec) {
        const obj = V.create(fx, z);
        if (obj) fx.scene.add(obj);
        rec = { obj, V, z };
        st.map.set(z.id, rec);
      }
      if (dt > 0) V.update(fx, rec.obj, z, dt);
    }
    for (const [id, rec] of st.map) {
      if (seen.has(id)) continue;
      removeZoneVis(fx, rec);
      st.map.delete(id);
    }
  },
  dispose(fx) {
    const st = fx.state.heroZones;
    if (!st) return;
    for (const rec of st.map.values()) removeZoneVis(fx, rec, true);
    st.map.clear();
  },
});

function removeZoneVis(fx, rec, quiet = false) {
  if (rec.obj) fx.scene.remove(rec.obj);
  try {
    if (rec.V.dispose) rec.V.dispose(rec.obj, quiet ? NOOP_FX : fx, rec.z);
  } catch (err) {
    console.error('[heroFx] zone dispose', err);
  }
}
const NOOP_FX = { sparks: { emit() {} }, smoke: { emit() {} }, text: { spawn() {} } };

// ====================================================================== module: hero ambience, marks, curses
const chargeOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#ffe95c', size: 0.09, life: 0.25, speed: 1.6 });
const auraMote = P({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#ffb74d', size: 0.1, life: 0.9, speed: 0.5, dir: { x: 0, y: 1, z: 0 }, cone: 0.3, drag: 0.5, spread: 0.25 });
const chillOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#b3e5fc', size: 0.08, life: 1.1, speed: 0.4, dir: { x: 0, y: -0.4, z: 0 }, cone: 1.5, drag: 0.6 });
const heroEmber = P({ x: 0, y: 0, z: 0, count: 1, color: '#ffcc80', color2: '#ff3d00', size: 0.11, life: 0.8, speed: 0.5, dir: { x: 0, y: -1, z: 0 }, cone: 0.9, gravity: 0.6, drag: 0.6 });
const leafOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#b9f6ca', color2: '#2e7d32', size: 0.08, life: 0.8, speed: 0.3, gravity: 0.6, drag: 1 });
const voidMote = P({ x: 0, y: 0, z: 0, count: 1, color: '#ea80fc', color2: '#4a148c', size: 0.08, life: 0.7, speed: 0.3, dir: { x: 0, y: 1, z: 0 }, cone: 0.6, drag: 0.4 });

function makeReticle(color) {
  const g = new THREE.Group();
  const m = addM(color, 0.9);
  const r = new THREE.Mesh(geo('retRing', () => new THREE.RingGeometry(0.2, 0.25, 24)), m);
  g.add(r);
  const barGeo = geo('retBar', () => new THREE.PlaneGeometry(0.12, 0.035));
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(barGeo, m);
    const a = (i / 4) * TAU;
    b.position.set(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0);
    b.rotation.z = a;
    g.add(b);
  }
  g.userData.mat = m;
  return g;
}

function makeRune(color) {
  const g = new THREE.Group();
  const m = addM(color, 0.85);
  const r = new THREE.Mesh(geo('runeRing', () => new THREE.RingGeometry(0.11, 0.14, 6)), m);
  const s = new THREE.Mesh(geo('runeCore', () => new THREE.RingGeometry(0.0, 0.06, 3)), m);
  g.add(r, s);
  g.userData.mat = m;
  return g;
}

FxModules.push({
  name: 'heroAuras',
  init(fx) {
    fx.state.heroFx = { pending: [], stormFlash: 0, reticle: null, runes: [], auraT: 0, clock: null, tint: null, timeWarpUntil: 0, overUntil: 0, goldRushUntil: 0 };
  },
  update(fx, dt) {
    const st = fx.state.heroFx;
    if (!st) return;
    // delayed callbacks (two-stage effects)
    if (st.pending.length) {
      for (let i = st.pending.length - 1; i >= 0; i--) {
        const p = st.pending[i];
        if (fx.time >= p.at) {
          st.pending.splice(i, 1);
          try {
            p.fn();
          } catch (err) {
            console.error('[heroFx] pending', err);
          }
        }
      }
    }
    st.stormFlash = Math.max(0, st.stormFlash - dt * 6);
    const g = fx.game;
    const h = g.hero;
    const cam = fx.camera;
    // ---- Lyra: Hunter's Mark reticle
    const mark = h?.state?.mark;
    if (mark && mark.alive) {
      if (!st.reticle) {
        st.reticle = makeReticle(h.def.color || '#69f0ae');
        fx.scene.add(st.reticle);
      }
      const r = st.reticle;
      r.visible = true;
      r.position.set(mark.x, yOfE(mark) + 0.75 + (mark.boss ? 0.6 : 0), mark.z);
      r.quaternion.copy(cam.quaternion);
      r.rotateZ(fx.time * 2);
      r.scale.setScalar((mark.boss ? 1.6 : 1) * (1 + Math.sin(fx.time * 6) * 0.08));
    } else if (st.reticle) st.reticle.visible = false;
    // ---- Vex: curse runes over cursed enemies
    const cursed = h?.state?.cursed;
    let n = 0;
    if (cursed) {
      for (const c of cursed) {
        const e = c.e;
        if (!e.alive) continue;
        let rune = st.runes[n];
        if (!rune) {
          rune = st.runes[n] = makeRune(h.def.color || '#c77dff');
          fx.scene.add(rune);
        }
        rune.visible = true;
        rune.position.set(e.x, yOfE(e) + 0.6, e.z);
        rune.quaternion.copy(cam.quaternion);
        rune.rotateZ(-fx.time * 3 + n);
        rune.userData.mat.opacity = 0.6 + 0.3 * Math.sin(fx.time * 8 + n);
        n++;
      }
    }
    for (let i = n; i < st.runes.length; i++) st.runes[i].visible = false;
    if (!h || dt <= 0) return;
    // ---- per-hero ambience
    const id = h.def.id;
    st.auraT -= dt;
    if (id === 'kael') {
      if ((h.state.charge ?? 0) === 3 && Math.random() < dt * 18) {
        chargeOpt.x = h.x + Math.cos(h.aim) * 0.12 + rand(-0.12, 0.12);
        chargeOpt.y = h.y + 1.0 + rand(-0.05, 0.15);
        chargeOpt.z = h.z + Math.sin(h.aim) * 0.12 + rand(-0.12, 0.12);
        fx.sparks.emit(chargeOpt);
      }
    } else if (id === 'brann') {
      const b = h.state.auraBuff;
      if (b && st.auraT <= 0) {
        st.auraT = 0.45;
        const r2 = (b.radius || 2.2) ** 2;
        for (const t of g.towers) {
          if ((t.x - h.x) ** 2 + (t.z - h.z) ** 2 > r2) continue;
          auraMote.x = t.x;
          auraMote.y = 0.3;
          auraMote.z = t.z;
          fx.sparks.emit(auraMote);
        }
      }
    } else if (id === 'ysolde') {
      for (let i = rateCount(10, dt); i > 0; i--) {
        const a = rand(0, TAU);
        const r = Math.sqrt(Math.random()) * 1.9;
        chillOpt.x = h.x + Math.cos(a) * r;
        chillOpt.z = h.z + Math.sin(a) * r;
        chillOpt.y = rand(0.4, 1.2);
        fx.sparks.emit(chillOpt);
      }
    } else if (id === 'seraphine') {
      for (let i = rateCount(h.moving ? 22 : 6, dt); i > 0; i--) {
        heroEmber.x = h.x + rand(-0.2, 0.2);
        heroEmber.z = h.z + rand(-0.2, 0.2);
        heroEmber.y = h.y + 0.35;
        fx.sparks.emit(heroEmber);
      }
    } else if (id === 'lyra') {
      if (h.moving && Math.random() < dt * 8) {
        leafOpt.x = h.x;
        leafOpt.z = h.z;
        leafOpt.y = 0.3;
        fx.sparks.emit(leafOpt);
      }
    } else if (id === 'vex') {
      if (Math.random() < dt * 5) {
        voidMote.x = h.x + rand(-0.15, 0.15);
        voidMote.z = h.z + rand(-0.15, 0.15);
        voidMote.y = h.y + 0.7;
        fx.sparks.emit(voidMote);
      }
    }
    // max level shimmer
    if (h.level >= (h.def.maxLevel ?? 10) && Math.random() < dt * 4) {
      fx.sparks.emit({ x: h.x + rand(-0.3, 0.3), y: 0.1, z: h.z + rand(-0.3, 0.3), count: 1, color: '#fff59d', color2: '#ffb300', size: 0.09, life: 1, speed: 0.4, dir: { x: 0, y: 1, z: 0 }, cone: 0.2 });
    }
  },
  dispose(fx) {
    const st = fx.state.heroFx;
    if (!st) return;
    for (const o of [st.reticle, ...st.runes, st.clock, ...(st.overRings || [])]) {
      if (!o) continue;
      fx.scene.remove(o);
      o.traverse((m) => {
        if (m.material && !m.material.userData?.shared) m.material.dispose();
      });
    }
    if (st.tint) st.tint.remove();
    st.pending.length = 0;
  },
});

// ====================================================================== module: projectile trails
const TRAILS = {
  leaf: { spacing: 0.2, o: P({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#69f0ae', size: 0.09, life: 0.3, speed: 0.05, drag: 1 }) },
  void: { spacing: 0.12, o: P({ x: 0, y: 0, z: 0, count: 1, color: '#ea80fc', color2: '#4a148c', size: 0.14, life: 0.35, speed: 0.1, drag: 1, grow: 0.5 }) },
  arcane: { spacing: 0.1, o: P({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#e040fb', size: 0.14, life: 0.35, speed: 0.08, drag: 1 }) },
};
FxModules.push({
  name: 'heroTrails',
  update(fx, dt) {
    if (dt <= 0) return;
    for (const p of fx.game.projectiles) {
      if (!p.alive) continue;
      const kind = p.visual?.heroTrail;
      if (!kind) continue;
      const T = TRAILS[kind];
      if (!T) continue;
      const sp = Math.hypot(p.vx, p.vy, p.vz);
      const count = Math.min(4, rateCount(sp / T.spacing, dt));
      if (!count) continue;
      const o = T.o;
      o.x = p.x;
      o.y = p.y;
      o.z = p.z;
      o.count = count;
      fx.sparks.emit(o);
    }
  },
});

// ====================================================================== module: global spell overlays
const overOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#80deea', size: 0.11, life: 0.35, speed: 1.6 });
const goldOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#fff59d', color2: '#ffa000', size: 0.1, life: 0.9, speed: 0.4, dir: { x: 0, y: 1, z: 0 }, cone: 0.5, drag: 0.5 });
const timeOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#e3eaff', color2: '#7c9cff', size: 0.08, life: 0.7, speed: 0.25, dir: { x: 0, y: 1, z: 0 }, cone: 0.6, drag: 0.4 });

FxModules.push({
  name: 'spellGlobal',
  update(fx, dt) {
    const st = fx.state.heroFx;
    if (!st) return;
    const g = fx.game;
    const now = g.time;
    // ---- Time Warp: tint overlay + clock + motes on slowed enemies
    const warp = now < st.timeWarpUntil;
    const left = st.timeWarpUntil - now;
    const k = warp ? Math.min(1, (st.timeWarpDur - left) * 3, left * 1.5) : 0;
    if (warp && !st.tint && typeof document !== 'undefined' && fx.text?.layer) {
      const el = document.createElement('div');
      el.className = 'timewarp-tint';
      Object.assign(el.style, {
        position: 'absolute',
        inset: '0',
        pointerEvents: 'none',
        background: 'radial-gradient(ellipse at center, rgba(110,140,255,0.07) 30%, rgba(50,70,210,0.38) 100%)',
        opacity: '0',
        zIndex: '1',
      });
      fx.text.layer.appendChild(el);
      st.tint = el;
    }
    if (st.tint) {
      st.tint.style.opacity = String(k.toFixed(3));
      if (!warp) {
        st.tint.remove();
        st.tint = null;
      }
    }
    if (st.clock) {
      const u = st.clock.userData;
      st.clock.visible = warp;
      if (warp) {
        u.face.material.opacity = 0.45 * k;
        u.inner.material.opacity = 0.3 * k;
        u.hand.rotation.y -= dt * 0.8;
        u.hand2.rotation.y -= dt * 0.15;
      }
    }
    if (warp && dt > 0) {
      for (const e of g.enemies) {
        if (!e.alive || Math.random() > dt * 2.5) continue;
        timeOpt.x = e.x;
        timeOpt.y = yOfE(e) + 0.2;
        timeOpt.z = e.z;
        fx.sparks.emit(timeOpt);
      }
    }
    // ---- Overcharge: pulsing rune rings under every tower + crackling sparks
    const over = now < st.overUntil;
    if (!st.overRings) st.overRings = [];
    let ri = 0;
    if (over) {
      const fade = Math.min(1, (st.overUntil - now) * 2);
      for (const t of g.towers) {
        let r = st.overRings[ri];
        if (!r) {
          r = st.overRings[ri] = new THREE.Mesh(unitRing(), addM('#80deea', 0.7));
          fx.scene.add(r);
        }
        r.visible = true;
        r.position.set(t.x, 0.06, t.z);
        r.scale.setScalar(0.48 + 0.04 * Math.sin(fx.time * 8 + ri));
        r.material.opacity = (0.45 + 0.3 * Math.sin(fx.time * 10 + ri * 1.3)) * fade;
        ri++;
      }
    }
    for (let i = ri; i < st.overRings.length; i++) st.overRings[i].visible = false;
    if (over && dt > 0) {
      for (const t of g.towers) {
        if (Math.random() > dt * 12) continue;
        overOpt.x = t.x + rand(-0.3, 0.3);
        overOpt.y = rand(0.4, 1.1);
        overOpt.z = t.z + rand(-0.3, 0.3);
        fx.sparks.emit(overOpt);
      }
    }
    // ---- Gold Rush: glittering core
    if (now < st.goldRushUntil && dt > 0) {
      const e = g.paths[0].end;
      for (let i = rateCount(8, dt); i > 0; i--) {
        goldOpt.x = e.x + rand(-0.6, 0.6);
        goldOpt.y = 0.3;
        goldOpt.z = e.z + rand(-0.6, 0.6);
        fx.sparks.emit(goldOpt);
      }
    }
  },
});
