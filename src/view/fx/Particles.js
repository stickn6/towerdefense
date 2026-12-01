import * as THREE from 'three';

/**
 * GPU-friendly CPU-simulated particle system: one THREE.Points draw call for everything.
 *   particles.emit({ x, y, z, count, color, color2?, size, life, speed, spread, up, gravity, drag, additive? })
 * Two systems exist in Fx: additive (glows: sparks, fire, magic) and normal (smoke, debris, dust).
 */
export class Particles {
  constructor(scene, { capacity = 6000, additive = true } = {}) {
    this.cap = capacity;
    this.additive = additive;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity);
    this.alpha = new Float32Array(capacity);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    this.geo = geo;
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { scale: { value: 400 } },
      vertexShader: `
        attribute float size; attribute float alpha; attribute vec3 color;
        varying vec3 vColor; varying float vAlpha; uniform float scale;
        void main() {
          vColor = color; vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * scale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - 0.5; float d = length(c);
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vColor, vAlpha * a);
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
    this._a = new THREE.Color();
    this._b = new THREE.Color();
  }

  setViewportHeight(h) {
    this.material.uniforms.scale.value = h * 0.9;
  }

  emit(o) {
    const count = o.count ?? 10;
    this._a.set(o.color ?? '#ffffff');
    this._b.set(o.color2 ?? o.color ?? '#ffffff');
    for (let k = 0; k < count; k++) {
      if (this.n >= this.cap) this._kill(0); // recycle oldest slot
      const i = this.n++;
      const i3 = i * 3;
      const sp = (o.spread ?? 0) * Math.sqrt(Math.random());
      const ang = Math.random() * Math.PI * 2;
      this.pos[i3] = o.x + Math.cos(ang) * sp;
      this.pos[i3 + 1] = (o.y ?? 0) + (Math.random() - 0.5) * (o.spreadY ?? 0);
      this.pos[i3 + 2] = o.z + Math.sin(ang) * sp;
      const speed = (o.speed ?? 1) * (0.4 + Math.random() * 0.6);
      let vx;
      let vy;
      let vz;
      if (o.dir) {
        const jitter = o.cone ?? 0.3;
        vx = o.dir.x + (Math.random() - 0.5) * jitter;
        vy = o.dir.y + (Math.random() - 0.5) * jitter;
        vz = o.dir.z + (Math.random() - 0.5) * jitter;
        const l = Math.hypot(vx, vy, vz) || 1;
        vx /= l;
        vy /= l;
        vz /= l;
      } else {
        const u = Math.random() * 2 - 1;
        const th = Math.random() * Math.PI * 2;
        const r = Math.sqrt(1 - u * u);
        vx = r * Math.cos(th);
        vy = Math.abs(u) * (o.up ?? 0.6) + (o.upBias ?? 0.2);
        vz = r * Math.sin(th);
      }
      this.vel[i3] = vx * speed;
      this.vel[i3 + 1] = vy * speed;
      this.vel[i3 + 2] = vz * speed;
      const life = (o.life ?? 0.6) * (0.6 + Math.random() * 0.4);
      this.life[i] = life;
      this.maxLife[i] = life;
      this.baseSize[i] = (o.size ?? 0.15) * (0.7 + Math.random() * 0.6);
      this.grav[i] = o.gravity ?? 0;
      this.drag[i] = o.drag ?? 1.5;
      this.grow[i] = o.grow ?? 0;
      this.c1[i3] = this._a.r;
      this.c1[i3 + 1] = this._a.g;
      this.c1[i3 + 2] = this._a.b;
      this.c2[i3] = this._b.r;
      this.c2[i3 + 1] = this._b.g;
      this.c2[i3 + 2] = this._b.b;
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
  }

  update(dt) {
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
      this.alpha[i] = t < 0.1 ? t * 10 : 1 - (t - 0.1) / 0.9;
    }
    const g = this.geo;
    g.setDrawRange(0, this.n);
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
    g.attributes.alpha.needsUpdate = true;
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
