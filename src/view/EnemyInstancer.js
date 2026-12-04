import * as THREE from 'three';
import { variantOf } from './fx/statusFx.js';

/**
 * Instanced drawing for regular enemies.
 *
 * Every enemy model is a small hierarchy of meshes (body, legs, wings, glow bits), so a big wave costs
 * one draw call per part per enemy. For instanced types the per-enemy model is kept only as an
 * invisible PROXY (detached from the scene): EntityViews and the model's own update() still pose it
 * exactly as before (walk cycles, part visibility...), then add() copies each part's world matrix into
 * one InstancedMesh per (type, part slot, material variant).
 *
 * Buckets are keyed by the part's current base material (models that swap materials at runtime via
 * kit Look.set(), e.g. a phasing Wraith, simply move to another bucket) and by the status variant:
 * hit flash / frozen / burning / poisoned / chilled use the same material variants as fx/statusFx.js.
 * Stealth-hidden enemies fall back to drawing their proxy (ghost look). Bosses (cinematic, few) and
 * stealth types keep plain meshes.
 */

// instanced materials must not be shared with plain meshes (a material rendered both ways flips
// between two programs on every switch); one clone per source material, kept for the session
const instMats = new WeakMap();
function instMat(m) {
  let c = instMats.get(m);
  if (!c) {
    c = m.clone();
    c.userData = { shared: true };
    instMats.set(m, c);
  }
  return c;
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

function meshesOf(model) {
  let list = model.userData._instMeshes;
  if (!list) {
    list = [];
    model.traverse((o) => {
      if (o.isMesh && !o.isInstancedMesh) list.push(o);
    });
    model.userData._instMeshes = list;
  }
  return list;
}

/** the part's own material, ignoring status variants (kit models track it in userData.baseMat) */
const baseOf = (pm) => pm.userData.baseMat || pm.material;

function shownIn(mesh, root) {
  for (let o = mesh; o && o !== root; o = o.parent) if (!o.visible) return false;
  return true;
}

/**
 * One InstancedMesh per (type, part slot, material variant). Its sort key is refreshed every frame:
 * three.js orders transparent objects (and opaque ones, front to back) by `object.boundingSphere`, which
 * it computes only once, lazily, for an InstancedMesh, so without the refresh translucent buckets
 * (glass bodies, ETHER shells, barriers) would keep the draw order of wherever their first instances stood.
 * Instances inside one bucket (same type, part and material) still draw in game.enemies order.
 */
class Bucket {
  constructor(parent, geometry, material, renderOrder, cap = 32) {
    this.parent = parent;
    this.n = 0;
    // shown instances this frame: position sum (sort centre = mean) and bounds (sphere radius)
    this.k = 0;
    this.sx = this.sy = this.sz = 0;
    this.min = new THREE.Vector3();
    this.max = new THREE.Vector3();
    this._make(geometry, material, renderOrder, cap);
  }

  _make(geometry, material, renderOrder, cap) {
    const m = new THREE.InstancedMesh(geometry, material, cap);
    m.frustumCulled = false;
    m.boundingSphere = this.mesh?.boundingSphere ?? new THREE.Sphere(); // kept current in end(), never lazily computed
    m.count = 0;
    m.visible = false;
    m.renderOrder = renderOrder;
    m.receiveShadow = false;
    this.parent.add(m);
    this.mesh = m;
    this.cap = cap;
  }

  push(matrix, castShadow) {
    if (this.n >= this.cap) {
      // grow: copy the instances written so far into a mesh twice the size
      const old = this.mesh;
      this._make(old.geometry, old.material, old.renderOrder, this.cap * 2);
      this.mesh.instanceMatrix.array.set(old.instanceMatrix.array.subarray(0, this.n * 16));
      this.mesh.castShadow = old.castShadow;
      this.parent.remove(old);
      old.dispose();
    }
    if (this.n === 0) this.mesh.castShadow = castShadow;
    this.mesh.setMatrixAt(this.n++, matrix);
    if (matrix !== ZERO) {
      // instance matrices are world matrices (the bucket's parent is the untransformed entity root)
      const e = matrix.elements;
      const x = e[12];
      const y = e[13];
      const z = e[14];
      if (this.k === 0) {
        this.min.set(x, y, z);
        this.max.set(x, y, z);
      } else {
        if (x < this.min.x) this.min.x = x;
        else if (x > this.max.x) this.max.x = x;
        if (y < this.min.y) this.min.y = y;
        else if (y > this.max.y) this.max.y = y;
        if (z < this.min.z) this.min.z = z;
        else if (z > this.max.z) this.max.z = z;
      }
      this.sx += x;
      this.sy += y;
      this.sz += z;
      this.k++;
    }
  }

  end() {
    const m = this.mesh;
    m.count = this.n;
    m.visible = this.n > 0;
    if (this.n > 0) {
      const a = m.instanceMatrix;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * 16);
      a.needsUpdate = true;
      if (this.k > 0) {
        // sort centre = mean position of the shown instances; radius reaches their farthest bounds corner
        // plus the part's own size (frustumCulled is false, so the radius is only informational)
        const s = m.boundingSphere;
        const c = s.center.set(this.sx / this.k, this.sy / this.k, this.sz / this.k);
        const { min, max } = this;
        const dx = Math.max(c.x - min.x, max.x - c.x);
        const dy = Math.max(c.y - min.y, max.y - c.y);
        const dz = Math.max(c.z - min.z, max.z - c.z);
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        s.radius = Math.sqrt(dx * dx + dy * dy + dz * dz) + m.geometry.boundingSphere.radius;
      }
    }
    this.n = 0;
    this.k = 0;
    this.sx = this.sy = this.sz = 0;
  }

  dispose() {
    this.parent.remove(this.mesh);
    this.mesh.dispose();
  }
}

export class EnemyInstancer {
  constructor(parent) {
    this.parent = parent;
    this.types = new Map(); // type -> { slots: [{ geometry, renderOrder, byMat: Map(material -> Map(key -> Bucket)) }], broken }
    this.buckets = [];
  }

  accepts(def) {
    return !def.boss && !def.stealth && this.types.get(def.id)?.broken !== true;
  }

  _type(type, model) {
    let t = this.types.get(type);
    if (!t) {
      const slots = meshesOf(model).map((pm) => ({ geometry: pm.geometry, renderOrder: pm.renderOrder, byMat: new Map() }));
      t = { slots, broken: false };
      this.types.set(type, t);
    }
    return t;
  }

  /** create the base buckets for a type up front (shader warm-up); model: a proxy of that type */
  prepare(type, model) {
    const t = this._type(type, model);
    const meshes = meshesOf(model);
    t.slots.forEach((s, i) => this._bucket(s, baseOf(meshes[i]), null));
  }

  _bucket(slot, base, key) {
    let byKey = slot.byMat.get(base);
    if (!byKey) slot.byMat.set(base, (byKey = new Map()));
    let b = byKey.get(key);
    if (!b) {
      const material = instMat(key ? variantOf(base, key) : base);
      b = new Bucket(this.parent, slot.geometry, material, slot.renderOrder);
      byKey.set(key, b);
      this.buckets.push(b);
    }
    return b;
  }

  /**
   * Draw this posed proxy (world matrices up to date) with material variant `key` (null = normal).
   * Returns false when the model does not match its type's slots (it must then be drawn as a mesh).
   */
  add(type, model, key) {
    const t = this._type(type, model);
    const meshes = meshesOf(model);
    if (t.broken || meshes.length !== t.slots.length) {
      t.broken = true;
      return false;
    }
    for (let i = 0; i < meshes.length; i++) {
      const pm = meshes[i];
      const b = this._bucket(t.slots[i], baseOf(pm), key);
      b.push(shownIn(pm, model) ? pm.matrixWorld : ZERO, pm.castShadow);
    }
    return true;
  }

  /** upload this frame's instances (buckets nobody used this frame are hidden) */
  end() {
    for (const b of this.buckets) b.end();
  }

  dispose() {
    for (const b of this.buckets) b.dispose();
    this.buckets = [];
    this.types.clear();
  }
}
