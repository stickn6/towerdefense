import { mat } from '../../materials.js';
import { G, Kit, M, lvlOf, pedestal } from './kit.js';

/**
 * Arcane Beacon: rune-carved obelisk with a pulsing orb and orbiting rings.
 * L2 rune ring, L3 floating shards, War Banner (a): crimson-and-gold war banners with a blazing standard,
 * Seer's Eye (b): a giant golden-framed eye that tracks the closest enemy (turret follows tower.aim).
 */
export function beaconModel(tier, branch) {
  const lvl = lvlOf(tier, branch);
  const k = new Kit(`beacon|${tier}|${branch || ''}`);
  const A = k.add.bind(k);
  const war = branch === 'a';
  const seer = branch === 'b';
  const col = war ? '#ff7043' : seer ? '#4fc3f7' : '#b388ff';
  const top = pedestal(k, lvl, { style: war ? 'stone' : 'dark', accent: col });
  const root = k.root;
  const ob = war ? mat('#6d4c41') : mat('#4a3f6b');
  const obL = war ? mat('#8d6e63') : mat('#6a5d94');
  const H = 0.45 + lvl * 0.07;
  A(root, G.cyl(0.07, 0.13, H, 4), ob, [0, top + H / 2, 0], [0, Math.PI / 4, 0]);
  A(root, G.cyl(0.14, 0.15, 0.06, 4), obL, [0, top + 0.03, 0], [0, Math.PI / 4, 0]);
  // glowing rune bands
  const bands = Math.min(3, lvl);
  for (let i = 0; i < bands; i++) {
    const y = 0.12 + i * (H * 0.25);
    const r = 0.13 - (y / H) * 0.06;
    A(root, G.cyl(r + 0.005, r + 0.005, 0.02, 4), M.glow(col, 1.3), [0, top + y, 0], [0, Math.PI / 4, 0]);
  }
  A(root, G.cyl(0.11, 0.08, 0.05, 4), obL, [0, top + H, 0], [0, Math.PI / 4, 0]);
  const spinners = [];
  if (war) {
    // two banners on poles
    for (const s of [1, -1]) {
      const x = s * 0.25;
      const z = -0.08;
      A(root, G.cyl(0.016, 0.016, 0.78, 5), M.gold(), [x, top + 0.39, z]);
      A(root, G.oct(0.035), M.gold(), [x, top + 0.8, z]);
      A(root, G.box(0.2, 0.025, 0.025), M.gold(), [x - s * 0.08, top + 0.72, z]);
      A(root, G.box(0.16, 0.36, 0.012), M.cloth('#c62828'), [x - s * 0.08, top + 0.53, z + 0.01]);
      A(root, G.cone(0.08, 0.1, 3), M.cloth('#c62828'), [x - s * 0.08, top + 0.31, z + 0.01], [Math.PI, Math.PI / 6, 0], [1, 1, 0.12]);
      A(root, G.box(0.165, 0.035, 0.016), M.gold(), [x - s * 0.08, top + 0.66, z + 0.012]);
      A(root, G.oct(0.04), mat('#ffd54f'), [x - s * 0.08, top + 0.53, z + 0.025], null, [1, 1.3, 0.3]);
    }
    // horns on the obelisk top
    for (const s of [1, -1]) A(root, G.cone(0.03, 0.14, 5), mat('#efe3c8'), [0, top + H + 0.06, s * 0.08], [s * 0.6, 0, 0]);
  }
  // turret (orb / eye)
  const cy = top + H + 0.2;
  const turret = k.group(root, 0, cy, 0);
  let orb;
  if (seer) {
    // golden frame + eye
    A(turret, G.torus(0.17, 0.025, 5, 18), M.gold(), [0, 0, 0], [0, Math.PI / 2, 0]);
    for (const s of [1, -1]) A(turret, G.cone(0.035, 0.16, 4), M.gold(), [0, s * 0.24, 0], [s > 0 ? 0 : Math.PI, 0, 0]);
    A(turret, G.sphere(0.15, 12, 8), mat('#f5f5f5', { roughness: 0.3 }));
    A(turret, G.cyl(0.08, 0.08, 0.02, 12), mat('#0277bd'), [0.142, 0, 0], [0, 0, Math.PI / 2]);
    orb = k.mesh(turret, G.cyl(0.04, 0.04, 0.025, 10), M.glow('#4fc3f7', 3), [0.152, 0, 0], [0, 0, Math.PI / 2]);
    // eyelids
    A(turret, G.hemi(0.158, 12, 3), mat('#3a2f5c'), [0, 0.02, 0], [0, 0, 0], [1, 0.55, 1]);
  } else {
    orb = k.mesh(turret, G.ico(0.11 + lvl * 0.015, 1), M.glow(col, war ? 2.4 : 2.1));
    k.mesh(turret, G.ico(0.17 + lvl * 0.018, 1), M.glass(col, 0.16));
    // claw cradle under the orb
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      A(turret, G.cone(0.025, 0.16, 4), war ? M.gold() : mat('#8e7cc3'), [Math.cos(a) * 0.12, -0.1, Math.sin(a) * 0.12], [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5]);
    }
  }
  if (lvl >= 2 && !seer) {
    const r1 = k.group(turret);
    A(r1, G.torus(0.2, 0.012, 3, 20), M.gold(), [0, 0, 0], [Math.PI / 2 + 0.25, 0, 0]);
    spinners.push([r1, 1.2]);
  }
  if (lvl >= 3) {
    const shards = k.group(root, 0, top + H * 0.6, 0);
    const n = seer ? 6 : 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      A(shards, G.crystal(0.03, 0.12, 4), M.emit(col, 0.8), [Math.cos(a) * 0.3, Math.sin(i * 2) * 0.05, Math.sin(a) * 0.3]);
    }
    spinners.push([shards, -0.8]);
  }
  // ground aura ring (pulses)
  const aura = k.mesh(root, G.ring(0.4, 0.012, 3, 28), M.glow(col, 1.1), [0, top + 0.01, 0]);
  const out = k.finish();
  out.userData.muzzle = orb;
  if (seer || war) out.userData.turret = turret;
  const phase = Math.random() * 6;
  out.userData.update = (dt, tower, t) => {
    const p = (t * 0.7 + phase) % 1;
    aura.scale.setScalar(0.7 + p * 0.5);
    orb.scale.setScalar(1 + Math.sin(t * 3 + phase) * 0.1);
    for (const [g, sp] of spinners) g.rotation.y += dt * sp;
    if (!seer) turret.position.y = cy + Math.sin(t * 1.4 + phase) * 0.035;
    else turret.rotation.z = Math.sin(t * 0.8 + phase) * 0.12;
  };
  return out;
}
