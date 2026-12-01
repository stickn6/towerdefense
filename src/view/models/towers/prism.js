import { mat } from '../../materials.js';
import { G, Kit, M, lvlOf, pedestal } from './kit.js';

/**
 * Prism Lens: crystal pillar with brass prongs holding a floating prism and a rotating lens ring.
 * L2 second ring, L3 golden crown with orbiting motes,
 * Refractor (a): three satellite crystals (magenta / cyan / gold) circling the main prism,
 * Solar Lance (b): tall golden sun-disc halo behind a white-hot crystal.
 * The crystal brightens with the beam's ramp (tower.state.beams[0].ramp).
 */
export function prismModel(tier, branch) {
  const lvl = lvlOf(tier, branch);
  const k = new Kit(`prism|${tier}|${branch || ''}`);
  const A = k.add.bind(k);
  const refr = branch === 'a';
  const solar = branch === 'b';
  const col = solar ? '#fff3c4' : '#d29bff';
  const top = pedestal(k, lvl, { style: 'crystal', accent: solar ? '#ffd54f' : '#e040fb' });
  const root = k.root;
  const H = 0.3 + lvl * 0.06;
  const pillar = mat('#9c8fc0');
  A(root, G.cyl(0.07, 0.11, H, 6), pillar, [0, top + H / 2, 0]);
  A(root, G.cyl(0.13, 0.13, 0.04, 6), solar ? M.gold() : M.brass(), [0, top + H, 0]);
  // brass prongs
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    A(root, G.box(0.03, 0.26, 0.03), solar ? M.gold() : M.brass(), [Math.cos(a) * 0.12, top + H + 0.1, Math.sin(a) * 0.12], [Math.sin(a) * -0.35, 0, Math.cos(a) * 0.35]);
    A(root, G.oct(0.03), M.glow(col, 1.4), [Math.cos(a) * 0.17, top + H + 0.24, Math.sin(a) * 0.17]);
  }
  // floor crystals
  for (let i = 0; i < 2 + lvl; i++) {
    const a = (i / (2 + lvl)) * Math.PI * 2 + 0.7;
    A(root, G.crystal(0.035, 0.14 + (i % 2) * 0.06, 5), M.emit(solar ? '#ffe082' : '#ce93d8', 0.5), [Math.cos(a) * 0.3, top + 0.06, Math.sin(a) * 0.3], [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3]);
  }
  const cy = top + H + 0.3;
  const turret = k.group(root, 0, cy, 0);
  const s = solar ? 1.45 : refr ? 1.25 : 1.05 + lvl * 0.12;
  const crystal = k.mesh(turret, G.crystal(0.085 * s, 0.34 * s, 3), M.glow(col, 1.8));
  const inner = k.mesh(turret, G.crystal(0.11 * s, 0.4 * s, 3), M.glass(solar ? '#fffde7' : '#f3e5ff', 0.35));
  // lens ring facing forward (+X)
  const lens = k.group(turret, 0.16, 0, 0);
  A(lens, G.torus(0.09 + lvl * 0.01, 0.014, 4, 16), solar ? M.gold() : M.brass(), [0, 0, 0], [0, Math.PI / 2, 0]);
  A(lens, G.cyl(0.085 + lvl * 0.01, 0.085 + lvl * 0.01, 0.01, 12), M.glass('#ffffff', 0.3), [0, 0, 0], [0, 0, Math.PI / 2]);
  const rings = [];
  if (lvl >= 2) {
    const r1 = k.group(turret);
    A(r1, G.torus(0.2, 0.012, 3, 20), solar ? M.gold() : M.brass(), [0, 0, 0], [Math.PI / 2, 0, 0]);
    rings.push([r1, 0.9, 'y']);
  }
  if (lvl >= 3) {
    const r2 = k.group(turret);
    A(r2, G.torus(0.24, 0.01, 3, 20), M.glow(col, 1.2), [0, 0, 0], [0.4, 0, 0]);
    rings.push([r2, -1.3, 'y']);
  }
  const sats = [];
  if (refr) {
    const orbit = k.group(turret);
    const cols = ['#ff4fd8', '#4fe3ff', '#ffd54f'];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      sats.push(k.mesh(orbit, G.crystal(0.04, 0.16, 3), M.glow(cols[i], 2.2), [Math.cos(a) * 0.3, 0.02, Math.sin(a) * 0.3]));
    }
    rings.push([orbit, 1.8, 'y']);
  }
  if (solar) {
    // sun disc halo behind the crystal (turns with the turret)
    const disc = k.group(turret, -0.12, 0.05, 0);
    A(disc, G.torus(0.3, 0.03, 4, 24), M.gold(), [0, 0, 0], [0, Math.PI / 2, 0]);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      A(disc, G.cone(0.03, 0.12, 4), M.gold(), [0, Math.sin(a) * 0.38, Math.cos(a) * 0.38], [Math.PI / 2 - a, 0, 0]);
    }
    k.mesh(disc, G.torus(0.25, 0.015, 3, 24), M.glow('#ffe082', 2), [0, 0, 0], [0, Math.PI / 2, 0]);
  }
  const out = k.finish();
  out.userData.muzzle = crystal;
  out.userData.turret = turret;
  const phase = Math.random() * 6;
  out.userData.update = (dt, tower, t) => {
    const b = tower.state?.beams?.[0];
    const active = tower.state?.beamTime != null && tower.game && tower.game.time - tower.state.beamTime < 0.1;
    const ramp = active && b ? b.ramp : 0;
    crystal.rotation.y += dt * (0.8 + ramp * 6);
    inner.rotation.y -= dt * 0.5;
    const pulse = 1 + ramp * 0.35 + Math.sin(t * 3 + phase) * 0.05;
    crystal.scale.setScalar(pulse);
    turret.position.y = cy + Math.sin(t * 1.5 + phase) * 0.03;
    for (const [g, sp] of rings) g.rotation.y += dt * sp * (1 + ramp * 2);
    for (const sat of sats) sat.rotation.y += dt * 3;
  };
  return out;
}
