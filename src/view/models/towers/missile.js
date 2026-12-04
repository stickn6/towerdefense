import { mat } from '../../materials.js';
import { G, Kit, M, geo, lvlOf, pedestal, setInst } from './kit.js';

/**
 * Skyhammer Battery: tilted launcher pod with loaded rockets that disappear when fired and reload.
 * L2 radar, L3 six-pack pod, Swarm Pod (a): honeycomb of eight mini tubes + spinning radar,
 * Doomsday Silo (b): one huge warhead on an erector rail with hazard stripes.
 */
export function missileModel(tier, branch) {
  const lvl = lvlOf(tier, branch);
  const k = new Kit(`missile|${tier}|${branch || ''}`);
  const A = k.add.bind(k);
  const top = pedestal(k, lvl, { style: 'metal', accent: branch === 'b' ? '#ff3d00' : '#ff8a65' });
  const turret = k.group(k.root, 0, top, 0);
  turret.scale.setScalar(1 + (lvl - 1) * 0.05);
  const olive = mat('#6b7a52');
  const oliveD = mat('#4a5638');
  const body = branch === 'b' ? mat('#e8e2d0') : olive;
  A(turret, G.cyl(0.22, 0.25, 0.07, 8), M.ironDark(), [0, 0.035, 0]);
  A(turret, G.box(0.22, 0.12, 0.2), oliveD, [-0.02, 0.12, 0]);
  const tilt = k.group(turret, 0, 0.2, 0);
  tilt.rotation.z = branch === 'b' ? 0.55 : 0.32;
  const barrel = k.group(tilt);
  // Loaded rockets. The small rockets of a pod are identical, so they are drawn instanced (one draw for the
  // tubes, one for the noses: the Swarm Pod used to be 16 meshes); a fired rocket is hidden by scaling its
  // instances to 0. The Doomsday warhead is a single merged group, hidden via `visible`.
  const rockets = []; // { x, y, z } slots of the instanced rockets, or { group } for the warhead
  let rocketSpec = null; // { len, r, nose } shared by every instanced rocket of this model
  const addRocket = (x, y, z, len, r, nose) => {
    rocketSpec = { len, r, nose };
    rockets.push({ x, y, z });
  };

  if (branch === 'b') {
    // erector rail + giant warhead
    A(tilt, G.box(0.7, 0.04, 0.16), M.steel(), [0.05, -0.08, 0]);
    for (const s of [1, -1]) A(tilt, G.box(0.66, 0.05, 0.03), oliveD, [0.05, -0.05, s * 0.09]);
    const w = k.group(barrel, 0.05, 0.05, 0);
    A(w, G.tube(0.085, 0.085, 0.5, 8), body);
    A(w, G.cone(0.085, 0.22, 8), mat('#d32f2f'), [0.36, 0, 0], [0, 0, -Math.PI / 2]);
    for (const x of [-0.05, 0.1]) A(w, G.tube(0.088, 0.088, 0.035, 8), mat('#212121'), [x, 0, 0]);
    A(w, G.tube(0.088, 0.088, 0.035, 8), mat('#fdd835'), [0.025, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      A(w, G.box(0.1, 0.005, 0.08), mat('#b71c1c'), [-0.2, Math.cos(a) * 0.1, Math.sin(a) * 0.1], [a, 0, 0]);
    }
    A(w, G.tube(0.06, 0.07, 0.04, 8), M.ironDark(), [-0.27, 0, 0]);
    rockets.push({ group: w });
    // silo hatch doors
    for (const s of [1, -1]) A(k.root, G.box(0.3, 0.03, 0.14), mat('#fdd835'), [0, top + 0.01, s * 0.27]);
    for (const s of [1, -1]) A(k.root, G.box(0.3, 0.032, 0.03), mat('#212121'), [0, top + 0.012, s * 0.27]);
  } else if (branch === 'a') {
    // honeycomb pod 2 x 4 mini tubes
    A(tilt, G.box(0.34, 0.24, 0.42), olive, [0.04, 0.02, 0]);
    A(tilt, G.box(0.36, 0.04, 0.44), oliveD, [0.04, 0.15, 0]);
    for (const s of [1, -1]) A(tilt, G.box(0.3, 0.03, 0.03), mat('#fdd835'), [0.04, 0.06, s * 0.215]);
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 4; c++) {
        const y = -0.04 + r * 0.11;
        const z = -0.15 + c * 0.1;
        A(tilt, G.tube(0.04, 0.04, 0.03, 6), mat('#151515'), [0.215, y, z]);
        addRocket(0.15, y, z, 0.12, 0.022, M.emit('#ff5722', 0.4));
      }
  } else {
    // individual launch tubes on a cradle: 2 (L1), 2 big (L2), 2x3 pack (L3)
    const rows = lvl >= 3 ? 2 : 1;
    const cols = lvl >= 3 ? 3 : 2;
    const r = lvl >= 3 ? 0.05 : 0.055 + lvl * 0.008;
    const gap = r * 2 + 0.025;
    const tubeL = 0.34 + lvl * 0.03;
    A(tilt, G.box(0.08, rows * gap + 0.02, cols * gap + 0.02), oliveD, [-0.12, (rows - 1) * gap * 0.5, 0]);
    for (let rr = 0; rr < rows; rr++)
      for (let c = 0; c < cols; c++) {
        const y = rr * gap;
        const z = (c - (cols - 1) / 2) * gap;
        A(tilt, G.tube(r, r, tubeL, 8), olive, [tubeL / 2 - 0.1, y, z]);
        A(tilt, G.tube(r + 0.008, r + 0.008, 0.035, 8), lvl >= 2 ? mat('#fdd835') : oliveD, [tubeL - 0.12, y, z]);
        A(tilt, G.tube(r * 0.75, r * 0.75, 0.01, 8), mat('#151515'), [tubeL - 0.1, y, z]);
        addRocket(tubeL - 0.2, y, z, 0.14, r * 0.72, mat('#e53935'));
      }
  }
  // radar dish (L2+, spins)
  let radar = null;
  if (lvl >= 2 && branch !== 'b') {
    A(turret, G.cyl(0.015, 0.015, 0.25, 4), M.steel(), [-0.14, 0.3, 0.12]);
    radar = k.group(turret, -0.14, 0.43, 0.12);
    A(radar, G.hemi(0.08, 8, 3), M.steel(), [0, 0, 0], [0, 0, Math.PI / 2]);
    A(radar, G.cyl(0.008, 0.008, 0.08, 4), M.ironDark(), [0.04, 0, 0], [0, 0, Math.PI / 2]);
    k.mesh(radar, G.oct(0.018), M.glow('#ff1744', 2.5), [0.08, 0, 0]);
  }
  let tubes = null;
  let noses = null;
  if (rocketSpec) {
    const { len, r, nose } = rocketSpec;
    const f = (v) => Math.round(v * 1000);
    const noseGeo = geo(`rocketNose${f(len)},${f(r)}`, () =>
      G.cone(r, r * 2.6, 6)
        .clone()
        .rotateZ(-Math.PI / 2)
        .translate(len / 2 + r * 1.3, 0, 0),
    );
    tubes = k.instanced(barrel, G.tube(r, r, len, 6), mat('#eceff1'), rockets.length);
    noses = k.instanced(barrel, noseGeo, nose, rockets.length);
  }
  const showRocket = (i, on) => {
    const rk = rockets[i];
    if (rk.group) {
      rk.group.visible = on;
      return;
    }
    const s = on ? 1 : 0;
    setInst(tubes, i, rk.x, rk.y, rk.z, s, s, s);
    setInst(noses, i, rk.x, rk.y, rk.z, s, s, s);
    tubes.instanceMatrix.needsUpdate = true;
    noses.instanceMatrix.needsUpdate = true;
  };
  for (let i = 0; i < rockets.length; i++) showRocket(i, true);
  const muzzle = k.marker(tilt, branch === 'b' ? 0.45 : branch === 'a' ? 0.23 : 0.24 + lvl * 0.03, branch === 'b' ? 0.05 : lvl >= 3 ? 0.06 : 0.0, 0);
  const root = k.finish();
  root.userData.muzzle = muzzle;
  const reload = new Float32Array(rockets.length);
  let next = 0;
  root.userData.turret = turret;
  root.userData.barrel = barrel;
  root.userData.onFire = () => {
    if (!rockets.length) return;
    const idx = next;
    showRocket(idx, false);
    reload[idx] = branch === 'b' ? 2.2 : 0.9;
    next = (next + 1) % rockets.length;
  };
  root.userData.update = (dt) => {
    for (let i = 0; i < rockets.length; i++) {
      if (reload[i] > 0) {
        reload[i] -= dt;
        if (reload[i] <= 0) showRocket(i, true);
      }
    }
    if (radar) radar.rotation.y += dt * 2.5;
  };
  return root;
}
