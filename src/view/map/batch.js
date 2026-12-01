import * as THREE from 'three';

/**
 * Static geometry batcher: bakes many (geometry, matrix) parts into ONE BufferGeometry so a whole
 * category of scenery (decor, ground detail, path stones ...) costs a single draw call.
 * Output attributes: position, normal (flat), color, glow, sway, bob, phase — see envMaterial.js.
 *
 *   const b = new GeoBatch();
 *   b.add(geo, matrix, { phase, sway, tint });   // geo: non-indexed with a 'color' attribute (decor.js paint/compose)
 *   const merged = b.build();                    // null when empty
 * Source geometries are not disposed (they are usually shared variants); dispose them yourself.
 */
export class GeoBatch {
  constructor() {
    this.items = [];
    this.count = 0;
  }

  /**
   * @param {THREE.BufferGeometry} geo
   * @param {THREE.Matrix4} matrix
   * @param {{phase?:number, sway?:number, tint?:THREE.Color|null, glowMul?:number}} o
   *   sway: amplitude at the top of the geometry (scaled by (y/height)^1.5 so the base stays planted)
   */
  add(geo, matrix, o = {}) {
    if (!geo) return;
    let g = geo;
    if (geo.index) {
      g = geo.userData._nonIndexed;
      if (!g) {
        g = geo.userData._nonIndexed = geo.toNonIndexed();
        (this._tmp ||= []).push(geo);
      }
    }
    this.items.push({ geo: g, m: matrix.clone(), phase: o.phase ?? 0, sway: o.sway ?? geo.userData.sway ?? 0, tint: o.tint || null, glowMul: o.glowMul ?? 1 });
    this.count += g.attributes.position.count;
  }

  get empty() {
    return this.count === 0;
  }

  build() {
    const n = this.count;
    if (!n) return null;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const glow = new Float32Array(n);
    const sway = new Float32Array(n);
    const bob = new Float32Array(n);
    const phase = new Float32Array(n);
    let o = 0;
    for (const it of this.items) {
      const g = it.geo;
      const P = g.attributes.position;
      const C = g.attributes.color;
      const G = g.attributes.glow;
      const B = g.attributes.bob;
      let maxY = g.userData._maxY;
      if (maxY === undefined) {
        maxY = 0.001;
        for (let i = 0; i < P.count; i++) maxY = Math.max(maxY, P.getY(i));
        g.userData._maxY = maxY;
      }
      const e = it.m.elements;
      const sy = Math.hypot(e[4], e[5], e[6]);
      const tr = it.tint ? it.tint.r : 1;
      const tg = it.tint ? it.tint.g : 1;
      const tb = it.tint ? it.tint.b : 1;
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i);
        const y = P.getY(i);
        const z = P.getZ(i);
        const o3 = o * 3;
        pos[o3] = e[0] * x + e[4] * y + e[8] * z + e[12];
        pos[o3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        pos[o3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        if (C) {
          col[o3] = C.getX(i) * tr;
          col[o3 + 1] = C.getY(i) * tg;
          col[o3 + 2] = C.getZ(i) * tb;
        } else {
          col[o3] = tr;
          col[o3 + 1] = tg;
          col[o3 + 2] = tb;
        }
        glow[o] = G ? G.getX(i) * it.glowMul : 0;
        bob[o] = B ? B.getX(i) * sy : 0;
        if (it.sway > 0) {
          const k = Math.min(1, Math.max(0, y / maxY));
          sway[o] = it.sway * k * Math.sqrt(k) * sy;
        }
        phase[o] = it.phase;
        o++;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
    geo.setAttribute('sway', new THREE.BufferAttribute(sway, 1));
    geo.setAttribute('bob', new THREE.BufferAttribute(bob, 1));
    geo.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    for (const src of this._tmp || []) {
      src.userData._nonIndexed?.dispose();
      delete src.userData._nonIndexed;
    }
    this._tmp = null;
    return geo;
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** compose a matrix from position / yaw (or euler) / scale (number or [x,y,z]); returns a shared temp matrix */
export function trs(x, y, z, ry = 0, s = 1, rx = 0, rz = 0) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  if (Array.isArray(s)) _s.set(s[0], s[1], s[2]);
  else _s.set(s, s, s);
  return _m.compose(_p, _q, _s);
}
