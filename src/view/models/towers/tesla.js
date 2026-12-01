import { mat } from '../../materials.js';
import { G, Kit, M, lvlOf, pedestal, setInst } from './kit.js';

/**
 * Tesla Coil: copper coil stack on an insulated column with a crackling top sphere.
 * L2 taller with insulators, L3 three side prongs, Storm Conductor (a): three linked mini coils
 * around a crowned main coil (blue arcs), Overcharger (b): massive coil with capacitor bank and huge sphere.
 * Idle: spinning toroid rings and flickering spark points; the sphere flares on fire.
 */
export function teslaModel(tier, branch) {
  const lvl = lvlOf(tier, branch);
  const k = new Kit(`tesla|${tier}|${branch || ''}`);
  const A = k.add.bind(k);
  const cond = branch === 'a';
  const over = branch === 'b';
  const sparkC = cond ? '#9fe8ff' : '#fff59d';
  const top = pedestal(k, lvl, { style: 'metal', accent: sparkC });
  const root = k.root;
  const copper = M.copper();
  const insul = mat('#f3eadb', { roughness: 0.3 });
  const dark = M.ironDark();

  const coil = (x, z, h, r, rings, parent = root, y0 = top) => {
    A(parent, G.cyl(r * 0.45, r * 0.55, h, 8), dark, [x, y0 + h / 2, z]);
    for (let i = 0; i < rings; i++) {
      const y = y0 + 0.06 + (i / Math.max(1, rings - 1)) * (h - 0.12);
      A(parent, G.ring(r * (1 - (i / rings) * 0.25), 0.022, 5, 14), copper, [x, y, z]);
    }
    return y0 + h;
  };

  let H;
  if (cond) {
    H = coil(0, 0, 0.62, 0.16, 6);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
      const x = Math.cos(a) * 0.28;
      const z = Math.sin(a) * 0.28;
      const hh = coil(x, z, 0.34, 0.08, 4);
      A(root, G.sphere(0.045, 8, 6), M.glow('#b3ecff', 1.6), [x, hh + 0.04, z]);
      A(root, G.cyl(0.008, 0.008, 0.3, 4), M.steel(), [x * 0.5, hh + 0.1, z * 0.5], [Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2]);
    }
    // crown
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      A(root, G.cone(0.02, 0.1, 4), M.gold(), [Math.cos(a) * 0.1, H + 0.04, Math.sin(a) * 0.1]);
    }
  } else if (over) {
    H = coil(0, 0, 0.7, 0.2, 7);
    // capacitor bank
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const x = Math.cos(a) * 0.3;
      const z = Math.sin(a) * 0.3;
      A(root, G.cyl(0.05, 0.05, 0.22, 8), mat('#37474f', { metalness: 0.4 }), [x, top + 0.11, z]);
      A(root, G.cyl(0.052, 0.052, 0.03, 8), M.glow('#fff176', 1.4), [x, top + 0.2, z]);
    }
    A(root, G.ring(0.27, 0.02, 4, 18), M.gold(), [0, top + H - 0.04, 0]);
  } else {
    H = coil(0, 0, 0.4 + lvl * 0.1, 0.13 + lvl * 0.015, 2 + lvl);
    if (lvl >= 2) {
      // insulator discs
      for (let i = 0; i < 3; i++) A(root, G.cyl(0.07, 0.07, 0.02, 8), insul, [0, top + 0.05 + i * 0.03, 0]);
    }
    if (lvl >= 3) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const x = Math.cos(a) * 0.26;
        const z = Math.sin(a) * 0.26;
        A(root, G.cyl(0.02, 0.025, 0.32, 5), copper, [x, top + 0.16, z]);
        A(root, G.sphere(0.035, 6, 4), M.glow('#fff59d', 1.3), [x, top + 0.34, z]);
      }
    }
  }
  // turret = top sphere assembly (no visible rotation, but keeps aim for completeness)
  const turret = k.group(root, 0, H + 0.08, 0);
  const R = over ? 0.15 : cond ? 0.11 : 0.08 + lvl * 0.012;
  A(turret, G.ring(R * 1.25, R * 0.28, 6, 16), mat('#cfd8dc', { metalness: 0.6, roughness: 0.3 }), [0, -R * 0.4, 0]);
  const sphere = k.mesh(turret, G.ico(R, 1), M.glow(sparkC, 1.7));
  const halo = k.mesh(turret, G.ico(R * 1.5, 1), M.glass(sparkC, 0.1));
  // spinning rings
  const spin = k.group(turret);
  A(spin, G.torus(R * 1.7, 0.01, 3, 20), M.glow(sparkC, 1.6), [0, 0, 0], [Math.PI / 2 + 0.3, 0, 0]);
  if (lvl >= 3) A(spin, G.torus(R * 1.9, 0.008, 3, 20), M.glow(sparkC, 1.6), [0, 0, 0], [Math.PI / 2 - 0.5, 0.6, 0]);
  // flickering spark points
  const ns = 3 + lvl;
  const sparks = k.instanced(turret, G.oct(0.022), M.glow('#ffffff', 3), ns);

  const out = k.finish();
  out.userData.muzzle = sphere;
  let flare = 0;
  out.userData.turret = turret;
  out.userData.onFire = () => {
    flare = 1;
  };
  out.userData.update = (dt, tower, t) => {
    flare = Math.max(0, flare - dt * 4);
    spin.rotation.y += dt * (2 + flare * 10);
    sphere.scale.setScalar(1 + flare * 0.45 + Math.sin(t * 13) * 0.04);
    halo.scale.setScalar(1 + flare * 0.8 + Math.sin(t * 7) * 0.06);
    const on = !tower.disabled;
    let dirty = false;
    for (let i = 0; i < ns; i++) {
      if (!on || Math.random() < 0.25) {
        dirty = true;
        const show = on && Math.random() < 0.6 + flare;
        const a = Math.random() * Math.PI * 2;
        const b = (Math.random() - 0.3) * 1.6;
        const r = R * (1.3 + Math.random() * 0.9 + flare);
        const sc = show ? 0.6 + Math.random() * 0.8 : 0;
        setInst(sparks, i, Math.cos(a) * Math.cos(b) * r, Math.sin(b) * r, Math.sin(a) * Math.cos(b) * r, sc, sc, sc, a);
      }
    }
    if (dirty) sparks.instanceMatrix.needsUpdate = true;
  };
  return out;
}
