import { mat } from '../../materials.js';
import { G, Kit, M, flasher, lvlOf, pedestal } from './kit.js';

/**
 * Cannon: iron barrel on a wooden carriage. L2 banded barrel, L3 flared bombard,
 * Cluster Bombard (a): triple revolving barrels + bomblet rack, Shrapnel Howitzer (b): long barrel,
 * muzzle brake, spiked collar and armoured shield.
 */
export function cannonModel(tier, branch) {
  const lvl = lvlOf(tier, branch);
  const k = new Kit(`cannon|${tier}|${branch || ''}`);
  const A = k.add.bind(k);
  const top = pedestal(k, lvl, { style: lvl >= 3 ? 'metal' : 'stone', accent: branch === 'a' ? '#ffab40' : '#ffd180' });
  const turret = k.group(k.root, 0, top, 0);
  turret.scale.setScalar(1 + (lvl - 1) * 0.06);
  const iron = M.iron();
  const ironD = M.ironDark();
  const wood = branch === 'b' ? mat('#5d5f66', { metalness: 0.4, roughness: 0.5 }) : M.wood();

  // carriage
  A(turret, G.cyl(0.24, 0.26, 0.06, 8), M.woodDark(), [0, 0.03, 0]);
  for (const s of [1, -1]) {
    A(turret, G.box(0.36, 0.17, 0.05), wood, [-0.02, 0.14, s * 0.14]);
    A(turret, G.box(0.16, 0.1, 0.05), wood, [-0.04, 0.26, s * 0.14]);
    if (lvl >= 2) A(turret, G.box(0.38, 0.03, 0.06), iron, [-0.02, 0.06, s * 0.14]);
    // wheels
    if (branch !== 'b') {
      A(turret, G.cyl(0.11, 0.11, 0.04, 10), M.woodDark(), [0.08, 0.1, s * 0.19], [Math.PI / 2, 0, 0]);
      A(turret, G.cyl(0.035, 0.035, 0.05, 6), iron, [0.08, 0.1, s * 0.2], [Math.PI / 2, 0, 0]);
    }
  }
  // elevation pivot holds the recoiling barrel
  const pivot = k.group(turret, 0, 0.27, 0);
  pivot.rotation.z = 0.18;
  const barrel = k.group(pivot, 0, 0, 0);
  A(pivot, G.cyl(0.035, 0.035, 0.36, 6), ironD, [0, 0, 0], [Math.PI / 2, 0, 0]); // trunnion axle

  const flashMesh = k.mesh(pivot, G.ico(0.12, 0), M.glow('#ffcc66', 3), [0.6, 0, 0]);
  let fl = flasher(flashMesh, 1.4, 10);

  let drum = null;
  if (branch === 'a') {
    // three revolving barrels
    drum = k.group(barrel);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const y = Math.cos(a) * 0.075;
      const z = Math.sin(a) * 0.075;
      A(drum, G.tube(0.06, 0.07, 0.5, 8), iron, [0.16, y, z]);
      A(drum, G.tube(0.072, 0.072, 0.05, 8), M.brass(), [0.4, y, z]);
      A(drum, G.tube(0.04, 0.04, 0.02, 8), mat('#120d0a'), [0.42, y, z]);
    }
    A(drum, G.tube(0.12, 0.12, 0.06, 8), M.brass(), [0.0, 0, 0]);
    A(drum, G.tube(0.12, 0.12, 0.05, 8), M.brass(), [0.28, 0, 0]);
    A(barrel, G.sphere(0.13, 8, 6), ironD, [-0.12, 0, 0]);
    // bomblet rack on the side
    A(turret, G.box(0.22, 0.08, 0.1), M.woodDark(), [-0.18, 0.08, -0.25]);
    for (let i = 0; i < 4; i++) A(turret, G.sphere(0.035, 6, 4), M.emit('#ff9100', 0.5), [-0.26 + i * 0.055, 0.15, -0.25]);
  } else if (branch === 'b') {
    // long howitzer
    A(barrel, G.sphere(0.12, 8, 6), ironD, [-0.12, 0, 0]);
    A(barrel, G.tube(0.075, 0.1, 0.72, 10), mat('#3c4048', { metalness: 0.5, roughness: 0.45 }), [0.22, 0, 0]);
    for (const x of [0.0, 0.18]) A(barrel, G.tube(0.105, 0.105, 0.04, 10), M.steel(), [x, 0, 0]);
    A(barrel, G.box(0.12, 0.1, 0.2), M.steel(), [0.6, 0, 0]); // muzzle brake
    A(barrel, G.box(0.08, 0.04, 0.24), ironD, [0.6, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      A(barrel, G.cone(0.025, 0.08, 4), M.steel(), [0.08, Math.cos(a) * 0.12, Math.sin(a) * 0.12], [a, 0, 0]);
    }
    // armoured shield plate
    A(turret, G.box(0.05, 0.26, 0.42), mat('#4e535b', { metalness: 0.45, roughness: 0.5 }), [0.2, 0.2, 0], [0, 0, -0.18]);
    for (const z of [-0.15, 0, 0.15]) A(turret, G.oct(0.022), M.steel(), [0.23, 0.28, z]);
    fl = flasher(flashMesh, 1.8, 10);
    flashMesh.position.x = 0.75;
  } else {
    const L = 0.42 + lvl * 0.04;
    A(barrel, G.sphere(0.1 + lvl * 0.012, 8, 6), ironD, [-0.1, 0, 0]);
    A(barrel, G.tube(0.07 + lvl * 0.01, 0.09 + lvl * 0.012, L, 10), iron, [-0.08 + L / 2, 0, 0]);
    A(barrel, G.tube(0.09 + lvl * 0.012, 0.09 + lvl * 0.012, 0.05, 10), ironD, [-0.08 + L, 0, 0]);
    if (lvl >= 2) for (const x of [0.02, 0.18]) A(barrel, G.tube(0.1 + lvl * 0.012, 0.1 + lvl * 0.012, 0.03, 10), M.brass(), [x, 0, 0]);
    if (lvl >= 3) A(barrel, G.cone(0.15, 0.12, 10), iron, [-0.04 + L, 0, 0], [0, 0, -Math.PI / 2]); // flared bombard mouth
    A(barrel, G.tube(0.05, 0.05, 0.02, 8), mat('#120d0a'), [-0.06 + L + (lvl >= 3 ? 0.03 : 0), 0, 0]);
    flashMesh.position.x = L + 0.05;
  }
  // ammo: neat stack of cannonballs behind
  for (let i = 0; i < Math.min(3, lvl); i++) A(turret, G.sphere(0.045, 6, 4), ironD, [-0.24, 0.04 + (i === 2 ? 0.06 : 0), i === 2 ? 0 : (i - 0.5) * 0.09]);

  const root = k.finish();
  root.userData.muzzle = flashMesh;
  let spin = 0;
  root.userData.turret = turret;
  root.userData.barrel = barrel;
  root.userData.onFire = () => {
    fl.fire();
    if (drum) spin += (Math.PI * 2) / 3;
  };
  root.userData.update = (dt) => {
    fl.update(dt);
    if (drum && drum.rotation.x < spin) drum.rotation.x = Math.min(spin, drum.rotation.x + dt * 8);
  };
  return root;
}
