import * as THREE from 'three';
import { Particles } from './Particles.js';
import { FloatingText } from './FloatingText.js';
import { DAMAGE_TYPE_INFO, FLY_HEIGHT } from '../../sim/constants.js';

/**
 * Visual effects layer for a level. Listens to game events and renders particles, transient
 * meshes (beams, rings, bolts) and floating text.
 *
 * FxHandlers[kind] = (fx, data) => void handles `game.fx(kind, data)` events (bus 'fx').
 * GameEventFx[eventType] = (fx, payload) => void reacts to ordinary game events.
 * Extend both registries from other modules (src/view/fx/*.js) — see ARCHITECTURE.md "FX events".
 *
 * Helpers available to handlers:
 *   fx.sparks / fx.smoke         : Particles systems (additive / normal blending)
 *   fx.text.spawn(x,y,z,str,o)   : floating DOM text
 *   fx.addTransient(obj, life, update?(obj, t01, dt), { dispose: true })
 *   fx.shake(amount)
 *   fx.game, fx.scene, fx.camera, fx.views (EntityViews), fx.map (MapView), fx.settings
 */
export const FxHandlers = Object.create(null);
export const GameEventFx = Object.create(null);
/**
 * Per-frame FX modules (weather, status visuals, ambient effects ...). Push objects:
 *   { name, init?(fx), update?(fx, dt), dispose?(fx) }
 * init runs when a level's Fx is created; store per-level state on fx.state[name].
 */
export const FxModules = [];

export class Fx {
  constructor({ game, scene, camera, views, map, cameraController, layer, settings }) {
    this.game = game;
    this.scene = scene;
    this.camera = camera;
    this.views = views;
    this.map = map;
    this.cam = cameraController;
    this.settings = settings || {};
    this.sparks = new Particles(scene, { capacity: 7000, additive: true });
    this.smoke = new Particles(scene, { capacity: 3000, additive: false });
    this.text = new FloatingText(layer, camera);
    this.transients = [];
    this.time = 0;
    this.state = {};
    this._offs = [];
    this._offs.push(game.on('fx', (d) => this.handle(d.kind, d)));
    for (const type of Object.keys(GameEventFx)) this._offs.push(game.on(type, (p) => this._safe(GameEventFx[type], p)));
    for (const m of FxModules) if (m.init) this._safe(() => m.init(this));
  }

  _safe(fn, p) {
    try {
      fn(this, p);
    } catch (err) {
      console.error('[Fx] handler error', err);
    }
  }

  handle(kind, data) {
    const h = FxHandlers[kind];
    if (h) this._safe(h, data);
  }

  addTransient(obj, life, update = null, opts = {}) {
    this.scene.add(obj);
    this.transients.push({ obj, life, age: 0, update, dispose: opts.dispose !== false });
    return obj;
  }

  shake(amount) {
    if (this.settings.screenShake === false) return;
    this.cam?.addShake(amount);
  }

  update(dt, width, height) {
    this.time += dt;
    this.sparks.setViewportHeight(height);
    this.smoke.setViewportHeight(height);
    this.sparks.update(dt);
    this.smoke.update(dt);
    this.text.update(dt, width, height);
    for (const m of FxModules) {
      if (!m.update) continue;
      try {
        m.update(this, dt);
      } catch (err) {
        console.error(`[Fx] module ${m.name} update error`, err);
      }
    }
    for (let i = 0; i < this.transients.length; i++) {
      const tr = this.transients[i];
      tr.age += dt;
      const t = Math.min(1, tr.age / tr.life);
      if (tr.update) tr.update(tr.obj, t, dt);
      if (tr.age >= tr.life) {
        this.scene.remove(tr.obj);
        if (tr.dispose) disposeDeep(tr.obj);
        this.transients.splice(i, 1);
        i--;
      }
    }
  }

  dispose() {
    for (const m of FxModules) if (m.dispose) this._safe(() => m.dispose(this));
    for (const off of this._offs) off();
    for (const tr of this.transients) {
      this.scene.remove(tr.obj);
      if (tr.dispose) disposeDeep(tr.obj);
    }
    this.transients = [];
    this.sparks.dispose();
    this.smoke.dispose();
    this.text.clear();
  }
}

function disposeDeep(obj) {
  obj.traverse((o) => {
    if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose();
    if (o.material && !o.material.userData?.shared) {
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) m.dispose();
    }
  });
}

// ====================================================================== shared helpers
export function additiveMat(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
}

/** expanding flat ring on the ground */
export function ring(fx, x, z, radius, color, life = 0.5, y = 0.05) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), additiveMat(color, 0.9));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  m.scale.setScalar(0.1);
  fx.addTransient(m, life, (o, t) => {
    o.scale.setScalar(0.1 + radius * (1 - (1 - t) * (1 - t)));
    o.material.opacity = 0.9 * (1 - t);
  });
}

/** straight glowing line between two points */
export function beam(fx, a, b, color, width = 0.06, life = 0.12) {
  const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 0.001;
  const geo = new THREE.CylinderGeometry(width, width, len, 6, 1, true);
  geo.rotateZ(Math.PI / 2);
  const m = new THREE.Mesh(geo, additiveMat(color, 1));
  m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  const dir = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
  m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
  fx.addTransient(m, life, (o, t) => {
    o.material.opacity = 1 - t;
    o.scale.y = o.scale.z = 1 - t * 0.6;
  });
  return m;
}

/** jagged lightning polyline through points */
export function bolt(fx, points, color, life = 0.18, jag = 0.18) {
  const pts = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const segs = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25));
    for (let s = 0; s < segs; s++) {
      const t = s / segs;
      pts.push(
        new THREE.Vector3(
          a.x + (b.x - a.x) * t + (s ? (Math.random() - 0.5) * jag : 0),
          a.y + (b.y - a.y) * t + (s ? (Math.random() - 0.5) * jag : 0),
          a.z + (b.z - a.z) * t + (s ? (Math.random() - 0.5) * jag : 0),
        ),
      );
    }
  }
  const last = points[points.length - 1];
  pts.push(new THREE.Vector3(last.x, last.y, last.z));
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  fx.addTransient(line, life, (o, t) => (o.material.opacity = 1 - t));
  return line;
}

export const yOf = (e) => (e.flying ? FLY_HEIGHT : 0.35 * Math.max(0.7, e.size || 1));

// ====================================================================== default handlers
FxHandlers.explosion = (fx, d) => {
  const r = d.radius ?? 1;
  const c = d.color || '#ff9a3c';
  fx.sparks.emit({ x: d.x, y: (d.y ?? 0.2) + 0.1, z: d.z, count: Math.round(18 + r * 22), color: '#fff3c4', color2: c, size: 0.22 + r * 0.06, life: 0.55, speed: 2.5 + r * 2, spread: r * 0.2, gravity: 2, drag: 2.5 });
  fx.smoke.emit({ x: d.x, y: 0.25, z: d.z, count: Math.round(8 + r * 8), color: '#5a524a', color2: '#2a2622', size: 0.45 + r * 0.15, life: 1.1, speed: 0.9, spread: r * 0.3, gravity: -0.6, drag: 1.5, grow: 1.2 });
  ring(fx, d.x, d.z, r, c, 0.45);
  if (r >= 1.4) fx.shake(0.12 * r);
};

FxHandlers.nova = (fx, d) => {
  ring(fx, d.x, d.z, d.radius ?? 2, d.color || '#8fe3ff', 0.6);
  fx.sparks.emit({ x: d.x, y: 0.3, z: d.z, count: 60, color: '#ffffff', color2: d.color || '#8fe3ff', size: 0.2, life: 0.8, speed: (d.radius ?? 2) * 2.5, up: 0.1, upBias: 0.05, drag: 3 });
};

FxHandlers.beam = (fx, d) => beam(fx, d.from, d.to, d.color || '#ffffff', d.width ?? 0.05, d.duration ?? 0.1);

FxHandlers.chain = (fx, d) => {
  bolt(fx, d.points, d.color || '#ffe95c', d.duration ?? 0.18);
  for (const p of d.points.slice(1)) fx.sparks.emit({ x: p.x, y: p.y, z: p.z, count: 6, color: '#ffffff', color2: d.color || '#ffe95c', size: 0.12, life: 0.25, speed: 2 });
};

FxHandlers.lightning = (fx, d) => {
  const top = { x: d.x + 0.4, y: 7, z: d.z - 0.3 };
  const bottom = { x: d.x, y: 0.05, z: d.z };
  bolt(fx, [top, { x: d.x - 0.2, y: 3.5, z: d.z + 0.2 }, bottom], d.color || '#fff59d', 0.3, 0.5);
  ring(fx, d.x, d.z, d.radius ?? 1.5, d.color || '#fff59d', 0.4);
  fx.sparks.emit({ x: d.x, y: 0.2, z: d.z, count: 30, color: '#ffffff', color2: d.color || '#fff59d', size: 0.18, life: 0.4, speed: 4 });
};

FxHandlers.shake = (fx, d) => fx.shake(d.amount ?? 0.3);

FxHandlers.text = (fx, d) => fx.text.spawn(d.x, d.y ?? 1, d.z, d.text, { color: d.color, size: d.size });

FxHandlers.meteor = (fx, d) => {
  const geo = new THREE.IcosahedronGeometry(0.35, 0);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffb74d' }));
  const delay = d.delay ?? 0.8;
  const sx = d.x - 4;
  const sz = d.z - 2;
  fx.addTransient(m, delay, (o, t) => {
    o.position.set(sx + (d.x - sx) * t, 10 * (1 - t) + 0.2, sz + (d.z - sz) * t);
    fx.sparks.emit({ x: o.position.x, y: o.position.y, z: o.position.z, count: 3, color: '#ffe082', color2: '#ff5722', size: 0.35, life: 0.5, speed: 0.4 });
  });
};

FxHandlers.heroStrike = (fx, d) => {
  fx.sparks.emit({ x: d.x, y: (d.y ?? 0) + 0.4, z: d.z, count: 8, color: '#ffffff', color2: d.color || '#ffffff', size: 0.15, life: 0.3, speed: 2.5 });
};

// ====================================================================== default game-event reactions
GameEventFx.projectileHit = (fx, { projectile: p, x, y, z }) => {
  const c = p.visual?.color || '#ffffff';
  const splash = p.hit?.splash || 0;
  if (splash > 0) FxHandlers.explosion(fx, { x, y, z, radius: splash, color: c });
  else fx.sparks.emit({ x, y, z, count: 5, color: '#ffffff', color2: c, size: 0.1, life: 0.25, speed: 1.8 });
};

GameEventFx.enemyKilled = (fx, { enemy: e }) => {
  const y = yOf(e);
  const big = e.boss ? 4 : e.size;
  fx.sparks.emit({ x: e.x, y, z: e.z, count: Math.round(10 + big * 10), color: '#ffffff', color2: e.def.color || '#ff5252', size: 0.14 + big * 0.04, life: 0.6, speed: 2 + big, gravity: 4, drag: 2 });
  fx.smoke.emit({ x: e.x, y: y * 0.5, z: e.z, count: Math.round(4 + big * 3), color: e.def.color || '#555', color2: '#222', size: 0.3 + big * 0.1, life: 0.8, speed: 0.6, gravity: -0.4, grow: 1 });
  if (e.boss) {
    fx.shake(0.8);
    ring(fx, e.x, e.z, 4, '#ffffff', 0.9);
  }
};

GameEventFx.goldChanged = (fx, { delta, reason, from }) => {
  if (reason === 'bounty' && from && fx.settings.floatingGold !== false) fx.text.spawn(from.x, yOf(from) + 0.5, from.z, `+${delta}`, { color: '#ffd54f', size: 13, cls: 'gold' });
};

GameEventFx.enemyDamaged = (fx, { enemy: e, amount, crit, type }) => {
  if (fx.settings.damageNumbers === false) return;
  fx.text.spawn(e.x, yOf(e) + 0.6, e.z, `${Math.round(amount)}${crit ? '!' : ''}`, { color: crit ? '#ff5252' : DAMAGE_TYPE_INFO[type]?.color, size: crit ? 18 : 14, cls: crit ? 'crit' : '' });
};

GameEventFx.towerBuilt = (fx, { tower: t }) => {
  fx.smoke.emit({ x: t.x, y: 0.1, z: t.z, count: 14, color: '#d7ccc8', color2: '#8d6e63', size: 0.35, life: 0.7, speed: 1.6, up: 0.2, drag: 3, grow: 1 });
  ring(fx, t.x, t.z, 0.8, '#ffffff', 0.35);
};

GameEventFx.towerUpgraded = (fx, { tower: t }) => {
  fx.sparks.emit({ x: t.x, y: 0.5, z: t.z, count: 30, color: '#fff59d', color2: t.def.color || '#ffd54f', size: 0.16, life: 0.9, speed: 1.2, gravity: -1.5, spread: 0.35, upBias: 0.6 });
  ring(fx, t.x, t.z, 1, '#fff59d', 0.5);
};

GameEventFx.towerSold = (fx, { tower: t, refund }) => {
  fx.smoke.emit({ x: t.x, y: 0.2, z: t.z, count: 16, color: '#bcaaa4', color2: '#5d4037', size: 0.4, life: 0.8, speed: 1.4, drag: 2.5, grow: 1 });
  fx.text.spawn(t.x, 1, t.z, `+${refund}`, { color: '#ffd54f', size: 15, cls: 'gold' });
};

GameEventFx.enemyLeaked = (fx, { enemy: e }) => {
  fx.map?.pulseCore();
  fx.shake(0.25 + (e.boss ? 0.6 : 0));
  fx.sparks.emit({ x: e.x, y: 1, z: e.z, count: 20, color: '#ff5252', color2: '#5ef2ff', size: 0.2, life: 0.6, speed: 2 });
};

GameEventFx.bossSpawn = (fx) => fx.shake(0.6);

GameEventFx.towerFired = (fx, { tower: t }) => {
  if (t.def.behavior !== 'projectile') return;
  const h = t.def.muzzleHeight ?? 0.9;
  fx.sparks.emit({ x: t.x + Math.cos(t.aim) * 0.35, y: h, z: t.z + Math.sin(t.aim) * 0.35, count: 3, color: '#ffffff', color2: t.def.color, size: 0.12, life: 0.15, speed: 1 });
};

GameEventFx.heroLevelUp = (fx, { hero: h }) => {
  fx.sparks.emit({ x: h.x, y: 0.4, z: h.z, count: 40, color: '#fff59d', color2: '#ffd54f', size: 0.18, life: 1, speed: 1.5, gravity: -2, spread: 0.3 });
  fx.text.spawn(h.x, 1.4, h.z, `Level ${h.level}!`, { color: '#fff59d', size: 18 });
};
