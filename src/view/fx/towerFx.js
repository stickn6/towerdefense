import * as THREE from 'three';
import { FxHandlers, FxModules, GameEventFx, additiveMat, ring } from './Fx.js';
import { FLY_HEIGHT } from '../../sim/constants.js';

/**
 * FX module (towerFx): tower-specific effects.
 *   fx kinds:   cone (flame jets) rail (railgun slug) pull (gravity pulse) goldBurst (coins)
 *               plague (Plague Pit spread) quake (Earthshaker shockwave) infernoBlast (Inferno chain explosion)
 *               chain is wrapped (tesla sparks added on top of the generic bolt)
 *   game event: towerFired -> per-tower muzzle effects (overrides the generic flash)
 *   modules:    towerBeams  persistent Prism beams (reads tower.state.beams / beamTime)
 *               towerTrails projectile trails for visual.fxTrail
 *               towerAuras  Blizzard snow, Time Distorter motes, napalm / scorched-ground flames
 * The view never mutates sim state; everything here reads game state only.
 */

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);

function muzzleOf(t, out, fwd = null) {
  const s = t.stats || {};
  const f = fwd ?? s.muzzleForward ?? t.def.muzzleForward ?? 0.25;
  out.x = t.x + Math.cos(t.aim) * f;
  out.z = t.z + Math.sin(t.aim) * f;
  out.y = s.muzzleHeight ?? t.def.muzzleHeight ?? 0.9;
  return out;
}
const _mz = { x: 0, y: 0, z: 0 };

// reusable particle option objects (Particles.emit reads them synchronously)
const P = (o) => o;

// ====================================================================== fx kinds
/** flame jet: data { x, y, z, angle, spread (half-angle), range, color } */
const coneBody = P({ x: 0, y: 0, z: 0, count: 6, color: '#ffd54f', color2: '#e64a19', size: 0.16, life: 0.42, speed: 5, dir: { x: 1, y: 0, z: 0 }, cone: 0.5, gravity: -1.2, drag: 2.4, grow: 2.6 });
const coneGlow = P({ x: 0, y: 0, z: 0, count: 3, color: '#fff3c4', color2: '#ff6d00', size: 0.2, life: 0.3, speed: 5, dir: { x: 1, y: 0, z: 0 }, cone: 0.3, gravity: -1, drag: 2.4, grow: 1.6 });
const coneSmoke = P({ x: 0, y: 0, z: 0, count: 1, color: '#6d4c41', color2: '#3e2723', size: 0.3, life: 0.8, speed: 1.4, dir: { x: 1, y: 0.5, z: 0 }, cone: 0.6, gravity: -1.2, drag: 1.5, grow: 1.8 });
FxHandlers.cone = (fx, d) => {
  const range = d.range ?? 2;
  const spread = d.spread ?? 0.5;
  const a = d.angle ?? 0;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  // opaque flame body (reads well on bright terrain) ...
  const o = coneBody;
  o.x = d.x;
  o.y = d.y ?? 0.6;
  o.z = d.z;
  o.cone = Math.min(1.6, spread * 1.8);
  o.color2 = d.color || '#e64a19';
  o.speed = range * 3.1;
  o.size = 0.17 + range * 0.03;
  o.count = Math.round(4 + range * 2);
  o.dir.x = ca;
  o.dir.y = -0.08;
  o.dir.z = sa;
  fx.smoke.emit(o);
  // ... plus an additive glowing core
  const gl = coneGlow;
  gl.x = d.x;
  gl.y = o.y;
  gl.z = d.z;
  gl.cone = spread * 0.9;
  gl.speed = range * 2.6;
  gl.count = Math.round(2 + range);
  gl.dir.x = ca;
  gl.dir.y = -0.05;
  gl.dir.z = sa;
  fx.sparks.emit(gl);
  if (Math.random() < 0.3) {
    const s = coneSmoke;
    s.x = d.x + ca * range * 0.7;
    s.y = 0.55;
    s.z = d.z + sa * range * 0.7;
    s.dir.x = ca * 0.5;
    s.dir.z = sa * 0.5;
    fx.smoke.emit(s);
  }
};

/** railgun: data { from, to, color, width } */
FxHandlers.rail = (fx, d) => {
  const a = d.from;
  const b = d.to;
  const color = d.color || '#4dd0e1';
  const w = d.width ?? 1;
  const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 0.001;
  const dir = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(Y_AXIS, dir);
  const mid = new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  const mk = (radius, c, op, life, shrink, solid = false) => {
    const m = new THREE.Mesh(unitCyl(), solid ? solidMat(c, op) : additiveMat(c, op));
    m.position.copy(mid);
    m.quaternion.copy(q);
    m.scale.set(radius, len, radius);
    fx.addTransient(
      m,
      life,
      (o, t) => {
        o.material.opacity = op * (1 - t * t);
        const s = radius * (1 + t * shrink);
        o.scale.set(s, len, s);
      },
      { dispose: true },
    );
  };
  mk(0.022 * w, '#ffffff', 1, 0.3, -0.7);
  mk(0.045 * w, color, 0.8, 0.42, 0.6, true);
  mk(0.1 * w, color, 0.3, 0.55, 2.2);
  // sparks along the line + impact
  const n = Math.min(14, Math.round(len * 1.6));
  for (let i = 0; i < n; i++) {
    const t = Math.random();
    fx.sparks.emit({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, count: 2, color: '#ffffff', color2: color, size: 0.12, life: 0.45, speed: 1.2, drag: 3 });
  }
  fx.sparks.emit({ x: a.x, y: a.y, z: a.z, count: 14, color: '#ffffff', color2: color, size: 0.2, life: 0.3, speed: 3, dir: { x: dir.x, y: dir.y, z: dir.z }, cone: 0.8, drag: 4 });
  fx.smoke.emit({ x: a.x, y: a.y, z: a.z, count: 4, color: '#cfd8dc', color2: '#78909c', size: 0.3, life: 0.8, speed: 0.6, gravity: -0.5, grow: 1.5 });
  if (d.hits > 0) ring(fx, b.x, b.z, 0.5, color, 0.3, 0.1);
  fx.shake(0.05 * w);
};

/** gravity pulse: data { x, z, radius, color } — inward swirl */
FxHandlers.pull = (fx, d) => {
  const r = d.radius ?? 2;
  const c = d.color || '#8c9eff';
  // collapsing ring
  const m = new THREE.Mesh(RING_GEO(), solidMat(c, 0.75, true));
  m.rotation.x = -Math.PI / 2;
  m.position.set(d.x, 0.08, d.z);
  m.scale.setScalar(r);
  fx.addTransient(m, 0.55, (o, t) => {
    const k = 1 - t * t;
    o.scale.setScalar(0.05 + r * k);
    o.rotation.z += 0.08;
    o.material.opacity = 0.75 * (0.3 + 0.7 * (1 - t));
  });
  const m2 = new THREE.Mesh(RING_GEO(), additiveMat(c, 0.5));
  m2.rotation.x = -Math.PI / 2;
  m2.position.set(d.x, 0.06, d.z);
  fx.addTransient(m2, 0.7, (o, t) => {
    o.scale.setScalar(0.05 + r * 0.7 * (1 - t));
    o.material.opacity = 0.5 * (1 - t);
  });
  // inward spiralling motes
  const n = 22;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + Math.random() * 0.3;
    const rr = r * rand(0.7, 1);
    const tx = -Math.cos(a) + Math.sin(a) * 0.6; // inward + tangential
    const tz = -Math.sin(a) - Math.cos(a) * 0.6;
    fx.sparks.emit({ x: d.x + Math.cos(a) * rr, y: rand(0.15, 0.6), z: d.z + Math.sin(a) * rr, count: 1, color: '#ffffff', color2: c, size: 0.16, life: 0.55, speed: rr * 2.4, dir: { x: tx, y: 0, z: tz }, cone: 0.1, drag: 1.2 });
  }
  fx.sparks.emit({ x: d.x, y: 0.9, z: d.z, count: 10, color: '#ffffff', color2: c, size: 0.2, life: 0.4, speed: 0.8, drag: 2 });
};

/** coins: data { x, z, amount, small? } */
FxHandlers.goldBurst = (fx, d) => {
  const n = d.small ? 5 : Math.min(30, 8 + Math.round((d.amount || 10) / 3));
  fx.sparks.emit({ x: d.x, y: d.small ? 0.6 : 0.9, z: d.z, count: n, color: '#fff59d', color2: '#ffa000', size: d.small ? 0.13 : 0.17, life: 0.9, speed: d.small ? 1.6 : 2.4, up: 1.2, upBias: 0.8, gravity: 6, drag: 0.8 });
  if (!d.small) {
    ring(fx, d.x, d.z, 0.7, '#ffd54f', 0.45, 0.06);
    coinPop(fx, d.x, d.z, d.amount || 0);
  }
};

/** Plague Pit spread: data { x, y, z, radius } */
FxHandlers.plague = (fx, d) => {
  const r = d.radius ?? 1.5;
  fx.sparks.emit({ x: d.x, y: d.y ?? 0.4, z: d.z, count: 26, color: '#e6ff9e', color2: '#64dd17', size: 0.2, life: 0.7, speed: r * 2.2, up: 0.3, upBias: 0.1, gravity: 2, drag: 2.5 });
  fx.smoke.emit({ x: d.x, y: 0.3, z: d.z, count: 8, color: '#9ccc65', color2: '#33691e', size: 0.45, life: 1.1, speed: r * 0.8, gravity: -0.3, drag: 1.5, grow: 1.4 });
  ring(fx, d.x, d.z, r, '#76ff03', 0.5);
};

/** Earthshaker shockwave: data { x, z, radius, color } */
FxHandlers.quake = (fx, d) => {
  const r = d.radius ?? 1.8;
  ring(fx, d.x, d.z, r * 1.3, d.color || '#ffcc80', 0.6, 0.06);
  ring(fx, d.x, d.z, r * 0.8, '#ffffff', 0.4, 0.08);
  fx.smoke.emit({ x: d.x, y: 0.1, z: d.z, count: 16, color: '#bcaaa4', color2: '#6d4c41', size: 0.5, life: 1.0, speed: r * 2.2, up: 0.1, upBias: 0.05, drag: 3, grow: 1.2, spread: r * 0.3 });
  fx.smoke.emit({ x: d.x, y: 0.05, z: d.z, count: 10, color: '#8d6e63', color2: '#4e342e', size: 0.14, life: 0.8, speed: 3, up: 1.4, upBias: 0.6, gravity: 7, drag: 1 });
  fx.shake(0.3);
};

/** Inferno Core chain explosion accent: data { x, z, radius } */
FxHandlers.infernoBlast = (fx, d) => {
  fx.sparks.emit({ x: d.x, y: 0.3, z: d.z, count: 18, color: '#fff3c4', color2: '#ff3d00', size: 0.25, life: 0.6, speed: (d.radius ?? 1.2) * 2.5, up: 0.8, upBias: 0.4, gravity: 1.5, drag: 2.2 });
};

/** wrap the generic chain bolt: add a glow strand + hit flashes for tesla towers */
const baseChain = FxHandlers.chain;
FxHandlers.chain = (fx, d) => {
  baseChain?.(fx, d);
  if (!d.tower || !d.points?.length) return;
  const c = d.color || '#ffe95c';
  const pts = d.points;
  const w = d.width ?? 1;
  // second, wider faint strand for a thicker bolt
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    glowSegment(fx, a, b, c, 0.035 * w, 0.16);
  }
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    fx.sparks.emit({ x: p.x, y: p.y, z: p.z, count: i === 1 ? 8 : 4, color: '#ffffff', color2: c, size: 0.16 * w, life: 0.25, speed: 2.4, drag: 3 });
  }
  const s = pts[0];
  fx.sparks.emit({ x: s.x, y: s.y, z: s.z, count: 6, color: '#ffffff', color2: c, size: 0.18, life: 0.2, speed: 1.6 });
};

// ====================================================================== muzzle effects
const flashOpt = P({ x: 0, y: 0, z: 0, count: 4, color: '#ffffff', color2: '#ffcc80', size: 0.14, life: 0.18, speed: 1.4, dir: { x: 1, y: 0, z: 0 }, cone: 0.6, drag: 4 });
const puffOpt = P({ x: 0, y: 0, z: 0, count: 5, color: '#e0e0e0', color2: '#8d8d8d', size: 0.32, life: 0.8, speed: 1.1, dir: { x: 1, y: 0.2, z: 0 }, cone: 0.9, gravity: -0.5, drag: 2.5, grow: 1.6 });

function flash(fx, t, color, count = 4, size = 0.14, speed = 1.4, fwd = null) {
  muzzleOf(t, _mz, fwd);
  const o = flashOpt;
  o.x = _mz.x;
  o.y = _mz.y;
  o.z = _mz.z;
  o.dir.x = Math.cos(t.aim);
  o.dir.y = 0.1;
  o.dir.z = Math.sin(t.aim);
  o.count = count;
  o.color2 = color;
  o.size = size;
  o.speed = speed;
  fx.sparks.emit(o);
}

function puff(fx, t, count, size, dirY = 0.2, color = '#e0e0e0', fwd = null) {
  muzzleOf(t, _mz, fwd);
  const o = puffOpt;
  o.x = _mz.x;
  o.y = _mz.y;
  o.z = _mz.z;
  o.dir.x = Math.cos(t.aim);
  o.dir.y = dirY;
  o.dir.z = Math.sin(t.aim);
  o.count = count;
  o.size = size;
  o.color = color;
  fx.smoke.emit(o);
}

const MUZZLE = {
  ballista(fx, t) {
    flash(fx, t, t.branch === 'b' ? '#80deea' : '#ffe0a0', t.branch === 'a' ? 6 : 3, 0.1, 1.2);
    if (t.branch === 'b') puff(fx, t, 1, 0.2, 0.1, '#e0f7fa');
  },
  artillery(fx, t) {
    const mortar = t.type === 'mortar';
    const big = t.level >= 3 ? 1.3 : 1;
    if (mortar) {
      muzzleOf(t, _mz);
      fx.smoke.emit({ x: _mz.x, y: _mz.y + 0.1, z: _mz.z, count: Math.round(8 * big), color: '#efebe9', color2: '#8d6e63', size: 0.4 * big, life: 1.2, speed: 1.4, dir: { x: Math.cos(t.aim) * 0.6, y: 1, z: Math.sin(t.aim) * 0.6 }, cone: 0.8, gravity: -0.3, drag: 2, grow: 1.8 });
      fx.sparks.emit({ x: _mz.x, y: _mz.y + 0.1, z: _mz.z, count: 8, color: '#ffffff', color2: t.branch === 'a' ? '#ff6d00' : '#ffcc80', size: 0.22 * big, life: 0.22, speed: 2.4, dir: { x: Math.cos(t.aim) * 0.5, y: 1, z: Math.sin(t.aim) * 0.5 }, cone: 0.7, drag: 4 });
      fx.shake(t.branch === 'b' ? 0.14 : 0.06);
    } else {
      flash(fx, t, '#ffcc66', 8, 0.2 * big, 2.6, 0.55);
      puff(fx, t, Math.round(6 * big), 0.34 * big, 0.25, '#e0e0e0', 0.55);
      if (t.branch === 'b') fx.shake(0.05);
    }
  },
  frost(fx, t) {
    muzzleOf(t, _mz, 0.1);
    fx.sparks.emit({ x: _mz.x, y: _mz.y, z: _mz.z, count: 6, color: '#ffffff', color2: '#8fe3ff', size: 0.12, life: 0.35, speed: 1, drag: 2 });
  },
  venom(fx, t) {
    muzzleOf(t, _mz);
    const c = t.branch === 'b' ? '#e6ff3d' : '#8cff5a';
    fx.sparks.emit({ x: _mz.x, y: _mz.y, z: _mz.z, count: 5, color: c, color2: '#33691e', size: 0.1, life: 0.5, speed: 1.3, dir: { x: Math.cos(t.aim), y: 0.6, z: Math.sin(t.aim) }, cone: 0.9, gravity: 5, drag: 1 });
  },
  rocket(fx, t) {
    muzzleOf(t, _mz, -0.15);
    const big = t.branch === 'b';
    fx.smoke.emit({ x: _mz.x, y: _mz.y, z: _mz.z, count: big ? 14 : 3, color: '#f5f5f5', color2: '#9e9e9e', size: big ? 0.5 : 0.28, life: big ? 1.4 : 0.7, speed: big ? 1.8 : 0.9, dir: { x: -Math.cos(t.aim), y: 0.3, z: -Math.sin(t.aim) }, cone: 1.2, gravity: -0.3, drag: 2, grow: 1.6 });
    fx.sparks.emit({ x: _mz.x, y: _mz.y, z: _mz.z, count: big ? 10 : 3, color: '#fff3c4', color2: '#ff6d00', size: big ? 0.26 : 0.14, life: 0.25, speed: 1.5, drag: 3 });
    if (big) fx.shake(0.12);
  },
  chain(fx, t) {
    // the bolt + sparks come from the 'chain' fx
  },
  rail(fx, t) {
    // the 'rail' fx draws everything
  },
  beam(fx, t) {
    muzzleOf(t, _mz, 0.05);
    fx.sparks.emit({ x: _mz.x, y: _mz.y, z: _mz.z, count: 8, color: '#ffffff', color2: t.branch === 'b' ? '#ffe082' : '#d29bff', size: 0.16, life: 0.35, speed: 1.4, drag: 3 });
  },
  flame(fx, t) {},
  vortex(fx, t) {},
};

GameEventFx.towerFired = (fx, { tower: t }) => {
  const h = MUZZLE[t.def.behavior];
  if (h) return h(fx, t);
  flash(fx, t, t.def.color || '#ffffff', 3, 0.12, 1);
};

// ====================================================================== helpers
/**
 * normal-blended translucent material (reads better than additive on bright terrain).
 * flat: the mesh is a flat disc/ring, so both faces can go in one pass (closed shapes keep three's
 * back-then-front ordering).
 */
function solidMat(color, opacity, flat = false) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: flat });
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);
let _unitCyl = null;
/** unit cylinder along +Y centred at the origin (radius 1, height 1) */
function unitCyl() {
  if (!_unitCyl) {
    _unitCyl = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    _unitCyl.userData.shared = true;
  }
  return _unitCyl;
}
let _ringGeo = null;
function RING_GEO() {
  if (!_ringGeo) {
    _ringGeo = new THREE.RingGeometry(0.88, 1, 40);
    _ringGeo.userData.shared = true;
  }
  return _ringGeo;
}

const _v = new THREE.Vector3();
function glowSegment(fx, a, b, color, radius, life) {
  const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 0.001;
  // pooled mesh + material (fxkit 'addCyl'): chain lightning spawns several of these per shot
  const m = fx.spawn('addCyl', life, (o, t) => {
    o.material.opacity = 0.55 * (1 - t);
  });
  m.material.color.set(color);
  m.material.opacity = 0.55;
  m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  _v.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
  m.quaternion.setFromUnitVectors(Y_AXIS, _v);
  m.scale.set(radius, len, radius);
}

let _coinGeo = null;
let _coinMat = null;
function coinPop(fx, x, z, amount) {
  if (!_coinGeo) {
    _coinGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.025, 12).rotateX(Math.PI / 2);
    _coinGeo.userData.shared = true;
    _coinMat = new THREE.MeshStandardMaterial({ color: '#ffd54f', emissive: '#ffb300', emissiveIntensity: 0.9, metalness: 0.7, roughness: 0.3 });
    _coinMat.userData.shared = true;
  }
  const n = Math.min(5, 1 + Math.floor(amount / 20));
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(_coinGeo, _coinMat);
    const vx = rand(-0.8, 0.8);
    const vz = rand(-0.8, 0.8);
    const vy = rand(2.6, 3.6);
    const spin = rand(8, 14);
    m.position.set(x, 0.8, z);
    fx.addTransient(m, 0.9, (o, t, dt) => {
      const tt = t * 0.9;
      o.position.set(x + vx * tt, 0.8 + vy * tt - 4.5 * tt * tt, z + vz * tt);
      o.rotation.y += dt * spin;
      o.scale.setScalar(t > 0.75 ? (1 - t) * 4 : 1);
    });
  }
}

// ====================================================================== per-frame modules
/** Prism beams: one pooled beam (core + glow + impact glow) per active beam */
const BEAM_COLORS = {
  default: ['#d29bff'],
  a: ['#ff4fd8', '#4fe3ff', '#ffd54f'],
  b: ['#ffe082'],
};
const beamSpark = P({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#d29bff', size: 0.14, life: 0.3, speed: 1.6, drag: 3 });

function makeBeam(scene) {
  const g = new THREE.Group();
  const core = new THREE.Mesh(unitCyl(), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
  const outer = new THREE.Mesh(unitCyl(), new THREE.MeshBasicMaterial({ color: '#d29bff', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  const hit = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#d29bff', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(core, outer);
  scene.add(g, hit);
  g.visible = false;
  hit.visible = false;
  return { g, core, outer, hit, color: '' };
}

FxModules.push({
  name: 'towerBeams',
  init(fx) {
    fx.state.towerBeams = { pool: [] };
  },
  update(fx, dt) {
    const st = fx.state.towerBeams;
    const game = fx.game;
    const views = fx.views;
    let n = 0;
    const now = game.time;
    for (const t of game.towers) {
      if (t.def.behavior !== 'beam') continue;
      const s = t.state;
      if (!s.beams || s.beamTime == null || now - s.beamTime > 0.1 || t.disabled) continue;
      // origin: the crystal (model turret) world position, else the muzzle
      const model = views?.towerModel(t.id);
      const turret = model?.userData.turret;
      if (turret) {
        turret.getWorldPosition(_a);
      } else {
        muzzleOf(t, _mz, 0.05);
        _a.set(_mz.x, _mz.y, _mz.z);
      }
      const palette = BEAM_COLORS[t.branch] || BEAM_COLORS.default;
      const solar = t.branch === 'b';
      for (let i = 0; i < s.beams.length; i++) {
        const b = s.beams[i];
        const e = b.target;
        if (!e || !e.alive) continue;
        let B = st.pool[n];
        if (!B) B = st.pool[n] = makeBeam(fx.scene);
        n++;
        const color = palette[i % palette.length];
        if (B.color !== color) {
          B.color = color;
          B.outer.material.color.set(color);
          B.hit.material.color.set(color);
        }
        const ramp = b.ramp || 0;
        _b.set(e.x, e.flying ? FLY_HEIGHT : 0.35 * Math.max(0.7, e.size || 1), e.z);
        const len = _a.distanceTo(_b) || 0.001;
        _dir.subVectors(_b, _a).normalize();
        B.g.position.addVectors(_a, _b).multiplyScalar(0.5);
        B.g.quaternion.setFromUnitVectors(Y_AXIS, _dir);
        const flick = 0.85 + Math.random() * 0.3;
        const w = (solar ? 0.026 : 0.018) * (1 + ramp * (solar ? 1.8 : 1.0)) * flick;
        B.core.scale.set(w * 0.5, len, w * 0.5);
        B.outer.scale.set(w * 1.5, len, w * 1.5);
        B.core.material.opacity = 0.55 + ramp * 0.35;
        B.outer.material.opacity = 0.22 + ramp * 0.3;
        B.g.visible = true;
        B.hit.visible = true;
        B.hit.position.copy(_b);
        B.hit.scale.setScalar((0.07 + ramp * 0.1) * flick * (solar ? 1.4 : 1));
        if (Math.random() < 0.5 + ramp * 0.5) {
          beamSpark.x = _b.x;
          beamSpark.y = _b.y;
          beamSpark.z = _b.z;
          beamSpark.color2 = color;
          beamSpark.size = 0.12 + ramp * 0.1;
          fx.sparks.emit(beamSpark);
        }
      }
    }
    for (let i = n; i < st.pool.length; i++) {
      st.pool[i].g.visible = false;
      st.pool[i].hit.visible = false;
    }
  },
  dispose(fx) {
    const st = fx.state.towerBeams;
    if (!st) return;
    for (const B of st.pool) {
      fx.scene.remove(B.g, B.hit);
      B.core.material.dispose();
      B.outer.material.dispose();
      B.hit.material.dispose();
      B.hit.geometry.dispose();
    }
    st.pool.length = 0;
  },
});
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();

/** projectile trails (visual.fxTrail) */
const TRAILS = {
  smoke: { sys: 'smoke', spacing: 0.16, o: P({ x: 0, y: 0, z: 0, count: 1, color: '#eeeeee', color2: '#9e9e9e', size: 0.2, life: 0.6, speed: 0.15, gravity: -0.3, drag: 1, grow: 1.5 }), spark: P({ x: 0, y: 0, z: 0, count: 1, color: '#fff3c4', color2: '#ff6d00', size: 0.13, life: 0.15, speed: 0.3 }) },
  fire: { sys: 'sparks', spacing: 0.1, o: P({ x: 0, y: 0, z: 0, count: 1, color: '#fff3c4', color2: '#ff3d00', size: 0.26, life: 0.4, speed: 0.4, gravity: -0.6, drag: 1.2, grow: 0.8 }), smoke: P({ x: 0, y: 0, z: 0, count: 1, color: '#5d4037', color2: '#212121', size: 0.3, life: 0.9, speed: 0.2, gravity: -0.4, grow: 1.6 }) },
  fuse: { sys: 'sparks', spacing: 0.22, o: P({ x: 0, y: 0, z: 0, count: 1, color: '#fff59d', color2: '#ff9100', size: 0.08, life: 0.3, speed: 0.6, gravity: 2, drag: 1 }) },
  streak: { sys: 'sparks', spacing: 0.12, o: P({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#4dd0e1', size: 0.1, life: 0.25, speed: 0.05, drag: 1 }) },
  toxic: { sys: 'sparks', spacing: 0.25, o: P({ x: 0, y: 0, z: 0, count: 1, color: '#ccff90', color2: '#33691e', size: 0.09, life: 0.45, speed: 0.3, gravity: 3, drag: 1 }) },
  frost: { sys: 'sparks', spacing: 0.22, o: P({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#8fe3ff', size: 0.08, life: 0.35, speed: 0.2, drag: 1 }) },
};

FxModules.push({
  name: 'towerTrails',
  update(fx, dt) {
    if (dt <= 0) return;
    for (const p of fx.game.projectiles) {
      if (!p.alive) continue;
      const kind = p.visual?.fxTrail;
      if (!kind) continue;
      const T = TRAILS[kind];
      if (!T) continue;
      const sp = Math.hypot(p.vx, p.vy, p.vz);
      let k = (sp * dt) / T.spacing;
      let count = Math.floor(k);
      if (Math.random() < k - count) count++;
      if (!count) continue;
      const o = T.o;
      o.x = p.x - p.vx * dt * 0.5;
      o.y = p.y - p.vy * dt * 0.5;
      o.z = p.z - p.vz * dt * 0.5;
      o.count = Math.min(4, count);
      fx[T.sys].emit(o);
      if (T.spark) {
        T.spark.x = o.x;
        T.spark.y = o.y;
        T.spark.z = o.z;
        fx.sparks.emit(T.spark);
      }
      if (T.smoke && Math.random() < 0.5) {
        T.smoke.x = o.x;
        T.smoke.y = o.y;
        T.smoke.z = o.z;
        fx.smoke.emit(T.smoke);
      }
    }
  },
});

/** ambient tower auras + napalm flames */
const snowOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#b3e5fc', size: 0.1, life: 1.1, speed: 0.6, dir: { x: 0, y: -0.3, z: 0 }, cone: 2, drag: 0.6 });
const moteOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#fff8e1', color2: '#ffb300', size: 0.09, life: 1.2, speed: 0.25, dir: { x: 0, y: 1, z: 0 }, cone: 0.4, drag: 0.3 });
const buffOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#b388ff', size: 0.1, life: 0.9, speed: 0.5, dir: { x: 0, y: 1, z: 0 }, cone: 0.3, drag: 0.5, spread: 0.25 });
const BEACON_COLORS = { a: '#ff7043', b: '#4fc3f7' };
const fireOpt = P({ x: 0, y: 0, z: 0, count: 1, color: '#fff3c4', color2: '#ff3d00', size: 0.24, life: 0.5, speed: 0.7, dir: { x: 0, y: 1, z: 0 }, cone: 0.5, gravity: -0.8, drag: 1.5, grow: 0.6 });
const emberSmoke = P({ x: 0, y: 0, z: 0, count: 1, color: '#4e342e', color2: '#212121', size: 0.3, life: 1, speed: 0.3, dir: { x: 0, y: 1, z: 0 }, cone: 0.4, gravity: -0.5, grow: 1.5 });

FxModules.push({
  name: 'towerAuras',
  update(fx, dt) {
    if (dt <= 0) return;
    const game = fx.game;
    const now = game.time;
    for (const t of game.towers) {
      const s = t.stats;
      if (t.disabled) continue;
      if (s.aura && t.state.auraTime != null && now - t.state.auraTime < 0.7) {
        // blizzard: snow whirling inside the range
        const n = Math.random() < dt * 40 ? 2 : 0;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * TAU;
          const r = Math.sqrt(Math.random()) * s.range;
          snowOpt.x = t.x + Math.cos(a) * r;
          snowOpt.z = t.z + Math.sin(a) * r;
          snowOpt.y = rand(0.3, 1.6);
          snowOpt.dir.x = -Math.sin(a) * 1.5;
          snowOpt.dir.z = Math.cos(a) * 1.5;
          fx.sparks.emit(snowOpt);
        }
      } else if (t.def.behavior === 'support' && Math.random() < dt * 2.2) {
        // motes rising from the towers this beacon empowers (same range test as the sim)
        const r2 = ((s.range || 0) + 0.05) ** 2;
        buffOpt.color2 = BEACON_COLORS[t.branch] || '#b388ff';
        for (const o of game.towers) {
          if (o === t || o.def.behavior === 'support' || o.def.behavior === 'economy') continue;
          if ((o.x - t.x) ** 2 + (o.z - t.z) ** 2 > r2) continue;
          buffOpt.x = o.x;
          buffOpt.y = 0.35;
          buffOpt.z = o.z;
          fx.sparks.emit(buffOpt);
        }
      } else if (s.timeField > 0 && Math.random() < dt * 12) {
        const a = Math.random() * TAU;
        const r = Math.sqrt(Math.random()) * s.range;
        moteOpt.x = t.x + Math.cos(a) * r;
        moteOpt.z = t.z + Math.sin(a) * r;
        moteOpt.y = 0.1;
        fx.sparks.emit(moteOpt);
      }
    }
    for (const z of game.zones) {
      if (!z.alive || z.visual?.kind !== 'napalm') continue;
      const life = z.duration > 0 ? z.age / z.duration : 0;
      const rate = z.radius * z.radius * 30 * (1 - life * 0.6);
      let n = Math.floor(rate * dt);
      if (Math.random() < rate * dt - n) n++;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU;
        const r = Math.sqrt(Math.random()) * z.radius * 0.9;
        fireOpt.x = z.x + Math.cos(a) * r;
        fireOpt.z = z.z + Math.sin(a) * r;
        fireOpt.y = 0.05;
        fireOpt.size = 0.18 + Math.random() * 0.14;
        fx.sparks.emit(fireOpt);
      }
      if (Math.random() < dt * 3 * z.radius) {
        emberSmoke.x = z.x + rand(-0.4, 0.4) * z.radius;
        emberSmoke.z = z.z + rand(-0.4, 0.4) * z.radius;
        emberSmoke.y = 0.3;
        fx.smoke.emit(emberSmoke);
      }
    }
  },
});
