/**
 * FX module (effects): the generic, reusable effect vocabulary of the game.
 *
 * fx kinds:   explosion nova beam chain lightning shake text flash heal summon blink portal meteor heroStrike
 *             (heal/summon/blink are fallbacks: enemyFx.js registers richer versions after this module)
 * game events: projectileHit enemyDamaged goldChanged towerBuilt towerUpgraded towerSold enemyLeaked bossSpawn
 *             heroLevelUp towerFired (generic muzzle, overridden by towerFx)
 * sub-modules: statusFx.js (status visuals + hit flash / tint material variants)
 *              deathFx.js  (deaths scaled by size, boss death sequence, kill combos)
 *
 * Reusable building blocks (exported for other FX modules):
 *   explosion(fx, x, y, z, radius, color, opts)  fireball + flare + embers + debris + smoke + shock ring + scorch
 *   fireball(fx, x, y, z, size, color, life)      faceted heat-ramped fireball mesh (pooled)
 *   flare(fx, x, y, z, size, color, life, rays)   camera-facing glow / star flare (pooled)
 *   shockwave(fx, x, z, radius, color, life, y)   sharp expanding ground shock front (pooled)
 *   groundGlow(fx, x, z, radius, color, life, o)  soft additive ground disc that fades in/out (pooled)
 *   crackle(fx, points, color, life, o)            crackling multi-segment lightning with branches (pooled ribbon)
 *   skyBolt(fx, x, z, color, o)                   lightning strike from the sky
 *   muzzleFlash(fx, x, y, z, dirX, dirZ, color, size)
 */
import { Object3D as THREE_Object } from 'three';
import { FxHandlers, GameEventFx, ring, beam, yOf } from './Fx.js';
import { ScreenFx } from '../Renderer.js';
import { rgb, jagged } from './fxkit.js';
import { DAMAGE_TYPE_INFO } from '../../sim/constants.js';
import './statusFx.js';
import './deathFx.js';

const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ====================================================================== building blocks
/** camera-facing glow flare. rays: add a 4-point star */
export function flare(fx, x, y, z, size, color, life = 0.2, rays = false, bright = 1.2) {
  const m = fx.spawn('bill', life, (o, t) => {
    o.quaternion.copy(fx.camera.quaternion);
    const k = t < 0.25 ? 0.6 + (t / 0.25) * 0.4 : 1 + (t - 0.25) * 0.3;
    o.scale.setScalar(size * k);
    o.material.uniforms.uOpacity.value = t < 0.25 ? 1 : 1 - (t - 0.25) / 0.75;
  });
  const u = m.material.uniforms;
  u.uColor.value.copy(rgb(color));
  u.uMode.value = rays ? 1 : 0;
  u.uBright.value = bright;
  u.uOpacity.value = 1;
  u.uRot.value = Math.random() * TAU;
  m.position.set(x, y, z);
  m.quaternion.copy(fx.camera.quaternion);
  m.scale.setScalar(size * 0.6);
  return m;
}

const HOT = '#ffe7a3';
const SOOT = '#2a2420';
/** faceted fireball that swells, rises a little, cools from white-hot to soot and fades */
export function fireball(fx, x, y, z, size, color = '#ff8a1f', life = 0.6, cool = SOOT) {
  const spin = rand(-1.5, 1.5);
  const m = fx.spawn('fireball', life, (o, t, dt) => {
    const e = Math.min(1, t / 0.3);
    const k = 1 - (1 - e) * (1 - e) * (1 - e);
    o.scale.setScalar(size * (0.25 + 0.75 * k + 0.12 * t));
    o.position.y = y + t * size * 0.5;
    o.rotation.y += spin * dt;
    const u = o.material.uniforms;
    u.uHeat.value = 1.3 * Math.pow(1 - t, 1.3);
    u.uDissolve.value = t < 0.22 ? 0 : Math.min(1, (t - 0.22) / 0.68);
  });
  const u = m.material.uniforms;
  u.uHot.value.copy(rgb(HOT));
  u.uMid.value.copy(rgb(color));
  u.uCool.value.copy(rgb(cool));
  u.uHeat.value = 1.45;
  u.uOpacity.value = 0.92;
  u.uDissolve.value = 0;
  u.uSeed.value = Math.random() * 50;
  m.position.set(x, y, z);
  m.rotation.set(rand(0, TAU), rand(0, TAU), 0);
  m.scale.setScalar(size * 0.25);
  return m;
}

/** sharp expanding ground shock front with a faint trail */
export function shockwave(fx, x, z, radius, color = '#ffffff', life = 0.4, y = 0.04) {
  const m = fx.spawn('groundAdd', life, (o, t) => {
    const k = 1 - (1 - t) * (1 - t);
    const r = 0.15 + radius * k;
    o.scale.set(r, 1, r);
    const uu = o.material.uniforms;
    uu.uOpacity.value = (1 - t) * (1 - t * 0.5);
    uu.uThick.value = clamp(0.16 / Math.max(0.25, r), 0.04, 0.4);
  });
  const u = m.material.uniforms;
  u.uMode.value = 4;
  u.uColor.value.copy(rgb(color));
  u.uBright.value = 1.6;
  u.uOpacity.value = 1;
  u.uThick.value = 0.3;
  m.position.set(x, y, z);
  m.scale.set(0.15, 1, 0.15);
  return m;
}

/** soft glowing ground disc: fades in quickly, holds, fades out. o: { opacity, grow, pulse, mode, additive } */
export function groundGlow(fx, x, z, radius, color, life, o = {}) {
  const op = o.opacity ?? 0.6;
  const pulse = o.pulse || 0;
  const grow = !!o.grow;
  const m = fx.spawn(o.additive === false ? 'groundNorm' : 'groundAdd', life, (mm, t, dt) => {
    const fade = t < 0.12 ? t / 0.12 : t > 0.6 ? (1 - t) / 0.4 : 1;
    const uu = mm.material.uniforms;
    uu.uOpacity.value = op * fade * (pulse ? 0.7 + 0.3 * Math.sin(t * life * pulse) : 1);
    uu.uTime.value += dt;
    const r = grow ? radius * (0.2 + 0.8 * Math.min(1, t * 1.6)) : radius;
    mm.scale.set(r, 1, r);
    if (o.spin) mm.rotation.y += o.spin * dt;
  });
  const u = m.material.uniforms;
  u.uMode.value = o.mode ?? 0;
  u.uColor.value.copy(rgb(color));
  u.uColor2.value.copy(rgb(o.color2 || color));
  u.uBright.value = o.bright ?? 1.2;
  u.uOpacity.value = 0;
  u.uTime.value = 0;
  u.uThick.value = o.thick ?? 0.12;
  u.uInner.value = o.inner ?? 0;
  m.position.set(x, o.y ?? 0.03, z);
  m.scale.set(radius, 1, radius);
  return m;
}

/** big impact explosion. opts: { noDecal, noShake, debris (css color), smoke (0..2), light (bool) } */
export function explosion(fx, x, y, z, radius = 1, color = '#ff8a1f', opts = {}) {
  const r = clamp(radius, 0.25, 7);
  const air = y > 0.9;
  const big = r >= 1.3;
  // fireball body (budgeted: many artillery shells at 3x speed stay cheap)
  if (fx.budget(big ? 2 : 1)) {
    fireball(fx, x, y + 0.08, z, 0.16 + r * 0.24, color, 0.4 + r * 0.08);
    if (big && fx.budget(1)) {
      fireball(fx, x + rand(-0.35, 0.35) * r, y + 0.1, z + rand(-0.35, 0.35) * r, 0.12 + r * 0.14, color, 0.34 + r * 0.06);
    }
  }
  flare(fx, x, y + 0.25, z, 0.25 + r * 0.32, color, 0.12 + r * 0.03, big, 1.3);
  // embers
  fx.sparks.emit({ x, y: y + 0.15, z, count: 8 + r * 12, color: '#fff3c4', color2: color, size: 0.08 + r * 0.025, life: 0.55 + r * 0.08, speed: 2.6 + r * 2, up: 0.9, upBias: 0.35, gravity: 6, drag: 1.4, shape: 'ember', bright: 1.8 });
  // hot core puff
  fx.sparks.emit({ x, y: y + 0.2, z, count: 3 + r * 3, color: color, color2: color, size: 0.18 + r * 0.08, life: 0.25, speed: 1.2 + r * 0.6, drag: 3.5, bright: 1 });
  // debris chunks
  fx.smoke.emit({ x, y: y + 0.1, z, count: 3 + r * 4, color: opts.debris || '#4a4038', color2: '#2a2420', size: 0.07 + r * 0.025, life: 0.85, speed: 2.4 + r * 1.4, up: 1.2, upBias: 0.6, gravity: 9.5, drag: 0.6, shape: 'chunk' });
  // smoke
  const sm = opts.smoke ?? 1;
  if (sm > 0) {
    fx.smoke.emit({ x, y: y + 0.25, z, count: (4 + r * 5) * sm, color: '#776d64', color2: '#2f2a26', size: 0.35 + r * 0.2, life: 1.3 + r * 0.2, speed: 0.6 + r * 0.35, spread: r * 0.3, up: 0.5, upBias: 0.45, gravity: -0.55, drag: 2, grow: 1.5, shape: 'smoke', fadeIn: 0.3 });
  }
  if (!air) {
    shockwave(fx, x, z, r * 1.2, color, 0.32 + r * 0.05);
    if (big) ring(fx, x, z, r * 1.3, color, 0.4, 0.06);
    if (!opts.noDecal && fx.budget(0.5)) fx.decals.add(x, z, 0.35 + r * 0.55, '#16110d', 0, 6 + r * 2, 0.5 + Math.min(0.25, r * 0.08));
  }
  if (opts.light !== false && r >= 0.9) fx.light(x, y + 0.6, z, color, 1 + r * 1.2, 2 + r * 1.6, 0.25 + r * 0.05);
  if (big && !opts.noShake) fx.shake(0.07 * r);
}

const _crackBuf = new Float32Array(33 * 3);
const _branchBuf = new Float32Array(9 * 3);
/**
 * crackling lightning through points: main jagged bolt + short branches, re-jagged every ~40ms.
 * o: { width (0.05), jag (0.25), branches (0..1 chance per segment), flicker (true) }
 */
export function crackle(fx, points, color, life = 0.2, o = {}) {
  if (!points || points.length < 2) return null;
  const n = Math.min(points.length, 12);
  const pts = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = points[i];
    pts[i * 3] = p.x;
    pts[i * 3 + 1] = p.y ?? 0.5;
    pts[i * 3 + 2] = p.z;
  }
  const w = o.width ?? 0.05;
  const jag = o.jag ?? 0.25;
  const branchChance = o.branches ?? 0.6;
  let acc = 1;
  const draw = (rib) => {
    rib.begin(fx.camera.position);
    for (let i = 0; i < n - 1; i++) {
      const ax = pts[i * 3];
      const ay = pts[i * 3 + 1];
      const az = pts[i * 3 + 2];
      const bx = pts[i * 3 + 3];
      const by = pts[i * 3 + 4];
      const bz = pts[i * 3 + 5];
      const len = Math.hypot(bx - ax, by - ay, bz - az);
      const depth = len > 3 ? 4 : len > 1.2 ? 3 : 2;
      const cnt = jagged(_crackBuf, ax, ay, az, bx, by, bz, Math.min(0.7, jag + len * 0.07), depth);
      rib.line(_crackBuf, cnt, w);
      if (Math.random() < branchChance && cnt > 3) {
        const k = 1 + ((Math.random() * (cnt - 2)) | 0);
        const sx = _crackBuf[k * 3];
        const sy = _crackBuf[k * 3 + 1];
        const sz = _crackBuf[k * 3 + 2];
        const bl = rand(0.25, 0.55) * Math.min(1.5, len * 0.5 + 0.4);
        const ex = sx + (bx - ax) * 0.25 + rand(-1, 1) * bl;
        const ey = sy + rand(-0.6, 0.3) * bl;
        const ez = sz + (bz - az) * 0.25 + rand(-1, 1) * bl;
        const bc = jagged(_branchBuf, sx, sy, sz, ex, ey, ez, bl * 0.4, 2);
        rib.line(_branchBuf, bc, w * 0.55, 0.7);
      }
    }
    rib.end();
  };
  const m = fx.spawn('ribbon', life, (rib, t, dt) => {
    acc += dt;
    if (acc > 0.04) {
      acc = 0;
      draw(rib);
    }
    const flick = o.flicker === false ? 1 : 0.6 + Math.random() * 0.4;
    rib.material.uniforms.uOpacity.value = (1 - t * t) * flick;
  });
  const u = m.material.uniforms;
  u.uColor.value.copy(rgb(color));
  u.uCore.value = 1;
  u.uBright.value = 2;
  u.uOpacity.value = 1;
  draw(m);
  return m;
}

const _skyBuf = new Float32Array(33 * 3);
/** lightning strike from the sky at (x, z). o: { radius, width, branches } */
export function skyBolt(fx, x, z, color = '#fff59d', o = {}) {
  const sx = x + rand(-1.2, 1.2);
  const sz = z + rand(-1.2, 1.2);
  const top = 10;
  const w = o.width ?? 0.09;
  const nb = o.branches ?? 2;
  const branches = [];
  for (let i = 0; i < nb; i++) branches.push({ k: rand(0.25, 0.7), dx: rand(-1.6, 1.6), dz: rand(-1.6, 1.6), dy: rand(1.5, 3) });
  let acc = 1;
  const draw = (rib) => {
    rib.begin(fx.camera.position);
    const cnt = jagged(_skyBuf, sx, top, sz, x, 0.05, z, 1.4, 5);
    rib.line(_skyBuf, cnt, w);
    for (const b of branches) {
      const i = Math.floor(b.k * (cnt - 1));
      const px = _skyBuf[i * 3];
      const py = _skyBuf[i * 3 + 1];
      const pz = _skyBuf[i * 3 + 2];
      const bc = jagged(_branchBuf, px, py, pz, px + b.dx, Math.max(0.2, py - b.dy), pz + b.dz, 0.6, 3);
      rib.line(_branchBuf, bc, w * 0.5, 0.8);
    }
    rib.end();
  };
  const life = 0.32;
  const m = fx.spawn('ribbon', life, (rib, t, dt) => {
    acc += dt;
    if (acc > 0.07) {
      acc = 0;
      draw(rib);
    }
    // strobe: bright, dip, bright, fade
    const s = t < 0.2 ? 1 : t < 0.32 ? 0.25 : t < 0.5 ? 0.95 : 1 - (t - 0.5) / 0.5;
    rib.material.uniforms.uOpacity.value = s;
  });
  const u = m.material.uniforms;
  u.uColor.value.copy(rgb(color));
  u.uCore.value = 1.2;
  u.uBright.value = 2.4;
  u.uOpacity.value = 1;
  draw(m);
  return m;
}

const muzzleOpt = { x: 0, y: 0, z: 0, count: 4, color: '#ffffff', color2: '#ffcc80', size: 0.12, life: 0.16, speed: 1.6, dir: { x: 1, y: 0, z: 0 }, cone: 0.5, drag: 4, shape: 'star', bright: 1.6 };
/** generic muzzle flash: small flare + forward sparks */
export function muzzleFlash(fx, x, y, z, dx, dz, color = '#ffcc80', size = 1) {
  if (fx.budget(0.25)) flare(fx, x, y, z, 0.2 * size, color, 0.08, true, 1.6);
  const o = muzzleOpt;
  o.x = x;
  o.y = y;
  o.z = z;
  o.dir.x = dx;
  o.dir.y = 0.08;
  o.dir.z = dz;
  o.color2 = color;
  o.size = 0.1 * size;
  o.count = 3 + size * 2;
  fx.sparks.emit(o);
}

// ====================================================================== fx kinds
FxHandlers.explosion = (fx, d) => explosion(fx, d.x, d.y ?? 0.2, d.z, d.radius ?? 1, d.color || '#ff8a1f', d);

FxHandlers.nova = (fx, d) => {
  const r = d.radius ?? 2;
  const c = d.color || '#8fe3ff';
  groundGlow(fx, d.x, d.z, r * 0.9, c, 0.45, { opacity: 0.4, bright: 1.2 });
  shockwave(fx, d.x, d.z, r, c, 0.45);
  ring(fx, d.x, d.z, r * 0.7, '#ffffff', 0.35, 0.06);
  flare(fx, d.x, 0.5, d.z, 0.3 + r * 0.1, c, 0.2, true);
  fx.sparks.emit({ x: d.x, y: 0.25, z: d.z, count: 24 + r * 10, color: '#ffffff', color2: c, size: 0.13, life: 0.6, speed: r * 3, up: 0.08, upBias: 0.04, drag: 3.2, shape: 'star', bright: 1.5 });
  fx.sparks.emit({ x: d.x, y: 0.3, z: d.z, count: 10 + r * 4, color: c, color2: c, size: 0.25, life: 0.5, speed: r * 1.6, up: 0.4, upBias: 0.3, drag: 2.5 });
  fx.light(d.x, 0.8, d.z, c, 2, r * 2, 0.3);
  if (r >= 2.5) fx.shake(0.12);
};

FxHandlers.beam = (fx, d) => {
  const c = d.color || '#ffffff';
  beam(fx, d.from, d.to, c, d.width ?? 0.05, d.duration ?? 0.12);
  const to = d.to;
  fx.sparks.emit({ x: to.x, y: to.y ?? 0.5, z: to.z, count: 4, color: '#ffffff', color2: c, size: 0.1, life: 0.25, speed: 1.6, drag: 3, shape: 'star', bright: 1.5 });
  if (fx.budget(0.25)) flare(fx, to.x, to.y ?? 0.5, to.z, 0.3, c, Math.min(0.2, d.duration ?? 0.12));
};

FxHandlers.chain = (fx, d) => {
  const pts = d.points;
  if (!pts || pts.length < 2) return;
  const c = d.color || '#ffe95c';
  const w = d.width ?? 1;
  crackle(fx, pts, c, d.duration ?? 0.2, { width: 0.045 * w, jag: 0.22, branches: 0.65 });
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    fx.sparks.emit({ x: p.x, y: p.y ?? 0.5, z: p.z, count: 5, color: '#ffffff', color2: c, size: 0.11, life: 0.28, speed: 2.2, drag: 3, shape: 'star', bright: 1.6 });
    if (i <= 3 && fx.budget(0.25)) flare(fx, p.x, p.y ?? 0.5, p.z, 0.25 * w, c, 0.12);
  }
};

FxHandlers.lightning = (fx, d) => {
  const r = d.radius ?? 1.5;
  const c = d.color || '#fff59d';
  skyBolt(fx, d.x, d.z, c, { width: 0.07 + r * 0.015 });
  groundGlow(fx, d.x, d.z, r, c, 0.5, { opacity: 0.4, bright: 1.2 });
  shockwave(fx, d.x, d.z, r * 1.1, c, 0.4);
  flare(fx, d.x, 0.35, d.z, 0.4 + r * 0.12, c, 0.2, true, 1.4);
  fx.sparks.emit({ x: d.x, y: 0.2, z: d.z, count: 24 + r * 6, color: '#ffffff', color2: c, size: 0.12, life: 0.45, speed: 3.5 + r, up: 0.6, upBias: 0.3, gravity: 3, drag: 2.5, shape: 'star', bright: 1.7 });
  fx.smoke.emit({ x: d.x, y: 0.15, z: d.z, count: 5, color: '#9e9e9e', color2: '#424242', size: 0.4, life: 1, speed: 0.6, gravity: -0.4, grow: 1.4, shape: 'smoke' });
  if (fx.budget(0.5)) fx.decals.add(d.x, d.z, 0.3 + r * 0.35, '#1c1a24', 0, 5, 0.45);
  fx.light(d.x, 1.4, d.z, c, 4, 3 + r * 1.5, 0.3);
  fx.flashScreen('#f4f7ff', 0.08 + Math.min(0.1, r * 0.03));
  fx.shake(0.1 + r * 0.04);
};

FxHandlers.shake = (fx, d) => fx.shake(d.amount ?? 0.3);

FxHandlers.text = (fx, d) => {
  if (fx.quiet) return;
  fx.text.spawn(d.x, d.y ?? 1, d.z, d.text, { color: d.color, size: d.size, cls: d.cls || 'info', glow: d.glow });
};

FxHandlers.flash = (fx, d) => {
  const c = d.color || '#ffffff';
  const s = d.size ?? 1;
  flare(fx, d.x, d.y ?? 0.6, d.z, 0.4 * s, c, 0.2, s >= 1);
  fx.sparks.emit({ x: d.x, y: d.y ?? 0.6, z: d.z, count: 6 + s * 4, color: '#ffffff', color2: c, size: 0.1, life: 0.3, speed: 1.8 * s, drag: 3, shape: 'star', bright: 1.5 });
  fx.light(d.x, (d.y ?? 0.6) + 0.3, d.z, c, 1.5 * s, 2.5 * s, 0.25);
};

// fallbacks (enemyFx.js overrides these with ability-specific looks)
FxHandlers.heal = (fx, d) => {
  const r = d.radius ?? 2;
  const c = d.color || '#7dff8a';
  groundGlow(fx, d.x, d.z, r, c, 0.8, { opacity: 0.45, mode: 1, thick: 0.1, inner: 0.4 });
  fx.sparks.emit({ x: d.x, y: 0.2, z: d.z, count: 16 + r * 4, color: '#ffffff', color2: c, size: 0.14, life: 1, speed: 0.9, spread: r * 0.7, up: 1, upBias: 0.8, gravity: -1, drag: 1.5, shape: 'plus', bright: 1.3 });
};

FxHandlers.summon = (fx, d) => {
  const c = d.color || '#b388ff';
  const r = d.radius ?? 0.8;
  groundGlow(fx, d.x, d.z, r, '#140821', 1, { additive: false, opacity: 0.85, mode: 3, color2: c, bright: 1 });
  groundGlow(fx, d.x, d.z, r * 1.1, c, 1, { mode: 2, opacity: 0.9, spin: 3 });
  fx.sparks.emit({ x: d.x, y: 0.1, z: d.z, count: 20, color: '#ffffff', color2: c, size: 0.13, life: 0.9, speed: 1.2, spread: r * 0.6, up: 1, upBias: 0.9, gravity: -0.8, drag: 2, shape: 'star' });
};

FxHandlers.blink = (fx, d) => {
  const c = d.color || '#b388ff';
  const a = { x: d.from.x, y: d.from.y ?? 0.4, z: d.from.z };
  const b = { x: d.to.x, y: d.to.y ?? 0.4, z: d.to.z };
  beam(fx, a, b, c, 0.08, 0.3);
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    fx.sparks.emit({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, count: 2, color: c, color2: '#311b92', size: 0.16, life: 0.5, speed: 0.3 });
  }
  flare(fx, b.x, b.y, b.z, 0.4, c, 0.22, true);
};

FxHandlers.portal = (fx, d) => {
  const c = d.color || '#b388ff';
  const r = d.radius ?? 1;
  const life = d.duration ?? 1.6;
  groundGlow(fx, d.x, d.z, r, '#100818', life, { additive: false, opacity: 0.9, mode: 3, color2: c, bright: 1.2 });
  groundGlow(fx, d.x, d.z, r * 1.15, c, life, { mode: 2, opacity: 1, spin: -2.5, bright: 1.6 });
  groundGlow(fx, d.x, d.z, r * 1.6, c, life, { opacity: 0.3 });
  let acc = 0;
  fx.addTransient(new THREE_Object(), life, (o, t, dt) => {
    acc += dt;
    while (acc > 0.05) {
      acc -= 0.05;
      const a = Math.random() * TAU;
      const rr = r * rand(0.7, 1.1);
      fx.sparks.emit({ x: d.x + Math.cos(a) * rr, y: 0.08, z: d.z + Math.sin(a) * rr, count: 1, color: '#ffffff', color2: c, size: 0.12, life: 0.7, speed: rr * 1.6, dir: { x: -Math.cos(a) + Math.sin(a), y: 0.8, z: -Math.sin(a) - Math.cos(a) }, cone: 0.2, drag: 1.5, shape: 'star' });
    }
  });
  fx.light(d.x, 0.6, d.z, c, 3, 3 + r, life);
};

FxHandlers.meteor = (fx, d) => {
  const r = d.radius ?? 1.5;
  const c = d.color || '#ff7043';
  const delay = d.delay ?? 0.8;
  // target marker
  groundGlow(fx, d.x, d.z, r, '#ff3d00', delay, { opacity: 0.35, grow: true });
  groundGlow(fx, d.x, d.z, r, '#ffab40', delay, { opacity: 0.9, mode: 1, thick: 0.08, pulse: 22 });
  // the falling, burning rock
  const sx = d.x - 5;
  const sz = d.z - 2.5;
  const sy = 11;
  const head = fireball(fx, sx, sy, sz, 0.42 + r * 0.08, c, delay);
  let acc = 0;
  fx.addTransient(new THREE_Object(), delay, (o, t, dt) => {
    const k = t * t;
    const x = sx + (d.x - sx) * k;
    const y = sy + (0.3 - sy) * k;
    const z = sz + (d.z - sz) * k;
    head.position.set(x, y, z);
    head.scale.setScalar(0.42 + r * 0.08);
    head.material.uniforms.uHeat.value = 1.25;
    head.material.uniforms.uOpacity.value = 1;
    acc += dt;
    if (acc > 0.02) {
      acc = 0;
      fx.sparks.emit({ x, y, z, count: 3, color: '#fff3c4', color2: c, size: 0.3, life: 0.45, speed: 0.6, drag: 2, bright: 1.6 });
      fx.smoke.emit({ x, y, z, count: 1, color: '#5d4037', color2: '#212121', size: 0.45, life: 1.2, speed: 0.3, gravity: -0.2, grow: 1.6, shape: 'smoke' });
    }
  }, { onEnd: () => {
    explosion(fx, d.x, 0.2, d.z, r, c);
    fx.flashScreen('#ffd8a0', 0.12);
    fx.shake(0.2 + r * 0.1);
  } });
};

FxHandlers.heroStrike = (fx, d) => {
  const c = d.color || '#ffffff';
  const y = (d.y ?? 0) + 0.4;
  if (fx.budget(0.25)) flare(fx, d.x, y, d.z, 0.28, c, 0.1, true);
  fx.sparks.emit({ x: d.x, y, z: d.z, count: 7, color: '#ffffff', color2: c, size: 0.11, life: 0.3, speed: 2.6, drag: 3, shape: 'star', bright: 1.5 });
};

// ====================================================================== game events
const HIT_STYLE = {
  physical: { shape: 'chunk', c1: '#fff3e0', sys: 'smoke' },
  fire: { shape: 'ember', c1: '#fff3c4' },
  ice: { shape: 'star', c1: '#ffffff' },
  lightning: { shape: 'star', c1: '#ffffff' },
  poison: { shape: 'ring', c1: '#e6ff9e' },
  arcane: { shape: 'star', c1: '#ffffff' },
  true: { shape: 'star', c1: '#ffffff' },
};
const hitOpt = { x: 0, y: 0, z: 0, count: 5, color: '#ffffff', color2: '#ffffff', size: 0.1, life: 0.28, speed: 1.9, drag: 3, gravity: 2, shape: 'star', bright: 1.4 };
const hitSpark = { x: 0, y: 0, z: 0, count: 3, color: '#ffffff', color2: '#ffffff', size: 0.08, life: 0.2, speed: 2.4, drag: 4, shape: 'soft', bright: 1.6 };

GameEventFx.projectileHit = (fx, { projectile: p, x, y, z }) => {
  const c = p.visual?.color || '#ffffff';
  const splash = p.hit?.splash || 0;
  if (splash > 0) {
    explosion(fx, x, y, z, splash, c, { smoke: splash > 1 ? 1 : 0.6 });
    return;
  }
  const type = p.hit?.type || 'physical';
  const st = HIT_STYLE[type] || HIT_STYLE.physical;
  const o = hitOpt;
  o.x = x;
  o.y = y;
  o.z = z;
  o.color = st.c1;
  o.color2 = type === 'physical' ? '#8d7b68' : c;
  o.shape = st.shape;
  o.gravity = type === 'physical' ? 8 : type === 'poison' ? -0.5 : 2;
  o.size = type === 'physical' ? 0.06 : 0.1;
  o.count = 4;
  (st.sys === 'smoke' ? fx.smoke : fx.sparks).emit(o);
  hitSpark.x = x;
  hitSpark.y = y;
  hitSpark.z = z;
  hitSpark.color2 = c;
  fx.sparks.emit(hitSpark);
  if (fx.budget(0.15)) flare(fx, x, y, z, 0.16, c, 0.07);
};

GameEventFx.enemyDamaged = (fx, { enemy: e, amount, crit, type }) => {
  const info = DAMAGE_TYPE_INFO[type];
  const color = info?.color || '#ffffff';
  const y = yOf(e) + 0.45 + (e.size || 1) * 0.2;
  if (crit) {
    fx.sparks.emit({ x: e.x, y: y - 0.25, z: e.z, count: 6, color: '#ffffff', color2: color, size: 0.13, life: 0.35, speed: 2.2, drag: 3, shape: 'star', bright: 1.8 });
    if (fx.budget(0.25)) flare(fx, e.x, y - 0.3, e.z, 0.3, color, 0.11, true);
  }
  if (fx.settings.damageNumbers === false || fx.quiet) return;
  const n = Math.round(amount);
  if (n <= 0) return;
  const big = Math.min(1, Math.log10(Math.max(1, n)) / 4); // 0..1 over 1..10000
  fx.text.spawn(e.x, y, e.z, String(n), {
    color: crit ? brighten(color) : color,
    size: crit ? 19 + big * 12 : 13 + big * 6,
    cls: crit ? 'crit' : 'dmg',
    glow: color,
    stack: e.id,
  });
};

const _bright = new Map();
function brighten(c) {
  let v = _bright.get(c);
  if (!v) {
    const col = rgb(c).clone();
    const hsl = {};
    col.getHSL(hsl);
    col.setHSL(hsl.h, Math.min(1, hsl.s * 1.1), Math.min(0.85, hsl.l + 0.12));
    v = '#' + col.getHexString();
    _bright.set(c, v);
  }
  return v;
}

GameEventFx.goldChanged = (fx, { delta, reason, from }) => {
  if (reason !== 'bounty' || !from || delta <= 0 || fx.settings.floatingGold === false || fx.quiet) return;
  fx.text.spawn(from.x, yOf(from) + 0.35, from.z, `+${delta}`, { cls: 'gold', size: 12 + Math.min(8, Math.log2(1 + delta) * 1.3), drift: 0.15, rise: 0.75 });
  fx.sparks.emit({ x: from.x, y: yOf(from) + 0.25, z: from.z, count: 2, color: '#fff8c4', color2: '#ffb300', size: 0.1, life: 0.5, speed: 0.8, up: 1, upBias: 0.8, gravity: -0.5, shape: 'star', bright: 1.4 });
};

GameEventFx.towerBuilt = (fx, { tower: t }) => {
  fx.smoke.emit({ x: t.x, y: 0.1, z: t.z, count: 12, color: '#e0d6cc', color2: '#9a8a7c', size: 0.34, life: 0.8, speed: 1.7, up: 0.15, upBias: 0.12, drag: 3.2, grow: 1.1, shape: 'smoke' });
  fx.smoke.emit({ x: t.x, y: 0.2, z: t.z, count: 6, color: '#8d7b68', color2: '#5d4e40', size: 0.06, life: 0.6, speed: 2.2, up: 1.2, upBias: 0.6, gravity: 8, drag: 0.8, shape: 'chunk' });
  shockwave(fx, t.x, t.z, 0.9, '#ffffff', 0.35);
  fx.sparks.emit({ x: t.x, y: 0.4, z: t.z, count: 8, color: '#ffffff', color2: t.def.color || '#ffd54f', size: 0.12, life: 0.7, speed: 0.9, spread: 0.3, up: 1, upBias: 0.9, gravity: -1, shape: 'star' });
  fx.shake(0.04);
};

GameEventFx.towerUpgraded = (fx, { tower: t }) => {
  const c = t.def.color || '#ffd54f';
  const branch = !!t.branch;
  groundGlow(fx, t.x, t.z, 0.85, '#fff59d', 0.8, { mode: 2, opacity: 0.6, spin: 3, bright: 1.2 });
  ring(fx, t.x, t.z, 1.1, '#fff59d', 0.5);
  if (fx.budget(0.5)) flare(fx, t.x, 0.9, t.z, branch ? 0.7 : 0.45, '#ffe082', 0.3, branch);
  // spiral of golden sparkles rising around the tower
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    fx.sparks.emit({ x: t.x + Math.cos(a) * 0.42, y: 0.1 + (i / 14) * 0.5, z: t.z + Math.sin(a) * 0.42, count: 1, color: '#ffffff', color2: i % 2 ? c : '#ffd54f', size: 0.15, life: 0.9, speed: 1.4, dir: { x: -Math.sin(a) * 0.6, y: 1, z: Math.cos(a) * 0.6 }, cone: 0.15, drag: 1.4, shape: 'star', bright: 1.5 });
  }
  fx.sparks.emit({ x: t.x, y: 0.5, z: t.z, count: branch ? 30 : 18, color: '#fff59d', color2: c, size: 0.12, life: 1, speed: 1.3, gravity: -1.5, spread: 0.35, upBias: 0.6, bright: 1.3 });
  fx.light(t.x, 1.2, t.z, '#ffe082', 1.2, 2.5, 0.5);
  if (!fx.quiet && branch) fx.text.spawn(t.x, 1.6, t.z, 'Specialized!', { cls: 'info', color: '#fff59d', size: 15 });
};

GameEventFx.towerSold = (fx, { tower: t, refund }) => {
  fx.smoke.emit({ x: t.x, y: 0.2, z: t.z, count: 14, color: '#bcaaa4', color2: '#5d4037', size: 0.4, life: 0.9, speed: 1.4, drag: 2.5, grow: 1.1, shape: 'smoke' });
  fx.smoke.emit({ x: t.x, y: 0.4, z: t.z, count: 8, color: '#8d7b68', color2: '#4e342e', size: 0.07, life: 0.7, speed: 2, up: 1.1, upBias: 0.5, gravity: 8, drag: 0.8, shape: 'chunk' });
  FxHandlers.goldBurst?.(fx, { x: t.x, z: t.z, amount: refund, small: true });
  if (!fx.quiet) fx.text.spawn(t.x, 1, t.z, `+${refund}`, { cls: 'gold', size: 16 });
};

GameEventFx.enemyLeaked = (fx, { enemy: e }) => {
  fx.map?.pulseCore?.();
  fx.shake(0.22 + (e.boss ? 0.6 : 0));
  fx.sparks.emit({ x: e.x, y: 1, z: e.z, count: 22, color: '#ff5252', color2: '#5ef2ff', size: 0.18, life: 0.6, speed: 2.2, shape: 'star' });
  if (!fx.quiet) ScreenPulse(fx, e.boss ? 0.85 : 0.4 + Math.min(0.3, (e.lifeCost || 1) * 0.06));
};

GameEventFx.bossSpawn = (fx, { enemy: e }) => {
  fx.shake(0.55);
  if (!e) return;
  groundGlow(fx, e.x, e.z, 2.6, '#2a0a3a', 1.4, { additive: false, opacity: 0.7, mode: 3, color2: '#b388ff' });
  shockwave(fx, e.x, e.z, 3.5, '#d1b3ff', 0.7);
  fx.light(e.x, 1.5, e.z, '#b388ff', 3, 5, 0.8);
  if (!fx.quiet) ScreenPulse(fx, 0.45, '#3a0a55');
};

GameEventFx.heroLevelUp = (fx, { hero: h }) => {
  groundGlow(fx, h.x, h.z, 1.1, '#fff59d', 0.9, { mode: 2, opacity: 0.6, spin: 3, bright: 1.2 });
  shockwave(fx, h.x, h.z, 1.6, '#ffd54f', 0.5);
  fx.sparks.emit({ x: h.x, y: 0.3, z: h.z, count: 40, color: '#fff59d', color2: '#ffd54f', size: 0.15, life: 1.1, speed: 1.5, gravity: -2, spread: 0.35, shape: 'star', bright: 1.5 });
  fx.light(h.x, 1.2, h.z, '#ffe082', 2, 3.5, 0.6);
  if (!fx.quiet) fx.text.spawn(h.x, 1.5, h.z, `Level ${h.level}!`, { cls: 'info', color: '#fff59d', size: 18, glow: '#ffb300' });
};

/** generic muzzle flash (towerFx.js overrides towerFired with per-tower effects) */
GameEventFx.towerFired = (fx, { tower: t }) => {
  const h = t.def.muzzleHeight ?? 0.9;
  const ca = Math.cos(t.aim);
  const sa = Math.sin(t.aim);
  muzzleFlash(fx, t.x + ca * 0.35, h, t.z + sa * 0.35, ca, sa, t.def.color || '#ffcc80', 1);
};

/** a wave begins: the spawn portals surge */
GameEventFx.waveStart = (fx) => {
  const portals = fx.map?.portals;
  if (!portals) return;
  for (const p of portals) {
    const x = p.position.x;
    const z = p.position.z;
    shockwave(fx, x, z, 1.6, '#c58bff', 0.55);
    groundGlow(fx, x, z, 1, '#7c4dff', 0.8, { opacity: 0.45 });
    fx.sparks.emit({ x, y: 0.7, z, count: 26, color: '#ffffff', color2: '#b388ff', size: 0.12, life: 0.8, speed: 2.4, sphere: true, drag: 2.2, shape: 'star', bright: 1.5 });
    fx.light(x, 0.9, z, '#b388ff', 2.5, 4, 0.5);
  }
};

/** enemies emerging from a portal: a small dark puff (capped per frame) */
GameEventFx.enemySpawn = (fx, { enemy: e }) => {
  if (!e || e.dist > 0.6 || !fx.budget(0.05)) return;
  fx.smoke.emit({ x: e.x, y: 0.35, z: e.z, count: 2, color: '#3a2352', color2: '#140a1f', size: 0.3, life: 0.6, speed: 0.5, drag: 2, grow: 1, shape: 'smoke' });
  fx.sparks.emit({ x: e.x, y: 0.4, z: e.z, count: 3, color: '#e1bee7', color2: '#7c4dff', size: 0.09, life: 0.5, speed: 1.2, drag: 2.5, shape: 'star' });
};

const FIREWORK_COLORS = ['#ff5252', '#ffd740', '#69f0ae', '#40c4ff', '#e040fb', '#ffab40', '#ffffff'];
/** victory: fireworks over the battlefield (around the camera focus) */
GameEventFx.victory = (fx) => {
  if (fx.quiet) return;
  const cx = fx.cam?.target?.x ?? fx.game.grid.w / 2;
  const cz = fx.cam?.target?.z ?? fx.game.grid.h / 2;
  const n = 14;
  for (let i = 0; i < n; i++) {
    fx.after(0.15 + i * 0.22 + Math.random() * 0.15, () => firework(fx, cx + rand(-5, 5), cz + rand(-3.5, 3.5), FIREWORK_COLORS[i % FIREWORK_COLORS.length]));
  }
};

function firework(fx, x, z, color) {
  const top = rand(3.2, 5);
  const rise = 0.55;
  let acc = 0;
  fx.addTransient(new THREE_Object(), rise, (o, t, dt) => {
    acc += dt;
    if (acc > 0.02) {
      acc = 0;
      fx.sparks.emit({ x, y: 0.3 + (top - 0.3) * (1 - (1 - t) * (1 - t)), z, count: 2, color: '#fff3c4', color2: '#ff9100', size: 0.08, life: 0.4, speed: 0.3, gravity: 2, shape: 'ember', bright: 1.6 });
    }
  }, {
    onEnd: () => {
      fx.sparks.emit({ x, y: top, z, count: 60, color, color2: color, size: 0.13, life: 1.6, speed: 4.2, sphere: true, gravity: 1.6, drag: 1.6, shape: 'star', bright: 1.6 });
      fx.sparks.emit({ x, y: top, z, count: 20, color: '#ffffff', color2: color, size: 0.18, life: 0.6, speed: 2.2, sphere: true, gravity: 0.8, drag: 2.5, bright: 1.2 });
      flare(fx, x, top, z, 0.7, color, 0.3, true, 1.4);
      fx.light(x, top, z, color, 3, 7, 0.6);
    },
  });
}

/** defeat: the Aether Core shatters */
GameEventFx.defeat = (fx) => {
  const core = fx.map?.core;
  if (!core) return;
  const x = core.position.x;
  const z = core.position.z;
  explosion(fx, x, 0.6, z, 2.4, '#5ef2ff');
  fx.after(0.25, () => explosion(fx, x, 0.4, z, 1.6, '#b388ff', { noDecal: true }));
  shockwave(fx, x, z, 5, '#5ef2ff', 1);
  fx.sparks.emit({ x, y: 1, z, count: 90, color: '#ffffff', color2: '#5ef2ff', size: 0.14, life: 1.8, speed: 5, sphere: true, gravity: 2, drag: 1.2, shape: 'star', bright: 1.6 });
  fx.flashScreen('#e0fbff', 0.3);
  fx.shake(0.9);
};

// ====================================================================== small utilities
function ScreenPulse(fx, amount, color = '#b00d0d') {
  if (fx.settings.screenFlash === false) return;
  ScreenFx.pulse(color, amount);
}
