import { mat } from '../../materials.js';
import { G, Kit, M, flasher, lvlOf, pedestal } from './kit.js';

/**
 * Railgun: sleek twin-rail accelerator with induction coils that glow while charging.
 * Annihilator (a): massive red-hot rails with armour plating, Gauss Array (b): rotating triple barrel.
 * Reads tower.state.charge (0..1) for the charge glow.
 */
export function railgunModel(tier, branch) {
  const lvl = lvlOf(tier, branch);
  const k = new Kit(`railgun|${tier}|${branch || ''}`);
  const A = k.add.bind(k);
  const red = branch === 'a';
  const gauss = branch === 'b';
  const glowC = red ? '#ff5252' : gauss ? '#64ffda' : '#4dd0e1';
  const top = pedestal(k, lvl, { style: 'metal', accent: glowC });
  const turret = k.group(k.root, 0, top, 0);
  turret.scale.setScalar(1 + (lvl - 1) * 0.06);
  const hull = red ? mat('#3a3d44', { metalness: 0.55, roughness: 0.4 }) : mat('#d7dde3', { metalness: 0.4, roughness: 0.45 });
  const hullD = red ? mat('#24262b', { metalness: 0.5, roughness: 0.45 }) : mat('#5d6874', { metalness: 0.5, roughness: 0.45 });

  // swivel + housing
  A(turret, G.cyl(0.22, 0.25, 0.08, 8), hullD, [0, 0.04, 0]);
  A(turret, G.box(0.34, 0.16, 0.26), hull, [-0.06, 0.17, 0]);
  A(turret, G.box(0.2, 0.06, 0.28), hullD, [-0.1, 0.27, 0]);
  // capacitor pack at the back
  const capN = 1 + Math.min(lvl, 3);
  for (let i = 0; i < capN; i++) A(turret, G.cyl(0.035, 0.035, 0.14, 6), hullD, [-0.24, 0.18, (i - (capN - 1) / 2) * 0.075]);
  const charge = [];
  for (let i = 0; i < capN; i++) charge.push(k.mesh(turret, G.cyl(0.02, 0.02, 0.02, 6), M.glow(glowC, 2.5), [-0.24, 0.26, (i - (capN - 1) / 2) * 0.075]));

  const barrel = k.group(turret, 0.02, 0.2, 0);
  let spinner = null;
  const coils = [];
  const len = gauss ? 0.62 : 0.46 + lvl * 0.07 + (red ? 0.06 : 0);
  if (gauss) {
    spinner = k.group(barrel);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const y = Math.cos(a) * 0.07;
      const z = Math.sin(a) * 0.07;
      A(spinner, G.tube(0.035, 0.035, len, 6), hull, [len / 2, y, z]);
      A(spinner, G.tube(0.042, 0.042, 0.04, 6), hullD, [len - 0.02, y, z]);
    }
    for (const x of [0.12, 0.3, 0.48]) {
      A(spinner, G.tube(0.12, 0.12, 0.03, 8), hullD, [x, 0, 0]);
      coils.push(k.mesh(spinner, G.torus(0.11, 0.012, 4, 14), M.glow(glowC, 2), [x + 0.025, 0, 0], [0, Math.PI / 2, 0]));
    }
  } else {
    const gap = red ? 0.075 : 0.06;
    const th = red ? 0.045 : 0.035;
    for (const s of [1, -1]) {
      A(barrel, G.box(len, th, th * 1.1), hull, [len / 2, 0, s * gap]);
      A(barrel, G.box(len * 0.85, th * 0.4, th * 0.5), M.copper(), [len / 2 + 0.02, 0, s * (gap - th * 0.6)]);
      if (red) A(barrel, G.box(len * 0.7, 0.03, 0.02), hullD, [len * 0.4, 0.04, s * (gap + 0.04)]);
    }
    A(barrel, G.box(0.08, 0.06, gap * 2 + th * 2), hullD, [0.02, 0, 0]);
    const nc = 2 + Math.min(lvl, 3);
    for (let i = 0; i < nc; i++) {
      const x = 0.08 + (i / nc) * (len - 0.1);
      A(barrel, G.box(0.03, 0.12, gap * 2 + th * 2 + 0.03), hullD, [x, 0, 0]);
      coils.push(k.mesh(barrel, G.box(0.034, 0.06, gap * 2 + th * 2 + 0.035), M.glow(glowC, 1.8), [x, 0.03, 0]));
    }
    // muzzle cap
    A(barrel, G.box(0.04, 0.09, gap * 2 + th * 2 + 0.02), hullD, [len, 0, 0]);
    if (red) {
      for (const s of [1, -1]) A(barrel, G.box(len * 0.5, 0.1, 0.03), hullD, [len * 0.3, 0, s * (gap + 0.07)]);
    }
  }
  // targeting sensor
  A(turret, G.box(0.08, 0.05, 0.05), hullD, [0.0, 0.33, -0.1]);
  k.mesh(turret, G.box(0.01, 0.025, 0.025), M.glow(red ? '#ff1744' : '#00e5ff', 2.4), [0.045, 0.33, -0.1]);
  // charge glow orb in front of the rails
  const orb = k.mesh(barrel, G.ico(0.06, 0), M.glow(glowC, 3.5), [len + 0.02, 0, 0]);
  orb.visible = false;
  const flashMesh = k.mesh(barrel, G.ico(0.09, 0), M.glow('#ffffff', 3.5), [len + 0.06, 0, 0]);
  const fl = flasher(flashMesh, 2.2, 10);

  const root = k.finish();
  root.userData.muzzle = orb;
  let spin = 0;
  root.userData.turret = turret;
  root.userData.barrel = barrel;
  root.userData.onFire = () => {
    fl.fire();
    if (spinner) spin += (Math.PI * 2) / 3;
  };
  root.userData.update = (dt, tower, t) => {
    fl.update(dt);
    const c = tower.state?.charging ? tower.state.charge || 0 : 0;
    orb.visible = c > 0.02 && !tower.disabled;
    if (orb.visible) orb.scale.setScalar(0.3 + c * 1.4 + Math.sin(t * 40) * 0.08 * c);
    const idle = 0.55 + Math.sin(t * 2.5) * 0.15;
    for (let i = 0; i < coils.length; i++) {
      const lit = c > 0 ? Math.min(1, c * coils.length - i + 0.5) : idle;
      coils[i].scale.setScalar(0.6 + Math.max(0.15, lit) * 0.5);
    }
    for (let i = 0; i < charge.length; i++) charge[i].scale.y = 1 + (c > 0 ? c * 4 : Math.sin(t * 3 + i) * 0.5 + 0.6);
    if (spinner && spinner.rotation.x < spin) spinner.rotation.x = Math.min(spin, spinner.rotation.x + dt * 10);
  };
  return root;
}
