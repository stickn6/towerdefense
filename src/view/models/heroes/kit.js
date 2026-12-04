import * as THREE from 'three';
import { build, cached, damp, group, mesh, VC } from '../enemies/kit.js';

/**
 * Hero model kit. Heroes reuse the enemy kit's merged vertex-colored builder (build/cached/sh...)
 * so they share the game's faceted low-poly look, and add:
 *   - an animation tracker (walk cycle, attack, ability cast and level-up triggers)
 *   - limb pivots (legs/arms swing around local Z because models face +X)
 *   - per-hero animated glow materials (one hero instance per level, so they are cached per key)
 *   - level parts: decorations that appear as the hero levels up (e.g. pauldrons at 5, halo at 10)
 * Authoring units are TILES (no rig scale): feet at y = 0, ~0.9 tall, facing +X, right hand on +Z.
 */
export { build, cached, damp, group, mesh, VC };
export { ETHER, GLOW, AURA, sh, mix } from '../enemies/kit.js';

export const PI = Math.PI;
export const TAU = Math.PI * 2;

/** a pivot group (limb joint) at x,y,z */
export function pivot(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

const glowCache = new Map();
/**
 * Animated emissive material, cached per key (heroes are single instances; menus may build a second
 * preview model which then pulses in sync — harmless). Marked shared so disposal leaves it alone.
 */
export function glowMat(key, color, intensity = 2.2, opts = {}) {
  let m = glowCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: intensity,
      roughness: 0.4,
      metalness: 0.05,
      flatShading: true,
      transparent: !!opts.transparent,
      opacity: opts.opacity ?? 1,
      depthWrite: opts.transparent ? false : true,
    });
    m.userData.shared = true;
    m.userData.base = intensity;
    glowCache.set(key, m);
  }
  return m;
}

/** additive unlit material (auras, halos), cached per key so its opacity can be animated */
export function auraMat(key, color, opacity = 0.5) {
  let m = glowCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    m.userData.shared = true;
    m.userData.base = opacity;
    glowCache.set(key, m);
  }
  return m;
}

/**
 * Per-model animation state. Call track(st, dt, hero) at the top of userData.update.
 *   st.mv    0..1 smoothed "is moving"            st.walk  walk-cycle phase (radians)
 *   st.atk   1 -> 0 after each attack (0.33s)     st.cast  1 -> 0 after an ability cast (0.7s)
 *   st.lvl   1 -> 0 after a level-up (1.2s)       st.level current hero level
 */
export function tracker() {
  return { t: 0, walk: 0, mv: 0, atk: 0, atkN: 0, cast: 0, lvl: 0, level: 1, lastLevel: -1, lastCd: 0 };
}

export function track(st, dt, hero, stride = 5) {
  st.t += dt;
  const moving = !!hero?.moving;
  st.mv = damp(st.mv, moving ? 1 : 0, 9, dt);
  const sp = hero?.stats?.speed ?? 2.4;
  if (st.mv > 0.01) st.walk += dt * sp * stride * Math.max(0.35, st.mv);
  st.atk = Math.max(0, st.atk - dt * 3);
  const cd = hero?.abilityCooldown ?? 0;
  if (cd > st.lastCd + 0.5) st.cast = 1;
  st.lastCd = cd;
  st.cast = Math.max(0, st.cast - dt * 1.4);
  const L = hero?.level ?? 1;
  if (st.lastLevel >= 0 && L > st.lastLevel) st.lvl = 1;
  st.lastLevel = L;
  st.level = L;
  st.lvl = Math.max(0, st.lvl - dt * 0.85);
}

/** attack swing curve: quick wind-up then strike (0..1 -> -0.4..1..0) */
export function swing(a) {
  // a: 1 at the moment of the attack, decaying to 0
  const p = 1 - a; // 0 -> 1 progress
  if (p < 0.25) return -0.4 + (p / 0.25) * 1.4;
  return Math.max(0, 1 - (p - 0.25) / 0.75);
}

/** show decorations once the hero reached their level: parts = [{ level, obj }] */
export function levelParts(parts, level) {
  for (const p of parts) p.obj.visible = level >= p.level;
}

/**
 * Finalise a hero model. update(dt, hero, t, st) receives the tracker; onAttack bumps st.atk.
 * glows: [{ mat, base?, pulse? }] get a level-up flash automatically.
 */
export function finishHero(root, { update, height = 0.9, glows = [] }) {
  const st = tracker();
  root.userData.height = height;
  root.userData.anim = st;
  root.userData.onAttack = () => {
    st.atk = 1;
    st.atkN++;
  };
  root.userData.update = (dt, hero, t) => {
    track(st, dt, hero);
    update(dt, hero, t, st);
    if (glows.length) {
      const flash = st.lvl * st.lvl * 1.5 + st.cast * 0.8;
      for (const g of glows) g.mat.emissiveIntensity = (g.base ?? g.mat.userData.base ?? 2) * (1 + flash) + (g.pulse ? Math.sin(t * g.pulse) * 0.35 : 0);
    }
  };
  return root;
}

/** simple two-leg walk: legs = [left pivot, right pivot] */
export function walkLegs(st, legL, legR, amp = 0.65) {
  const s = Math.sin(st.walk) * amp * st.mv;
  legL.rotation.z = s;
  legR.rotation.z = -s;
}
