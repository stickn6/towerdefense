import * as THREE from 'three';
import { FxHandlers, FxModules, GameEventFx, ring, yOf } from './Fx.js';
import { rgb } from './fxkit.js';
import { ScreenFx } from '../Renderer.js';
import { buildEnemyModel } from '../models/enemyModels.js';
import { FLY_HEIGHT } from '../../sim/constants.js';
import { PATH_Y } from '../map/MapView.js';
import { explosion, flare, fireball, shockwave, groundGlow } from './effects.js';

/**
 * Death effects (GameEventFx.enemyKilled):
 *   - every enemy: pop flare, sparks in its colour, body chunks, a soul wisp, ground splat (budgeted)
 *   - big enemies (size >= 1.3): shock ring, light flash, small shake
 *   - flyers: debris rains down, no ground splat
 *   - bosses: a cinematic sequence (white-hot ghost of the model shaking apart, light rays, chain of
 *     explosions, then a slow-motion final blast with shock dome, rings, screen flash and coin shower)
 * Kill combos: kills within 1.1s (sim time) chain; thresholds pop a "x10 COMBO" style text.
 */

const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

const _dark = new Map();
/** darker, desaturated version of a css colour (cached) */
function dark(c, k = 0.35) {
  const key = c + '|' + k;
  let v = _dark.get(key);
  if (!v) {
    const col = rgb(c).clone().multiplyScalar(k);
    v = '#' + col.getHexString();
    _dark.set(key, v);
  }
  return v;
}

const burstOpt = { x: 0, y: 0, z: 0, count: 10, color: '#ffffff', color2: '#ff5252', size: 0.12, life: 0.5, speed: 2.4, up: 0.7, upBias: 0.35, gravity: 3, drag: 2, shape: 'star', bright: 1.5 };
const chunkOpt = { x: 0, y: 0, z: 0, count: 6, color: '#888', color2: '#333', size: 0.08, life: 0.8, speed: 2.4, up: 1.1, upBias: 0.6, gravity: 9.5, drag: 0.7, shape: 'chunk' };
const puffOpt = { x: 0, y: 0, z: 0, count: 4, color: '#888', color2: '#222', size: 0.3, life: 0.8, speed: 0.6, spread: 0.1, up: 0.4, upBias: 0.4, gravity: -0.5, drag: 2, grow: 1.2, shape: 'smoke' };
const soulOpt = { x: 0, y: 0, z: 0, count: 1, color: '#f0fbff', color2: '#7fd8ff', size: 0.18, life: 1.2, speed: 0.7, dir: { x: 0, y: 1, z: 0 }, cone: 0.4, gravity: -0.6, drag: 1.2, bright: 1.3, fadeIn: 0.2 };

export function enemyDeath(fx, e) {
  const size = e.size || 1;
  const y = yOf(e);
  const color = e.def.color || '#ff5252';
  const air = e.flying;
  const crowd = fx.game.enemies.length > 120 ? 0.6 : 1;

  if (fx.budget(0.3)) flare(fx, e.x, y + 0.1, e.z, 0.2 + size * 0.22, color, 0.13, size >= 1.2, 1.3);
  const b = burstOpt;
  b.x = e.x;
  b.y = y;
  b.z = e.z;
  b.count = (6 + size * 9) * crowd;
  b.color2 = color;
  b.size = 0.09 + size * 0.03;
  b.speed = 1.8 + size * 1.2;
  fx.sparks.emit(b);
  const c = chunkOpt;
  c.x = e.x;
  c.y = y;
  c.z = e.z;
  c.count = (3 + size * 5) * crowd;
  c.color = color;
  c.color2 = dark(color, 0.45);
  c.size = 0.06 + size * 0.03;
  c.speed = 1.6 + size * 1.1;
  c.gravity = air ? 7 : 9.5;
  fx.smoke.emit(c);
  const p = puffOpt;
  p.x = e.x;
  p.y = y * 0.8;
  p.z = e.z;
  p.count = (2 + size * 2.5) * crowd;
  p.color = dark(color, 0.7);
  p.color2 = '#26221f';
  p.size = 0.22 + size * 0.12;
  fx.smoke.emit(p);
  // the Hollow's soul escapes
  soulOpt.x = e.x;
  soulOpt.y = y + 0.1;
  soulOpt.z = e.z;
  soulOpt.count = size >= 1.2 ? 2 : 1;
  fx.sparks.emit(soulOpt);
  if (!air && fx.budget(0.3)) fx.decals.add(e.x, e.z, 0.18 + size * 0.2, dark(color, 0.4), 1, 5, 0.55);
  if (size >= 1.3) {
    shockwave(fx, e.x, e.z, 0.6 + size * 0.5, color, 0.35);
    fx.light(e.x, y + 0.4, e.z, color, 1.2 + size * 0.5, 2 + size * 1.2, 0.3);
    fx.shake(0.04 * size);
  }
}

// ------------------------------------------------------------------ boss death
/** clone the model's materials into white-hot, fading per-instance materials (disposed at the end) */
function ghostify(model) {
  const mats = [];
  model.traverse((o) => {
    if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
    const src = o.material;
    const m = src.clone();
    m.transparent = true;
    m.depthWrite = true;
    m.userData = {};
    if (m.emissive) {
      m.userData.e0 = m.emissive.clone();
      m.userData.i0 = m.emissiveIntensity;
    }
    m.userData.c0 = m.color ? m.color.clone() : null;
    m.userData.o0 = src.opacity ?? 1;
    o.material = m;
    o.castShadow = false;
    mats.push(m);
  });
  return mats;
}

// shader warm-up: the boss-death ghost uses transparent clones of the boss model's materials
FxModules.push({
  name: 'deathFx',
  warmup(fx, { enemyDefs = [] } = {}) {
    const boss = enemyDefs.find((d) => d.boss);
    if (!boss) return [];
    const ghost = buildEnemyModel(boss);
    ghostify(ghost);
    return [ghost];
  },
});

const WHITE = new THREE.Color('#ffffff');
const HOT_GLOW = new THREE.Color('#ff9a3c');

export function bossDeath(fx, e) {
  const size = e.size || 2.5;
  const color = e.def.color || '#ffd54f';
  const y = yOf(e);
  const x = e.x;
  const z = e.z;
  const charge = 1.15; // fx seconds of the charge-up before the final blast

  // instant beat: flash + shake + chromatic kick
  fx.shake(0.75);
  fx.flashScreen('#ffffff', 0.18);
  if (!fx.quiet && fx.settings.screenFlash !== false) ScreenFx.aberrate(0.012);
  fx.light(x, y + 1, z, '#ffffff', 3, 6, 0.6);
  flare(fx, x, y + 0.6, z, 0.6 + size * 0.2, color, 0.35, true, 1.3);
  shockwave(fx, x, z, size * 1.6, '#ffffff', 0.5);

  // 1) white-hot ghost of the boss shaking apart
  let ghost = null;
  let mats = null;
  try {
    ghost = buildEnemyModel(e.def);
    ghost.userData.reset?.(e);
    ghost.userData.update?.(0, e, fx.time);
    ghost.position.set(x, e.flying ? FLY_HEIGHT - 0.35 : PATH_Y, z);
    ghost.rotation.y = -e.angle;
    mats = ghostify(ghost);
  } catch (err) {
    ghost = null;
  }
  if (ghost) {
    const gx = ghost.position.x;
    const gy = ghost.position.y;
    const gz = ghost.position.z;
    fx.addTransient(
      ghost,
      charge,
      (o, t) => {
        const k = t * t;
        const j = 0.02 + k * 0.09 * size;
        o.position.set(gx + (Math.random() - 0.5) * j, gy + (Math.random() - 0.5) * j * 0.5 + (e.flying ? -k * 0.6 : 0), gz + (Math.random() - 0.5) * j);
        const s = 1 + k * 0.18 + Math.sin(t * 40) * 0.015 * k;
        o.scale.set(s, s * (1 - k * 0.12), s);
        for (const m of mats) {
          if (m.emissive) {
            m.emissive.copy(m.userData.e0).lerp(HOT_GLOW, Math.min(1, t * 1.4));
            if (t > 0.75) m.emissive.lerp(WHITE, (t - 0.75) * 4);
            m.emissiveIntensity = m.userData.i0 * (1 - k) + 0.25 + k * 1.4 + Math.sin(t * 60) * 0.08;
          } else if (m.color && m.userData.c0) m.color.copy(m.userData.c0).lerp(WHITE, t);
          m.opacity = m.userData.o0 * (t > 0.85 ? 1 - (t - 0.85) / 0.15 : 1);
        }
      },
      {
        dispose: false,
        onEnd: () => {
          for (const m of mats) m.dispose();
        },
      },
    );
  }

  // 2) light rays bursting out
  const rays = fx.spawn('rays', charge + 0.3, (o, t, dt) => {
    const k = Math.min(1, t * 1.25);
    o.scale.setScalar(size * (0.35 + 0.9 * k * k));
    o.rotation.y += dt * 0.8;
    o.material.uniforms.uOpacity.value = (t < 0.8 ? 0.15 + 0.45 * k : 0.6 * (1 - t) / 0.2) * (0.85 + Math.random() * 0.15);
  });
  rays.position.set(x, y + 0.2, z);
  rays.material.uniforms.uColor.value.copy(rgb(color)).lerp(WHITE, 0.3);
  rays.material.uniforms.uBright.value = 1.3;
  rays.material.uniforms.uOpacity.value = 0.15;

  // 3) chain of explosions bursting from the body
  const n = 7;
  for (let i = 0; i < n; i++) {
    const t = 0.1 + (i / n) * (charge - 0.15);
    fx.after(t, () => {
      const a = Math.random() * TAU;
      const r = rand(0.2, 0.55) * size * 0.5;
      const ex = x + Math.cos(a) * r;
      const ez = z + Math.sin(a) * r;
      const ey = y + rand(0, 0.6) * size * 0.4;
      explosion(fx, ex, ey, ez, rand(0.45, 0.75), i % 2 ? color : '#ff9a3c', { noShake: true, smoke: 0.4, noDecal: true, light: false });
      fx.shake(0.12);
    });
  }
  // glowing ground under the boss while it charges
  groundGlow(fx, x, z, size * 1.1, color, charge + 0.3, { opacity: 0.3, grow: true, bright: 1.2 });

  // 4) the final blast (slow motion)
  fx.after(charge, () => {
    fx.slowMo(1.5, 0.3);
    fx.flashScreen('#fff8e8', 0.3);
    if (!fx.quiet && fx.settings.screenFlash !== false) ScreenFx.aberrate(0.016);
    fx.shake(1);
    fx.light(x, y + 1.5, z, '#fff3e0', 5, 8, 1.2);
    explosion(fx, x, y + 0.2, z, 2.2, color, { noShake: true, smoke: 1.5 });
    fireball(fx, x, y + 0.3, z, size * 0.55, '#ff9a3c', 1.1);
    flare(fx, x, y + 0.8, z, 1.2 + size * 0.3, '#fff3e0', 0.45, true, 1.3);
    // expanding shock dome
    const dome = fx.spawn('dome', 0.8, (o, t) => {
      const k = 1 - (1 - t) * (1 - t);
      o.scale.set(size * (0.4 + 1.8 * k), size * (0.3 + 0.9 * k), size * (0.4 + 1.8 * k));
      o.material.uniforms.uOpacity.value = 0.55 * (1 - t);
    });
    dome.position.set(x, 0, z);
    dome.material.uniforms.uColor.value.copy(rgb(color)).lerp(WHITE, 0.3);
    dome.material.uniforms.uBright.value = 1.2;
    shockwave(fx, x, z, size * 3.2, '#ffffff', 0.8);
    fx.after(0.08, () => shockwave(fx, x, z, size * 2.4, color, 0.9));
    fx.after(0.18, () => ring(fx, x, z, size * 4, color, 1.1, 0.07));
    // slow, floating sparks (they drift in the slow motion) + hot embers + soul swarm
    fx.sparks.emit({ x, y: y + 0.4, z, count: 90, color: '#ffffff', color2: color, size: 0.13, life: 2.4, speed: 6, up: 0.9, upBias: 0.3, gravity: 1.2, drag: 1.1, shape: 'star', bright: 1.5 });
    fx.sparks.emit({ x, y: y + 0.3, z, count: 80, color: '#fff3c4', color2: '#ff6d00', size: 0.11, life: 1.8, speed: 8, up: 1, upBias: 0.4, gravity: 5, drag: 0.8, shape: 'ember', bright: 2 });
    fx.sparks.emit({ x, y: y + 0.5, z, count: 18, color: '#f0fbff', color2: '#7fd8ff', size: 0.2, life: 2.6, speed: 1.4, dir: { x: 0, y: 1, z: 0 }, cone: 1.2, gravity: -0.8, drag: 0.8, bright: 1.1, fadeIn: 0.25 });
    fx.smoke.emit({ x, y: y + 0.2, z, count: 30, color: dark(color, 0.5), color2: '#1d1a18', size: 0.9, life: 2.6, speed: 2.2, spread: size * 0.4, up: 0.6, upBias: 0.5, gravity: -0.5, drag: 1.4, grow: 1.6, shape: 'smoke', fadeIn: 0.2 });
    fx.smoke.emit({ x, y: y + 0.2, z, count: 40, color, color2: dark(color, 0.35), size: 0.13, life: 1.6, speed: 6, up: 1.3, upBias: 0.6, gravity: 9, drag: 0.5, shape: 'chunk' });
    if (!e.flying) fx.decals.add(x, z, size * 1.1, '#120e0b', 0, 14, 0.75);
    FxHandlers.goldBurst?.(fx, { x, z, amount: Math.max(40, e.bounty || 0) });
    if (!fx.quiet) fx.text.spawn(x, y + 1.6, z, 'Boss Defeated!', { cls: 'big', color: '#fff3c4', glow: color, size: 30 });
  });
}

// ------------------------------------------------------------------ combos
const COMBO_TIERS = [
  [5, 'Combo', '#ffe082'],
  [10, 'Combo', '#ffca28'],
  [15, 'Combo', '#ffa726'],
  [20, 'Rampage', '#ff7043'],
  [30, 'Carnage', '#ff5252'],
  [40, 'Carnage', '#ff4081'],
  [50, 'Unstoppable', '#e040fb'],
  [75, 'Unstoppable', '#b388ff'],
  [100, 'Godlike', '#7c4dff'],
];
function comboTier(n) {
  for (let i = COMBO_TIERS.length - 1; i >= 0; i--) if (n === COMBO_TIERS[i][0]) return COMBO_TIERS[i];
  if (n > 100 && n % 50 === 0) return [n, 'Godlike', '#7c4dff'];
  return null;
}

function trackCombo(fx, e) {
  const st = fx.state.combo || (fx.state.combo = { n: 0, last: -99 });
  const now = fx.game.time;
  st.n = now - st.last <= 1.1 ? st.n + 1 : 1;
  st.last = now;
  const tier = comboTier(st.n);
  if (!tier || fx.quiet || fx.settings.damageNumbers === false) return;
  const [, word, color] = tier;
  const y = yOf(e) + 0.9;
  fx.text.spawn(e.x, y, e.z, '', { cls: 'combo', html: `<i>${word}</i><b>×${st.n}</b>`, color, glow: color, size: 17 + Math.min(9, st.n / 10) });
  fx.sparks.emit({ x: e.x, y: y - 0.3, z: e.z, count: 12, color: '#ffffff', color2: color, size: 0.14, life: 0.6, speed: 2.6, drag: 2.5, shape: 'star', bright: 1.8 });
}

GameEventFx.enemyKilled = (fx, { enemy: e }) => {
  if (!e) return;
  if (e.boss) bossDeath(fx, e);
  else enemyDeath(fx, e);
  trackCombo(fx, e);
};
