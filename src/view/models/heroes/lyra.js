import { auraMat, build, cached, finishHero, glowMat, levelParts, mesh, PI, pivot, sh, VC } from './kit.js';
import { humanoid, locomote } from './humanoid.js';

/**
 * Lyra Swiftwind: slender elven ranger in a forest-green hooded cloak with a glowing recurve bow
 * (left hand) and a quiver of luminous arrows. Draws and looses on attack.
 * Level parts: L5 leaf pauldrons, L10 a spectral hawk circling overhead.
 */
const CLOAK = '#388e3c';
const CLOAK_D = '#1b5e20';
const LEATHER = '#8d6e63';
const LEATHER_D = '#5d4037';
const SKIN = '#f3d3b5';
const HAIR = '#f5e6a8';

export function lyraModel(def) {
  const c = def.color || '#69f0ae';
  const r = humanoid('lyra', {
    skin: SKIN,
    legColor: '#4e5b31',
    legColor2: LEATHER_D,
    bootColor: LEATHER_D,
    bootCuff: LEATHER,
    sleeveColor: LEATHER,
    sleeveColor2: SKIN,
    shoulderColor: CLOAK,
    cuffColor: LEATHER_D,
    hipY: 0.32,
    shoulderY: 0.59,
    shoulderW: 0.1,
    armR: 0.026,
    legR: 0.03,
    torso(b) {
      b.add('frus6', LEATHER, [0, 0.36, 0], [0.085, 0.12, 0.075]); // hips / tunic skirt
      b.add('frus6', sh(LEATHER, 0.1), [0, 0.5, 0], [0.075, 0.18, 0.065], [PI, 0, 0]); // chest
      b.add('cyl6', LEATHER_D, [0, 0.42, 0], [0.08, 0.025, 0.07]); // belt
      b.seg('cyl4', LEATHER_D, [0.07, 0.58, 0.07], [-0.07, 0.38, -0.08], 0.012); // quiver strap
      b.add('cone6', CLOAK, [0.0, 0.6, 0], [0.11, 0.08, 0.1]); // cloak mantle
      // cloak (back)
      b.add('box', CLOAK, [-0.075, 0.42, 0], [0.02, 0.36, 0.17], [0, 0, -0.08]);
      b.add('cone4', CLOAK_D, [-0.09, 0.22, 0.05], [0.04, 0.08, 0.02], [PI, 0, 0]);
      b.add('cone4', CLOAK_D, [-0.09, 0.22, -0.05], [0.04, 0.08, 0.02], [PI, 0, 0]);
      // quiver
      b.add('cyl6', LEATHER_D, [-0.1, 0.55, -0.04], [0.035, 0.22, 0.035], [0.25, 0, 0.35]);
      b.add('cyl6', sh(LEATHER, 0.2), [-0.13, 0.64, -0.065], [0.038, 0.02, 0.038], [0.25, 0, 0.35]);
    },
    head(b) {
      b.add('sph', SKIN, [0.005, 0.07, 0], [0.058, 0.066, 0.056]);
      b.add('cone8', CLOAK, [-0.012, 0.115, 0], [0.078, 0.15, 0.078], [0, 0, 0.12]); // hood
      b.add('sph', CLOAK, [-0.02, 0.08, 0], [0.072, 0.07, 0.074]);
      b.add('box', HAIR, [0.05, 0.085, 0], [0.02, 0.03, 0.08]); // fringe
      b.add('cone4', HAIR, [-0.08, 0.02, 0], [0.025, 0.14, 0.025], [0, 0, 0.6]); // braid
      b.mirror('cone4', SKIN, [0.0, 0.08, 0.065], [0.012, 0.05, 0.012], [-1.1, 0, -0.4]); // elf ears
    },
  });
  const G = cached('hero:lyra', () => ({
    eyes: build((b) => b.mirror('sph', '#ffffff', [0.056, 0.075, 0.02], 0.009)),
    bow: build((b) => {
      const n = 8;
      for (let i = 0; i < n; i++) {
        const y0 = -0.26 + (i / n) * 0.52;
        const y1 = -0.26 + ((i + 1) / n) * 0.52;
        const x0 = -0.09 * (y0 / 0.26) ** 2 + (Math.abs(y0) > 0.2 ? 0.02 : 0);
        const x1 = -0.09 * (y1 / 0.26) ** 2 + (Math.abs(y1) > 0.2 ? 0.02 : 0);
        b.seg('cyl4', i === 3 || i === 4 ? LEATHER_D : '#a1887f', [x0, y0, 0], [x1, y1, 0], 0.019);
      }
    }),
    bowTips: build((b) => {
      b.add('oct', '#ffffff', [-0.07, 0.265, 0], [0.012, 0.03, 0.012]);
      b.add('oct', '#ffffff', [-0.07, -0.265, 0], [0.012, 0.03, 0.012]);
      b.seg('cyl4', '#ffffff', [-0.07, 0.26, 0], [-0.07, -0.26, 0], 0.005); // string
      b.add('leaf', '#ffffff', [-0.005, 0.13, 0], [0.02, 1, 0.06], [PI / 2, 0, 0]); // limb vines
      b.add('leaf', '#ffffff', [-0.005, -0.13, 0], [0.02, 1, 0.06], [-PI / 2, 0, 0]);
    }),
    arrow: build((b) => {
      b.seg('cyl4', '#d7ccc8', [-0.06, 0, 0], [0.26, 0, 0], 0.006);
      b.add('cone4', '#ffffff', [0.28, 0, 0], [0.015, 0.04, 0.015], [0, 0, -PI / 2]);
    }),
    fletch: build((b) => {
      for (let i = 0; i < 4; i++) b.add('leaf', '#ffffff', [-0.1 - (i % 2) * 0.012, 0.69 + i * 0.01, -0.05 - (i % 2) * 0.015], [0.03, 1, 0.05], [0.2, i, 0.3]);
    }),
    pauldron: build((b) => {
      b.add('leaf', '#ffffff', [0, 0.02, 0], [0.07, 1, 0.08], [0, 0, 0.3]);
      b.add('leaf', '#ffffff', [-0.01, 0.02, 0], [0.06, 1, 0.07], [0, PI, 0.2]);
    }),
    hawkBody: build((b) => {
      b.add('ico', '#ffffff', [0, 0, 0], [0.06, 0.035, 0.04]);
      b.add('cone4', '#ffffff', [0.065, 0.005, 0], [0.02, 0.04, 0.02], [0, 0, -PI / 2]);
      b.add('leaf', '#ffffff', [-0.05, 0, 0], [0.05, 1, 0.09], [0, -PI / 2, 0]);
    }),
    hawkWing: build((b) => b.add('leaf', '#ffffff', [0, 0, 0], [0.08, 1, 0.16])),
  }));
  const tipMat = glowMat('lyra:tips', c, 2.2);
  const spiritMat = glowMat('lyra:spirit', '#2bff88', 0.9, { transparent: true, opacity: 0.85 });
  mesh(G.eyes, glowMat('lyra:eyes', '#b9f6ca', 1.8), r.head);
  mesh(G.fletch, tipMat, r.torso);
  // bow in the left hand, held vertically; it rotates up to aim when shooting
  const bowGrip = pivot(r.handL, 0.01, 0, 0);
  const bow = pivot(bowGrip);
  bow.rotation.y = 0;
  mesh(G.bow, VC(), bow);
  mesh(G.bowTips, tipMat, bow);
  // nocked arrow (visible while drawing)
  const arrow = mesh(G.arrow, tipMat, bow, -0.07, 0, 0.0);
  const paulL = mesh(G.pauldron, spiritMat, r.armL);
  const paulR = mesh(G.pauldron, spiritMat, r.armR);
  // spectral hawk (level 10)
  const hawkOrbit = pivot(r.root, 0, 1.15, 0);
  const hawk = pivot(hawkOrbit, 0.42, 0, 0);
  hawk.rotation.y = PI / 2;
  mesh(G.hawkBody, spiritMat, hawk);
  const wingL = pivot(hawk, 0, 0.01, -0.02);
  const wingR = pivot(hawk, 0, 0.01, 0.02);
  mesh(G.hawkWing, spiritMat, wingL).rotation.y = PI;
  mesh(G.hawkWing, spiritMat, wingR);
  const trail = mesh(G.hawkWing, auraMat('lyra:trail', c, 0.25), hawk, -0.12, 0, 0);
  trail.scale.set(0.6, 1, 1.4);
  trail.rotation.y = -PI / 2;
  const parts = [
    { level: 5, obj: paulL },
    { level: 5, obj: paulR },
    { level: 10, obj: hawkOrbit },
  ];

  return finishHero(r.root, {
    height: 0.9,
    glows: [{ mat: tipMat, pulse: 3 }],
    update(dt, hero, t, st) {
      const arm = locomote(r, st, { legAmp: 0.7, bob: 0.035, lean: 0.12 });
      // aiming pose while she has a target or just fired, relaxed otherwise
      const aiming = hero?.target ? 1 : 0;
      st.aim = st.aim == null ? 0 : st.aim + (Math.max(aiming * (1 - st.mv * 0.7), st.atk > 0 ? 1 : 0) - st.aim) * Math.min(1, dt * 8);
      const draw = st.atk > 0 ? Math.sin(Math.min(1, (1 - st.atk) * 1.6) * PI) : 0;
      r.armL.rotation.z = arm * (1 - st.aim) + st.aim * 1.45 + st.cast * 0.6;
      r.armL.rotation.x = 0.12 + st.aim * 0.2;
      r.armR.rotation.z = -arm * (1 - st.aim) + st.aim * (1.35 - draw * 0.5) + st.cast * 1.6;
      r.armR.rotation.x = -0.12 - st.aim * 0.45;
      // keep the bow vertical-ish relative to the world while the arm rotates
      bowGrip.rotation.z = -r.armL.rotation.z + (st.cast > 0 ? st.cast * 0.9 : 0);
      r.torso.rotation.y = st.aim * 0.35;
      arrow.visible = st.aim > 0.5 && st.atk < 0.85;
      arrow.position.x = -0.07 - draw * 0.06;
      levelParts(parts, st.level);
      if (hawkOrbit.visible) {
        hawkOrbit.rotation.y += dt * 1.6;
        hawkOrbit.position.y = 1.15 + Math.sin(t * 1.3) * 0.08;
        const f = Math.sin(t * 9) * 0.6;
        wingL.rotation.x = -f;
        wingR.rotation.x = f;
      }
    },
  });
}
