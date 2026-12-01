import * as THREE from 'three';
import { clamp, lerp } from '../core/util.js';

/**
 * Orbit-style RTS camera around a ground target point.
 *  - mouse wheel / pinch: zoom
 *  - right-drag (or two-finger drag): pan
 *  - middle-drag / alt+left-drag / Q,E keys: rotate
 *  - WASD / arrow keys: pan
 * Left-drag beyond a small threshold also pans (so touch & mouse users can drag the map);
 * `consumedClick` tells the interaction layer to ignore the click that ends a drag.
 */
export class CameraController {
  constructor(camera, dom, bounds) {
    this.camera = camera;
    this.dom = dom;
    this.bounds = bounds; // { minX, maxX, minZ, maxZ }
    this.target = new THREE.Vector3((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2);
    this.goal = this.target.clone();
    const span = Math.max(bounds.maxX - bounds.minX, (bounds.maxZ - bounds.minZ) * 1.6);
    this.minDist = 6;
    this.maxDist = Math.max(18, span * 1.35);
    this.distance = this.goalDistance = clamp(span * 0.95, this.minDist, this.maxDist);
    this.yaw = this.goalYaw = 0; // 0 = looking toward -z (north)
    this.pitch = this.goalPitch = 0.95; // radians above horizon
    this.keys = new Set();
    this.enabled = true;
    this.shake = 0;
    this.consumedClick = false;
    this._pointers = new Map();
    this._drag = null;
    this._bind();
    this.update(1);
  }

  _bind() {
    const d = this.dom;
    this._h = {
      wheel: (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        const f = Math.exp(Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120) * 0.0018);
        this.goalDistance = clamp(this.goalDistance * f, this.minDist, this.maxDist);
      },
      down: (e) => {
        if (!this.enabled) return;
        this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const mode = e.button === 2 ? 'pan' : e.button === 1 || (e.button === 0 && e.altKey) ? 'rotate' : 'maybe';
        if (this._pointers.size === 2) {
          const [a, b] = [...this._pointers.values()];
          this._drag = { mode: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
        } else {
          this._drag = { mode, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
        }
        this.consumedClick = false;
      },
      move: (e) => {
        if (!this._pointers.has(e.pointerId)) return;
        this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const dr = this._drag;
        if (!dr) return;
        if (dr.mode === 'pinch' && this._pointers.size >= 2) {
          const [a, b] = [...this._pointers.values()];
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          const cx = (a.x + b.x) / 2;
          const cy = (a.y + b.y) / 2;
          if (dr.dist > 0) this.goalDistance = clamp(this.goalDistance * (dr.dist / dist), this.minDist, this.maxDist);
          this._panPixels(cx - dr.cx, cy - dr.cy);
          dr.dist = dist;
          dr.cx = cx;
          dr.cy = cy;
          this.consumedClick = true;
          return;
        }
        const dx = e.clientX - dr.x;
        const dy = e.clientY - dr.y;
        dr.x = e.clientX;
        dr.y = e.clientY;
        if (dr.mode === 'maybe') {
          if (Math.hypot(e.clientX - dr.sx, e.clientY - dr.sy) > 8) {
            dr.mode = 'pan';
            dr.moved = true;
          } else return;
        }
        if (dr.mode === 'pan') {
          this._panPixels(dx, dy);
          this.consumedClick = true;
        } else if (dr.mode === 'rotate') {
          this.goalYaw -= dx * 0.006;
          this.goalPitch = clamp(this.goalPitch + dy * 0.004, 0.45, 1.35);
          this.consumedClick = true;
        }
      },
      up: (e) => {
        this._pointers.delete(e.pointerId);
        if (this._pointers.size === 0) this._drag = null;
        else if (this._drag?.mode === 'pinch') this._drag = null;
      },
      key: (e) => {
        if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
        if (e.type === 'keydown') this.keys.add(e.code);
        else this.keys.delete(e.code);
      },
      blur: () => this.keys.clear(),
      ctx: (e) => e.preventDefault(),
    };
    d.addEventListener('wheel', this._h.wheel, { passive: false });
    d.addEventListener('pointerdown', this._h.down);
    window.addEventListener('pointermove', this._h.move);
    window.addEventListener('pointerup', this._h.up);
    window.addEventListener('pointercancel', this._h.up);
    window.addEventListener('keydown', this._h.key);
    window.addEventListener('keyup', this._h.key);
    window.addEventListener('blur', this._h.blur);
    d.addEventListener('contextmenu', this._h.ctx);
  }

  _panPixels(dx, dy) {
    const scale = (this.distance / (this.dom.clientHeight || 800)) * 1.6;
    const cos = Math.cos(this.yaw);
    const sin = Math.sin(this.yaw);
    // screen right = (cos, -sin) in xz ; screen up(forward) = (-sin, -cos)
    this.goal.x -= (dx * cos + dy * sin) * scale;
    this.goal.z -= (-dx * sin + dy * cos) * scale;
    this._clampGoal();
  }

  _clampGoal() {
    const b = this.bounds;
    this.goal.x = clamp(this.goal.x, b.minX, b.maxX);
    this.goal.z = clamp(this.goal.z, b.minZ, b.maxZ);
  }

  focus(x, z, distance = null) {
    this.goal.set(x, 0, z);
    this._clampGoal();
    if (distance) this.goalDistance = clamp(distance, this.minDist, this.maxDist);
  }

  addShake(amount) {
    this.shake = Math.min(1.2, this.shake + amount);
  }

  update(dt) {
    if (this.enabled) {
      const k = this.keys;
      const speed = this.distance * 0.9 * dt;
      let fx = 0;
      let fz = 0;
      if (k.has('KeyW') || k.has('ArrowUp')) fz -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) fz += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) fx -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) fx += 1;
      if (fx || fz) {
        const cos = Math.cos(this.yaw);
        const sin = Math.sin(this.yaw);
        this.goal.x += (fx * cos + fz * sin) * speed;
        this.goal.z += (-fx * sin + fz * cos) * speed;
        this._clampGoal();
      }
      if (k.has('KeyQ')) this.goalYaw += 1.5 * dt;
      if (k.has('KeyE')) this.goalYaw -= 1.5 * dt;
    }
    const t = 1 - Math.pow(0.0001, dt);
    this.target.lerp(this.goal, t);
    this.distance = lerp(this.distance, this.goalDistance, t);
    this.yaw = lerp(this.yaw, this.goalYaw, t);
    this.pitch = lerp(this.pitch, this.goalPitch, t);

    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const cam = this.camera;
    cam.position.set(
      this.target.x + Math.sin(this.yaw) * cp * this.distance,
      this.target.y + sp * this.distance,
      this.target.z + Math.cos(this.yaw) * cp * this.distance,
    );
    if (this.shake > 0.001) {
      const s = this.shake * 0.25;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
      cam.position.z += (Math.random() - 0.5) * s;
      this.shake *= Math.pow(0.02, dt);
    }
    cam.lookAt(this.target);
  }

  dispose() {
    const d = this.dom;
    d.removeEventListener('wheel', this._h.wheel);
    d.removeEventListener('pointerdown', this._h.down);
    window.removeEventListener('pointermove', this._h.move);
    window.removeEventListener('pointerup', this._h.up);
    window.removeEventListener('pointercancel', this._h.up);
    window.removeEventListener('keydown', this._h.key);
    window.removeEventListener('keyup', this._h.key);
    window.removeEventListener('blur', this._h.blur);
    d.removeEventListener('contextmenu', this._h.ctx);
  }
}
