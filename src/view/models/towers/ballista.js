import { mat } from '../../materials.js';
import { G, Kit, M, lvlOf, pedestal } from './kit.js';

/**
 * Ballista: wooden siege crossbow. L2 steel fittings + winch, L3 double limbs + shields,
 * Repeater (a): rotating drum magazine and triple bolts, Marksman (b): long recurve rifle-bow with a glowing scope.
 */
export function ballistaModel(tier, branch) {
  const lvl = lvlOf(tier, branch);
  const k = new Kit(`ballista|${tier}|${branch || ''}`);
  const A = k.add.bind(k);
  const marks = branch === 'b';
  const rep = branch === 'a';
  const top = pedestal(k, lvl, { style: 'wood', accent: marks ? '#80deea' : '#ffca28' });
  const wood = marks ? mat('#4a3426') : M.wood();
  const woodD = marks ? mat('#2e2019') : M.woodDark();
  const fit = lvl >= 2 ? (marks ? M.steel() : M.iron()) : woodD;
  const sc = 1.12 + (lvl - 1) * 0.06;

  const turret = k.group(k.root, 0, top, 0);
  turret.scale.setScalar(sc);
  // swivel + post
  A(turret, G.cyl(0.2, 0.23, 0.07, 8), woodD, [0, 0.035, 0]);
  A(turret, G.box(0.12, 0.2, 0.14), wood, [0, 0.17, 0]);
  if (lvl >= 2) A(turret, G.box(0.14, 0.04, 0.16), fit, [0, 0.21, 0]);
  // stock
  const len = marks ? 0.78 : 0.5 + lvl * 0.03;
  const sy = 0.28;
  A(turret, G.box(len, 0.07, 0.1), wood, [marks ? 0.06 : 0.02, sy, 0]);
  A(turret, G.box(len * 0.9, 0.02, 0.04), woodD, [marks ? 0.06 : 0.02, sy + 0.04, 0]);
  if (lvl >= 2) {
    for (const x of [-0.12, 0.1]) A(turret, G.box(0.04, 0.09, 0.12), fit, [x, sy, 0]);
    // winch wheels at the back
    for (const z of [-0.08, 0.08]) A(turret, G.cyl(0.07, 0.07, 0.03, 8), woodD, [-0.2, sy - 0.02, z], [Math.PI / 2, 0, 0]);
    A(turret, G.cyl(0.015, 0.015, 0.2, 4), M.steel(), [-0.2, sy - 0.02, 0], [Math.PI / 2, 0, 0]);
  }

  // limbs (bow arms) — straight for tiers, recurve for marksman
  const limb = (y, span, back, thick, m) => {
    const L = span;
    for (const s of [1, -1]) {
      const tipX = 0.2 - L * Math.sin(back);
      const tipZ = s * (0.05 + L * Math.cos(back));
      A(turret, G.box(thick, thick * 1.2, L), m, [(0.2 + tipX) / 2, y, (s * 0.05 + tipZ) / 2], [0, -s * back, 0]);
      if (lvl >= 2) A(turret, G.box(0.05, 0.05, 0.05), lvl >= 3 ? M.gold() : M.steel(), [tipX, y, tipZ]);
      // string to the nock
      const nx = -0.1;
      const dx = tipX - nx;
      const dz = tipZ;
      const sl = Math.hypot(dx, dz);
      A(turret, G.box(0.012, 0.012, sl), mat('#efe6d2'), [(tipX + nx) / 2, y, tipZ / 2], [0, Math.atan2(dx, dz), 0]);
    }
  };
  if (marks) {
    for (const s of [1, -1]) {
      // inner limb sweeping out, outer tip curling forward
      A(turret, G.box(0.045, 0.055, 0.22), wood, [0.28, sy + 0.02, s * 0.135], [0, s * 0.188, 0]);
      A(turret, G.box(0.04, 0.045, 0.15), wood, [0.33, sy + 0.02, s * 0.3], [0, s * 0.464, 0]);
      A(turret, G.box(0.045, 0.045, 0.045), M.steel(), [0.36, sy + 0.02, s * 0.36]);
      const tipX = 0.36;
      const tipZ = s * 0.36;
      const nx = -0.06;
      A(turret, G.box(0.01, 0.01, Math.hypot(tipX - nx, tipZ)), mat('#d0f4ff'), [(tipX + nx) / 2, sy + 0.02, tipZ / 2], [0, Math.atan2(tipX - nx, tipZ), 0]);
    }
    // scope with glowing lens
    A(turret, G.box(0.03, 0.06, 0.03), M.steel(), [0.0, sy + 0.08, 0]);
    A(turret, G.tube(0.035, 0.03, 0.26, 8), M.ironDark(), [0.02, sy + 0.13, 0]);
    A(turret, G.cyl(0.03, 0.03, 0.01, 8), M.glow('#80deea', 2.4), [0.155, sy + 0.13, 0], [0, 0, Math.PI / 2]);
    A(turret, G.box(0.1, 0.04, 0.06), M.steel(), [-0.3, sy - 0.03, 0]);
  } else {
    limb(sy + 0.02, 0.28 + lvl * 0.02, 0.38, lvl >= 2 ? 0.05 : 0.04, wood);
    if (lvl >= 3) limb(sy + 0.09, 0.24 + lvl * 0.01, 0.3, 0.045, woodD);
  }
  // front shields (L3+)
  if (lvl >= 3 && !marks) {
    for (const s of [1, -1]) {
      A(turret, G.box(0.04, 0.16, 0.16), fit, [0.18, 0.12, s * 0.12], [0, s * 0.5, 0]);
      A(turret, G.oct(0.025), M.gold(), [0.2, 0.17, s * 0.12]);
    }
  }

  // loaded bolt(s): recoiling barrel group
  const barrel = k.group(turret, 0, sy + 0.06, 0);
  const bolts = k.group(barrel);
  const boltRow = rep ? [-0.07, 0, 0.07] : [0];
  const bl = marks ? 0.62 : 0.46;
  for (const z of boltRow) {
    A(bolts, G.tube(0.016, 0.016, bl, 5), marks ? M.steel() : mat('#d9c39a'), [0.05, 0, z]);
    A(bolts, G.cone(0.035, 0.1, 4), marks ? M.glow('#b3f0ff', 1.8) : M.steel(), [0.05 + bl / 2 + 0.04, 0, z], [0, 0, -Math.PI / 2]);
    A(bolts, G.box(0.08, 0.04, 0.005), marks ? mat('#26c6da') : mat('#c62828'), [0.05 - bl / 2 + 0.05, 0.02, z]);
  }
  // repeater drum magazine
  let drum = null;
  if (rep) {
    drum = k.group(turret, -0.08, sy + 0.17, 0);
    A(drum, G.tube(0.1, 0.1, 0.26, 8), M.woodDark(), [0, 0, 0]);
    for (const x of [-0.1, 0.1]) A(drum, G.tube(0.106, 0.106, 0.03, 8), M.gold(), [x, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      A(drum, G.cone(0.025, 0.07, 4), M.steel(), [0.16, Math.cos(a) * 0.065, Math.sin(a) * 0.065], [0, 0, -Math.PI / 2]);
    }
    // banner pole + pennant
    A(turret, G.cyl(0.012, 0.012, 0.42, 4), M.gold(), [-0.3, sy + 0.12, -0.1]);
    A(turret, G.box(0.16, 0.1, 0.008), M.cloth('#c62828'), [-0.37, sy + 0.27, -0.1]);
  }
  const muzzle = k.marker(barrel, 0.05 + bl / 2 + 0.08, 0, 0);
  const root = k.finish();
  root.userData.muzzle = muzzle;
  let reload = 0;
  let drumSpin = 0;
  root.userData.turret = turret;
  root.userData.barrel = barrel;
  root.userData.onFire = () => {
    bolts.visible = false;
    reload = rep ? 0.18 : 0.3;
    if (drum) drumSpin += Math.PI / 3;
  };
  root.userData.update = (dt) => {
    if (reload > 0) {
      reload -= dt;
      if (reload <= 0) bolts.visible = true;
    }
    if (drum && drum.rotation.x < drumSpin) drum.rotation.x = Math.min(drumSpin, drum.rotation.x + dt * 9);
  };
  return root;
}
