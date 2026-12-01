import { auraMat, build, cached, finishHero, glowMat, levelParts, mesh, PI, pivot, sh, VC } from './kit.js';
import { humanoid, locomote } from './humanoid.js';

/**
 * Vex the Voidwright: a wiry void engineer in a long violet coat and leather apron, glowing goggles,
 * a backpack reactor holding a caged singularity, a void-cannon gauntlet on the right arm and a
 * little scout drone that orbits him. Level parts: L5 a second drone, L10 a rotating void sigil.
 */
const COAT = '#4a2a6e';
const COAT_D = '#2e1a47';
const APRON = '#6d4c41';
const BRASS = '#c9a227';
const STEEL = '#78909c';
const SKIN = '#d9b99b';

export function vexModel(def) {
  const c = def.color || '#c77dff';
  const r = humanoid('vex', {
    skin: SKIN,
    legColor: '#37474f',
    bootColor: '#3e2723',
    bootCuff: BRASS,
    sleeveColor: COAT,
    sleeveColor2: COAT_D,
    cuffColor: BRASS,
    hipY: 0.29,
    shoulderY: 0.57,
    torso(b) {
      b.add('frus6', COAT, [0, 0.3, 0], [0.13, 0.3, 0.12]); // long coat
      b.add('box', APRON, [0.09, 0.32, 0], [0.012, 0.3, 0.12]); // apron
      b.add('frus6', COAT, [0, 0.51, 0], [0.085, 0.17, 0.08], [PI, 0, 0]); // chest
      b.add('cyl6', '#3e2723', [0, 0.42, 0], [0.095, 0.03, 0.09]); // belt
      b.add('box', BRASS, [0.06, 0.4, 0.06], [0.03, 0.05, 0.03]); // tool pouches
      b.add('box', STEEL, [0.04, 0.39, -0.08], [0.02, 0.06, 0.02]);
      b.add('cone6', '#9c27b0', [0.02, 0.6, 0], [0.08, 0.05, 0.08]); // scarf
      b.seg('cyl4', '#3e2723', [0.07, 0.58, 0.07], [0.07, 0.4, 0.07], 0.01); // straps
      b.seg('cyl4', '#3e2723', [0.07, 0.58, -0.07], [0.07, 0.4, -0.07], 0.01);
      // backpack reactor frame
      b.add('box', STEEL, [-0.11, 0.5, 0], [0.08, 0.16, 0.14]);
      b.add('box', BRASS, [-0.11, 0.42, 0], [0.085, 0.02, 0.145]);
      b.mirror('cyl6', BRASS, [-0.11, 0.66, 0.06], [0.01, 0.12, 0.01]);
      b.add('cyl6', STEEL, [-0.11, 0.6, 0], [0.05, 0.02, 0.05]);
      b.add('cyl6', STEEL, [-0.11, 0.73, 0], [0.04, 0.015, 0.04]);
    },
    head(b) {
      b.add('sph', SKIN, [0.005, 0.07, 0], [0.058, 0.064, 0.056]);
      b.add('ico', '#eeeeee', [-0.02, 0.11, 0], [0.06, 0.05, 0.064]); // wild white hair
      b.add('cone4', '#eeeeee', [-0.05, 0.14, 0.03], [0.02, 0.06, 0.02], [0.4, 0, 0.8]);
      b.add('cone4', '#eeeeee', [-0.03, 0.15, -0.03], [0.02, 0.06, 0.02], [-0.5, 0, 0.5]);
      b.add('cyl8', '#3e2723', [0.0, 0.1, 0], [0.062, 0.016, 0.062], [0, 0, -0.1]); // goggle strap
      b.mirror('cyl8', BRASS, [0.05, 0.095, 0.024], [0.022, 0.02, 0.022], [0, 0, PI / 2]); // goggle rims
      b.add('box', '#5d4037', [0.05, 0.03, 0], [0.02, 0.025, 0.05]); // stubble / mask
    },
  });
  const G = cached('hero:vex', () => ({
    lenses: build((b) => b.mirror('cyl8', '#ffffff', [0.062, 0.095, 0.024], [0.016, 0.006, 0.016], [0, 0, PI / 2])),
    cannon: build((b) => {
      b.add('cyl8', STEEL, [0.0, -0.02, 0], [0.045, 0.1, 0.045]); // gauntlet
      b.add('cyl8', BRASS, [0.0, -0.06, 0], [0.05, 0.02, 0.05]);
      b.seg('cyl8', COAT_D, [0.0, -0.08, 0], [0.0, -0.18, 0], 0.035); // barrel
      b.add('cyl8', BRASS, [0, -0.18, 0], [0.04, 0.015, 0.04]);
      b.mirror('box', STEEL, [0, -0.08, 0.04], [0.02, 0.08, 0.01]); // fins
    }),
    muzzle: build((b) => b.add('ico', '#ffffff', 0, 0.026)),
    wrench: build((b) => {
      b.seg('cyl4', STEEL, [0, -0.02, 0], [0, 0.16, 0], 0.01);
      b.add('torus', STEEL, [0, 0.18, 0], [0.025, 0.025, 0.04], [0, 0, 0]);
    }),
    core: build((b) => b.add('ico1', '#1a0026', 0, 0.042)),
    ring: build((b) => b.add('torus', '#ffffff', 0, [0.065, 0.065, 0.12])),
    drone: build((b) => {
      b.add('ico', STEEL, 0, [0.045, 0.035, 0.045]);
      b.add('cyl8', BRASS, [0, 0.0, 0], [0.05, 0.012, 0.05]);
      b.add('cyl4', '#37474f', [0, 0.045, 0], [0.004, 0.03, 0.004]);
      b.add('box', '#37474f', [0, 0.06, 0], [0.09, 0.004, 0.012]); // rotor
    }),
    droneEye: build((b) => b.add('sph', '#ffffff', [0.04, 0, 0], 0.014)),
    sigil: build((b) => {
      b.add('torus', '#ffffff', 0, [0.2, 0.2, 0.15]);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * PI * 2;
        b.add('oct', '#ffffff', [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0], [0.02, 0.02, 0.01]);
      }
      b.add('torus', '#ffffff', 0, [0.12, 0.12, 0.1]);
    }),
  }));
  const voidMat = glowMat('vex:void', c, 2.4);
  const lensMat = glowMat('vex:lens', '#ea80fc', 2.2);
  mesh(G.lenses, lensMat, r.head);
  // reactor: dark singularity in spinning rings
  const reactor = pivot(r.torso, -0.11, 0.66, 0);
  mesh(G.core, VC(), reactor);
  const ring1 = mesh(G.ring, voidMat, reactor);
  const ring2 = mesh(G.ring, voidMat, reactor);
  ring2.scale.setScalar(0.8);
  // right arm: void cannon gauntlet
  const cannon = pivot(r.handR, 0, 0.03, 0);
  mesh(G.cannon, VC(), cannon);
  const muzzle = mesh(G.muzzle, voidMat, cannon, 0, -0.19, 0);
  const wrench = pivot(r.handL);
  mesh(G.wrench, VC(), wrench);
  wrench.rotation.z = -0.6;
  // drones
  const mkDrone = () => {
    const d = pivot(r.root);
    mesh(G.drone, VC(), d);
    mesh(G.droneEye, lensMat, d);
    return d;
  };
  const drone1 = mkDrone();
  const drone2 = mkDrone();
  const sigil = mesh(G.sigil, auraMat('vex:sigil', c, 0.55), r.root, -0.25, 0.62, 0);
  sigil.rotation.y = PI / 2;
  const parts = [
    { level: 5, obj: drone2 },
    { level: 10, obj: sigil },
  ];

  return finishHero(r.root, {
    height: 0.9,
    glows: [{ mat: voidMat, pulse: 5 }, { mat: lensMat }],
    update(dt, hero, t, st) {
      const arm = locomote(r, st, { legAmp: 0.6, bob: 0.03, lean: 0.1 });
      const a = st.atk;
      const kick = a > 0 ? Math.sin(Math.min(1, (1 - a) * 2.5) * PI) * (1 - (1 - a) * 0.5) : 0;
      st.aim = st.aim == null ? 0 : st.aim + ((hero?.target ? 1 : 0) * (1 - st.mv * 0.6) - st.aim) * Math.min(1, dt * 6);
      // cannon arm raised to aim; recoils on each shot
      r.armR.rotation.z = -arm * (1 - st.aim) + st.aim * 1.5 - kick * 0.35 + st.cast * 0.8;
      cannon.rotation.z = 0;
      r.armL.rotation.z = arm + st.cast * 1.9;
      muzzle.scale.setScalar(1 + kick * 1.5 + st.aim * 0.3);
      reactor.position.y = 0.66 + Math.sin(t * 3) * 0.01;
      ring1.rotation.x += dt * 3;
      ring1.rotation.y += dt * 2;
      ring2.rotation.y -= dt * 4;
      ring2.rotation.z += dt * 2.5;
      // drones orbit him (the second one counter-rotates, higher up)
      const a1 = t * 1.4;
      drone1.position.set(Math.cos(a1) * 0.38, 0.85 + Math.sin(t * 3) * 0.04, Math.sin(a1) * 0.38);
      drone1.rotation.y = -a1 - PI / 2;
      const a2 = -t * 1.1 + 2;
      drone2.position.set(Math.cos(a2) * 0.45, 1.0 + Math.sin(t * 2.5 + 1) * 0.04, Math.sin(a2) * 0.45);
      drone2.rotation.y = -a2 + PI / 2;
      levelParts(parts, st.level);
      if (sigil.visible) sigil.rotation.z += dt * 0.8;
    },
  });
}
