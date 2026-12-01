import { auraMat, build, cached, finishHero, glowMat, levelParts, mesh, PI, pivot, sh, VC } from './kit.js';
import { humanoid, locomote } from './humanoid.js';

/**
 * Ysolde Frostweaver: a pale winter witch in a midnight-blue gown with a white fur mantle, long
 * silver hair, a crown of ice and a snowflake staff. Three ice shards orbit her.
 * Level parts: L5 frost-spike mantle, L10 a floating crystal halo.
 */
const GOWN = '#1a2f6b';
const GOWN_L = '#3f6fb5';
const FUR = '#f4f8ff';
const SKIN = '#e3eef8';
const HAIR = '#e8eef7';

export function ysoldeModel(def) {
  const c = def.color || '#8fe3ff';
  const r = humanoid('ysolde', {
    skin: SKIN,
    legColor: GOWN,
    bootColor: '#cfd8dc',
    sleeveColor: GOWN,
    sleeveColor2: GOWN_L,
    shoulderColor: FUR,
    shoulderR: 0.05,
    cuffColor: FUR,
    hipY: 0.28,
    shoulderY: 0.58,
    shoulderW: 0.1,
    armR: 0.026,
    legR: 0.03,
    torso(b) {
      b.add('frus8', GOWN, [0, 0.22, 0], [0.18, 0.42, 0.16]); // long gown
      b.add('cyl8', GOWN_L, [0, 0.025, 0], [0.182, 0.03, 0.162]); // hem
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * PI * 2;
        b.add('cone4', FUR, [Math.cos(a) * 0.17, 0.05, Math.sin(a) * 0.15], [0.03, 0.06, 0.03], [PI, 0, 0]); // icicle fringe
      }
      b.add('box', GOWN_L, [0.12, 0.25, 0], [0.012, 0.36, 0.06], [0, 0, 0.27]); // front panel
      b.add('frus8', GOWN, [0, 0.5, 0], [0.075, 0.16, 0.066], [PI, 0, 0]); // bodice
      b.add('cyl8', '#b3e5fc', [0, 0.43, 0], [0.078, 0.02, 0.068]); // sash
      b.add('ico', FUR, [0, 0.6, 0], [0.11, 0.05, 0.12]); // fur mantle
      b.add('box', HAIR, [-0.07, 0.5, 0], [0.02, 0.22, 0.1], [0, 0, -0.1]); // hair down the back
    },
    head(b) {
      b.add('sph', SKIN, [0.005, 0.07, 0], [0.056, 0.064, 0.054]);
      b.add('ico', HAIR, [-0.015, 0.095, 0], [0.064, 0.055, 0.066]);
      b.add('box', HAIR, [-0.04, 0.03, 0], [0.04, 0.1, 0.11]); // long hair
      b.mirror('box', HAIR, [0.02, 0.04, 0.05], [0.03, 0.09, 0.015]); // side locks
    },
  });
  const G = cached('hero:ysolde', () => ({
    eyes: build((b) => b.mirror('sph', '#ffffff', [0.054, 0.075, 0.02], 0.009)),
    crown: build((b) => {
      for (let i = 0; i < 7; i++) {
        const a = -PI / 2 + (i / 6) * PI;
        const h = 0.05 + (i === 3 ? 0.04 : i % 2 ? 0.0 : 0.02);
        b.add('oct', '#ffffff', [Math.sin(a) * 0.03 + 0.02, 0.14 + h * 0.4, Math.cos(a) * 0.055], [0.01, h, 0.01], [0, 0, -0.2]);
      }
    }),
    staff: build((b) => {
      b.seg('cyl5', '#cfd8dc', [0, -0.2, 0], [0, 0.4, 0], 0.012);
      b.seg('cyl5', '#90caf9', [0, 0.1, 0], [0, 0.18, 0], 0.016);
      b.add('cone5', '#b0bec5', [0, -0.22, 0], [0.014, 0.05, 0.014], [PI, 0, 0]);
    }),
    flake: build((b) => {
      b.add('oct', '#ffffff', 0, [0.03, 0.03, 0.03]);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * PI * 2;
        b.add('oct', '#ffffff', [0, Math.cos(a) * 0.06, Math.sin(a) * 0.06], [0.008, 0.045, 0.008], [a, 0, 0]);
      }
    }),
    shard: build((b) => b.add('oct', '#ffffff', 0, [0.018, 0.05, 0.018])),
    mantle: build((b) => {
      for (let i = 0; i < 5; i++) b.mirror('oct', '#ffffff', [-0.04 + i * 0.02, 0.64, 0.08 + i * 0.008], [0.01, 0.05 + (i % 2) * 0.02, 0.01], [0.4, 0, -0.3 + i * 0.1]);
    }),
    halo: build((b) => {
      b.add('torus', '#ffffff', 0, [0.11, 0.11, 0.2], [PI / 2, 0, 0]);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * PI * 2;
        b.add('oct', '#ffffff', [Math.cos(a) * 0.11, 0, Math.sin(a) * 0.11], [0.008, 0.03, 0.008]);
      }
    }),
  }));
  const iceMat = glowMat('ysolde:ice', c, 1.6);
  const coreMat = glowMat('ysolde:core', '#e1f5fe', 2.2);
  mesh(G.eyes, coreMat, r.head);
  mesh(G.crown, iceMat, r.head);
  const staff = pivot(r.handR);
  mesh(G.staff, VC(), staff);
  const flake = mesh(G.flake, coreMat, staff, 0, 0.47, 0);
  const shards = pivot(r.body, 0, 0.42, 0);
  const shardList = [];
  for (let i = 0; i < 3; i++) shardList.push(mesh(G.shard, iceMat, shards));
  const mantle = mesh(G.mantle, iceMat, r.torso);
  const halo = mesh(G.halo, auraMat('ysolde:halo', c, 0.45), r.head, -0.01, 0.24, 0);
  const parts = [
    { level: 5, obj: mantle },
    { level: 10, obj: halo },
  ];

  return finishHero(r.root, {
    height: 0.9,
    glows: [{ mat: iceMat, pulse: 2.5 }, { mat: coreMat }],
    update(dt, hero, t, st) {
      const arm = locomote(r, st, { legAmp: 0.4, bob: 0.02, lean: 0.06 });
      const a = st.atk;
      const thrust = a > 0 ? Math.sin((1 - a) * PI) : 0;
      r.armR.rotation.z = -arm * 0.3 + thrust * 1.2 + st.cast * 2.1;
      r.armL.rotation.z = arm + 0.15 + st.cast * 1.2 + thrust * 0.3;
      staff.rotation.z = -0.25 - thrust * 0.4 - st.cast * 0.6;
      flake.rotation.x += dt * (1.5 + a * 10);
      flake.scale.setScalar(1 + thrust * 0.3 + st.cast * 0.4);
      shards.rotation.y += dt * (1.6 + st.cast * 6);
      const spread = 0.24 + st.cast * 0.12;
      for (let i = 0; i < 3; i++) {
        const ang = (i / 3) * PI * 2;
        const s = shardList[i];
        s.position.set(Math.cos(ang) * spread, Math.sin(t * 2 + i * 2.1) * 0.05, Math.sin(ang) * spread);
        s.rotation.y = t * 2 + i;
      }
      levelParts(parts, st.level);
      if (halo.visible) halo.rotation.y += dt * 0.9;
    },
  });
}
