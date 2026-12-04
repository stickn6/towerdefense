import { auraMat, build, cached, finishHero, glowMat, levelParts, mesh, PI, pivot, sh, swing, VC } from './kit.js';
import { humanoid, locomote } from './humanoid.js';

/**
 * Kael the Stormcaller: young battle-mage in a deep-blue robe and wide storm hat, thunder staff
 * with a crackling orb (brightens as Static Charge builds; white-hot when the Overload is ready).
 * Level parts: L5 gilded pauldrons, L10 orbiting storm crystals.
 */
const ROBE = '#2f3f9e';
const ROBE_D = '#1f2a6e';
const TRIM = '#ffd54f';
const SKIN = '#f1c9a0';

export function kaelModel(def) {
  const c = def.color || '#ffe95c';
  const r = humanoid('kael', {
    skin: SKIN,
    legColor: '#283046',
    bootColor: '#4e342e',
    sleeveColor: ROBE,
    sleeveColor2: ROBE,
    cuffColor: TRIM,
    hipY: 0.28,
    shoulderY: 0.57,
    torso(b) {
      b.add('frus8', ROBE, [0, 0.27, 0], [0.165, 0.32, 0.15]); // robe skirt
      b.add('cyl8', sh(TRIM, -0.1), [0, 0.115, 0], [0.168, 0.02, 0.153]); // hem trim
      b.add('frus8', ROBE, [0, 0.52, 0], [0.1, 0.2, 0.09], [PI, 0, 0]); // chest (wider at shoulders)
      b.add('cyl8', '#5d4037', [0, 0.43, 0], [0.108, 0.035, 0.098]); // belt
      b.add('box', TRIM, [0.1, 0.43, 0], [0.02, 0.035, 0.04]); // buckle
      b.add('box', sh(ROBE, 0.25), [0.085, 0.4, 0], [0.012, 0.28, 0.05]); // robe front panel
      b.add('cone6', TRIM, [0.02, 0.6, 0], [0.085, 0.06, 0.085]); // collar / scarf knot
      b.add('box', TRIM, [-0.02, 0.5, 0.0], [0.02, 0.18, 0.13], [0, 0, 0.2]); // scarf tail on the chest
    },
    head(b) {
      b.add('sph', SKIN, [0, 0.07, 0], [0.068, 0.072, 0.066]);
      b.add('ico', '#6d4c41', [-0.02, 0.09, 0], [0.068, 0.06, 0.07]); // hair
      b.add('box', '#283046', [0.064, 0.085, 0], [0.006, 0.012, 0.06]); // brow shadow
      b.add('cyl8', ROBE_D, [0, 0.135, 0], [0.15, 0.014, 0.15]); // brim
      b.add('cyl8', TRIM, [0, 0.155, 0], [0.083, 0.024, 0.083]); // band
      b.add('cone8', ROBE_D, [-0.02, 0.26, 0], [0.08, 0.22, 0.08], [0, 0, 0.28]); // crown, tipped back
      b.add('cone4', ROBE_D, [-0.085, 0.37, 0], [0.025, 0.08, 0.025], [0, 0, 1.1]); // floppy tip
    },
  });
  const G = cached('hero:kael', () => ({
    eyes: build((b) => b.mirror('sph', '#ffffff', [0.064, 0.075, 0.024], 0.011)),
    staff: build((b) => {
      b.seg('cyl5', '#6d4c41', [0, -0.18, 0], [0, 0.42, 0], 0.014);
      b.add('cyl6', '#8d6e63', [0, 0.02, 0], [0.02, 0.06, 0.02]); // grip wrap
      b.add('cyl6', sh(TRIM, -0.2), [0, 0.42, 0], [0.026, 0.025, 0.026]);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * PI * 2;
        b.seg('cone4', '#b0bec5', [Math.cos(a) * 0.02, 0.43, Math.sin(a) * 0.02], [Math.cos(a) * 0.05, 0.54, Math.sin(a) * 0.05], 0.012);
      }
    }),
    orb: build((b) => b.add('ico1', '#ffffff', 0, 0.042)),
    halo: build((b) => b.add('torus', '#ffffff', 0, [0.065, 0.065, 0.065], [PI / 2, 0, 0])),
    pauldron: build((b) => {
      b.add('dome', '#d4a72c', [0, 0, 0], [0.06, 0.05, 0.06]);
      b.add('box', TRIM, [0, 0.035, 0], [0.07, 0.01, 0.02]);
    }),
    crystal: build((b) => b.add('oct', '#ffffff', 0, [0.022, 0.045, 0.022])),
    cape: build((b) => {
      b.add('box', ROBE_D, [0, -0.2, 0], [0.018, 0.4, 0.2]);
      b.add('box', TRIM, [0, -0.405, 0], [0.02, 0.018, 0.2]);
    }),
  }));
  const orbMat = glowMat('kael:orb', c, 2.4);
  const eyeMat = glowMat('kael:eyes', '#fff59d', 1.6);
  mesh(G.eyes, eyeMat, r.head);
  // cape hangs from the shoulders at the back (-X)
  const cape = pivot(r.torso, -0.07, 0.6, 0);
  mesh(G.cape, VC(), cape);
  // staff in the right hand
  const staff = pivot(r.handR, 0, 0, 0.0);
  mesh(G.staff, VC(), staff);
  const orb = mesh(G.orb, orbMat, staff, 0, 0.5, 0);
  const halo = mesh(G.halo, auraMat('kael:halo', c, 0.6), staff, 0, 0.5, 0);
  // casting spark in the left hand
  const spark = mesh(G.orb, orbMat, r.handL, 0.01, -0.01, 0);
  spark.scale.setScalar(0.6);
  // level parts
  const paulL = mesh(G.pauldron, VC(), r.armL, 0, 0.02, 0);
  const paulR = mesh(G.pauldron, VC(), r.armR, 0, 0.02, 0);
  const crown = pivot(r.head, 0, 0.2, 0);
  const crystals = [];
  for (let i = 0; i < 3; i++) crystals.push(mesh(G.crystal, orbMat, crown));
  const parts = [
    { level: 5, obj: paulL },
    { level: 5, obj: paulR },
    { level: 10, obj: crown },
  ];

  return finishHero(r.root, {
    height: 0.95,
    glows: [{ mat: orbMat }, { mat: eyeMat }],
    update(dt, hero, t, st) {
      const arm = locomote(r, st);
      const charge = hero?.state?.charge ?? 0;
      // left arm swings / raises for casting; right arm holds the staff and thrusts on attack
      const sw = swing(st.atk);
      r.armL.rotation.z = arm + st.cast * 2.2 + sw * 0.5;
      r.armR.rotation.z = -arm * 0.4 + sw * 1.1 + st.cast * 1.4;
      staff.rotation.z = -0.35 - sw * 0.2 + st.cast * -0.4;
      spark.visible = st.cast > 0.05 || sw > 0.3;
      cape.rotation.z = 0.12 + st.mv * 0.45 + Math.sin(t * 3.1) * 0.05;
      orb.position.y = 0.5 + Math.sin(t * 4) * 0.012;
      halo.rotation.z += dt * 4;
      halo.rotation.x = Math.sin(t * 2) * 0.4;
      const ready = charge === 3;
      halo.scale.setScalar(1 + charge * 0.18 + (ready ? Math.sin(t * 22) * 0.12 : 0));
      orb.scale.setScalar(1 + charge * 0.12 + (ready ? 0.15 : 0));
      levelParts(parts, st.level);
      if (crown.visible) {
        crown.rotation.y += dt * 2.2;
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * PI * 2;
          crystals[i].position.set(Math.cos(a) * 0.17, Math.sin(t * 3 + i * 2) * 0.02, Math.sin(a) * 0.17);
          crystals[i].rotation.y = t * 3;
        }
      }
    },
  });
}
