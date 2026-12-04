import * as THREE from 'three';
import { Particles } from './Particles.js';
import { FloatingText } from './FloatingText.js';
import { FLY_HEIGHT } from '../../sim/constants.js';
import { MeshPool, DecalLayer, LightPool, jagged, rgb } from './fxkit.js';
import { ScreenFx } from '../Renderer.js';

/**
 * Visual effects layer for a level. Listens to game events and renders particles, transient
 * meshes (beams, rings, bolts, fireballs), ground decals, light flashes and floating text.
 *
 * FxHandlers[kind] = (fx, data) => void handles `game.fx(kind, data)` events (bus 'fx').
 * GameEventFx[eventType] = (fx, payload) => void reacts to ordinary game events.
 * Extend both registries from other modules (src/view/fx/*.js) — see ARCHITECTURE.md "FX events".
 *
 * Helpers available to handlers:
 *   fx.sparks / fx.smoke         : Particles systems (additive / normal blending); see Particles.js for options
 *   fx.text.spawn(x,y,z,str,o)   : floating DOM text (variants: dmg crit gold combo status info big)
 *   fx.addTransient(obj, life, update?(obj, t01, dt), { dispose: true, onEnd? })
 *   fx.spawn(kind, life, update?) : pooled transient mesh from fxkit KINDS (groundAdd groundNorm bill fireball
 *                                   dome bubble rays ribbon); returns the mesh (already in the scene)
 *   fx.after(seconds, fn)        : run fn after a delay in fx time (pauses with the game)
 *   fx.shake(amount)             : trauma-based camera shake (0.05 tiny .. 1 huge)
 *   fx.flashScreen(color, amount): full-screen flash (post-processing; ignored on low quality)
 *   fx.slowMo(seconds, scale)    : slow down particles/transients only (boss deaths)
 *   fx.light(x,y,z,color,intensity,distance,life) : point-light flash (high quality only)
 *   fx.decals.add(x,z,radius,color,kind,life,alpha) : fading ground decal (0 scorch, 1 splat, 2 patch)
 *   fx.quality ('low'|'medium'|'high'), fx.quiet (menu backdrop: no words/banners), fx.budget(cost)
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

const DENSITY = { low: 0.45, medium: 0.75, high: 1 };

export class Fx {
  constructor({ game, scene, camera, views, map, cameraController, layer, settings, onError }) {
    this.game = game;
    // (where, err): the app's rate-limited reporter (a broken module would otherwise log every frame)
    this.onError = onError || ((where, err) => console.error(`[${where}]`, err));
    this.scene = scene;
    this.camera = camera;
    this.views = views;
    this.map = map;
    this.cam = cameraController;
    this.settings = settings || {};
    this.sparks = new Particles(scene, { capacity: 8000, additive: true });
    this.smoke = new Particles(scene, { capacity: 3500, additive: false });
    this.text = new FloatingText(layer, camera);
    this.pool = new MeshPool(scene);
    this.decals = new DecalLayer(scene, 96);
    this._lightsOn = this.quality === 'high' && this.settings.fxLights !== false;
    this.lights = new LightPool(scene, this._lightsOn ? 2 : 0);
    this.transients = [];
    this.time = 0;
    this.state = {};
    this.trauma = 0;
    this._shakeT = Math.random() * 100;
    this._slow = { t: 0, dur: 0, scale: 1 };
    this.timeScale = 1;
    this._lastNow = typeof performance !== 'undefined' ? performance.now() : 0;
    this.realDt = 0;
    this._budget = 0;
    this._offs = [];
    this._offs.push(game.on('fx', (d) => this.handle(d.kind, d)));
    for (const type of Object.keys(GameEventFx)) this._offs.push(game.on(type, (p) => this._safe(GameEventFx[type], p)));
    for (const m of FxModules) if (m.init) this._safe(() => m.init(this));
  }

  get quality() {
    return this.settings.quality || 'high';
  }

  /** menu backdrop (attract mode) runs with a disabled camera: keep it free of words & banners */
  get quiet() {
    return this.cam?.enabled === false;
  }

  _safe(fn, p) {
    try {
      fn(this, p);
    } catch (err) {
      this.onError('fx.handler', err);
    }
  }

  handle(kind, data) {
    const h = FxHandlers[kind];
    if (h) this._safe(h, data);
  }

  /**
   * Per-frame cost budget for optional eye candy (fireball meshes, light flashes, decals).
   * Returns false when this frame already spent too much: callers then skip the optional part.
   */
  budget(cost = 1) {
    const cap = this.quality === 'low' ? 8 : this.quality === 'medium' ? 16 : 24;
    if (this._budget + cost > cap || this.pool.live > 260) return false;
    this._budget += cost;
    return true;
  }

  addTransient(obj, life, update = null, opts = {}) {
    if (!obj.parent) this.scene.add(obj);
    this.transients.push({ obj, life: Math.max(1e-4, life), age: 0, update, dispose: opts.dispose !== false, pooled: !!opts.pooled, onEnd: opts.onEnd || null });
    return obj;
  }

  /** pooled transient mesh (see fxkit KINDS). update(mesh, t01, dt) runs every frame until life ends. */
  spawn(kind, life, update = null, opts = {}) {
    const m = this.pool.get(kind);
    this.scene.add(m);
    this.transients.push({ obj: m, life: Math.max(1e-4, life), age: 0, update, dispose: false, pooled: true, onEnd: opts.onEnd || null });
    return m;
  }

  /** run fn after `delay` seconds of fx time (paused with the game, slowed by slowMo) */
  after(delay, fn) {
    this.transients.push({ obj: null, life: Math.max(1e-4, delay), age: 0, update: null, dispose: false, pooled: false, onEnd: fn });
  }

  /**
   * Add camera trauma. Small, frequent shakes (mortar shots, rail fire) can only build up to a low
   * ceiling so a busy late game never turns into constant shaking; big events go up to full trauma.
   */
  shake(amount) {
    if (this.settings.screenShake === false || !(amount > 0)) return;
    const cap = amount < 0.15 ? 0.3 : amount < 0.4 ? 0.6 : 1;
    if (this.trauma < cap) this.trauma = Math.min(cap, this.trauma + amount * 0.85);
  }

  flashScreen(color = '#ffffff', amount = 0.3) {
    if (this.quiet || this.settings.screenFlash === false) return;
    ScreenFx.flash(color, amount);
  }

  slowMo(duration = 1, scale = 0.35) {
    this._slow.t = 0;
    this._slow.dur = duration;
    this._slow.scale = scale;
  }

  light(x, y, z, color, intensity = 6, distance = 5, life = 0.35) {
    if (this._lightsOn) this.lights.flash(x, y, z, color, intensity, distance, life);
  }

  update(dt, width, height) {
    const now = typeof performance !== 'undefined' ? performance.now() : this._lastNow + dt * 1000;
    const realDt = Math.min(0.1, Math.max(0, (now - this._lastNow) / 1000));
    this._lastNow = now;
    this.realDt = realDt; // wall-clock frame time, for fx that must not speed up with the game (banners)
    this._budget = 0;

    // quality → particle density (settings may change while playing)
    const q = this.quality;
    const dens = DENSITY[q] ?? 1;
    this.sparks.density = dens;
    this.smoke.density = dens;
    const wantLights = q === 'high' && this.settings.fxLights !== false;
    if (wantLights !== this._lightsOn) {
      this._lightsOn = wantLights;
      this.lights.dispose();
      this.lights = new LightPool(this.scene, wantLights ? 2 : 0);
    }

    // slow motion (real-time driven so it also ends while the game runs at 3x)
    const sl = this._slow;
    if (sl.dur > 0 && dt > 0) {
      sl.t += realDt;
      const k = sl.t / sl.dur;
      if (k >= 1) {
        sl.dur = 0;
        this.timeScale = 1;
      } else {
        // ease in fast, hold, ease back out
        const w = k < 0.1 ? k / 0.1 : k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
        this.timeScale = 1 + (sl.scale - 1) * w;
      }
    }
    const fdt = dt * this.timeScale;
    this.time += fdt;

    this.sparks.setViewportHeight(height);
    this.smoke.setViewportHeight(height);
    this.sparks.update(fdt);
    this.smoke.update(fdt);
    this.text.update(dt, width, height);
    this.decals.update(fdt);
    this.lights.update(fdt);
    for (const m of FxModules) {
      if (!m.update) continue;
      try {
        m.update(this, fdt);
      } catch (err) {
        this.onError('fx.' + m.name, err);
      }
    }
    const list = this.transients;
    for (let i = 0; i < list.length; i++) {
      const tr = list[i];
      tr.age += fdt;
      const t = Math.min(1, tr.age / tr.life);
      if (tr.update) {
        try {
          tr.update(tr.obj, t, fdt);
        } catch (err) {
          this.onError('fx.transient', err);
          tr.age = tr.life;
        }
      }
      if (tr.age >= tr.life) {
        this._endTransient(tr);
        list[i] = list[list.length - 1];
        list.pop();
        i--;
      }
    }
    this._applyShake(realDt, dt > 0);
  }

  _endTransient(tr) {
    if (tr.onEnd) {
      try {
        tr.onEnd(tr.obj);
      } catch (err) {
        this.onError('fx.transient', err);
      }
    }
    const o = tr.obj;
    if (!o) return;
    if (tr.pooled) this.pool.release(o);
    else {
      this.scene.remove(o);
      o.parent?.remove(o);
      if (tr.dispose) disposeDeep(o);
    }
  }

  /** trauma shake: offset/roll ~ trauma², smooth multi-sine noise, scaled with zoom */
  _applyShake(realDt, running) {
    if (this.trauma <= 0) return;
    this.trauma = Math.max(0, this.trauma - realDt * 1.15);
    if (!running || !this.cam) return;
    this._shakeT += realDt * 32;
    const s = this.trauma * this.trauma;
    const t = this._shakeT;
    const amp = s * (this.cam.distance || 20) * 0.028;
    const nx = Math.sin(t * 1.0) * 0.6 + Math.sin(t * 2.31 + 1.3) * 0.4;
    const ny = Math.sin(t * 1.27 + 4.1) * 0.6 + Math.sin(t * 2.71 + 0.2) * 0.4;
    const nz = Math.sin(t * 0.93 + 2.2) * 0.6 + Math.sin(t * 2.07 + 3.3) * 0.4;
    const nr = Math.sin(t * 0.77 + 5.1) * 0.7 + Math.sin(t * 1.9) * 0.3;
    const cam = this.camera;
    cam.position.x += nx * amp;
    cam.position.y += ny * amp * 0.6;
    cam.position.z += nz * amp;
    cam.rotateZ(nr * s * 0.035);
  }

  /**
   * Shader warm-up objects from the fx modules (FxModules[].warmup(fx, ctx) -> Object3D[]): compiled
   * once at level load (see ../warmup.js) and kept, with their materials, until dispose() so their
   * programs stay linked. ctx: { enemyDefs }.
   */
  warmup(ctx = {}) {
    // a re-run (GameView.rewarm after a context restore) replaces the previous set
    for (const o of this._warm || []) disposeDeep(o);
    const out = [];
    for (const m of FxModules) {
      if (!m.warmup) continue;
      try {
        for (const o of m.warmup(this, ctx) || []) out.push(o);
      } catch (err) {
        console.error(`[Fx] module ${m.name} warmup error`, err);
      }
    }
    this._warm = out;
    return out;
  }

  dispose() {
    for (const o of this._warm || []) disposeDeep(o);
    this._warm = null;
    for (const m of FxModules) if (m.dispose) this._safe(() => m.dispose(this));
    for (const off of this._offs) off();
    for (const tr of this.transients) {
      if (!tr.obj) continue;
      if (tr.pooled) this.pool.release(tr.obj);
      else {
        this.scene.remove(tr.obj);
        tr.obj.parent?.remove(tr.obj);
        if (tr.dispose) disposeDeep(tr.obj);
      }
    }
    this.transients = [];
    this.pool.dispose();
    this.decals.dispose();
    this.lights.dispose();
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
/** a NEW additive material (owned by the caller's transient: disposed with it) */
export function additiveMat(color, opacity = 1) {
  // additive: draw order does not matter, so both faces go in one pass (three otherwise draws
  // transparent DoubleSide objects twice, back then front, with a program lookup each time)
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
}

/** expanding soft ring on the ground (pooled) */
export function ring(fx, x, z, radius, color, life = 0.5, y = 0.05) {
  const m = fx.spawn('groundAdd', life, (o, t) => {
    const k = 1 - (1 - t) * (1 - t);
    const r = 0.1 + radius * k;
    o.scale.set(r, 1, r);
    o.material.uniforms.uOpacity.value = 0.95 * (1 - t) * (1 - t * 0.3);
    o.material.uniforms.uThick.value = Math.min(0.5, 0.09 + 0.1 / Math.max(0.3, r));
  });
  const u = m.material.uniforms;
  u.uMode.value = 1;
  u.uColor.value.copy(rgb(color));
  u.uColor2.value.copy(rgb(color));
  u.uInner.value = 0.12;
  u.uBright.value = 1.4;
  u.uOpacity.value = 0.95;
  m.position.set(x, y, z);
  m.scale.set(0.1, 1, 0.1);
  return m;
}

/** straight glowing beam between two points (pooled camera-facing ribbon) */
export function beam(fx, a, b, color, width = 0.06, life = 0.12) {
  const ax = a.x;
  const ay = a.y ?? 0.5;
  const az = a.z;
  const bx = b.x;
  const by = b.y ?? 0.5;
  const bz = b.z;
  const w = Math.max(0.03, width * 1.5);
  const m = fx.spawn('ribbon', life, (o, t) => {
    const k = 1 - t * 0.6;
    o.begin(fx.camera.position).seg(ax, ay, az, bx, by, bz, w * k).end();
    o.material.uniforms.uOpacity.value = 1 - t * t;
  });
  m.material.uniforms.uColor.value.copy(rgb(color));
  m.material.uniforms.uCore.value = 0.9;
  m.material.uniforms.uBright.value = 1.6;
  m.material.uniforms.uOpacity.value = 1;
  m.begin(fx.camera.position).seg(ax, ay, az, bx, by, bz, w).end();
  return m;
}

const _boltBuf = new Float32Array(33 * 3);
/** jagged crackling lightning polyline through points (pooled ribbon; re-jags while it lives) */
export function bolt(fx, points, color, life = 0.18, jag = 0.18) {
  if (!points || points.length < 2) return null;
  const pts = points.map((p) => ({ x: p.x, y: p.y ?? 0.5, z: p.z }));
  let acc = 1;
  const draw = (o) => {
    o.begin(fx.camera.position);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      const depth = len > 3 ? 4 : len > 1.2 ? 3 : 2;
      const n = jagged(_boltBuf, a.x, a.y, a.z, b.x, b.y, b.z, Math.min(0.6, jag * 1.4 + len * 0.06), depth);
      o.line(_boltBuf, n, 0.05);
    }
    o.end();
  };
  const m = fx.spawn('ribbon', life, (o, t, dt) => {
    acc += dt;
    if (acc > 0.045) {
      acc = 0;
      draw(o);
    }
    o.material.uniforms.uOpacity.value = (1 - t) * (0.75 + Math.random() * 0.25);
  });
  m.material.uniforms.uColor.value.copy(rgb(color));
  m.material.uniforms.uCore.value = 1;
  m.material.uniforms.uBright.value = 1.8;
  m.material.uniforms.uOpacity.value = 1;
  draw(m);
  return m;
}

export const yOf = (e) => (e.flying ? FLY_HEIGHT : 0.35 * Math.max(0.7, e.size || 1));
