import * as THREE from 'three';
import { FxModules } from './Fx.js';
import { fxGeo, rgb } from './fxkit.js';
import { GLSL_SAFE_ATAN } from '../shaderGuards.js';

/**
 * Status visuals + hit feedback for enemies (FxModule 'statusFx').
 *
 * Material variants: enemy materials are shared & cached (one material serves every scuttler), so tints
 * and the hit flash swap each mesh to a cached VARIANT of its own material (white-hot flash, icy, burning,
 * poisoned, chilled). Variants are created once per (material, variant) and share the shader program, so a
 * swap costs nothing but a pointer write. Every frame the desired variant is recomputed statelessly from the
 * enemy (hitFlash, statuses), which keeps it robust against the stealth look and model material swaps.
 *
 * Status visuals (one pass over game.enemies, emission throttled by enemy count and quality):
 *   burn       flames + smoke wisps, warm tint         freeze  ice crystal cluster (instanced) + icy tint
 *   slow       drifting frost motes, cool tint          poison  rising green bubbles + drips, green tint
 *   stun       orbiting stars (instanced)               shred   metal sparks + falling armour flakes
 *   vulnerable red marker above the head (instanced)    reveal  (stealth revealed) cyan shimmer ring + glints
 *   haste      speed streaks behind the enemy           regen   rising green plus signs
 *   low hp     smoking wounds + embers (bosses more)
 */

// ------------------------------------------------------------------ material variants
const VARIANTS = {
  flash: { emissive: '#ffffff', intensity: 0.62 },
  flash2: { emissive: '#ffeede', intensity: 0.28 },
  frozen: { emissive: '#3aa8ff', intensity: 0.5, tint: '#cfefff', mix: 0.55 },
  chill: { emissive: '#2f8fe0', intensity: 0.2, tint: '#d8eeff', mix: 0.2 },
  burn: { emissive: '#ff4d0f', intensity: 0.2 },
  poison: { emissive: '#4cc21a', intensity: 0.22, tint: '#d4ffb0', mix: 0.2 },
};
const variantCache = new WeakMap(); // base material -> { key: variant }
const variantBase = new WeakMap(); // variant -> base material

export function variantOf(base, key) {
  if (!base.emissive) return base; // basic / shader materials keep their look
  let byKey = variantCache.get(base);
  if (!byKey) variantCache.set(base, (byKey = Object.create(null)));
  let v = byKey[key];
  if (!v) {
    const V = VARIANTS[key];
    v = base.clone();
    v.emissive.copy(rgb(V.emissive));
    const glowy = base.emissiveIntensity > 1 && (base.emissive.r + base.emissive.g + base.emissive.b) > 0.3;
    v.emissiveIntensity = key.startsWith('flash') ? Math.max(V.intensity, glowy ? base.emissiveIntensity * 0.8 : 0) : glowy ? base.emissiveIntensity : V.intensity;
    if (glowy && !key.startsWith('flash')) v.emissive.copy(base.emissive).lerp(rgb(V.emissive), 0.5);
    if (V.tint) v.color.lerp(rgb(V.tint), V.mix);
    v.userData = { shared: true };
    v.name = (base.name || 'mat') + ':' + key;
    variantBase.set(v, base);
    byKey[key] = v;
  }
  return v;
}

/** collect the meshes of a model once (cached on the model) */
function meshesOf(model) {
  let list = model.userData._fxMeshes;
  if (!list) {
    list = [];
    model.traverse((o) => {
      if (o.isMesh && o.material && !Array.isArray(o.material) && !o.isInstancedMesh) list.push(o);
    });
    model.userData._fxMeshes = list;
  }
  return list;
}

/** set the material variant (or null for the base look) on every mesh of an enemy model */
/** material variant for an enemy's current state: hit flash > frozen > burning > poisoned > chilled */
export function variantKey(e) {
  const S = e.statuses;
  if (e.hitFlash > 0) return e.hitFlash > 0.05 ? 'flash' : 'flash2';
  if (S.freeze) return 'frozen';
  if (S.burn) return 'burn';
  if (S.poison && (S.poison.stacks || 1) >= 2) return 'poison';
  if (S.slow && S.slow.power >= 0.2) return 'chill';
  return null;
}

let _heal = 0;
export function applyVariant(model, key) {
  const list = meshesOf(model);
  if (!key && !model.userData._fxVar) {
    // fast path: nothing applied. Every ~16th call also heal stale variants restored by other code.
    if ((++_heal & 15) !== 0) return;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      const b = variantBase.get(o.material);
      if (b) o.material = b;
    }
    return;
  }
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    const cur = o.material;
    const base = variantBase.get(cur) || cur;
    const want = key ? variantOf(base, key) : base;
    if (cur !== want) o.material = want;
  }
  model.userData._fxVar = key;
}

// ------------------------------------------------------------------ instanced status props
const ICE_MAT = () =>
  new THREE.MeshStandardMaterial({ color: '#dff6ff', emissive: '#4fc3f7', emissiveIntensity: 0.6, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.8, flatShading: true, depthWrite: false });
const STAR_MAT = () => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd740').multiplyScalar(1.25) });
const MARK_MAT = () => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2d2d').multiplyScalar(2), transparent: true, opacity: 0.9, depthWrite: false });
const RING_MAT = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    uniforms: { uColor: { value: new THREE.Color('#62f6ff').multiplyScalar(1.6) }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime; varying vec2 vUv;
      ${GLSL_SAFE_ATAN}
      void main() {
        float r = length(vUv);
        float ang = safeAtan(vUv.y, vUv.x);
        float ring = max(0.0, 1.0 - abs(r - 0.85) / 0.1);
        float dash = 0.55 + 0.45 * step(0.5, fract(ang * 1.9099 + uTime * 0.6));
        float a = ring * ring * dash + max(0.0, 0.75 - r) * 0.18;
        if (a <= 0.004) discard;
        gl_FragColor = vec4(uColor, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

class InstSet {
  constructor(scene, geo, material, cap, renderOrder = 0) {
    this.mesh = new THREE.InstancedMesh(geo, material, cap);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = renderOrder;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.cap = cap;
    this.n = 0;
    scene.add(this.mesh);
  }

  begin() {
    this.n = 0;
  }

  add(m) {
    if (this.n >= this.cap) return;
    this.mesh.setMatrixAt(this.n++, m);
  }

  end() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n > 0) {
      const a = this.mesh.instanceMatrix;
      if (a.clearUpdateRanges) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, this.n * 16);
      }
      a.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.mesh.dispose?.();
    this.mesh.material.dispose();
  }
}

// ------------------------------------------------------------------ particle option objects (reused)
const O = (o) => o;
const flameOpt = O({ x: 0, y: 0, z: 0, count: 1, color: '#fff6c8', color2: '#ff5a00', size: 0.2, life: 0.34, speed: 0.6, spread: 0.05, up: 0.3, upBias: 0.9, gravity: -1.8, drag: 1.8, grow: -0.45, bright: 1.9 });
const flameBody = O({ x: 0, y: 0, z: 0, count: 1, color: '#ffe57a', color2: '#e64a19', size: 0.16, life: 0.42, speed: 0.9, spread: 0.05, up: 0.25, upBias: 1, gravity: -2.4, drag: 2, grow: -0.7, shape: 'smoke', spin: 2, fadeIn: 0.05 });
const smokeOpt = O({ x: 0, y: 0, z: 0, count: 1, color: '#4a3f38', color2: '#1f1b18', size: 0.2, life: 0.9, speed: 0.3, up: 0.3, upBias: 0.8, gravity: -0.6, drag: 1.2, grow: 1.6, shape: 'smoke' });
const frostOpt = O({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#7fd8ff', size: 0.09, life: 0.9, speed: 0.25, spread: 0.3, up: 0.2, upBias: -0.4, gravity: 0.3, drag: 1, shape: 'star', bright: 1.3 });
const iceGlint = O({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#b3e5fc', size: 0.14, life: 0.35, speed: 0.05, spread: 0.2, shape: 'star', bright: 2 });
const bubbleOpt = O({ x: 0, y: 0, z: 0, count: 1, color: '#d9ff8a', color2: '#5bd41a', size: 0.1, life: 0.8, speed: 0.45, spread: 0.18, up: 0.2, upBias: 1, gravity: -0.4, drag: 1.4, grow: 0.5, shape: 'ring', bright: 1.2 });
const dripOpt = O({ x: 0, y: 0, z: 0, count: 1, color: '#9cff57', color2: '#2e7d32', size: 0.07, life: 0.45, speed: 0.2, spread: 0.15, gravity: 5, drag: 0.5, bright: 1 });
const shredSpark = O({ x: 0, y: 0, z: 0, count: 2, color: '#ffffff', color2: '#ffab40', size: 0.07, life: 0.3, speed: 2.2, up: 0.8, upBias: 0.4, gravity: 6, drag: 1.5, shape: 'ember', bright: 1.8 });
const shredFlake = O({ x: 0, y: 0, z: 0, count: 1, color: '#9ea7ad', color2: '#5f676c', size: 0.07, life: 0.6, speed: 0.9, up: 0.6, upBias: 0.3, gravity: 7, drag: 1, shape: 'chunk' });
const revealOpt = O({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#62f6ff', size: 0.12, life: 0.6, speed: 0.35, spread: 0.25, up: 0.3, upBias: 0.8, gravity: -0.5, shape: 'star', bright: 1.6 });
const hasteOpt = O({ x: 0, y: 0, z: 0, count: 1, color: '#ffffff', color2: '#ffe0b2', size: 0.07, life: 0.22, speed: 2.6, dir: { x: 1, y: 0, z: 0 }, cone: 0.05, drag: 3, bright: 1.1 });
const dustOpt = O({ x: 0, y: 0, z: 0, count: 1, color: '#d7c7b0', color2: '#a89880', size: 0.16, life: 0.5, speed: 0.5, up: 0.3, upBias: 0.3, drag: 3, grow: 1, shape: 'smoke' });
const hurtSmoke = O({ x: 0, y: 0, z: 0, count: 1, color: '#5b524c', color2: '#26221f', size: 0.18, life: 0.9, speed: 0.45, spread: 0.05, up: 0.2, upBias: 1, gravity: -0.7, drag: 1.4, grow: 1.4, shape: 'smoke', fadeIn: 0.2 });
const hurtSpark = O({ x: 0, y: 0, z: 0, count: 2, color: '#fff3c4', color2: '#ff6d00', size: 0.06, life: 0.35, speed: 1.6, up: 1, upBias: 0.5, gravity: 5, drag: 1.2, shape: 'ember', bright: 1.6 });
const regenOpt = O({ x: 0, y: 0, z: 0, count: 1, color: '#e8ffe0', color2: '#2ee66b', size: 0.13, life: 0.9, speed: 0.4, spread: 0.25, up: 0.1, upBias: 1, gravity: -0.6, drag: 1.2, shape: 'plus', bright: 1.4 });

/**
 * random point around (x, z) on the camera-facing side of a body of radius ~r -> _sx, _sz (+ _sy lift).
 * Point sprites are depth tested as a whole, so emitting in front of the mesh keeps them visible.
 */
let _sx = 0;
let _sy = 0;
let _sz = 0;
const _back = new THREE.Vector3(0, 0, 1);
function shell(x, z, r) {
  const a = Math.random() * 6.283185;
  const rr = r * (0.3 + Math.random() * 0.6);
  _sx = x + Math.cos(a) * rr + _back.x * r;
  _sz = z + Math.sin(a) * rr + _back.z * r;
  _sy = _back.y * r * 0.5;
}

/** probabilistic emission count for `rate` per second over dt */
function roll(rate, dt) {
  const p = rate * dt;
  const n = Math.floor(p);
  return n + (Math.random() < p - n ? 1 : 0);
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

FxModules.push({
  name: 'statusFx',
  init(fx) {
    fx.state.statusFx = {
      ice: new InstSet(fx.scene, fxGeo('shard'), ICE_MAT(), 160, 3),
      stars: new InstSet(fx.scene, fxGeo('star'), STAR_MAT(), 240, 4),
      marks: new InstSet(fx.scene, fxGeo('chevron'), MARK_MAT(), 160, 25),
      rings: new InstSet(fx.scene, fxGeo('ground'), RING_MAT(), 96, 16),
      t: 0,
      flip: 0,
    };
  },
  update(fx, dt) {
    const st = fx.state.statusFx;
    if (!st) return;
    st.t += dt;
    const game = fx.game;
    const views = fx.views?.enemyViews;
    const list = game.enemies;
    const count = list.length;
    // emission scale: fewer particles per enemy when the screen is crowded
    const crowd = count > 160 ? 0.35 : count > 90 ? 0.55 : count > 45 ? 0.8 : 1;
    const emit = dt > 0;
    const now = game.time;
    const camQ = fx.camera.quaternion;
    _back.set(0, 0, 1).applyQuaternion(camQ); // towards the camera
    const T = st.t;
    st.ice.begin();
    st.stars.begin();
    st.marks.begin();
    st.rings.begin();
    st.rings.mesh.material.uniforms.uTime.value = T;

    for (let i = 0; i < count; i++) {
      const e = list[i];
      if (!e.alive) continue;
      const v = views?.get(e.id);
      const model = v?.model;
      if (!model) continue;
      const hidden = v.hidden || !model.visible;
      const S = e.statuses;
      const size = e.size || 1;

      // ---- material variant (hit flash > frozen > burning > poisoned > chilled); instanced enemies
      // get theirs from EntityViews / EnemyInstancer (their proxy meshes are never drawn)
      if (!v.inst) applyVariant(model, hidden ? null : variantKey(e));
      if (hidden) continue;

      // anchor points
      const baseY = model.position.y;
      const h = model.userData.height ?? 0.8 * size;
      const midY = baseY + h * 0.5;
      const topY = baseY + h;
      const x = e.x;
      const z = e.z;
      const rad = 0.16 * size;
      const bodyR = 0.2 * size + 0.06; // emit on a shell around the body so the mesh does not hide it

      // ---- burning
      if (S.burn) {
        if (emit) {
          const n = roll(32 * crowd * Math.min(2, size), dt);
          for (let k = 0; k < n; k++) {
            shell(x, z, bodyR);
            const fxp = _sx;
            const fyp = baseY + h * (0.25 + Math.random() * 0.6) + _sy;
            const fzp = _sz;
            st.flip ^= 1;
            if (st.flip) {
              flameOpt.x = fxp;
              flameOpt.y = fyp;
              flameOpt.z = fzp;
              flameOpt.size = 0.2 + 0.1 * size;
              fx.sparks.emit(flameOpt);
            } else {
              flameBody.x = fxp;
              flameBody.y = fyp;
              flameBody.z = fzp;
              flameBody.size = 0.16 + 0.08 * size;
              fx.smoke.emit(flameBody);
            }
          }
          if (Math.random() < 2.5 * crowd * dt) {
            smokeOpt.x = x;
            smokeOpt.y = topY;
            smokeOpt.z = z;
            smokeOpt.size = 0.16 + 0.08 * size;
            fx.smoke.emit(smokeOpt);
          }
        }
      }
      // ---- frozen: ice cluster + glints
      if (S.freeze) {
        const s = 0.75 + size * 0.55;
        _e.set(0, (e.id * 1.7) % 6.28, 0);
        _q.setFromEuler(_e);
        _m.compose(_p.set(x, baseY - 0.02, z), _q, _s.set(s, s * (0.8 + h * 0.4), s));
        st.ice.add(_m);
        if (emit && Math.random() < 3 * dt) {
          shell(x, z, bodyR * 1.3);
          iceGlint.x = _sx;
          iceGlint.y = baseY + Math.random() * h + _sy;
          iceGlint.z = _sz;
          fx.sparks.emit(iceGlint);
        }
      } else if (S.slow && emit) {
        // ---- slowed: frost motes drifting down
        const n = roll((3 + S.slow.power * 8) * crowd, dt);
        for (let k = 0; k < n; k++) {
          frostOpt.x = x;
          frostOpt.y = topY + 0.05;
          frostOpt.z = z;
          frostOpt.spread = rad * 1.5;
          fx.sparks.emit(frostOpt);
        }
      }
      // ---- poisoned: bubbles + drips
      if (S.poison && emit) {
        const stacks = S.poison.stacks || 1;
        const n = roll((3 + stacks * 1.6) * crowd, dt);
        for (let k = 0; k < n; k++) {
          shell(x, z, bodyR * 0.9);
          bubbleOpt.x = _sx;
          bubbleOpt.y = baseY + h * (0.45 + Math.random() * 0.45) + _sy;
          bubbleOpt.z = _sz;
          bubbleOpt.spread = 0;
          fx.sparks.emit(bubbleOpt);
        }
        if (Math.random() < 2 * crowd * dt) {
          shell(x, z, bodyR);
          dripOpt.x = _sx;
          dripOpt.y = baseY + h * 0.5;
          dripOpt.z = _sz;
          fx.sparks.emit(dripOpt);
        }
      }
      // ---- stunned (not frozen): orbiting stars
      const stunned = S.stun || (e.stunned && !S.freeze);
      let headY = topY + 0.1;
      if (stunned) {
        const r = 0.14 + 0.1 * size;
        const sc = 0.055 + 0.015 * size;
        const spin = T * 5 + e.id;
        for (let k = 0; k < 3; k++) {
          const a = spin + (k * Math.PI * 2) / 3;
          _e.set(0.3 * Math.sin(a * 2), -a * 1.5, 0.25 * Math.cos(a));
          _q.setFromEuler(_e);
          _m.compose(_p.set(x + Math.cos(a) * r, headY + 0.05 + Math.sin(a * 2 + k) * 0.03, z + Math.sin(a) * r), _q, _s.set(sc, sc, sc));
          st.stars.add(_m);
        }
        headY += 0.18;
      }
      // ---- vulnerable: red marker above the head, facing the camera
      if (S.vulnerable) {
        const pulse = 1 + Math.sin(T * 8 + e.id) * 0.12;
        const sc = (0.07 + 0.02 * size) * pulse;
        _m.compose(_p.set(x, headY + 0.12 + Math.sin(T * 4 + e.id) * 0.04, z), camQ, _s.set(sc, sc, sc));
        st.marks.add(_m);
      }
      // ---- shredded: sparks + flakes of armour
      if (S.shred && emit) {
        if (Math.random() < 3.5 * crowd * dt) {
          shell(x, z, bodyR);
          shredSpark.x = _sx;
          shredSpark.y = midY + _sy;
          shredSpark.z = _sz;
          fx.sparks.emit(shredSpark);
        }
        if (Math.random() < 1.6 * crowd * dt) {
          shell(x, z, bodyR);
          shredFlake.x = _sx;
          shredFlake.y = midY + 0.05;
          shredFlake.z = _sz;
          fx.smoke.emit(shredFlake);
        }
      }
      // ---- revealed stealth: shimmer ring + glints
      if (e.stealth && now < e.revealedUntil) {
        const r = 0.32 + 0.22 * size;
        _q.identity();
        _m.compose(_p.set(x, baseY + 0.07, z), _q, _s.set(r, r, r));
        st.rings.add(_m);
        if (emit && Math.random() < 5 * crowd * dt) {
          shell(x, z, bodyR * 1.3);
          revealOpt.x = _sx;
          revealOpt.y = baseY + Math.random() * h + _sy;
          revealOpt.z = _sz;
          revealOpt.spread = 0;
          fx.sparks.emit(revealOpt);
        }
      }
      // ---- haste: streaks behind + dust kicks
      if (S.haste && emit && !e.stunned) {
        const ca = Math.cos(e.angle);
        const sa = Math.sin(e.angle);
        if (Math.random() < 10 * crowd * dt) {
          hasteOpt.dir.x = -ca;
          hasteOpt.dir.z = -sa;
          const side = (Math.random() - 0.5) * rad * 2.2;
          const yy = baseY + h * (0.25 + Math.random() * 0.6);
          for (let k = 0; k < 3; k++) {
            hasteOpt.x = x - ca * (0.1 + k * 0.08) * size - sa * side;
            hasteOpt.y = yy;
            hasteOpt.z = z - sa * (0.1 + k * 0.08) * size + ca * side;
            fx.sparks.emit(hasteOpt);
          }
        }
        if (!e.flying && Math.random() < 3 * crowd * dt) {
          dustOpt.x = x - ca * 0.15 * size;
          dustOpt.y = 0.05;
          dustOpt.z = z - sa * 0.15 * size;
          fx.smoke.emit(dustOpt);
        }
      }
      // ---- badly hurt: smoking wounds (more as hp drops)
      if (emit && e.hp < e.maxHp * 0.35) {
        const k = (0.35 - e.hp / e.maxHp) / 0.35;
        if (Math.random() < (0.8 + k * 3) * crowd * dt * (e.boss ? 3 : 1)) {
          shell(x, z, bodyR * 0.7);
          hurtSmoke.x = _sx;
          hurtSmoke.y = topY - h * 0.15 + _sy;
          hurtSmoke.z = _sz;
          hurtSmoke.size = 0.12 + 0.1 * size;
          fx.smoke.emit(hurtSmoke);
          if (Math.random() < 0.35) {
            hurtSpark.x = _sx;
            hurtSpark.y = midY + _sy;
            hurtSpark.z = _sz;
            fx.sparks.emit(hurtSpark);
          }
        }
      }
      // ---- regenerating (status)
      if (S.regen && emit && Math.random() < 6 * crowd * dt) {
        shell(x, z, bodyR * 1.1);
        regenOpt.x = _sx;
        regenOpt.y = baseY + h * (0.4 + Math.random() * 0.5) + _sy;
        regenOpt.z = _sz;
        regenOpt.spread = 0;
        fx.sparks.emit(regenOpt);
      }
    }
    st.ice.end();
    st.stars.end();
    st.marks.end();
    st.rings.end();
  },
  dispose(fx) {
    const st = fx.state.statusFx;
    if (!st) return;
    st.ice.dispose();
    st.stars.dispose();
    st.marks.dispose();
    st.rings.dispose();
    fx.state.statusFx = null;
  },
});
