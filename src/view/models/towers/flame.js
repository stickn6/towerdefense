import { mat } from '../../materials.js';
import { G, Kit, M, lvlOf, pedestal, setInst } from './kit.js';

/**
 * Flame Brazier: a stone fire-bowl with flickering flames and a swivelling copper nozzle fed by fuel tanks.
 * L2 second tank + bigger bowl, L3 furnace chimney with glowing embers,
 * Inferno Core (a): caged molten core sphere with twin nozzles,
 * Dragon's Maw (b): a horned dragon head turret whose jaws breathe fire.
 * Flames flare while tower.state.flameTime is recent.
 */
export function flameModel(tier, branch) {
  const lvl = lvlOf(tier, branch);
  const k = new Kit(`flame|${tier}|${branch || ''}`);
  const A = k.add.bind(k);
  const inferno = branch === 'a';
  const dragon = branch === 'b';
  const top = pedestal(k, lvl, { style: dragon ? 'dark' : 'stone', accent: '#ff6d00' });
  const root = k.root;
  const coal = M.emit('#ff3d00', 0.9);
  const flames = []; // { parent, x, y, z, base, phase } -> one InstancedMesh per parent
  const flameMat = M.glow('#ffa726', 2.4);
  const addFlame = (parent, x, y, z, s) => {
    flames.push({ parent, x, y, z, base: s, phase: Math.random() * 10 });
  };

  // brazier bowl at the back of the platform
  const bowlR = 0.14 + lvl * 0.015;
  const bx = -0.16;
  if (!inferno) {
    A(root, G.cyl(bowlR, bowlR * 0.6, 0.1, 8), M.stoneDark(), [bx, top + 0.05, 0]);
    A(root, G.ring(bowlR, 0.02, 4, 10), M.iron(), [bx, top + 0.1, 0]);
    A(root, G.cyl(bowlR * 0.9, bowlR * 0.9, 0.02, 8), coal, [bx, top + 0.09, 0]);
    for (let i = 0; i < 2 + lvl; i++) {
      const a = (i / (2 + lvl)) * Math.PI * 2;
      addFlame(root, bx + Math.cos(a) * bowlR * 0.45, top + 0.17, Math.sin(a) * bowlR * 0.45, 0.8 + (i % 2) * 0.4);
    }
    addFlame(root, bx, top + 0.2, 0, 1.4);
  }
  if (lvl >= 3 && !inferno && !dragon) {
    // furnace chimney
    A(root, G.cyl(0.06, 0.07, 0.38, 6), M.stoneDark(), [-0.22, top + 0.19, -0.2]);
    A(root, G.cyl(0.075, 0.075, 0.04, 6), M.iron(), [-0.22, top + 0.38, -0.2]);
    k.mesh(root, G.cyl(0.045, 0.045, 0.01, 6), M.glow('#ff6d00', 2), [-0.22, top + 0.405, -0.2]);
  }

  const turret = k.group(root, 0.04, top, 0);
  turret.scale.setScalar(1.15 + (lvl - 1) * 0.05);
  const barrel = k.group(turret, 0, 0, 0);
  let core = null;
  let jaw = null;
  if (inferno) {
    A(turret, G.cyl(0.2, 0.22, 0.06, 8), M.ironDark(), [-0.04, 0.03, 0]);
    // caged molten core
    core = k.mesh(turret, G.ico(0.13, 1), M.glow('#ff3d00', 2.6), [-0.08, 0.28, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      A(turret, G.box(0.02, 0.34, 0.02), M.ironDark(), [-0.08 + Math.cos(a) * 0.17, 0.24, Math.sin(a) * 0.17]);
    }
    A(turret, G.ring(0.18, 0.02, 4, 12), M.iron(), [-0.08, 0.42, 0]);
    A(turret, G.ring(0.18, 0.02, 4, 12), M.iron(), [-0.08, 0.08, 0]);
    // twin nozzles
    for (const z of [-0.06, 0.06]) {
      A(barrel, G.tube(0.03, 0.035, 0.32, 8), M.copper(), [0.16, 0.3, z]);
      A(barrel, G.tube(0.045, 0.035, 0.05, 8), M.ironDark(), [0.32, 0.3, z]);
    }
    for (let i = 0; i < 3; i++) addFlame(turret, -0.08 + (i - 1) * 0.06, 0.48, (i % 2) * 0.04, 0.9);
  } else if (dragon) {
    A(turret, G.cyl(0.2, 0.22, 0.06, 8), M.ironDark(), [-0.04, 0.03, 0]);
    const scale = mat('#7f1d1d');
    const scaleD = mat('#4a1010');
    const horn = mat('#efe3c8');
    // neck
    A(turret, G.cyl(0.09, 0.12, 0.28, 6), scale, [-0.06, 0.18, 0], [0, 0, -0.35]);
    // head
    A(barrel, G.box(0.26, 0.14, 0.2), scale, [0.08, 0.38, 0]);
    A(barrel, G.box(0.16, 0.06, 0.16), scaleD, [0.24, 0.4, 0]); // upper snout
    jaw = k.group(barrel, 0.06, 0.32, 0);
    A(jaw, G.box(0.24, 0.04, 0.15), scaleD, [0.12, -0.01, 0]);
    for (const s of [1, -1]) {
      A(jaw, G.cone(0.012, 0.05, 3), horn, [0.2, 0.03, s * 0.05]);
      A(barrel, G.cone(0.012, 0.05, 3), horn, [0.28, 0.35, s * 0.05], [Math.PI, 0, 0]);
      A(barrel, G.cone(0.03, 0.2, 5), horn, [-0.04, 0.5, s * 0.08], [s * 0.4, 0, 0.9]);
      A(barrel, G.box(0.03, 0.03, 0.03), M.glow('#ffea00', 2.6), [0.15, 0.43, s * 0.1]);
    }
    // spines
    for (let i = 0; i < 3; i++) A(turret, G.cone(0.025, 0.09, 4), scaleD, [-0.12 + i * 0.07, 0.36 - i * 0.03, 0], [0, 0, 0.5]);
    k.mesh(barrel, G.ico(0.04, 0), M.glow('#ff9100', 2.5), [0.3, 0.36, 0]);
  } else {
    // swivel + nozzle
    A(turret, G.cyl(0.12, 0.14, 0.06, 8), M.ironDark(), [0, 0.03, 0]);
    A(turret, G.box(0.08, 0.16, 0.08), M.iron(), [0, 0.13, 0]);
    A(barrel, G.tube(0.035, 0.04, 0.3, 8), M.copper(), [0.13, 0.22, 0]);
    A(barrel, G.tube(0.06, 0.04, 0.07, 8), M.ironDark(), [0.3, 0.22, 0]);
    k.mesh(barrel, G.oct(0.025), M.glow('#ff9100', 2.5), [0.34, 0.22, 0]);
    // fuel tank(s)
    const tanks = lvl >= 2 ? [-0.07, 0.07] : [0];
    for (const z of tanks) {
      A(turret, G.tube(0.055, 0.055, 0.2, 8), mat('#b71c1c', { metalness: 0.3, roughness: 0.5 }), [-0.08, 0.2, z]);
      A(turret, G.sphere(0.055, 8, 4), mat('#b71c1c'), [-0.18, 0.2, z]);
      A(turret, G.tube(0.058, 0.058, 0.02, 8), M.brass(), [-0.04, 0.2, z]);
    }
  }
  const muzzle = inferno ? k.marker(barrel, 0.36, 0.3, 0) : dragon ? k.marker(barrel, 0.33, 0.36, 0) : k.marker(barrel, 0.35, 0.22, 0);
  const flameSets = [];
  for (const f of flames) {
    let set = flameSets.find((x) => x.parent === f.parent);
    if (!set) flameSets.push((set = { parent: f.parent, list: [] }));
    set.list.push(f);
  }
  for (const set of flameSets) set.mesh = k.instanced(set.parent, G.cone(0.05, 0.16, 5), flameMat, set.list.length);
  const out = k.finish();
  out.userData.muzzle = muzzle;
  out.userData.turret = turret;
  out.userData.barrel = barrel;
  out.userData.update = (dt, tower, t) => {
    const firing = tower.state?.flameTime != null && tower.game && tower.game.time - tower.state.flameTime < 0.2;
    const boost = firing ? 1.45 : 1;
    for (const set of flameSets) {
      for (let i = 0; i < set.list.length; i++) {
        const f = set.list[i];
        const p = f.phase;
        const s = f.base * boost;
        const sy = s * (0.8 + Math.sin(t * 11 + p * 2) * 0.3);
        setInst(set.mesh, i, f.x, f.y + (sy - f.base) * 0.08, f.z, s * (0.85 + Math.sin(t * 17 + p) * 0.15), sy, s * (0.85 + Math.cos(t * 15 + p) * 0.15), t * 3 + p);
      }
      set.mesh.instanceMatrix.needsUpdate = true;
    }
    if (core) core.scale.setScalar((firing ? 1.15 : 1) + Math.sin(t * 6) * 0.06);
    if (jaw) jaw.rotation.z = firing ? -0.35 : -0.08 + Math.sin(t * 2) * 0.04;
  };
  return out;
}
