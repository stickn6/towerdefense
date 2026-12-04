import { mat } from '../../materials.js';
import { G, Kit, M, lvlOf, pedestal } from './kit.js';

/**
 * Aether Mine: timber derrick with a spinning drill boring into an aether vein, crystals glittering.
 * L2 ore cart + bigger crystals, L3 crystal quarry with a gear wheel,
 * Treasury (a): domed gold vault with coin piles and a chest,
 * Prospector (b): divining tower with a rotating detector dish and lantern.
 * Pops (scale bounce) when it pays out (tower.state.lastPayout).
 */
export function mineModel(tier, branch) {
  const lvl = lvlOf(tier, branch);
  const k = new Kit(`mine|${tier}|${branch || ''}`);
  const A = k.add.bind(k);
  const treasury = branch === 'a';
  const prospector = branch === 'b';
  const top = pedestal(k, lvl, { style: 'wood', accent: '#ffd54f', height: 0.1 + lvl * 0.02 });
  const root = k.root;
  const wood = M.wood();
  const woodD = M.woodDark();
  const crystalMat = M.glow('#5ef2ff', 1.2);
  const goldMat = M.gold();
  const spin = [];

  // aether crystals (everyone has them)
  const nc = 2 + lvl;
  for (let i = 0; i < nc; i++) {
    const a = (i / nc) * Math.PI * 1.2 + 2.2;
    const h = 0.12 + lvl * 0.03 + (i % 2) * 0.05;
    A(root, G.crystal(0.04 + lvl * 0.005, h, 5), i % 3 === 1 ? M.glow('#ffd54f', 1.1) : crystalMat, [Math.cos(a) * 0.27, top + h * 0.35, Math.sin(a) * 0.27], [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3]);
  }

  if (treasury) {
    // vault building with a golden dome
    A(root, G.box(0.42, 0.26, 0.36), M.stoneLight(), [-0.02, top + 0.13, 0]);
    A(root, G.box(0.46, 0.04, 0.4), goldMat, [-0.02, top + 0.27, 0]);
    A(root, G.hemi(0.16, 10, 4), goldMat, [-0.02, top + 0.29, 0]);
    A(root, G.cone(0.03, 0.12, 6), goldMat, [-0.02, top + 0.5, 0]);
    for (const z of [-0.12, 0, 0.12]) A(root, G.cyl(0.025, 0.025, 0.24, 6), M.stone(), [0.2, top + 0.13, z]);
    A(root, G.box(0.02, 0.14, 0.1), mat('#5d4037'), [0.19, top + 0.08, 0]); // door
    // coin piles + chest
    for (const [x, z, h] of [[0.26, 0.26, 0.05], [0.3, 0.14, 0.03], [0.18, 0.3, 0.035]]) A(root, G.cyl(0.06, 0.07, h, 8), goldMat, [x, top + h / 2, z]);
    A(root, G.box(0.14, 0.09, 0.1), M.wood(), [0.24, top + 0.045, -0.26]);
    A(root, G.box(0.15, 0.02, 0.11), goldMat, [0.24, top + 0.1, -0.26]);
    const coin = k.group(root, -0.02, top + 0.62, 0);
    k.mesh(coin, G.cyl(0.07, 0.07, 0.02, 12), M.glow('#ffd54f', 1.3), [0, 0, 0], [Math.PI / 2, 0, 0]);
    spin.push([coin, 2]);
  } else {
    // derrick frame
    const H = prospector ? 0.62 : 0.42 + lvl * 0.06;
    for (const [x, z] of [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]]) {
      A(root, G.box(0.04, H, 0.04), wood, [x * 0.8, top + H / 2, z * 0.8], [z * 0.5, 0, -x * 0.5]);
    }
    for (const y of [0.15, H * 0.7]) {
      const w = 0.3 - y * 0.15;
      A(root, G.box(w, 0.03, 0.03), woodD, [0, top + y, -w / 2 + 0.02]);
      A(root, G.box(w, 0.03, 0.03), woodD, [0, top + y, w / 2 - 0.02]);
    }
    A(root, G.box(0.16, 0.05, 0.16), woodD, [0, top + H, 0]);
    // pulley wheel
    const wheel = k.group(root, 0, top + H + 0.06, 0);
    A(wheel, G.torus(0.06, 0.012, 4, 10), M.iron(), [0, 0, 0]);
    A(wheel, G.box(0.1, 0.01, 0.01), M.iron(), [0, 0, 0]);
    spin.push([wheel, 0, 'z', 4]);
    // drill
    const drill = k.group(root, 0, top + 0.02, 0);
    A(drill, G.cyl(0.02, 0.02, H - 0.05, 5), M.steel(), [0, (H - 0.05) / 2, 0]);
    for (let i = 0; i < 4; i++) A(drill, G.box(0.08, 0.015, 0.03), M.steel(), [0, 0.06 + i * 0.05, 0], [0, i * 0.8, 0.3]);
    A(drill, G.cone(0.04, 0.08, 6), M.gold(), [0, -0.01, 0], [Math.PI, 0, 0]);
    spin.push([drill, 6]);
    k.mesh(root, G.cyl(0.08, 0.08, 0.01, 8), M.glow('#5ef2ff', 1.6), [0, top + 0.005, 0]);
    if (lvl >= 2 && !prospector) {
      // ore cart with gold
      A(root, G.box(0.18, 0.08, 0.12), M.iron(), [0.24, top + 0.07, 0.2]);
      A(root, G.ico(0.06, 0), goldMat, [0.21, top + 0.13, 0.2]);
      A(root, G.ico(0.05, 0), crystalMat, [0.28, top + 0.13, 0.19]);
      for (const x of [0.18, 0.3]) A(root, G.cyl(0.03, 0.03, 0.14, 6), M.ironDark(), [x, top + 0.03, 0.2], [Math.PI / 2, 0, 0]);
    }
    if (lvl >= 3 && !prospector) {
      const gear = k.group(root, -0.3, top + 0.2, -0.1);
      A(gear, G.cyl(0.1, 0.1, 0.03, 10), M.brass(), [0, 0, 0], [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        A(gear, G.box(0.04, 0.04, 0.03), M.brass(), [Math.cos(a) * 0.11, Math.sin(a) * 0.11, 0], [0, 0, a]);
      }
      spin.push([gear, 0, 'z', 2]);
    }
    if (prospector) {
      // detector dish on the derrick top (the turret spins via tower.aim)
      A(root, G.cyl(0.02, 0.02, 0.2, 4), M.steel(), [0, top + H + 0.1, 0]);
      const lantern = k.mesh(root, G.oct(0.04), M.glow('#ffca28', 2.2), [0.12, top + H - 0.05, 0.12]);
      lantern.userData.lantern = true;
    }
  }
  let turret = null;
  if (prospector) {
    const H = 0.62;
    turret = k.group(root, 0, top + H + 0.22, 0);
    A(turret, G.hemi(0.13, 10, 3), M.steel(), [0.02, 0, 0], [0, 0, Math.PI / 2]);
    A(turret, G.cyl(0.01, 0.01, 0.14, 4), M.ironDark(), [0.07, 0, 0], [0, 0, Math.PI / 2]);
    k.mesh(turret, G.oct(0.025), M.glow('#ffd54f', 2.5), [0.15, 0, 0]);
  }
  const out = k.finish();
  if (turret) out.userData.turret = turret;
  let pop = 0;
  let lastPay = null;
  out.userData.update = (dt, tower, t) => {
    const lp = tower.state?.lastPayout;
    if (lp != null && lp !== lastPay) {
      if (lastPay != null || tower.game.time - lp < 0.5) pop = 1;
      lastPay = lp;
    }
    if (pop > 0) {
      pop = Math.max(0, pop - dt * 3);
      out.scale.setScalar(1 + Math.sin(pop * Math.PI) * 0.12);
    }
    const on = !tower.disabled;
    for (const [g, sp, axis, spz] of spin) {
      if (!on) continue;
      if (axis === 'z') g.rotation.z += dt * spz;
      else g.rotation.y += dt * sp;
    }
  };
  return out;
}
