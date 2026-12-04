import * as THREE from 'three';
import { rgb } from './fxkit.js';
import { GLSL_SAFE_ATAN } from '../shaderGuards.js';

/**
 * GPU-friendly CPU-simulated particle system: ONE THREE.Points draw call per system.
 *
 *   particles.emit({ x, y, z, count, color, color2?, size, life, speed, spread, spreadY, up, upBias,
 *                    dir?:{x,y,z}, cone, gravity, drag, grow,
 *                    shape?, spin?, bright?, fadeIn? })
 *
 * shape: 'soft' (default) | 'star' (4-point sparkle) | 'ring' (bubble) | 'chunk' (faceted debris)
 *        | 'plus' (heal) | 'smoke' (lumpy puff) | 'ember' (hot dot)
 * spin:  angular velocity (rad/s, randomised sign) for rotated shapes
 * sphere: true = velocities over the full sphere (default: upper hemisphere shaped by up/upBias)
 * bright: HDR multiplier on the colour (> 1 makes additive particles bloom)
 *
 * Two systems exist in Fx: additive (glows: sparks, fire, magic) and normal (smoke, debris, dust).
 * `density` (0..1, set by Fx from the quality setting) scales every emit count (probabilistic rounding).
 * Emit options objects are read synchronously and may be reused by callers (no allocations here).
 */
export const SHAPES = { soft: 0, star: 1, ring: 2, chunk: 3, plus: 4, smoke: 5, ember: 6 };

function touch(attr, count) {
  if (attr.clearUpdateRanges) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, count);
  }
  attr.needsUpdate = true;
}

export class Particles {
  constructor(scene, { capacity = 6000, additive = true } = {}) {
    this.cap = capacity;
    this.additive = additive;
    this.density = 1;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity);
    this.alpha = new Float32Array(capacity);
    this.sr = new Float32Array(capacity * 2); // shape, rotation
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('sr', new THREE.BufferAttribute(this.sr, 2).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    this.geo = geo;
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { scale: { value: 400 }, maxSize: { value: 256 } },
      vertexShader: /* glsl */ `
        attribute float size; attribute float alpha; attribute vec3 color; attribute vec2 sr;
        varying vec3 vColor; varying float vAlpha; varying float vShape; varying float vRot;
        uniform float scale; uniform float maxSize;
        void main() {
          vColor = color; vAlpha = alpha; vShape = sr.x; vRot = sr.y;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = min(maxSize, size * scale / max(0.1, -mv.z));
          if (alpha <= 0.0) gl_PointSize = 0.0;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor; varying float vAlpha; varying float vShape; varying float vRot;
        ${GLSL_SAFE_ATAN}
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float s = vShape;
          if (s > 0.5 && s < 5.5) {
            float c = cos(vRot), sn = sin(vRot);
            p = vec2(c * p.x - sn * p.y, sn * p.x + c * p.y);
          }
          float r = length(p) * 2.0;
          float a;
          vec3 col = vColor;
          if (s < 0.5) {                       // soft glow
            float k = max(0.0, 1.0 - r);
            a = k * k * (1.5 - 0.5 * k);
          } else if (s < 1.5) {                // 4-point sparkle
            vec2 q = abs(p) * 2.0;
            float rays = max(0.0, 1.0 - q.x * 7.0) * (1.0 - q.y) + max(0.0, 1.0 - q.y * 7.0) * (1.0 - q.x);
            float core = max(0.0, 1.0 - r * 2.2);
            a = min(1.0, rays + core * core * 1.5);
            col = mix(vColor, vec3(1.0), core * 0.6);
          } else if (s < 2.5) {                // bubble ring + highlight
            float ring = smoothstep(0.62, 0.82, r) * (1.0 - smoothstep(0.86, 1.0, r));
            float hl = 1.0 - smoothstep(0.0, 0.22, length(p + vec2(0.16, -0.16)));
            a = ring + hl * 0.9 + (1.0 - r) * 0.12;
            if (r > 1.0) a = 0.0;
          } else if (s < 3.5) {                // faceted debris chunk
            vec2 q = abs(p) * 2.0;
            float m = max(q.x + q.y * 0.35, q.y + q.x * 0.35);
            a = 1.0 - smoothstep(0.82, 0.92, m);
            col *= (p.x + p.y) > 0.0 ? 0.72 : (p.x - p.y > 0.0 ? 1.0 : 1.18);
          } else if (s < 4.5) {                // plus sign
            vec2 q = abs(p) * 2.0;
            float bar = min(q.x, q.y);
            a = (1.0 - smoothstep(0.22, 0.3, bar)) * (1.0 - smoothstep(0.8, 0.92, max(q.x, q.y)));
            a = max(a, max(0.0, 1.0 - r) * 0.25);
          } else if (s < 5.5) {                // lumpy smoke puff
            float ang = safeAtan(p.y, p.x); // p = (0, 0) at the centre of an odd-sized point
            float edge = 0.86 + 0.1 * sin(ang * 5.0 + vRot * 3.0) + 0.05 * sin(ang * 9.0 - vRot * 2.0);
            a = 1.0 - smoothstep(edge * 0.35, edge, r);
            col *= 0.88 + 0.24 * (0.5 - p.y);
          } else {                             // ember: hot core dot
            float k = max(0.0, 1.0 - r);
            a = k * k;
            col = mix(vColor, vec3(1.0), k * k * 0.7);
          }
          a *= vAlpha;
          if (a <= 0.004) discard;
          gl_FragColor = vec4(col, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 20 : 19;
    scene.add(this.points);

    // simulation state (structure of arrays)
    this.n = 0;
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.baseSize = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.c1 = new Float32Array(capacity * 3);
    this.c2 = new Float32Array(capacity * 3);
    this.grow = new Float32Array(capacity);
    this.spin = new Float32Array(capacity);
    this.fadeIn = new Float32Array(capacity);
  }

  setViewportHeight(h) {
    this.material.uniforms.scale.value = h * 0.9;
    this.material.uniforms.maxSize.value = Math.max(64, h * 0.35);
  }

  emit(o) {
    let count = (o.count ?? 10) * this.density;
    const whole = Math.floor(count);
    count = whole + (Math.random() < count - whole ? 1 : 0);
    if (count <= 0) return;
    const a = rgb(o.color ?? '#ffffff');
    const b = rgb(o.color2 ?? o.color ?? '#ffffff');
    const bright = o.bright ?? 1;
    const shape = o.shape ? SHAPES[o.shape] ?? 0 : 0;
    const spinBase = o.spin ?? (shape === 3 ? 8 : shape === 5 ? 0.8 : 0);
    const spread = o.spread ?? 0;
    const spreadY = o.spreadY ?? 0;
    const speedBase = o.speed ?? 1;
    const lifeBase = o.life ?? 0.6;
    const sizeBase = o.size ?? 0.15;
    const gravity = o.gravity ?? 0;
    const drag = o.drag ?? 1.5;
    const grow = o.grow ?? 0;
    const up = o.up ?? 0.6;
    const upBias = o.upBias ?? 0.2;
    const dir = o.dir;
    const sphere = !!o.sphere;
    const jitter = o.cone ?? 0.3;
    const fadeIn = o.fadeIn ?? 0.1;
    for (let k = 0; k < count; k++) {
      const i = this.n < this.cap ? this.n++ : (Math.random() * this.cap) | 0; // full: overwrite a random slot
      const i3 = i * 3;
      const sp = spread * Math.sqrt(Math.random());
      const ang = Math.random() * Math.PI * 2;
      this.pos[i3] = o.x + Math.cos(ang) * sp;
      this.pos[i3 + 1] = (o.y ?? 0) + (Math.random() - 0.5) * spreadY;
      this.pos[i3 + 2] = o.z + Math.sin(ang) * sp;
      const speed = speedBase * (0.4 + Math.random() * 0.6);
      let vx;
      let vy;
      let vz;
      if (dir) {
        vx = dir.x + (Math.random() - 0.5) * jitter;
        vy = dir.y + (Math.random() - 0.5) * jitter;
        vz = dir.z + (Math.random() - 0.5) * jitter;
        const l = Math.hypot(vx, vy, vz) || 1;
        vx /= l;
        vy /= l;
        vz /= l;
      } else {
        const uu = Math.random() * 2 - 1;
        const th = Math.random() * Math.PI * 2;
        const r = Math.sqrt(1 - uu * uu);
        vx = r * Math.cos(th);
        vy = sphere ? uu : Math.abs(uu) * up + upBias;
        vz = r * Math.sin(th);
      }
      this.vel[i3] = vx * speed;
      this.vel[i3 + 1] = vy * speed;
      this.vel[i3 + 2] = vz * speed;
      const life = lifeBase * (0.6 + Math.random() * 0.4);
      this.life[i] = life;
      this.maxLife[i] = life;
      this.baseSize[i] = sizeBase * (0.7 + Math.random() * 0.6);
      this.grav[i] = gravity;
      this.drag[i] = drag;
      this.grow[i] = grow;
      this.fadeIn[i] = fadeIn;
      this.spin[i] = spinBase * (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random());
      this.sr[i * 2] = shape;
      this.sr[i * 2 + 1] = Math.random() * 6.283;
      this.c1[i3] = a.r * bright;
      this.c1[i3 + 1] = a.g * bright;
      this.c1[i3 + 2] = a.b * bright;
      this.c2[i3] = b.r * bright;
      this.c2[i3 + 1] = b.g * bright;
      this.c2[i3 + 2] = b.b * bright;
      this.alpha[i] = 0;
    }
  }

  _kill(i) {
    const last = --this.n;
    if (i === last) return;
    const i3 = i * 3;
    const l3 = last * 3;
    for (let k = 0; k < 3; k++) {
      this.pos[i3 + k] = this.pos[l3 + k];
      this.vel[i3 + k] = this.vel[l3 + k];
      this.c1[i3 + k] = this.c1[l3 + k];
      this.c2[i3 + k] = this.c2[l3 + k];
    }
    this.life[i] = this.life[last];
    this.maxLife[i] = this.maxLife[last];
    this.baseSize[i] = this.baseSize[last];
    this.grav[i] = this.grav[last];
    this.drag[i] = this.drag[last];
    this.grow[i] = this.grow[last];
    this.spin[i] = this.spin[last];
    this.fadeIn[i] = this.fadeIn[last];
    this.sr[i * 2] = this.sr[last * 2];
    this.sr[i * 2 + 1] = this.sr[last * 2 + 1];
  }

  update(dt) {
    if (dt > 0) {
      for (let i = 0; i < this.n; i++) {
        this.life[i] -= dt;
        if (this.life[i] <= 0) {
          this._kill(i);
          i--;
          continue;
        }
        const i3 = i * 3;
        const dr = Math.exp(-this.drag[i] * dt);
        this.vel[i3] *= dr;
        this.vel[i3 + 1] = this.vel[i3 + 1] * dr - this.grav[i] * dt;
        this.vel[i3 + 2] *= dr;
        this.pos[i3] += this.vel[i3] * dt;
        this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
        this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
        const t = 1 - this.life[i] / this.maxLife[i];
        this.col[i3] = this.c1[i3] + (this.c2[i3] - this.c1[i3]) * t;
        this.col[i3 + 1] = this.c1[i3 + 1] + (this.c2[i3 + 1] - this.c1[i3 + 1]) * t;
        this.col[i3 + 2] = this.c1[i3 + 2] + (this.c2[i3 + 2] - this.c1[i3 + 2]) * t;
        this.size[i] = this.baseSize[i] * (1 + this.grow[i] * t);
        const fi = this.fadeIn[i];
        this.alpha[i] = t < fi ? t / fi : 1 - (t - fi) / (1 - fi);
        if (this.spin[i] !== 0) this.sr[i * 2 + 1] += this.spin[i] * dt;
      }
    }
    const g = this.geo;
    g.setDrawRange(0, this.n);
    if (this.n > 0) {
      // upload only the live prefix of each buffer
      const n = this.n;
      touch(g.attributes.position, n * 3);
      touch(g.attributes.color, n * 3);
      touch(g.attributes.size, n);
      touch(g.attributes.alpha, n);
      touch(g.attributes.sr, n * 2);
    }
  }

  clear() {
    this.n = 0;
  }

  dispose() {
    this.points.parent?.remove(this.points);
    this.geo.dispose();
    this.material.dispose();
  }
}
