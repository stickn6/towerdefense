/**
 * FX module (enemyFx). Registers handlers into FxHandlers / FxModules (see ./Fx.js).
 *
 * Visuals for enemy & boss abilities (all emitted by src/content/enemies/*):
 *   heal summon blink burrow freezeTowers emp shieldUp warcry          (core kinds, ARCHITECTURE.md)
 *   bossMessage bossPhase split stealGold adapt enrage dash phase reflect cleanse revive drop bomb
 *   shell stormMark hydraHead telegraph                                (enemy-pass kinds)
 * Plus a per-frame module: EMP sparks on disabled towers, the boss banner, ambient regen/enrage motes,
 * and a shield-shatter burst on the 'shieldBroken' game event.
 * Generic status visuals (burning, frozen, ...) belong to effects.js and are not duplicated here.
 */
import * as THREE from 'three';
import { FxHandlers, FxModules, additiveMat, beam, bolt, ring, yOf } from './Fx.js';
import { DAMAGE_TYPE_INFO } from '../../sim/constants.js';
import { shared } from '../materials.js';

const PI = Math.PI;

// ------------------------------------------------------------------ shared geometry & materials
const geos = {};
function geo(name) {
  if (geos[name]) return geos[name];
  let g;
  switch (name) {
    case 'ring':
      g = new THREE.RingGeometry(0.86, 1, 48, 1).rotateX(-PI / 2);
      break;
    case 'thinRing':
      g = new THREE.RingGeometry(0.95, 1, 56, 1).rotateX(-PI / 2);
      break;
    case 'disc':
      g = new THREE.CircleGeometry(1, 40).rotateX(-PI / 2);
      break;
    case 'bubble':
      g = new THREE.IcosahedronGeometry(1, 1);
      break;
    case 'sphere':
      g = new THREE.IcosahedronGeometry(1, 0);
      break;
    case 'ice': {
      const parts = [];
      const shards = [
        [0, 0.35, 0, 0.16, 0.5, 0],
        [0.18, 0.25, 0.1, 0.11, 0.36, 0.5],
        [-0.16, 0.22, 0.12, 0.1, 0.32, -0.4],
        [0.06, 0.2, -0.2, 0.12, 0.3, 0.3],
        [-0.12, 0.3, -0.12, 0.09, 0.4, -0.2],
      ];
      for (const [x, y, z, r, h, tilt] of shards) {
        const s = new THREE.OctahedronGeometry(1, 0);
        s.scale(r, h, r);
        s.rotateZ(tilt * 0.6);
        s.rotateX(tilt * 0.4);
        s.translate(x, y, z);
        parts.push(s);
      }
      g = mergeSimple(parts);
      break;
    }
    case 'sigil': {
      const parts = [];
      for (let i = 0; i < 6; i++) {
        const b = new THREE.BoxGeometry(0.08, 0.01, 0.5);
        b.translate(0, 0, 0.72);
        b.rotateY((i / 6) * PI * 2);
        parts.push(b);
      }
      g = mergeSimple(parts);
      break;
    }
    case 'bomb':
      g = new THREE.IcosahedronGeometry(0.12, 0);
      break;
    default:
      g = new THREE.BoxGeometry(1, 1, 1);
  }
  geos[name] = shared(g);
  return g;
}

/** merge simple non-indexed position/normal geometries (no uv) */
function mergeSimple(list) {
  const flat = list.map((g) => {
    g.deleteAttribute('uv');
    return g.index ? g.toNonIndexed() : g;
  });
  let n = 0;
  for (const g of flat) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of flat) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

const sharedMats = {};
/** a cached material for transients that must NOT be disposed by Fx (userData.shared) */
function sharedMat(key, make) {
  let m = sharedMats[key];
  if (!m) {
    m = make();
    m.userData.shared = true;
    sharedMats[key] = m;
  }
  return m;
}
const iceMat = () =>
  sharedMat('ice', () => new THREE.MeshStandardMaterial({ color: '#d8f6ff', emissive: '#4fc3f7', emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82, flatShading: true }));
const bombMat = () => sharedMat('bomb', () => new THREE.MeshStandardMaterial({ color: '#222222', roughness: 0.5, flatShading: true }));
const normalMat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });

// ------------------------------------------------------------------ helpers
const GROUND = 0.06;

/** expanding flat ring (additive) */
function wave(fx, x, z, radius, color, life = 0.6, { y = GROUND, from = 0.1, opacity = 0.9, thin = false } = {}) {
  // pooled mesh + material (fxkit kinds): one of the most frequent effects
  const m = fx.spawn(thin ? 'addThinRing' : 'addRing', life, (o, t) => {
    const k = 1 - (1 - t) * (1 - t);
    o.scale.setScalar(from + (radius - from) * k);
    o.material.opacity = opacity * (1 - t);
  });
  m.material.color.set(color);
  m.material.opacity = opacity;
  m.position.set(x, y, z);
  m.scale.setScalar(from);
  return m;
}

/** soft glowing ground disc that fades in/out */
function glowDisc(fx, x, z, radius, color, life, { opacity = 0.35, y = GROUND - 0.01, pulse = 0, grow = false } = {}) {
  const m = new THREE.Mesh(geo('disc'), additiveMat(color, 0));
  m.position.set(x, y, z);
  m.scale.setScalar(radius);
  fx.addTransient(m, life, (o, t) => {
    const fade = t < 0.15 ? t / 0.15 : t > 0.75 ? (1 - t) / 0.25 : 1;
    o.material.opacity = opacity * fade * (pulse ? 0.65 + 0.35 * Math.sin(t * life * pulse) : 1);
    if (grow) o.scale.setScalar(radius * (0.15 + 0.85 * t));
  });
  return m;
}

function sparksUp(fx, x, y, z, color, color2, count, spread, speed = 1.2) {
  fx.sparks.emit({ x, y, z, count, color, color2, size: 0.16, life: 0.9, speed, spread, up: 0.9, upBias: 0.7, gravity: -1.2, drag: 2 });
}

const pt = (p) => ({ x: p.x, y: p.y ?? 0.4, z: p.z });

/** the menu backdrop (attract mode) runs with a disabled camera: keep it free of words & banners */
const quiet = (fx) => fx.cam?.enabled === false;
function say(fx, x, y, z, text, o) {
  if (!quiet(fx)) fx.text.spawn(x, y, z, text, o);
}

// ------------------------------------------------------------------ core ability kinds
FxHandlers.heal = (fx, d) => {
  const r = d.radius ?? 2;
  const c = d.color || '#7dff8a';
  wave(fx, d.x, d.z, r, c, 0.7);
  glowDisc(fx, d.x, d.z, r, c, 0.7, { opacity: 0.18 });
  sparksUp(fx, d.x, 0.25, d.z, '#ffffff', c, 22, r * 0.7, 1.1);
};

FxHandlers.summon = (fx, d) => {
  const c = d.color || '#b388ff';
  const r = d.radius ?? 0.8;
  // dark portal disc + spinning rim
  const portal = new THREE.Mesh(geo('disc'), normalMat('#12051f', 0));
  portal.position.set(d.x, GROUND + 0.005, d.z);
  fx.addTransient(portal, 1.0, (o, t) => {
    const s = t < 0.2 ? t / 0.2 : t > 0.7 ? (1 - t) / 0.3 : 1;
    o.scale.setScalar(r * s);
    o.material.opacity = 0.75 * s;
  });
  const rim = new THREE.Mesh(geo('sigil'), additiveMat(c, 0.9));
  rim.position.set(d.x, GROUND + 0.02, d.z);
  fx.addTransient(rim, 1.0, (o, t, dt) => {
    const s = t < 0.2 ? t / 0.2 : t > 0.7 ? (1 - t) / 0.3 : 1;
    o.scale.setScalar(r * 0.8 * s);
    o.rotation.y += dt * 5;
    o.material.opacity = 0.9 * s;
  });
  wave(fx, d.x, d.z, r * 1.1, c, 0.5, { thin: true });
  fx.sparks.emit({ x: d.x, y: 0.15, z: d.z, count: 24, color: '#ffffff', color2: c, size: 0.16, life: 0.8, speed: 1.4, spread: r * 0.6, up: 1, upBias: 0.9, gravity: -0.6, drag: 2 });
  fx.smoke.emit({ x: d.x, y: 0.15, z: d.z, count: 8, color: '#2a1a3a', color2: '#120a1a', size: 0.45, life: 0.9, speed: 0.5, spread: r * 0.5, gravity: -0.5, grow: 1 });
};

FxHandlers.blink = (fx, d) => {
  const c = d.color || '#b388ff';
  const a = pt(d.from);
  const b = pt(d.to);
  // implosion at the origin, burst at the destination, a fading trail between
  fx.sparks.emit({ x: a.x, y: a.y, z: a.z, count: 16, color: c, color2: '#1a0033', size: 0.18, life: 0.35, speed: -2.2, spread: 0.45, drag: 1 });
  fx.sparks.emit({ x: b.x, y: b.y, z: b.z, count: 22, color: '#ffffff', color2: c, size: 0.18, life: 0.5, speed: 2.4, drag: 3 });
  const steps = 8;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    fx.sparks.emit({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, count: 2, color: c, color2: '#311b92', size: 0.14, life: 0.45, speed: 0.3 });
  }
  beam(fx, a, b, c, 0.04 * (d.size ?? 1), 0.25);
  wave(fx, b.x, b.z, 0.7 * (d.size ?? 1), c, 0.4, { thin: true });
};

FxHandlers.burrow = (fx, d) => {
  const s = (d.size ?? 1) * (d.boss ? 1.3 : 1);
  const dust = fx.map?.theme?.path || '#a1887f';
  fx.smoke.emit({ x: d.x, y: 0.1, z: d.z, count: Math.round(10 + s * 8), color: dust, color2: '#6d5a4a', size: 0.35 + s * 0.15, life: 1.0, speed: 0.9 + s * 0.4, spread: 0.2 * s, up: 0.4, upBias: d.up ? 0.6 : 0.2, gravity: -0.3, drag: 2.2, grow: 1.2 });
  fx.smoke.emit({ x: d.x, y: 0.15, z: d.z, count: Math.round(8 + s * 6), color: '#5d4037', color2: '#3e2723', size: 0.12, life: 0.7, speed: 2 + s, up: 1, upBias: d.up ? 1 : 0.5, gravity: 7, drag: 0.6 });
  const m = new THREE.Mesh(geo('ring'), normalMat('#5d4037', 0.6));
  m.position.set(d.x, GROUND, d.z);
  fx.addTransient(m, 1.2, (o, t) => {
    o.scale.setScalar(0.25 * s + 0.35 * s * Math.min(1, t * 3));
    o.material.opacity = 0.6 * (1 - t);
  });
  if (d.boss) fx.shake(0.3);
};

FxHandlers.freezeTowers = (fx, d) => {
  const r = d.radius ?? 1.6;
  if (d.warn) {
    const delay = d.delay ?? 1.5;
    // frost circle: fills up as the breath charges, rim blinks
    glowDisc(fx, d.x, d.z, r, '#4fc3f7', delay, { opacity: 0.32, grow: true });
    const rim = new THREE.Mesh(geo('thinRing'), additiveMat('#e1f5fe', 0.9));
    rim.position.set(d.x, GROUND + 0.02, d.z);
    rim.scale.setScalar(r);
    fx.addTransient(rim, delay, (o, t) => {
      o.material.opacity = 0.45 + 0.45 * Math.sin(t * delay * 14) ** 2;
      o.rotation.y = t * 2;
    });
    const from = d.from;
    let acc = 0;
    const holder = new THREE.Object3D();
    fx.addTransient(holder, delay, (o, t, dt) => {
      acc += dt;
      while (acc > 0.05) {
        acc -= 0.05;
        fx.sparks.emit({ x: d.x, y: 0.1, z: d.z, count: 3, color: '#ffffff', color2: '#81d4fa', size: 0.14, life: 0.7, speed: 0.5, spread: r * 0.9, up: 0.6, upBias: 0.3, gravity: -0.3 });
        if (from && t > 0.35) {
          const k = Math.random();
          fx.sparks.emit({ x: from.x + (d.x - from.x) * k, y: from.y + (0.3 - from.y) * k, z: from.z + (d.z - from.z) * k, count: 2, color: '#e1f5fe', color2: '#4fc3f7', size: 0.22, life: 0.4, speed: 0.4 });
        }
      }
    });
    return;
  }
  // impact: icy burst + ice encasing every frozen tower
  const dur = d.duration ?? 3;
  fx.sparks.emit({ x: d.x, y: 0.3, z: d.z, count: 60, color: '#ffffff', color2: '#4fc3f7', size: 0.2, life: 0.8, speed: r * 2.4, up: 0.5, upBias: 0.3, drag: 3 });
  fx.smoke.emit({ x: d.x, y: 0.2, z: d.z, count: 14, color: '#e1f5fe', color2: '#b3e5fc', size: 0.6, life: 1.2, speed: 1.2, spread: r * 0.6, gravity: -0.2, grow: 1.4 });
  wave(fx, d.x, d.z, r * 1.15, '#e1f5fe', 0.5);
  glowDisc(fx, d.x, d.z, r, '#81d4fa', Math.min(2.5, dur), { opacity: 0.2 });
  const towers = d.towers || (fx.game?.towers || []).filter((t) => (t.x - d.x) ** 2 + (t.z - d.z) ** 2 <= r * r);
  for (const t of towers) encaseInIce(fx, t.x, t.z, dur);
  if (d.from) beam(fx, pt(d.from), { x: d.x, y: 0.3, z: d.z }, '#b3e5fc', 0.12, 0.3);
};

function encaseInIce(fx, x, z, dur) {
  const m = new THREE.Mesh(geo('ice'), iceMat());
  m.position.set(x, 0, z);
  m.rotation.y = Math.random() * PI * 2;
  const s0 = 1.25 + Math.random() * 0.2;
  fx.addTransient(m, dur, (o, t) => {
    const pop = t * dur < 0.15 ? (t * dur) / 0.15 : 1;
    const melt = t > 0.85 ? (1 - t) / 0.15 : 1;
    o.scale.set(s0 * pop, s0 * pop * (0.6 + 0.4 * melt), s0 * pop);
    if (t > 0.85) o.position.y = -(1 - melt) * 0.3;
  });
  fx.sparks.emit({ x, y: 0.6, z, count: 10, color: '#ffffff', color2: '#81d4fa', size: 0.14, life: 0.6, speed: 1.4 });
}

FxHandlers.emp = (fx, d) => {
  const r = d.radius ?? 1.8;
  const c = d.color || '#80d8ff';
  if (!d.quiet && r > 0) {
    wave(fx, d.x, d.z, r, '#ffffff', 0.35, { opacity: 1 });
    wave(fx, d.x, d.z, r * 1.1, c, 0.6);
    glowDisc(fx, d.x, d.z, r, c, 0.4, { opacity: 0.35 });
    fx.sparks.emit({ x: d.x, y: 0.4, z: d.z, count: 40, color: '#ffffff', color2: c, size: 0.18, life: 0.5, speed: r * 3, up: 0.3, upBias: 0.1, drag: 3 });
    fx.shake(0.2);
  }
  const st = fx.state.enemyFx;
  const until = fx.time + (d.duration ?? 3);
  for (const t of d.towers || []) {
    if (!d.quiet) bolt(fx, [{ x: d.x, y: 0.4, z: d.z }, { x: t.x, y: 0.9, z: t.z }], c, 0.3, 0.35);
    st?.zaps.push({ x: t.x, z: t.z, until, acc: 0, color: c });
  }
};

FxHandlers.shieldUp = (fx, d) => {
  const e = d.enemy;
  const c = d.color || '#7fdcff';
  const size = (d.size ?? e?.size ?? 1) * (d.big ? 0.55 : 0.45);
  const m = new THREE.Mesh(geo('bubble'), additiveMat(c, 0.6));
  const y0 = d.y ?? (e ? yOf(e) : 0.4);
  m.position.set(d.x, y0, d.z);
  fx.addTransient(m, d.big ? 1.0 : 0.7, (o, t, dt) => {
    if (e && e.alive) o.position.set(e.x, yOf(e) + (d.big ? 0.3 : 0.05), e.z);
    const k = t < 0.3 ? t / 0.3 : 1;
    o.scale.setScalar(size * (0.4 + 0.8 * k));
    o.rotation.y += dt * 2;
    o.material.opacity = 0.6 * (1 - t);
  });
  fx.sparks.emit({ x: d.x, y: y0, z: d.z, count: d.big ? 30 : 14, color: '#ffffff', color2: c, size: 0.14, life: 0.6, speed: 1.6 * size + 0.6, drag: 3 });
};

FxHandlers.warcry = (fx, d) => {
  const r = d.radius ?? 3;
  const c = d.color || '#ff7043';
  wave(fx, d.x, d.z, r, c, 0.6);
  setTimeoutFx(fx, 0.15, () => wave(fx, d.x, d.z, r * 0.75, '#ffcc80', 0.55));
  fx.sparks.emit({ x: d.x, y: 0.5, z: d.z, count: 34, color: '#ffe0b2', color2: c, size: 0.16, life: 0.6, speed: r * 2, up: 0.2, upBias: 0.1, drag: 3 });
  if (d.boss) fx.shake(0.25);
  if (d.enemy) say(fx, d.x, yOf(d.enemy) + 1, d.z, d.boss ? 'ROAR!' : 'War cry!', { color: '#ffab40', size: d.boss ? 20 : 14 });
};

/** run fn after `delay` seconds of fx time (paused with the game) */
function setTimeoutFx(fx, delay, fn) {
  const o = new THREE.Object3D();
  let done = false;
  fx.addTransient(o, delay, (obj, t) => {
    if (t >= 1 && !done) {
      done = true;
      fn();
    }
  });
}

// ------------------------------------------------------------------ boss drama
FxHandlers.bossMessage = (fx, d) => {
  const st = fx.state.enemyFx;
  if (!st) return;
  if (d.x != null) {
    wave(fx, d.x, d.z, 2.5, d.color || '#ffd54f', 0.8, { thin: true });
    fx.shake(d.phase ? 0.45 : 0.3);
  }
  // a boss's arrival line is announced by the HUD (boss wave banner, or a banner for a boss arriving later in the
  // wave); phase, enrage and world-event lines keep this banner
  if (d.intro) return;
  if (quiet(fx) || typeof document === 'undefined' || !fx.text.layer) return;
  // messages arriving together (enrage + phase in one blow) are queued, each shown at least 1.6s
  if (st.banner && st.bannerShown < 1.6) {
    if (st.queue.length < 3) st.queue.push(d);
    return;
  }
  showBanner(fx, st, d);
};

// Banner layout lives in a class (injected once: the UI owns the css files). It wraps instead of
// overflowing on narrow screens; per-message colours stay inline.
const BANNER_STYLE_ID = 'aether-boss-banner-style';
const BANNER_CSS = `
.boss-banner { position:absolute; left:50%; top:17%; z-index:5; box-sizing:border-box;
  width:max-content; max-width:calc(100vw - 24px); text-align:center; white-space:normal; pointer-events:none;
  opacity:0; transform:translate(-50%, -12px) scale(0.92);
  transition: opacity 0.35s ease, transform 0.45s cubic-bezier(.2,1.4,.4,1); }
.boss-banner.in { opacity:1; transform:translate(-50%, 0) scale(1); }
.boss-banner-name { font:700 13px/1.2 system-ui, sans-serif; letter-spacing:0.35em; color:#ffecb3;
  text-shadow:0 2px 6px #000; opacity:0.9; }
.boss-banner-text { font:800 clamp(17px, 5vw, 28px)/1.25 system-ui, sans-serif; padding:4px 22px; text-wrap:balance;
  overflow-wrap:break-word;
  background:linear-gradient(90deg, transparent, rgba(10,6,20,0.55) 12%, rgba(10,6,20,0.55) 88%, transparent); }
@media (max-width: 700px) {
  .boss-banner { top:24%; }
  .boss-banner-name { font-size:11px; letter-spacing:0.22em; }
  .boss-banner-text { padding:4px 14px; }
}
`;
function ensureBannerStyle() {
  if (document.getElementById(BANNER_STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = BANNER_STYLE_ID;
  s.textContent = BANNER_CSS;
  document.head.appendChild(s);
}

function showBanner(fx, st, d) {
  if (st.banner) st.banner.remove();
  ensureBannerStyle();
  const el = document.createElement('div');
  el.className = 'boss-banner';
  const name = document.createElement('div');
  name.className = 'boss-banner-name';
  name.textContent = (d.name || '').toUpperCase();
  const text = document.createElement('div');
  text.className = 'boss-banner-text';
  text.textContent = d.text || '';
  const c = d.color || '#ffd54f';
  text.style.color = c;
  text.style.textShadow = `0 0 18px ${c}88, 0 3px 6px #000, 0 0 2px #000`;
  el.append(name, text);
  fx.text.layer.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  st.banner = el;
  st.bannerT = 3.2;
  st.bannerShown = 0;
}

FxHandlers.bossPhase = (fx, d) => {
  const c = d.color || '#ffd54f';
  const s = d.size ?? 2.5;
  wave(fx, d.x, d.z, s * 1.6, '#ffffff', 0.5, { opacity: 1 });
  wave(fx, d.x, d.z, s * 2.2, c, 0.9);
  fx.sparks.emit({ x: d.x, y: 0.8, z: d.z, count: 70, color: '#ffffff', color2: c, size: 0.22, life: 1.0, speed: 4, up: 0.6, upBias: 0.3, drag: 2.5 });
  fx.shake(0.55);
};

FxHandlers.enrage = (fx, d) => {
  const c = d.color || '#ff1744';
  const s = d.size ?? 1;
  wave(fx, d.x, d.z, 1 + s, c, 0.7);
  fx.sparks.emit({ x: d.x, y: d.y ?? 0.6, z: d.z, count: 50, color: '#ffcdd2', color2: c, size: 0.2, life: 1.1, speed: 2.5, up: 1, upBias: 0.6, gravity: -1.5, drag: 2 });
  fx.smoke.emit({ x: d.x, y: 0.3, z: d.z, count: 12, color: '#4a0000', color2: '#1a0000', size: 0.6, life: 1.2, speed: 1, spread: 0.4 * s, gravity: -0.6, grow: 1.2 });
  fx.shake(0.45);
  if (d.enemy) say(fx, d.x, yOf(d.enemy) + 1.2, d.z, 'ENRAGED!', { color: '#ff5252', size: 22 });
};

FxHandlers.telegraph = (fx, d) => {
  const r = d.radius ?? 1;
  const life = d.duration ?? 1;
  const e = d.follow;
  const m = new THREE.Mesh(geo('thinRing'), additiveMat(d.color || '#ffffff', 0.9));
  m.position.set(d.x, GROUND + 0.03, d.z);
  fx.addTransient(m, life, (o, t) => {
    if (e && e.alive) o.position.set(e.x, GROUND + 0.03, e.z);
    o.scale.setScalar(r * (2.2 - 1.6 * t));
    o.material.opacity = 0.3 + 0.7 * t;
  });
};

// ------------------------------------------------------------------ enemy-pass kinds
FxHandlers.split = (fx, d) => {
  const c = d.color || '#ab47bc';
  const s = d.size ?? 1;
  fx.smoke.emit({ x: d.x, y: (d.y ?? 0.4) * 0.8, z: d.z, count: Math.round(14 + s * 8), color: c, color2: '#4a148c', size: 0.16, life: 0.7, speed: 2.4, up: 1, upBias: 0.6, gravity: 6, drag: 0.8 });
  const m = new THREE.Mesh(geo('disc'), normalMat(c, 0.7));
  m.position.set(d.x, GROUND - 0.015, d.z);
  m.rotation.y = Math.random() * PI;
  fx.addTransient(m, 2.2, (o, t) => {
    o.scale.set(0.45 * s * Math.min(1, t * 8), 1, 0.32 * s * Math.min(1, t * 8));
    o.material.opacity = 0.7 * (1 - t);
  });
  wave(fx, d.x, d.z, 0.8 * s, c, 0.35, { thin: true });
};

FxHandlers.stealGold = (fx, d) => {
  fx.sparks.emit({ x: d.x, y: 0.8, z: d.z, count: 30, color: '#fff59d', color2: '#ffb300', size: 0.2, life: 1.1, speed: 2.4, up: 1, upBias: 1, gravity: 3, drag: 1 });
  say(fx, d.x, 1.6, d.z, `-${d.amount} gold!`, { color: '#ffca28', size: 20 });
  wave(fx, d.x, d.z, 1.4, '#ffd54f', 0.5);
  fx.shake(0.2);
};

const lastAdaptText = new WeakMap();
FxHandlers.adapt = (fx, d) => {
  const info = DAMAGE_TYPE_INFO[d.type];
  const c = info?.color || '#ea80fc';
  const s = d.size ?? 1;
  fx.sparks.emit({ x: d.x, y: d.y ?? 0.6, z: d.z, count: 14, color: '#ffffff', color2: c, size: 0.16, life: 0.5, speed: 1.6, drag: 3 });
  wave(fx, d.x, d.z, 0.6 + s * 0.4, c, 0.45, { thin: true });
  const e = d.enemy;
  if (e && info && fx.time - (lastAdaptText.get(e) ?? -9) > 2) {
    lastAdaptText.set(e, fx.time);
    say(fx, d.x, (d.y ?? 0.6) + 0.8 + s * 0.2, d.z, `${info.icon} resist`, { color: c, size: 14 });
  }
};

FxHandlers.dash = (fx, d) => {
  const s = d.size ?? 1;
  const bx = -Math.cos(d.angle || 0);
  const bz = -Math.sin(d.angle || 0);
  if (d.flying) {
    fx.sparks.emit({ x: d.x, y: d.y ?? 1.5, z: d.z, count: 14, color: '#ffffff', color2: d.color || '#80cbc4', size: 0.14, life: 0.4, speed: 3, dir: { x: bx, y: 0, z: bz }, cone: 0.5, drag: 2 });
    return;
  }
  fx.smoke.emit({ x: d.x + bx * 0.2, y: 0.1, z: d.z + bz * 0.2, count: Math.round(8 + s * 4), color: fx.map?.theme?.path || '#a1887f', color2: '#6d5a4a', size: 0.3 + s * 0.1, life: 0.7, speed: 1.6, dir: { x: bx, y: 0.4, z: bz }, cone: 0.9, drag: 2.5, grow: 1 });
  fx.sparks.emit({ x: d.x, y: 0.3, z: d.z, count: 8, color: '#ffffff', color2: '#ff7043', size: 0.12, life: 0.3, speed: 2, dir: { x: bx, y: 0.1, z: bz }, cone: 0.4 });
};

FxHandlers.phase = (fx, d) => {
  const c = d.color || '#b39ddb';
  fx.sparks.emit({ x: d.x, y: d.y ?? 0.6, z: d.z, count: d.on ? 20 : 10, color: '#ffffff', color2: c, size: 0.18, life: 0.7, speed: d.on ? 1.4 : 0.8, drag: 2, gravity: -0.8 });
  if (d.on) wave(fx, d.x, d.z, 0.8, c, 0.45, { thin: true });
};

FxHandlers.reflect = (fx, d) => {
  const c = d.color || '#e3f2fd';
  const a = pt(d.from);
  const b = pt(d.to);
  beam(fx, a, b, c, 0.07, 0.22);
  beam(fx, a, b, '#b388ff', 0.14, 0.12);
  fx.sparks.emit({ x: a.x, y: a.y + 0.1, z: a.z, count: 16, color: '#ffffff', color2: c, size: 0.18, life: 0.35, speed: 2.5, drag: 3 });
  fx.sparks.emit({ x: b.x, y: b.y, z: b.z, count: 20, color: '#ffffff', color2: '#b388ff', size: 0.18, life: 0.6, speed: 2, drag: 2 });
  wave(fx, b.x, b.z, 0.7, '#b388ff', 0.4, { thin: true });
};

FxHandlers.cleanse = (fx, d) => {
  const r = d.radius ?? 2;
  const c = d.color || '#fff3c4';
  wave(fx, d.x, d.z, r, c, 0.7, { thin: !d.count });
  if (d.count) {
    glowDisc(fx, d.x, d.z, r, '#ffe082', 0.6, { opacity: 0.16 });
    sparksUp(fx, d.x, 0.2, d.z, '#ffffff', '#ffd54f', 16 + Math.min(20, d.count * 3), r * 0.6, 1);
  } else {
    fx.sparks.emit({ x: d.x, y: d.y ?? 0.6, z: d.z, count: 6, color: '#ffffff', color2: c, size: 0.12, life: 0.5, speed: 0.8 });
  }
};

FxHandlers.revive = (fx, d) => {
  const c = d.color || '#b9f6ca';
  if (d.stage === 'fall') {
    fx.smoke.emit({ x: d.x, y: 0.1, z: d.z, count: 10, color: '#8d8d7a', color2: '#4e4e40', size: 0.35, life: 0.9, speed: 0.8, spread: 0.2, gravity: -0.2, grow: 1 });
    sparksUp(fx, d.x, 0.2, d.z, c, '#1b5e20', 10, 0.2, 0.6);
    return;
  }
  wave(fx, d.x, d.z, 1.1, c, 0.5);
  fx.sparks.emit({ x: d.x, y: 0.4, z: d.z, count: 26, color: '#ffffff', color2: '#76ff03', size: 0.16, life: 0.7, speed: 2, up: 1, upBias: 0.8, gravity: -1, drag: 2 });
};

FxHandlers.drop = (fx, d) => {
  const n = Math.min(6, d.count ?? 2);
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(geo('sphere'), bombMat());
    const ox = (Math.random() - 0.5) * 0.5;
    const oz = (Math.random() - 0.5) * 0.5;
    const y0 = d.y ?? 1.5;
    m.scale.setScalar(0.1);
    fx.addTransient(m, 0.5, (o, t) => {
      o.position.set(d.x + ox, y0 * (1 - t * t), d.z + oz);
      if (t >= 1) fx.smoke.emit({ x: d.x + ox, y: 0.1, z: d.z + oz, count: 5, color: '#a1887f', color2: '#5d4037', size: 0.25, life: 0.6, speed: 0.8, gravity: -0.2, grow: 1 });
    });
  }
  fx.smoke.emit({ x: d.x, y: d.y ?? 1.5, z: d.z, count: 8, color: '#bcaaa4', color2: '#6d4c41', size: 0.3, life: 0.6, speed: 0.6, gravity: 1.5, grow: 0.6 });
};

FxHandlers.bomb = (fx, d) => {
  const delay = d.delay ?? 0.8;
  const r = d.radius ?? 0.9;
  // target warning
  const warn = new THREE.Mesh(geo('ring'), additiveMat('#ff3d00', 0.9));
  warn.position.set(d.tx, GROUND + 0.02, d.tz);
  fx.addTransient(warn, delay, (o, t) => {
    o.scale.setScalar(r * (1.3 - 0.3 * t));
    o.material.opacity = 0.5 + 0.5 * Math.sin(t * delay * 25) ** 2;
  });
  glowDisc(fx, d.tx, d.tz, r, '#ff6e40', delay, { opacity: 0.25, grow: true });
  // the falling bomb with a sputtering fuse
  const m = new THREE.Mesh(geo('bomb'), bombMat());
  fx.addTransient(m, delay, (o, t, dt) => {
    const x = d.x + (d.tx - d.x) * t;
    const z = d.z + (d.tz - d.z) * t;
    const y = d.y + (0.3 - d.y) * t * t + Math.sin(t * PI) * 0.25;
    o.position.set(x, y, z);
    o.rotation.x += dt * 8;
    if (Math.random() < 0.5) fx.sparks.emit({ x, y: y + 0.1, z, count: 1, color: '#ffeb3b', color2: '#ff5722', size: 0.12, life: 0.25, speed: 0.5 });
  });
};

FxHandlers.shell = (fx, d) => {
  fx.sparks.emit({ x: d.x, y: (d.y ?? 0.4) + 0.2, z: d.z, count: 10, color: '#ffffff', color2: '#ffcc80', size: 0.12, life: 0.35, speed: 2.2, drag: 3 });
  fx.smoke.emit({ x: d.x, y: 0.1, z: d.z, count: 6, color: '#d7c29e', color2: '#8d6e63', size: 0.3, life: 0.6, speed: 0.7, gravity: -0.3, grow: 1 });
};

FxHandlers.stormMark = (fx, d) => {
  const delay = d.delay ?? 1.4;
  const r = d.radius ?? 0.8;
  const c = d.color || '#90caf9';
  const sig = new THREE.Mesh(geo('sigil'), additiveMat(c, 0.9));
  sig.position.set(d.x, GROUND + 0.03, d.z);
  fx.addTransient(sig, delay, (o, t, dt) => {
    o.scale.setScalar(r * (0.6 + 0.4 * t));
    o.rotation.y += dt * (3 + t * 10);
    o.material.opacity = 0.4 + 0.6 * t;
  });
  const rim = new THREE.Mesh(geo('thinRing'), additiveMat('#e3f2fd', 0.8));
  rim.position.set(d.x, GROUND + 0.03, d.z);
  rim.scale.setScalar(r);
  fx.addTransient(rim, delay, (o, t) => (o.material.opacity = 0.4 + 0.6 * Math.sin(t * delay * 18) ** 2));
  glowDisc(fx, d.x, d.z, r, c, delay, { opacity: 0.25, grow: true });
};

FxHandlers.hydraHead = (fx, d) => {
  const c = d.color || '#4db6ac';
  fx.smoke.emit({ x: d.x, y: 0.9, z: d.z, count: 24, color: '#26a69a', color2: '#004d40', size: 0.2, life: 0.9, speed: 2.6, up: 1, upBias: 0.6, gravity: 6, drag: 0.8 });
  fx.sparks.emit({ x: d.x, y: 0.9, z: d.z, count: 20, color: '#ffffff', color2: c, size: 0.18, life: 0.6, speed: 2.4, drag: 2 });
  wave(fx, d.x, d.z, 2, c, 0.6);
  say(fx, d.x, 2.4, d.z, d.count > 1 ? 'The heads break free!' : 'Severed!', { color: '#80cbc4', size: 18 });
};

// ------------------------------------------------------------------ per-frame module
FxModules.push({
  name: 'enemyFx',
  init(fx) {
    const st = (fx.state.enemyFx = { zaps: [], banner: null, bannerT: 0, bannerShown: 0, queue: [], offs: [], amb: 0 });
    st.offs.push(
      fx.game.on('shieldBroken', ({ enemy: e }) => {
        if (!e) return;
        const y = yOf(e) + 0.1;
        fx.sparks.emit({ x: e.x, y, z: e.z, count: 18, color: '#ffffff', color2: '#7fdcff', size: 0.16, life: 0.5, speed: 2.4, drag: 2.5, gravity: 3 });
        ring(fx, e.x, e.z, 0.6 + e.size * 0.3, '#7fdcff', 0.35);
      }),
    );
  },
  update(fx, dt) {
    const st = fx.state.enemyFx;
    if (!st) return;
    // EMP / bomb sparks on disabled towers
    for (let i = 0; i < st.zaps.length; i++) {
      const z = st.zaps[i];
      if (fx.time >= z.until) {
        st.zaps[i] = st.zaps[st.zaps.length - 1];
        st.zaps.pop();
        i--;
        continue;
      }
      z.acc += dt;
      if (z.acc > 0.12) {
        z.acc = 0;
        fx.sparks.emit({ x: z.x + (Math.random() - 0.5) * 0.5, y: 0.5 + Math.random() * 0.6, z: z.z + (Math.random() - 0.5) * 0.5, count: 3, color: '#ffffff', color2: z.color, size: 0.1, life: 0.25, speed: 1.5 });
      }
    }
    // boss banner lifetime: wall-clock time, so it reads the same at 1x/2x/3x, but frozen while paused
    if (st.banner) {
      const bdt = dt > 0 ? fx.realDt : 0;
      st.bannerT -= bdt;
      st.bannerShown += bdt;
      if (st.queue.length && st.bannerShown >= 1.6) showBanner(fx, st, st.queue.shift());
      else if (st.bannerT < 0.5) st.banner.style.opacity = String(Math.max(0, st.bannerT / 0.5));
      if (st.bannerT <= 0) {
        st.banner.remove();
        st.banner = null;
      }
    }
    // ambient motes for regenerating / enraged enemies
    st.amb += dt;
    if (st.amb < 0.18) return;
    st.amb = 0;
    const list = fx.game.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      const s = e.state;
      if (s.regenerating && !e.untargetable) {
        fx.sparks.emit({ x: e.x, y: yOf(e) * 0.6, z: e.z, count: e.boss ? 3 : 1, color: '#ccff90', color2: '#00e676', size: 0.12, life: 0.8, speed: 0.5, spread: 0.2 * e.size, up: 1, upBias: 0.8, gravity: -1 });
      }
      if (s.enraged) {
        fx.sparks.emit({ x: e.x, y: yOf(e) * 0.8, z: e.z, count: 2, color: '#ffab91', color2: '#d50000', size: 0.16, life: 0.7, speed: 0.6, spread: 0.3 * e.size, up: 1, upBias: 0.8, gravity: -1.2 });
      }
    }
  },
  dispose(fx) {
    const st = fx.state.enemyFx;
    if (!st) return;
    for (const off of st.offs) off();
    st.banner?.remove();
    st.banner = null;
    st.queue.length = 0;
    st.zaps.length = 0;
  },
});
