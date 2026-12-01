import { mat } from '../../materials.js';
import { G, Kit, M, flasher, lvlOf, pedestal } from './kit.js';

/**
 * Frost Spire: rime-covered stone spire with a floating, slowly turning ice crystal.
 * L2 orbiting shards, L3 taller glacier spire with icicle crown,
 * Glacial Prison (a): cage of icicle bars around a blazing cold core,
 * Blizzard Obelisk (b): dark obelisk wrapped in a swirling ring of snow with a storm cloud on top.
 */
export function frostModel(tier, branch) {
  const lvl = lvlOf(tier, branch);
  const k = new Kit(`frost|${tier}|${branch || ''}`);
  const A = k.add.bind(k);
  const bliz = branch === 'b';
  const prison = branch === 'a';
  const top = pedestal(k, lvl, { style: bliz ? 'dark' : 'stone', accent: '#b3f5ff' });
  const ice = mat('#bdefff', { roughness: 0.25, metalness: 0.1, emissive: '#5fd3ff', emissiveIntensity: 0.25 });
  const iceDeep = mat('#7fd6f5', { roughness: 0.3, emissive: '#3fb8e8', emissiveIntensity: 0.3 });
  const snow = mat('#f4fbff');
  const stoneM = bliz ? mat('#3f4a5e') : mat('#a7b3bd');
  const root = k.root;
  // snow cap on the pedestal
  A(root, G.cyl(0.36, 0.38, 0.03, 8), snow, [0, top + 0.01, 0]);

  // spire body
  const H = bliz ? 0.72 : 0.38 + lvl * 0.07;
  A(root, G.cyl(0.08, 0.17, H, 4), stoneM, [0, top + H / 2, 0], [0, Math.PI / 4, 0]);
  if (!bliz) {
    // ice crystals growing around the base
    const n = 3 + lvl;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.3;
      const h = 0.14 + ((i * 37) % 5) * 0.03 + lvl * 0.02;
      A(root, G.crystal(0.045, h, 5), i % 2 ? ice : iceDeep, [Math.cos(a) * 0.2, top + h * 0.4, Math.sin(a) * 0.2], [Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35]);
    }
  } else {
    // rune bands on the obelisk
    for (const y of [0.25, 0.48]) A(root, G.cyl(0.13 - y * 0.08, 0.13 - y * 0.08, 0.025, 4), M.glow('#80deea', 1.4), [0, top + y, 0], [0, Math.PI / 4, 0]);
    A(root, G.cone(0.1, 0.14, 4), stoneM, [0, top + H + 0.07, 0], [0, Math.PI / 4, 0]);
  }
  if (lvl >= 3 && !bliz) {
    // icicle crown
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      A(root, G.cone(0.025, 0.12, 4), ice, [Math.cos(a) * 0.11, top + H - 0.02, Math.sin(a) * 0.11], [Math.PI, 0, 0]);
    }
    A(root, G.cyl(0.12, 0.1, 0.04, 6), iceDeep, [0, top + H, 0]);
  }

  // turret: the floating crystal aims (subtle) at the target
  const cy = top + H + (bliz ? 0.3 : 0.2);
  const turret = k.group(root, 0, cy, 0);
  const bob = k.group(turret);
  const barrel = k.group(bob);
  let core;
  const spinners = [];
  if (prison) {
    core = k.mesh(barrel, G.ico(0.1, 0), M.glow('#e0fbff', 3), [0, 0, 0]);
    const cage = k.group(turret);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      A(cage, G.crystal(0.025, 0.36, 4), ice, [Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17]);
    }
    A(cage, G.ring(0.17, 0.018, 4, 12), iceDeep, [0, 0.17, 0]);
    A(cage, G.ring(0.17, 0.018, 4, 12), iceDeep, [0, -0.17, 0]);
    spinners.push([cage, 0.6]);
  } else if (bliz) {
    core = k.mesh(barrel, G.oct(0.09), M.glow('#b3f5ff', 2.4));
    // storm cloud
    const cloud = k.group(turret, 0, 0.12, 0);
    for (const [x, y, z, r] of [[0, 0, 0, 0.13], [0.11, -0.02, 0.04, 0.09], [-0.1, -0.01, -0.05, 0.1], [0.02, 0.04, -0.1, 0.08], [-0.03, 0.03, 0.1, 0.085]])
      A(cloud, G.ico(r, 0), mat('#dfe9f2'), [x, y, z]);
    spinners.push([cloud, 0.4]);
    // snow ring
    const ringG = k.group(root, 0, top + 0.42, 0);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const r = 0.3 + (i % 3) * 0.04;
      A(ringG, i % 2 ? G.tetra(0.03) : G.oct(0.025), i % 3 ? snow : ice, [Math.cos(a) * r, Math.sin(i * 1.7) * 0.08, Math.sin(a) * r]);
    }
    spinners.push([ringG, 2.2]);
    const ringG2 = k.group(root, 0, top + 0.62, 0);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      A(ringG2, G.oct(0.022), snow, [Math.cos(a) * 0.22, Math.sin(i * 2.3) * 0.05, Math.sin(a) * 0.22]);
    }
    spinners.push([ringG2, -3]);
  } else {
    const s = 0.8 + lvl * 0.12;
    core = k.mesh(barrel, G.crystal(0.08 * s, 0.32 * s, 6), M.glow('#9eeaff', 1.5));
    k.mesh(barrel, G.crystal(0.05 * s, 0.4 * s, 6), M.glass('#e8fbff', 0.4));
    if (lvl >= 2) {
      const orbit = k.group(turret);
      const n = lvl >= 3 ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        A(orbit, G.crystal(0.03, 0.12, 4), ice, [Math.cos(a) * 0.2, Math.sin(a * 2) * 0.04, Math.sin(a) * 0.2]);
      }
      spinners.push([orbit, 1.6]);
    }
  }
  const flashMesh = k.mesh(barrel, G.ico(0.09, 0), M.glow('#ffffff', 3), [0.12, 0, 0]);
  const fl = flasher(flashMesh, 1.3, 10);
  const out = k.finish();
  out.userData.muzzle = barrel;
  out.userData.turret = turret;
  out.userData.barrel = barrel;
  out.userData.onFire = () => fl.fire();
  const phase = Math.random() * 6;
  out.userData.update = (dt, tower, t) => {
    fl.update(dt);
    bob.position.y = Math.sin(t * 1.8 + phase) * 0.04;
    core.rotation.y += dt * (bliz ? 2 : 0.8);
    for (const [g, sp] of spinners) g.rotation.y += dt * sp;
    if (bliz) {
      const active = tower.state?.auraTime != null && tower.game && tower.game.time - tower.state.auraTime < 0.8;
      core.scale.setScalar(1 + (active ? 0.25 : 0) + Math.sin(t * 5) * 0.08);
    }
  };
  return out;
}
