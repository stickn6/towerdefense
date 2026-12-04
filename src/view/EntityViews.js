import * as THREE from 'three';
import { FLY_HEIGHT } from '../sim/constants.js';
import { buildEnemyModel } from './models/enemyModels.js';
import { buildTowerModel } from './models/towerModels.js';
import { buildProjectileModel } from './models/projectileModels.js';
import { buildHeroModel } from './models/heroModels.js';
import { basic, disposeObject, glow, shared } from './materials.js';
import { PATH_Y } from './map/MapView.js';
import { EnemyInstancer } from './EnemyInstancer.js';
import { variantKey } from './fx/statusFx.js';

/**
 * Keeps three.js objects in sync with sim entities by diffing ids each frame.
 * Enemy & projectile models are pooled per type/visual key.
 */
export class EntityViews {
  constructor(game, scene, camera) {
    this.game = game;
    this.scene = scene;
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.name = 'entities';
    scene.add(this.root);

    this.enemyViews = new Map(); // id -> { model, type }
    this.enemyPool = new Map(); // type -> [model]
    this.towerViews = new Map(); // id -> { model, key, recoil }
    this.projViews = new Map(); // id -> { model, key }
    this.projPool = new Map();
    this.zoneViews = new Map();
    this.zoneMatPool = new Map(); // color -> [disc material]
    this.heroView = null;
    this.bars = new HealthBars(this.root);
    this.instancer = new EnemyInstancer(this.root);
    this._seen = new Set();

    this._offFire = game.on('towerFired', ({ tower }) => {
      const v = this.towerViews.get(tower.id);
      if (v) {
        v.recoil = 1;
        v.model.userData.onFire?.(tower);
      }
    });
    this._offHero = game.on('heroAttack', ({ hero }) => this.heroView?.model.userData.onAttack?.(hero));
  }

  /** world position of an entity's visual (for fx/ui anchoring) */
  enemyModel(id) {
    return this.enemyViews.get(id)?.model || null;
  }

  towerModel(id) {
    return this.towerViews.get(id)?.model || null;
  }

  update(dt, time) {
    this._syncEnemies(dt, time);
    this._syncTowers(dt, time);
    this._syncProjectiles(dt, time);
    this._syncZones(dt, time);
    this._syncHero(dt, time);
    this.bars.update(this.game, this.enemyViews, this.camera);
  }

  // ---------------------------------------------------------------- enemies
  _syncEnemies(dt, time) {
    const seen = this._seen;
    seen.clear();
    const t = this.game.time;
    for (const e of this.game.enemies) {
      if (!e.alive) continue;
      seen.add(e.id);
      let v = this.enemyViews.get(e.id);
      if (!v) {
        // inst: drawn through the EnemyInstancer; the model is then a detached, never-drawn proxy
        const inst = this.instancer.accepts(e.def);
        v = { model: this._takeEnemyModel(e, !inst), type: e.type, hidden: null, spawn: 0, inst };
        this.enemyViews.set(e.id, v);
      }
      const m = v.model;
      const burrowY = e.untargetable && !e.flying ? -0.5 * (e.state.burrowDepth ?? 1) : 0;
      const targetY = (e.flying ? FLY_HEIGHT - 0.35 + Math.sin(time * 3 + e.id) * 0.08 : PATH_Y) + burrowY;
      if (v.spawn < 1) {
        v.spawn = Math.min(1, v.spawn + dt * 3);
      }
      m.position.set(e.x, targetY, e.z);
      // smooth facing
      const want = -e.angle;
      let d = want - m.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      m.rotation.y += d * Math.min(1, dt * 10);
      // hit reaction: small punch scale; the white flash itself is a material variant (fx/statusFx.js)
      const hit = e.hitFlash > 0 ? Math.min(1, e.hitFlash * 10) : 0;
      const s = v.spawn * (1 + hit * 0.08);
      m.scale.set(s, s * (1 - hit * 0.06), s);
      const hidden = e.stealth && t >= e.revealedUntil;
      if (hidden !== v.hidden) {
        v.hidden = hidden;
        setHidden(m, hidden);
      }
      m.visible = !(e.untargetable && !e.flying && (e.state.burrowDepth ?? 1) >= 1 && burrowY < -0.45);
      m.userData.update?.(dt, e, time);
      if (v.inst) this._instance(v, e);
    }
    this.instancer.end();
    for (const [id, v] of this.enemyViews) {
      if (!seen.has(id)) {
        this._releaseEnemyModel(v);
        this.enemyViews.delete(id);
      }
    }
  }

  /** instanced enemy: pose its proxy into the instancer, or draw the proxy itself while ghosted */
  _instance(v, e) {
    const m = v.model;
    // a stealth-hidden enemy needs its own translucent ghost materials: draw the proxy meanwhile
    const asMesh = !!v.hidden;
    if (asMesh !== (m.parent === this.root)) {
      if (asMesh) this.root.add(m);
      else this.root.remove(m);
    }
    if (asMesh || !m.visible) return;
    m.updateMatrixWorld(true);
    if (!this.instancer.add(v.type, m, variantKey(e))) {
      // model does not fit its type's instancing slots: draw it as a plain mesh from now on
      v.inst = false;
      this.root.add(m);
    }
  }

  _newEnemyModel(def) {
    const m = buildEnemyModel(def);
    m.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });
    return m;
  }

  /**
   * Build one pooled model for each of these enemy defs ahead of time (shader warm-up, and no model
   * build at the type's first spawn). Returns the new models (not in the scene).
   */
  prebuildEnemies(defs) {
    const out = [];
    for (const def of defs) {
      if (this.enemyPool.get(def.id)?.length) continue;
      const m = this._newEnemyModel(def);
      let pool = this.enemyPool.get(def.id);
      if (!pool) this.enemyPool.set(def.id, (pool = []));
      pool.push(m);
      out.push(m);
      // instanced types: create their (empty) instanced meshes now so the warm-up compiles them too
      if (this.instancer.accepts(def)) this.instancer.prepare(def.id, m);
    }
    return out;
  }

  _takeEnemyModel(e, attach = true) {
    const pool = this.enemyPool.get(e.type);
    let m = pool && pool.pop();
    if (!m) m = this._newEnemyModel(e.def);
    m.visible = true;
    m.rotation.set(0, -e.angle, 0);
    m.userData.reset?.(e);
    if (attach) this.root.add(m);
    return m;
  }

  _releaseEnemyModel(v) {
    const m = v.model;
    this.root.remove(m);
    if (v.hidden) setHidden(m, false);
    let pool = this.enemyPool.get(v.type);
    if (!pool) this.enemyPool.set(v.type, (pool = []));
    if (pool.length < 40) pool.push(m);
    else disposeObject(m);
  }

  // ---------------------------------------------------------------- towers
  _syncTowers(dt, time) {
    const seen = this._seen;
    seen.clear();
    for (const tw of this.game.towers) {
      seen.add(tw.id);
      const key = tw.tier + (tw.branch || '');
      let v = this.towerViews.get(tw.id);
      if (!v || v.key !== key) {
        if (v) {
          this.root.remove(v.model);
          disposeObject(v.model);
        }
        const model = buildTowerModel(tw.def, tw.tier, tw.branch);
        model.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        model.position.set(tw.x, 0, tw.z);
        this.root.add(model);
        const pop = v ? 0.6 : 0.2;
        v = { model, key, recoil: 0, pop, barrelX: model.userData.barrel?.position.x ?? 0 };
        this.towerViews.set(tw.id, v);
        if (model.userData.turret) model.userData.turret.rotation.y = -tw.aim;
      }
      const m = v.model;
      if (v.pop < 1) {
        v.pop = Math.min(1, v.pop + dt * 3);
        const k = v.pop;
        const s = k < 1 ? 1 + Math.sin(k * Math.PI) * 0.18 : 1;
        m.scale.set(s, k * s, s);
      }
      const turret = m.userData.turret;
      if (turret) turret.rotation.y = -tw.aim;
      const barrel = m.userData.barrel;
      if (barrel && v.recoil > 0) {
        v.recoil = Math.max(0, v.recoil - dt * 6);
        barrel.position.x = v.barrelX - v.recoil * 0.08;
      }
      m.userData.update?.(dt, tw, time);
      m.userData.disabledFx?.(tw.disabled);
    }
    for (const [id, v] of this.towerViews) {
      if (!seen.has(id)) {
        this.root.remove(v.model);
        disposeObject(v.model);
        this.towerViews.delete(id);
      }
    }
  }

  // ---------------------------------------------------------------- projectiles
  _syncProjectiles(dt, time) {
    const seen = this._seen;
    seen.clear();
    for (const p of this.game.projectiles) {
      if (!p.alive) continue;
      seen.add(p.id);
      let v = this.projViews.get(p.id);
      if (!v) {
        const key = `${p.visual.model}|${p.visual.color}|${p.visual.size ?? 1}`;
        const pool = this.projPool.get(key);
        const model = (pool && pool.pop()) || buildProjectileModel(p.visual);
        model.visible = true;
        this.root.add(model);
        v = { model, key };
        this.projViews.set(p.id, v);
      }
      const m = v.model;
      m.position.set(p.x, p.y, p.z);
      const sp = Math.hypot(p.vx, p.vy, p.vz);
      if (sp > 0.01) {
        _dir.set(p.vx / sp, p.vy / sp, p.vz / sp);
        m.quaternion.setFromUnitVectors(_xAxis, _dir);
      }
      m.userData.update?.(dt, p, time);
    }
    for (const [id, v] of this.projViews) {
      if (!seen.has(id)) {
        this.root.remove(v.model);
        let pool = this.projPool.get(v.key);
        if (!pool) this.projPool.set(v.key, (pool = []));
        if (pool.length < 60) pool.push(v.model);
        this.projViews.delete(id);
      }
    }
  }

  // ---------------------------------------------------------------- zones (generic visuals; Fx may add more)
  _syncZones(dt, time) {
    const seen = this._seen;
    seen.clear();
    for (const z of this.game.zones) {
      if (!z.alive) continue;
      seen.add(z.id);
      let v = this.zoneViews.get(z.id);
      if (!v) {
        // shared unit disc / ring scaled by the radius; the disc material (opacity animates per zone) is
        // pooled per colour, so spawning zones creates no GPU buffers or materials
        const color = z.visual?.color || '#ff9800';
        const g = new THREE.Group();
        const disc = new THREE.Mesh(ZONE_DISC(), this._takeZoneMat(color));
        disc.rotation.x = -Math.PI / 2;
        disc.position.y = 0.03;
        const ring = new THREE.Mesh(ZONE_RING(), glow(color, 2));
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.04;
        g.add(disc, ring);
        this.root.add(g);
        v = { model: g, disc, color };
        this.zoneViews.set(z.id, v);
      }
      v.model.position.set(z.x, 0, z.z);
      v.model.scale.set(z.radius, 1, z.radius);
      const life = z.duration > 0 ? z.age / z.duration : 0;
      v.disc.material.opacity = (0.18 + Math.sin(time * 6) * 0.05) * (life > 0.85 ? (1 - life) / 0.15 : 1);
    }
    for (const [id, v] of this.zoneViews) {
      if (!seen.has(id)) {
        this.root.remove(v.model);
        let pool = this.zoneMatPool.get(v.color);
        if (!pool) this.zoneMatPool.set(v.color, (pool = []));
        if (pool.length < 16) pool.push(v.disc.material);
        else v.disc.material.dispose();
        this.zoneViews.delete(id);
      }
    }
  }

  _takeZoneMat(color) {
    const m = this.zoneMatPool.get(color)?.pop();
    if (m) return m;
    return new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
  }

  // ---------------------------------------------------------------- hero
  _syncHero(dt, time) {
    const h = this.game.hero;
    if (!h) return;
    if (!this.heroView) {
      const model = buildHeroModel(h.def);
      model.traverse((o) => {
        if (!o.isMesh) return;
        // glow parts (transparent / additive auras and shells) never cast shadows (§12.4 style rule)
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        o.castShadow = !mats.some((m) => m && (m.transparent || m.blending === THREE.AdditiveBlending));
      });
      // unlit and below the bloom threshold: a glowing ring bloomed into a blob that hid the hero
      // (especially next to a power node's light shaft)
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.34, 0.42, 32),
        basic(h.def.color || '#ffffff', { transparent: true, opacity: 0.8, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      const holder = new THREE.Group();
      holder.add(model, ring);
      this.root.add(holder);
      this.heroView = { holder, model, ring };
    }
    const { holder, model, ring } = this.heroView;
    holder.position.set(h.x, h.y, h.z);
    let d = -h.facing - model.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    model.rotation.y += d * Math.min(1, dt * 12);
    ring.rotation.z += dt;
    model.userData.update?.(dt, h, time);
  }

  dispose() {
    this._offFire();
    this._offHero();
    this.scene.remove(this.root);
    disposeObject(this.root);
    for (const pool of this.enemyPool.values()) for (const m of pool) disposeObject(m);
    for (const v of this.enemyViews.values()) if (!v.model.parent) disposeObject(v.model);
    this.instancer.dispose();
    for (const v of this.zoneViews.values()) v.disc.material.dispose();
    for (const pool of this.zoneMatPool.values()) for (const m of pool) m.dispose();
    this.bars.dispose();
  }
}

const _dir = new THREE.Vector3();
const _xAxis = new THREE.Vector3(1, 0, 0);

// unit zone geometries (radius 1; the zone group is scaled by its radius). Never disposed: shared().
let _zoneDisc = null;
let _zoneRing = null;
const ZONE_DISC = () => _zoneDisc || (_zoneDisc = shared(new THREE.CircleGeometry(1, 32)));
const ZONE_RING = () => _zoneRing || (_zoneRing = shared(new THREE.RingGeometry(0.94, 1, 40)));

/** stealth look: swap to translucent clones of the model's materials */
function setHidden(model, hidden) {
  if (model.userData.setHidden) return model.userData.setHidden(hidden);
  model.traverse((o) => {
    if (!o.isMesh) return;
    if (hidden) {
      if (!o.userData._origMat) {
        o.userData._origMat = o.material;
        const m = o.material.clone();
        m.transparent = true;
        m.opacity = 0.22;
        m.depthWrite = false;
        o.userData._ghostMat = m;
      }
      o.material = o.userData._ghostMat;
    } else if (o.userData._origMat) {
      o.material = o.userData._origMat;
    }
  });
}

/** flag the first `count` floats of an instanced attribute for upload (nothing when empty) */
function upload(attr, count) {
  if (count <= 0) return;
  attr.clearUpdateRanges();
  attr.addUpdateRange(0, count);
  attr.needsUpdate = true;
}

/** Instanced billboard health bars (background, hp fill, shield fill) */
class HealthBars {
  constructor(parent) {
    this.cap = 512;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0.5, 0, 0); // anchor left edge
    this.geo = geo;
    const mk = (color, order) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }), this.cap);
      m.renderOrder = order;
      m.frustumCulled = false;
      m.count = 0;
      parent.add(m);
      return m;
    };
    this.bg = mk('#1a1a1a', 50);
    this.fill = mk('#ffffff', 51);
    this.shield = mk('#7fdcff', 52);
    this.fill.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3), 3);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._bgP = new THREE.Vector3();
    this._sp = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._c = new THREE.Color();
    this._right = new THREE.Vector3();
  }

  update(game, views, camera) {
    let n = 0;
    let ns = 0;
    const q = camera.quaternion;
    this._right.set(1, 0, 0).applyQuaternion(q);
    for (const e of game.enemies) {
      if (!e.alive || n >= this.cap) continue;
      const showAlways = e.boss;
      if (!showAlways && e.hp >= e.maxHp && e.shield >= e.maxShield) continue;
      const v = views.get(e.id);
      if (!v || !v.model.visible || v.hidden) continue;
      const w = e.boss ? 1.6 : 0.5 + Math.min(0.4, e.size * 0.2);
      const h = e.boss ? 0.1 : 0.06;
      const top = (v.model.userData.height ?? 0.8 * e.size) + 0.18;
      const px = v.model.position.x - this._right.x * w * 0.5;
      const py = v.model.position.y + top;
      const pz = v.model.position.z - this._right.z * w * 0.5;
      this._p.set(px, py, pz);
      this._s.set(w + 0.04, h + 0.04, 1);
      const bgP = this._bgP.copy(this._p).addScaledVector(this._right, -0.02);
      this._m.compose(bgP, q, this._s);
      this.bg.setMatrixAt(n, this._m);
      const frac = Math.max(0, e.hp / e.maxHp);
      this._s.set(Math.max(0.001, w * frac), h, 1);
      this._m.compose(this._p, q, this._s);
      this.fill.setMatrixAt(n, this._m);
      this._c.setHSL(frac * 0.33, 0.85, 0.5);
      this.fill.setColorAt(n, this._c);
      if (e.maxShield > 0 && e.shield > 0) {
        this._s.set(Math.max(0.001, w * (e.shield / e.maxShield)), h * 0.5, 1);
        const sp = this._sp.copy(this._p);
        sp.y += h * 0.75;
        this._m.compose(sp, q, this._s);
        this.shield.setMatrixAt(ns++, this._m);
      }
      n++;
    }
    this.bg.count = n;
    this.fill.count = n;
    this.shield.count = ns;
    // upload only the live instances (the buffers hold 512)
    upload(this.bg.instanceMatrix, n * 16);
    upload(this.fill.instanceMatrix, n * 16);
    upload(this.shield.instanceMatrix, ns * 16);
    if (this.fill.instanceColor) upload(this.fill.instanceColor, n * 3);
  }

  dispose() {
    this.geo.dispose();
    this.bg.material.dispose();
    this.fill.material.dispose();
    this.shield.material.dispose();
  }
}
