import { mat } from '../../materials.js';
import { G, Kit, M, lvlOf, pedestal } from './kit.js';

/**
 * Gravity Well: three pylons cradle a floating dark sphere wrapped in gyroscope rings (one per tier).
 * Singularity (a): a pitch-black hole with a blazing accretion disk and infalling debris,
 * Time Distorter (b): golden clockwork rings with ticking hands around an hourglass.
 * Rings spin up and the core contracts on each gravity pulse (tower.state.pulseTime).
 */
export function vortexModel(tier, branch) {
  const lvl = lvlOf(tier, branch);
  const k = new Kit(`vortex|${tier}|${branch || ''}`);
  const A = k.add.bind(k);
  const sing = branch === 'a';
  const time = branch === 'b';
  const col = sing ? '#b388ff' : time ? '#ffd27a' : '#8c9eff';
  const top = pedestal(k, lvl, { style: 'dark', accent: col });
  const root = k.root;
  const metal = time ? M.brass() : mat('#3c3f58', { metalness: 0.5, roughness: 0.45 });
  // pylons
  const cy = top + 0.42 + lvl * 0.03;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const x = Math.cos(a) * 0.3;
    const z = Math.sin(a) * 0.3;
    A(root, G.box(0.06, 0.4 + lvl * 0.03, 0.06), metal, [x, top + 0.2, z], [Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25]);
    A(root, G.oct(0.035), M.glow(col, 1.6), [x * 0.85, top + 0.42 + lvl * 0.03, z * 0.85]);
  }
  // floor rune disc
  A(root, G.cyl(0.24, 0.24, 0.015, 16), mat('#1c1b2b'), [0, top + 0.008, 0]);
  const floorRing = k.mesh(root, G.ring(0.22, 0.01, 3, 24), M.glow(col, 1.3), [0, top + 0.02, 0]);

  const turret = k.group(root, 0, cy, 0);
  const rings = [];
  let core;
  let disk = null;
  const debris = [];
  const hands = [];
  if (sing) {
    core = k.mesh(turret, G.ico(0.13, 2), mat('#050308', { roughness: 1 }));
    k.mesh(turret, G.ico(0.15, 1), M.glass('#7c4dff', 0.25));
    disk = k.group(turret);
    disk.rotation.x = 0.35;
    k.mesh(disk, G.ring(0.24, 0.035, 3, 28), M.glow('#ff9e40', 2.2));
    k.mesh(disk, G.ring(0.3, 0.018, 3, 28), M.glow('#b388ff', 2.2));
    for (let i = 0; i < 6; i++) {
      const d = k.mesh(turret, G.tetra(0.025), M.emit('#d1c4e9', 0.8));
      d.userData.a = (i / 6) * Math.PI * 2;
      d.userData.r = 0.25 + (i % 3) * 0.06;
      debris.push(d);
    }
  } else if (time) {
    // hourglass
    A(turret, G.cone(0.09, 0.13, 8), M.glass('#fff8e1', 0.45), [0, 0.065, 0], [Math.PI, 0, 0]);
    A(turret, G.cone(0.09, 0.13, 8), M.glass('#fff8e1', 0.45), [0, -0.065, 0]);
    core = k.mesh(turret, G.cone(0.06, 0.07, 8), M.glow('#ffca28', 1.8), [0, -0.09, 0]);
    for (const y of [0.135, -0.135]) A(turret, G.cyl(0.11, 0.11, 0.02, 8), M.brass(), [0, y, 0]);
    // clock face rings with tick marks
    const face = k.group(turret);
    face.rotation.x = -0.45; // tilt the clock face toward the default camera
    A(face, G.torus(0.27, 0.018, 4, 28), M.brass(), [0, 0, -0.02]);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      A(face, G.box(0.02, i % 3 ? 0.03 : 0.06, 0.02), M.glow('#ffd27a', 1.2), [Math.cos(a) * 0.27, Math.sin(a) * 0.27, -0.02], [0, 0, a - Math.PI / 2]);
    }
    const hourHand = k.group(face, 0, 0, 0.1);
    A(hourHand, G.box(0.02, 0.14, 0.015), mat('#3e2723'), [0, 0.07, 0]);
    const minHand = k.group(face, 0, 0, 0.11);
    A(minHand, G.box(0.015, 0.21, 0.012), mat('#5d4037'), [0, 0.105, 0]);
    hands.push([hourHand, 0.25], [minHand, 3]);
    const r2 = k.group(turret);
    A(r2, G.torus(0.32, 0.01, 3, 28), M.glow('#ffd27a', 1.4), [0, 0, 0], [Math.PI / 2, 0, 0]);
    rings.push([r2, -0.8, 'x']);
  } else {
    core = k.mesh(turret, G.ico(0.11 + lvl * 0.01, 1), mat('#1a1440', { emissive: '#3d2b8f', emissiveIntensity: 0.8, roughness: 0.3 }));
    k.mesh(turret, G.ico(0.07, 0), M.glow(col, 2.4));
    const axes = [['x', 0.9], ['z', -1.3], ['y', 1.7]];
    for (let i = 0; i < Math.min(3, lvl); i++) {
      const g = k.group(turret);
      const r = 0.18 + i * 0.045;
      A(g, G.torus(r, 0.014, 4, 22), i === 0 ? M.glow(col, 1.4) : metal, [0, 0, 0], [i === 2 ? Math.PI / 2 : 0, i === 1 ? Math.PI / 2 : 0, 0]);
      rings.push([g, axes[i][1], axes[i][0]]);
    }
  }
  const out = k.finish();
  out.userData.muzzle = turret;
  let pulse = 0;
  let last = null;
  const phase = Math.random() * 6;
  out.userData.update = (dt, tower, t) => {
    const pt = tower.state?.pulseTime;
    if (pt != null && pt !== last) {
      last = pt;
      pulse = 1;
    }
    pulse = Math.max(0, pulse - dt * 2.2);
    const speed = tower.disabled ? 0.1 : 1 + pulse * 6;
    for (const [g, sp, ax] of rings) g.rotation[ax] += dt * sp * speed;
    for (const [h, sp] of hands) h.rotation.z -= dt * sp * speed;
    core.scale.setScalar(1 - pulse * 0.3 + Math.sin(t * 2 + phase) * 0.04);
    turret.position.y = (turret.userData.y0 ??= turret.position.y) + Math.sin(t * 1.2 + phase) * 0.03;
    floorRing.scale.setScalar(1 + pulse * 0.6);
    if (disk) disk.rotation.y += dt * (3 + pulse * 8);
    for (const d of debris) {
      d.userData.a += dt * (2.5 + pulse * 6);
      const r = d.userData.r * (1 - pulse * 0.4);
      d.position.set(Math.cos(d.userData.a) * r, Math.sin(d.userData.a * 2) * 0.03, Math.sin(d.userData.a) * r);
      d.rotation.x += dt * 4;
    }
  };
  return out;
}
