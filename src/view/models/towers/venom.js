import { mat } from '../../materials.js';
import { G, Kit, M, lvlOf, pedestal, setInst } from './kit.js';

/**
 * Venom Hive: lumpy organic hive with a spitting spout and bubbling vats of toxin.
 * L2 glass vat, L3 extra tubes and more lumps,
 * Plague Pit (a): black cauldron of glowing plague with a skull and bubbling surface,
 * Acid Sprayer (b): yellow pressurised tanks with hazard bands and a sprayer nozzle.
 */
export function venomModel(tier, branch) {
  const lvl = lvlOf(tier, branch);
  const k = new Kit(`venom|${tier}|${branch || ''}`);
  const A = k.add.bind(k);
  const plague = branch === 'a';
  const acid = branch === 'b';
  const liquid = acid ? '#e6ff3d' : plague ? '#b2ff59' : '#8cff5a';
  const top = pedestal(k, lvl, { style: plague ? 'dark' : 'stone', accent: liquid });
  const root = k.root;
  const hive = mat('#7b6a3a');
  const hiveD = mat('#5a4b28');
  const bubbles = []; // all bubbles live on the root -> one InstancedMesh
  const addBubble = (parent, x, y, z, r, range) => {
    bubbles.push({ x, y0: y, z, r: r / 0.03, range, phase: Math.random(), speed: 0.6 + Math.random() * 0.6 });
  };

  if (plague) {
    // cauldron
    A(root, G.cyl(0.3, 0.22, 0.26, 10), mat('#26262b', { metalness: 0.4, roughness: 0.6 }), [-0.04, top + 0.13, 0]);
    A(root, G.ring(0.3, 0.03, 4, 14), mat('#3a3a42', { metalness: 0.4 }), [-0.04, top + 0.26, 0]);
    k.mesh(root, G.cyl(0.27, 0.27, 0.02, 10), M.glow(liquid, 1.3), [-0.04, top + 0.24, 0]);
    for (const s of [1, -1]) A(root, G.box(0.06, 0.12, 0.06), mat('#26262b'), [-0.04 + s * 0.2, top + 0.04, s * 0.15]);
    for (let i = 0; i < 5; i++) addBubble(root, -0.04 + Math.cos(i * 1.3) * 0.15, top + 0.25, Math.sin(i * 1.3) * 0.15, 0.03 + (i % 2) * 0.015, 0.1);
    // skull on the rim
    A(root, G.sphere(0.07, 8, 6), mat('#efe6d2'), [-0.18, top + 0.33, -0.2]);
    A(root, G.box(0.08, 0.05, 0.07), mat('#efe6d2'), [-0.16, top + 0.28, -0.2]);
    for (const s of [1, -1]) A(root, G.sphere(0.018, 5, 4), M.glow(liquid, 2.4), [-0.12, top + 0.34, -0.2 + s * 0.025]);
    // bones
    A(root, G.cyl(0.015, 0.015, 0.22, 4), mat('#efe6d2'), [0.18, top + 0.03, 0.22], [0, 0.6, Math.PI / 2]);
  } else {
    // skep hive: stacked bulging rings topped by a dome, oozing venom
    const hx = -0.06;
    const rings = 3 + Math.min(lvl, 3);
    const r0 = 0.2 + lvl * 0.012;
    const rh = 0.075;
    for (let i = 0; i < rings; i++) {
      const r = r0 * (1 - (i / rings) * 0.55);
      A(root, G.cyl(r * 0.92, r, rh, 9), i % 2 ? hiveD : hive, [hx, top + rh / 2 + i * rh * 0.92, 0]);
      A(root, G.torus(r * 0.97, 0.022, 4, 9), i % 2 ? hive : hiveD, [hx, top + rh * 0.85 + i * rh * 0.92, 0], [Math.PI / 2, 0, 0]);
    }
    const domeY = top + rings * rh * 0.92;
    A(root, G.hemi(r0 * 0.45, 9, 3), hive, [hx, domeY, 0]);
    // glowing entrance + venom drips running down the hive
    A(root, G.cyl(0.05, 0.05, 0.03, 8), mat('#1b1a10'), [hx + r0 * 0.9, top + 0.05, 0.02], [0, 0, Math.PI / 2]);
    A(root, G.cyl(0.035, 0.035, 0.032, 8), M.glow(liquid, 1.3), [hx + r0 * 0.92, top + 0.05, 0.02], [0, 0, Math.PI / 2]);
    for (let i = 0; i < 3 + lvl; i++) {
      const a = (i / (3 + lvl)) * Math.PI * 2 + 0.6;
      const y = top + 0.12 + (i % 3) * 0.07;
      const rr = r0 * (1 - ((y - top) / (rings * rh)) * 0.5);
      A(root, G.sphere(0.025, 5, 4), M.emit(liquid, 0.9), [hx + Math.cos(a) * rr, y, Math.sin(a) * rr], null, [1, 1.8, 1]);
    }
    if (lvl >= 2 && !acid) {
      // glass vat
      A(root, G.cyl(0.08, 0.08, 0.04, 8), M.iron(), [-0.24, top + 0.02, -0.2]);
      A(root, G.cyl(0.075, 0.075, 0.22, 8), M.glass('#c8ffb0', 0.35), [-0.24, top + 0.15, -0.2]);
      k.mesh(root, G.cyl(0.065, 0.065, 0.16, 8), M.glow(liquid, 1.1), [-0.24, top + 0.12, -0.2]);
      A(root, G.cyl(0.08, 0.08, 0.03, 8), M.iron(), [-0.24, top + 0.27, -0.2]);
      addBubble(root, -0.24, top + 0.1, -0.2, 0.025, 0.12);
    }
    if (lvl >= 3 && !acid) {
      A(root, G.torus(0.14, 0.018, 4, 10, Math.PI), M.copper(), [-0.12, top + 0.3, -0.12], [0, 0.8, 0]);
    }
  }
  if (acid) {
    for (const z of [-0.18, 0.18]) {
      A(root, G.cyl(0.08, 0.08, 0.3, 8), mat('#f9d71c', { metalness: 0.3, roughness: 0.4 }), [-0.22, top + 0.15, z]);
      A(root, G.hemi(0.08, 8, 3), mat('#f9d71c'), [-0.22, top + 0.3, z]);
      for (const y of [0.08, 0.2]) A(root, G.cyl(0.083, 0.083, 0.03, 8), mat('#212121'), [-0.22, top + y, z]);
      A(root, G.cyl(0.015, 0.015, 0.06, 4), M.steel(), [-0.22, top + 0.38, z]);
    }
  }

  // turret: spout / sprayer
  const turret = k.group(root, plague ? 0.04 : 0.02, top + (plague ? 0.26 : 0.18), 0);
  const barrel = k.group(turret);
  if (acid) {
    A(turret, G.cyl(0.09, 0.1, 0.08, 8), M.iron(), [0, 0.04, 0]);
    A(barrel, G.tube(0.035, 0.035, 0.32, 8), M.steel(), [0.14, 0.12, 0]);
    A(barrel, G.box(0.06, 0.08, 0.12), mat('#f9d71c'), [0.03, 0.12, 0]);
    A(barrel, G.cone(0.06, 0.08, 8), M.ironDark(), [0.32, 0.12, 0], [0, 0, Math.PI / 2]);
    k.mesh(barrel, G.sphere(0.025, 6, 4), M.glow(liquid, 2.2), [0.34, 0.12, 0]);
  } else if (plague) {
    // bone spout rising from the cauldron
    A(barrel, G.tube(0.035, 0.05, 0.28, 6), mat('#e8dcc0'), [0.08, 0.12, 0], [0, 0, 0.5]);
    A(barrel, G.tube(0.05, 0.035, 0.06, 6), mat('#e8dcc0'), [0.2, 0.2, 0], [0, 0, 0.5]);
  } else {
    A(barrel, G.tube(0.045, 0.06, 0.24, 6), hiveD, [0.1, 0.12, 0], [0, 0, 0.25]);
    A(barrel, G.tube(0.065, 0.05, 0.05, 6), hive, [0.22, 0.15, 0], [0, 0, 0.25]);
    k.mesh(barrel, G.sphere(0.035, 6, 4), M.glow(liquid, 2), [0.25, 0.16, 0]);
  }
  const muzzle = acid ? k.marker(barrel, 0.35, 0.12, 0) : plague ? k.marker(barrel, 0.24, 0.22, 0) : k.marker(barrel, 0.26, 0.16, 0);
  const bubbleMesh = bubbles.length ? k.instanced(root, G.sphere(0.03, 6, 4), M.glow(liquid, 1.6), bubbles.length) : null;
  const out = k.finish();
  out.userData.muzzle = muzzle;
  let squash = 0;
  out.userData.turret = turret;
  out.userData.barrel = barrel;
  out.userData.onFire = () => {
    squash = 1;
  };
  out.userData.update = (dt, tower, t) => {
    squash = Math.max(0, squash - dt * 5);
    barrel.scale.set(1 + squash * 0.1, 1 - squash * 0.12, 1 + squash * 0.1);
    for (let i = 0; i < bubbles.length; i++) {
      const b = bubbles[i];
      const u = (t * b.speed + b.phase) % 1;
      const sc = b.r * (u < 0.85 ? 0.5 + u : (1 - u) * 9);
      setInst(bubbleMesh, i, b.x, b.y0 + u * b.range, b.z, sc, sc, sc);
    }
    if (bubbleMesh) bubbleMesh.instanceMatrix.needsUpdate = true;
  };
  return out;
}
