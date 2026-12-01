import { mat } from '../../materials.js';
import { G, Kit, M, flasher, lvlOf, pedestal } from './kit.js';

/**
 * Mortar: squat high-angle tube on a sandbagged emplacement. L2 bands, L3 braced great mortar,
 * Napalm Mortar (a): fuel tanks and hoses with hazard stripes, Earthshaker (b): colossal tube with
 * hydraulic rams and glowing seismic runes.
 */
export function mortarModel(tier, branch) {
  const lvl = lvlOf(tier, branch);
  const k = new Kit(`mortar|${tier}|${branch || ''}`);
  const A = k.add.bind(k);
  const top = pedestal(k, lvl, { style: branch === 'b' ? 'dark' : 'stone', accent: branch === 'a' ? '#ff6d00' : '#ffab40', height: 0.12 + lvl * 0.02 });
  // sandbag ring
  const bag = mat('#c2a878');
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    A(k.root, G.box(0.17, 0.06, 0.09), bag, [Math.cos(a) * 0.33, top + 0.03, Math.sin(a) * 0.33], [0, Math.PI / 2 - a, 0]);
    if (lvl >= 2 && i % 2 === 0) A(k.root, G.box(0.15, 0.055, 0.085), mat('#b09768'), [Math.cos(a + 0.35) * 0.33, top + 0.085, Math.sin(a + 0.35) * 0.33], [0, Math.PI / 2 - a - 0.35, 0]);
  }
  const turret = k.group(k.root, 0, top, 0);
  turret.scale.setScalar(1 + (lvl - 1) * 0.05);
  const iron = branch === 'b' ? mat('#33363d', { metalness: 0.5, roughness: 0.45 }) : M.iron();
  A(turret, G.cyl(0.2, 0.22, 0.05, 8), M.ironDark(), [0, 0.025, 0]);
  // cradle cheeks
  for (const s of [1, -1]) A(turret, G.box(0.18, 0.16, 0.04), M.steel(), [-0.02, 0.12, s * 0.13]);
  const tilt = k.group(turret, -0.02, 0.15, 0);
  tilt.rotation.z = 0.95; // high angle
  const barrel = k.group(tilt, 0, 0, 0);
  const R = branch === 'b' ? 0.13 : 0.085 + lvl * 0.01;
  const L = branch === 'b' ? 0.46 : 0.32 + lvl * 0.03;
  A(barrel, G.sphere(R * 1.15, 8, 6), M.ironDark(), [-0.04, 0, 0]);
  A(barrel, G.tube(R, R * 1.12, L, 10), iron, [L / 2 - 0.02, 0, 0]);
  A(barrel, G.tube(R * 1.2, R * 1.2, 0.06, 10), M.ironDark(), [L - 0.02, 0, 0]);
  A(barrel, G.tube(R * 0.75, R * 0.75, 0.02, 10), mat('#100c0a'), [L + 0.01, 0, 0]);
  if (lvl >= 2) for (const x of [0.06, L * 0.6]) A(barrel, G.tube(R * 1.15, R * 1.15, 0.03, 10), M.brass(), [x, 0, 0]);
  A(tilt, G.cyl(0.03, 0.03, 0.3, 6), M.steel(), [0, 0, 0], [Math.PI / 2, 0, 0]);
  // base plate struts (L3)
  if (lvl >= 3) {
    for (const s of [1, -1]) A(turret, G.box(0.04, 0.24, 0.04), M.steel(), [0.12, 0.13, s * 0.08], [0, 0, -0.55]);
  }
  const flashMesh = k.mesh(barrel, G.ico(0.12, 0), M.glow('#ffd180', 3), [L + 0.08, 0, 0]);
  const fl = flasher(flashMesh, 1.6, 9);

  let runes = null;
  if (branch === 'a') {
    // napalm fuel tanks behind + hose
    for (const s of [1, -1]) {
      A(turret, G.cyl(0.06, 0.06, 0.26, 8), mat('#d84315', { metalness: 0.3, roughness: 0.5 }), [-0.22, 0.15, s * 0.1]);
      A(turret, G.cyl(0.062, 0.062, 0.03, 8), mat('#212121'), [-0.22, 0.12, s * 0.1]);
      A(turret, G.cyl(0.062, 0.062, 0.03, 8), mat('#fdd835'), [-0.22, 0.2, s * 0.1]);
      A(turret, G.sphere(0.06, 8, 4), mat('#d84315'), [-0.22, 0.28, s * 0.1]);
    }
    A(turret, G.torus(0.08, 0.015, 4, 10, Math.PI), mat('#212121'), [-0.12, 0.28, 0], [0, 0, 0]);
    A(barrel, G.tube(R * 1.22, R * 1.22, 0.04, 10), mat('#fdd835'), [L * 0.35, 0, 0]);
    // pilot light
    k.mesh(barrel, G.oct(0.035), M.glow('#ff6d00', 2.5), [L + 0.02, R * 1.1, 0]);
  } else if (branch === 'b') {
    // hydraulic rams
    for (const s of [1, -1]) {
      A(turret, G.cyl(0.035, 0.035, 0.3, 6), M.steel(), [0.12, 0.16, s * 0.16], [0, 0, -0.7]);
      A(turret, G.cyl(0.05, 0.05, 0.14, 6), M.ironDark(), [0.06, 0.1, s * 0.16], [0, 0, -0.7]);
    }
    // seismic runes (pulse)
    runes = k.group(k.root, 0, 0, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      k.mesh(runes, G.box(0.07, 0.015, 0.03), M.glow('#ff9100', 1.8), [Math.cos(a) * 0.4, 0.14, Math.sin(a) * 0.4], [0, -a, 0]);
    }
    A(barrel, G.tube(R * 1.25, R * 1.25, 0.05, 10), M.glow('#ff9100', 1.2), [L * 0.5, 0, 0]);
  }
  // ammo crate
  A(turret, G.box(0.12, 0.08, 0.12), M.wood(), [-0.2, 0.04, branch === 'a' ? 0.24 : 0.16]);

  const root = k.finish();
  root.userData.muzzle = flashMesh;
  let pulse = 0;
  root.userData.turret = turret;
  root.userData.barrel = barrel;
  root.userData.onFire = () => {
    fl.fire();
    pulse = 1;
  };
  root.userData.update = (dt, tower, t) => {
    fl.update(dt);
    if (runes) {
      pulse = Math.max(0, pulse - dt * 1.5);
      const s = 1 + pulse * 0.8 + Math.sin(t * 3) * 0.1;
      for (const r of runes.children) r.scale.set(s, 1, s);
    }
  };
  return root;
}
