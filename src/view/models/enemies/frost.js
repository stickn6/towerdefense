import { build, cached, damp, finish, GLOW, group, mesh, mix, rig, sh, VC, VCglass } from './kit.js';

/**
 * World 3 (Frostpeak) enemies: Broodmother, Mossback Troll, Rampager, Frostborn, Gargoyle,
 * Sky Carrier, Censer Monk and the Rime Colossus.
 */
export const FROST_MODELS = {};
const PI = Math.PI;

// ------------------------------------------------------------------ Broodmother (spider queen)
FROST_MODELS.broodmother = (def) => {
  const c = def.color;
  const legs = (b, side) => {
    for (let i = 0; i < 4; i++) {
      const x = 0.28 - i * 0.16;
      const z = (i % 2 ? -1 : 1) * side * 0.16;
      b.leg('#3e2723', x, 0.36, z, { reach: 0.42, knee: 0.22, r: 0.035, fwd: (1.5 - i) * 0.12 });
    }
  };
  const G = cached('broodmother', () => ({
    body: build((b) => {
      b.add('ico1', sh(c, -0.1), [0.22, 0.42, 0], [0.24, 0.18, 0.22]); // cephalothorax
      b.add('ico1', c, [-0.3, 0.55, 0], [0.42, 0.36, 0.38]); // abdomen
      b.add('ico1', sh(c, 0.15), [-0.32, 0.72, 0], [0.3, 0.16, 0.26]); // abdomen top
      for (let i = 0; i < 3; i++) b.add('box', sh(c, -0.4), [-0.18 - i * 0.14, 0.86 - i * 0.03, 0], [0.04, 0.03, 0.3], [0, 0, 0.3]); // stripes
      b.mirror('cone4', '#3e2723', [0.43, 0.36, 0.06], [0.03, 0.14, 0.03], [0, 0, -2.4]); // fangs
      for (let i = 0; i < 6; i++) b.add('cone4', '#4e342e', [-0.5 + i * 0.12, 0.85 - Math.abs(i - 2.5) * 0.04, (i % 2 ? 1 : -1) * 0.1], [0.025, 0.12, 0.025]); // bristles
    }),
    sacs: build((b) => {
      for (const [x, y, z, s] of [[-0.55, 0.5, 0.22, 0.1], [-0.6, 0.42, -0.16, 0.12], [-0.48, 0.32, 0.05, 0.09], [-0.22, 0.38, 0.32, 0.08], [-0.3, 0.36, -0.32, 0.09]])
        b.add('sphLo', '#fff', [x, y, z], s);
    }),
    eyes: build((b) => {
      for (const [y, z, s] of [[0.5, 0.06, 0.035], [0.5, -0.06, 0.035], [0.54, 0.12, 0.022], [0.54, -0.12, 0.022], [0.46, 0.13, 0.02], [0.46, -0.13, 0.02]]) b.add('sph', '#fff', [0.42, y, z], s);
    }),
    legsA: build((b) => legs(b, 1)),
    legsB: build((b) => legs(b, -1)),
  }));
  const { root, body } = rig(def, 0.9);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  const sacs = mesh(G.sacs, GLOW('#d4e157', 1.6), torso);
  mesh(G.eyes, GLOW('#ff1744', 3), torso);
  const la = mesh(G.legsA, VC(), body);
  const lb = mesh(G.legsB, VC(), body);
  return finish(root, {
    height: 1.0,
    walkRate: 8,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      la.position.set(s * 0.05, Math.max(0, Math.cos(st.walk)) * 0.05, 0);
      lb.position.set(-s * 0.05, Math.max(0, -Math.cos(st.walk)) * 0.05, 0);
      const since = t - (e.state.summonT ?? -9);
      const p = since >= 0 && since < 0.5 ? 1 - since / 0.5 : 0;
      sacs.scale.setScalar(1 + p * 0.25 + Math.sin(t * 3) * 0.04);
      torso.position.y = Math.abs(s) * 0.02;
    },
  });
};

// ------------------------------------------------------------------ Mossback Troll (regenerates)
FROST_MODELS.troll = (def) => {
  const c = def.color;
  const skin = '#7d9a6a';
  const G = cached('troll', () => ({
    body: build((b) => {
      b.add('ico1', skin, [0, 0.82, 0], [0.38, 0.4, 0.42], [0, 0, -0.3]); // torso
      b.add('ico', sh(skin, 0.12), [0.12, 0.66, 0], [0.26, 0.24, 0.3]); // belly
      b.add('ico', skin, [0.36, 1.02, 0], [0.16, 0.15, 0.17]); // head
      b.add('cone4', sh(skin, -0.1), [0.52, 0.98, 0], [0.07, 0.2, 0.07], [0, 0, -1.9]); // long nose
      b.mirror('cone4', '#fff8e1', [0.45, 0.92, 0.07], [0.025, 0.09, 0.025], [0, 0, -0.3]); // tusks
      b.mirror('cone4', skin, [0.3, 1.1, 0.16], [0.04, 0.14, 0.03], [1.2, 0, 0]); // ears
      b.add('box', '#5d4037', [0.02, 0.48, 0], [0.3, 0.14, 0.4]); // loincloth
      // moss & mushrooms on the back
      for (const [x, y, z, s] of [[-0.12, 1.14, 0.12, 0.17], [-0.26, 1.02, -0.14, 0.15], [0.02, 1.2, -0.08, 0.13], [-0.32, 0.86, 0.12, 0.12]])
        b.add('ico', mix(c, '#7cb342', 0.3), [x, y, z], [s, s * 0.5, s]);
      b.add('cyl6', '#efebe9', [-0.1, 1.28, 0.1], [0.025, 0.08, 0.025]);
      b.add('dome', '#e53935', [-0.1, 1.31, 0.1], [0.07, 0.05, 0.07]);
      b.add('cyl6', '#efebe9', [-0.24, 1.14, -0.15], [0.02, 0.06, 0.02]);
      b.add('dome', '#ffb300', [-0.24, 1.17, -0.15], [0.05, 0.04, 0.05]);
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.48, 1.06, 0.06], 0.03)),
    arm: build((b) => {
      b.seg('cyl6', skin, [0, 0, 0], [0.12, -0.42, 0], 0.08);
      b.add('ico', sh(skin, -0.1), [0.14, -0.5, 0], [0.1, 0.1, 0.1]);
    }),
    club: build((b) => {
      b.seg('cyl6', skin, [0, 0, 0], [0.12, -0.42, 0], 0.08);
      b.add('ico', sh(skin, -0.1), [0.14, -0.5, 0], [0.1, 0.1, 0.1]);
      b.seg('cyl6', '#6d4c41', [0.0, -0.5, 0], [0.5, -0.62, 0], 0.07); // log club
      b.add('dod', '#5d4037', [0.52, -0.62, 0], 0.11);
      b.add('ico', '#7cb342', [0.4, -0.55, 0.05], [0.06, 0.04, 0.06]);
    }),
    leg: build((b) => {
      b.seg('cyl6', sh(skin, -0.2), [0, 0, 0], [0.04, -0.42, 0], 0.1);
      b.add('box', sh(skin, -0.3), [0.08, -0.44, 0], [0.22, 0.06, 0.15]);
    }),
    glow: build((b) => {
      for (const [x, y, z] of [[-0.12, 1.2, 0.12], [-0.26, 1.08, -0.14], [0.02, 1.25, -0.08], [-0.32, 0.92, 0.12]]) b.add('oct', '#fff', [x, y + 0.05, z], 0.04);
    }),
  }));
  const { root, body } = rig(def);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  mesh(G.eyes, GLOW('#ffee58', 2.4), torso);
  const glow = mesh(G.glow, GLOW('#76ff03', 3), torso);
  const armL = mesh(G.club, VC(), torso, 0.18, 1.0, 0.38);
  const armR = mesh(G.arm, VC(), torso, 0.18, 1.0, -0.38);
  const legL = mesh(G.leg, VC(), body, -0.04, 0.44, 0.17);
  const legR = mesh(G.leg, VC(), body, -0.04, 0.44, -0.17);
  return finish(root, {
    height: 1.4,
    walkRate: 5,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      armL.rotation.z = s * 0.4 - 0.2;
      armR.rotation.z = -s * 0.45;
      legL.rotation.z = -s * 0.45;
      legR.rotation.z = s * 0.45;
      torso.position.y = Math.abs(Math.cos(st.walk)) * 0.04;
      torso.rotation.x = s * 0.06;
      glow.visible = !!e.state.regenerating;
      glow.scale.setScalar(0.8 + Math.sin(t * 8) * 0.3);
    },
  });
};

// ------------------------------------------------------------------ Rampager (charging boar)
FROST_MODELS.charger = (def) => {
  const c = def.color;
  const G = cached('charger', () => ({
    body: build((b) => {
      b.add('ico1', c, [-0.04, 0.48, 0], [0.42, 0.3, 0.3]); // body
      b.add('ico1', sh(c, -0.3), [0.14, 0.62, 0], [0.28, 0.28, 0.32]); // shoulder hump
      b.add('ico', '#ffccbc', [0.0, 0.36, 0], [0.32, 0.12, 0.22]); // belly
      for (let i = 0; i < 6; i++) b.add('cone4', '#3e2723', [0.26 - i * 0.12, 0.88 - i * 0.05, 0], [0.05, 0.2, 0.05], [0, 0, 0.6]); // mane spikes
      b.add('ico', sh(c, -0.15), [0.46, 0.5, 0], [0.2, 0.18, 0.2]); // head
      b.add('box', '#4e342e', [0.62, 0.44, 0], [0.1, 0.12, 0.15]); // snout
      b.mseg('cone5', '#fff8e1', [0.5, 0.6, 0.12], [0.56, 0.78, 0.36], 0.07); // horns (base)
      b.mseg('cone5', '#fff8e1', [0.56, 0.78, 0.36], [0.78, 0.92, 0.3], 0.045); // horns (tips)
      b.mseg('cone4', '#fff8e1', [0.64, 0.4, 0.08], [0.72, 0.54, 0.14], 0.03); // tusks
      b.add('cone4', sh(c, -0.2), [-0.46, 0.5, 0], [0.04, 0.2, 0.04], [0, 0, 1.9]); // tail
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.6, 0.52, 0.1], 0.03)),
    legsA: build((b) => {
      b.seg('cyl5', '#3e2723', [0.25, 0.34, 0.16], [0.27, 0, 0.18], 0.06);
      b.seg('cyl5', '#3e2723', [-0.25, 0.34, -0.16], [-0.27, 0, -0.18], 0.06);
    }),
    legsB: build((b) => {
      b.seg('cyl5', '#3e2723', [0.25, 0.34, -0.16], [0.27, 0, -0.18], 0.06);
      b.seg('cyl5', '#3e2723', [-0.25, 0.34, 0.16], [-0.27, 0, 0.18], 0.06);
    }),
  }));
  const { root, body } = rig(def);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  const eyes = mesh(G.eyes, GLOW('#ffab00', 2.4), torso);
  const la = mesh(G.legsA, VC(), body);
  const lb = mesh(G.legsB, VC(), body);
  return finish(root, {
    height: 0.95,
    walkRate: 6,
    reset(st) {
      st.lean = 0;
    },
    update(dt, e, t, st) {
      const dash = e.state.dash || 0;
      const k = dash === 1 ? t * 22 : st.walk;
      const s = Math.sin(k);
      la.position.set(s * (dash === 1 ? 0.03 : 0.07), Math.max(0, Math.cos(k)) * 0.05, 0);
      lb.position.set(-s * 0.07 * (dash === 1 ? 0 : 1), Math.max(0, -Math.cos(k)) * 0.05 * (dash === 1 ? 0 : 1), 0);
      st.lean = damp(st.lean, dash === 1 ? -0.25 : dash === 2 ? 0.18 : 0, 10, dt);
      torso.rotation.z = st.lean + s * 0.03;
      torso.position.y = Math.abs(s) * 0.03;
      eyes.scale.setScalar(dash ? 1.8 : 1);
    },
  });
};

// ------------------------------------------------------------------ Frostborn (ice elemental)
FROST_MODELS.frostborn = (def) => {
  const c = def.color;
  const G = cached('frostborn', () => ({
    body: build((b) => {
      b.add('oct', sh(c, -0.1), [0, 0.86, 0], [0.3, 0.42, 0.34]); // crystal torso
      b.add('oct', sh(c, 0.15), [0.06, 0.82, 0], [0.18, 0.3, 0.22]);
      b.add('oct', '#e1f5fe', [0.04, 1.28, 0], [0.13, 0.17, 0.13]); // head
      b.mirror('oct', c, [-0.02, 1.08, 0.3], [0.14, 0.18, 0.14]); // shoulders
      for (const [x, y, z, rx, rz, l] of [[-0.06, 1.2, 0.34, 0.6, 0.3, 0.32], [-0.1, 1.16, -0.34, -0.6, 0.3, 0.36], [-0.18, 1.1, 0.1, 0.3, 0.8, 0.28], [-0.14, 1.32, 0, 0, 0.4, 0.3], [-0.2, 0.9, -0.12, -0.3, 1.0, 0.24]])
        b.add('cone4', mix(c, '#ffffff', 0.4), [x, y, z], [0.05, l, 0.05], [rx, 0, rz]); // ice spikes
    }),
    core: build((b) => b.add('oct', '#fff', [0.1, 0.86, 0], [0.08, 0.12, 0.08])),
    eyes: build((b) => b.mirror('box', '#fff', [0.14, 1.3, 0.05], [0.02, 0.025, 0.04])),
    arm: build((b) => {
      b.seg('cyl5', c, [0, 0, 0], [0.06, -0.36, 0], 0.07);
      b.add('oct', mix(c, '#ffffff', 0.3), [0.08, -0.46, 0], [0.1, 0.14, 0.1]);
    }),
    leg: build((b) => {
      b.seg('cyl5', sh(c, -0.15), [0, 0, 0], [0.02, -0.46, 0], 0.09);
      b.add('oct', sh(c, -0.2), [0.04, -0.46, 0], [0.12, 0.06, 0.1]);
    }),
  }));
  const { root, body } = rig(def);
  const torso = group(body);
  mesh(G.body, VCglass(0.88), torso);
  const core = mesh(G.core, GLOW('#40c4ff', 3.2), torso);
  mesh(G.eyes, GLOW('#e1f5fe', 3), torso);
  const armL = mesh(G.arm, VC(), torso, 0.0, 1.04, 0.34);
  const armR = mesh(G.arm, VC(), torso, 0.0, 1.04, -0.34);
  const legL = mesh(G.leg, VC(), body, 0, 0.5, 0.13);
  const legR = mesh(G.leg, VC(), body, 0, 0.5, -0.13);
  return finish(root, {
    height: 1.5,
    walkRate: 5,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      legL.rotation.z = s * 0.4;
      legR.rotation.z = -s * 0.4;
      armL.rotation.z = -s * 0.35;
      armR.rotation.z = s * 0.35;
      torso.position.y = Math.abs(Math.cos(st.walk)) * 0.03;
      core.rotation.y = t * 2;
      core.scale.setScalar(1 + Math.sin(t * 4 + st.seed * 6) * 0.15);
    },
  });
};

// ------------------------------------------------------------------ Gargoyle (stone flyer)
FROST_MODELS.gargoyle = (def) => {
  const c = def.color;
  const G = cached('gargoyle', () => ({
    body: build((b) => {
      b.add('ico1', c, [0, 0.45, 0], [0.26, 0.3, 0.24], [0, 0, -0.5]); // hunched torso
      b.add('ico', sh(c, 0.1), [0.22, 0.6, 0], [0.15, 0.14, 0.14]); // head
      b.add('box', sh(c, -0.25), [0.33, 0.55, 0], [0.08, 0.07, 0.12]); // jaw
      b.mirror('cone4', sh(c, -0.35), [0.16, 0.74, 0.08], [0.035, 0.18, 0.035], [0.4, 0, 0.6]); // horns
      b.mseg('cyl4', sh(c, -0.2), [0.08, 0.32, 0.1], [0.16, 0.08, 0.14], 0.045); // crouched legs
      b.mseg('cyl4', sh(c, -0.2), [0.2, 0.42, 0.14], [0.3, 0.22, 0.12], 0.035); // arms
      b.seg('cone4', sh(c, -0.2), [-0.18, 0.32, 0], [-0.55, 0.15, 0], 0.05); // tail
      b.add('cone4', sh(c, -0.35), [-0.57, 0.14, 0], [0.06, 0.1, 0.06], [0, 0, 1.8]);
      for (const [x, y] of [[-0.05, 0.72], [-0.16, 0.66], [-0.24, 0.56]]) b.add('cone4', sh(c, -0.35), [x, y, 0], [0.03, 0.1, 0.03], [0, 0, 0.6]);
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.32, 0.64, 0.055], 0.026)),
    wing: build((b) => {
      b.seg('cyl4', sh(c, -0.3), [0, 0, 0], [-0.1, 0.12, 0.55], 0.03); // wing arm
      b.add('blade', sh(c, -0.12), [-0.05, 0.04, 0], [0.32, 1, 0.6], [0, 0.35, 0.1]);
      b.add('blade', sh(c, -0.2), [-0.15, 0.06, 0.1], [0.22, 1, 0.48], [0, 0.85, 0.1]);
    }),
  }));
  const { root, body } = rig(def, 1.1);
  const g = group(body);
  mesh(G.body, VC(), g);
  mesh(G.eyes, GLOW('#ff6d00', 2.8), g);
  const wl = mesh(G.wing, VC(), g, 0.02, 0.56, 0.12);
  const wr = mesh(G.wing, VC(), g, 0.02, 0.56, -0.12);
  wr.scale.z = -1;
  return finish(root, {
    height: 0.9,
    update(dt, e, t, st) {
      const f = Math.sin(t * 6 + st.seed * 9);
      wl.rotation.x = -0.2 - f * 0.55;
      wr.rotation.x = 0.2 + f * 0.55;
      g.position.y = -f * 0.05;
    },
  });
};

// ------------------------------------------------------------------ Sky Carrier (drops Scuttlers)
FROST_MODELS.carrier = (def) => {
  const c = def.color;
  const G = cached('carrier', () => ({
    body: build((b) => {
      b.add('ico1', c, [0, 0.72, 0], [0.55, 0.38, 0.42]); // gas sac
      b.add('ico1', sh(c, 0.18), [0.02, 0.88, 0], [0.4, 0.2, 0.3]);
      b.add('ico1', '#d7ccc8', [0.04, 0.56, 0], [0.46, 0.2, 0.34]); // pale belly
      for (let i = 0; i < 3; i++) b.add('torus', sh(c, -0.3), [0.25 - i * 0.25, 0.74, 0], [0.36 - Math.abs(i - 1) * 0.06, 0.36 - Math.abs(i - 1) * 0.06, 0.3], [0, PI / 2, 0]); // harness straps
      b.add('ico', sh(c, -0.2), [0.52, 0.62, 0], [0.16, 0.13, 0.15]); // head
      b.add('cone4', '#4e342e', [0.67, 0.58, 0], [0.04, 0.12, 0.05], [0, 0, -1.9]); // beak
      b.add('cyl6', '#5d4037', [0, 0.36, 0], [0.22, 0.06, 0.2]); // harness
      for (const [x, z] of [[0.18, 0.12], [-0.18, -0.1], [0.0, 0.16], [-0.24, 0.08]]) {
        b.seg('cone4', sh(c, -0.2), [x, 0.42, z], [x * 1.3 - 0.08, 0.2, z * 1.5], 0.035); // tentacles
      }
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.62, 0.66, 0.08], 0.03)),
    fin: build((b) => b.add('blade', sh(c, -0.1), [0, 0, 0], [0.26, 1, 0.42], [0, 0.4, 0])),
    pod: build((b) => {
      b.add('ico', '#a1887f', [0, 0, 0], [0.11, 0.13, 0.11]);
      b.add('ico', '#7a9a3a', [0.0, -0.02, 0], [0.08, 0.08, 0.08]);
      b.seg('cyl4', '#4e342e', [0, 0.12, 0], [0, 0.2, 0], 0.012);
    }),
  }));
  const { root, body } = rig(def);
  const g = group(body);
  mesh(G.body, VC(), g);
  mesh(G.eyes, GLOW('#ffd740', 2.6), g);
  const fl = mesh(G.fin, VC(), g, 0, 0.75, 0.38);
  const fr = mesh(G.fin, VC(), g, 0, 0.75, -0.38);
  fr.scale.z = -1;
  const pods = [];
  for (const [x, z] of [[0.15, 0.1], [-0.15, -0.08], [0.0, -0.14]]) pods.push(mesh(G.pod, VC(), g, x, 0.18, z));
  return finish(root, {
    height: 1.15,
    update(dt, e, t, st) {
      const f = Math.sin(t * 4 + st.seed * 7);
      fl.rotation.x = -0.1 - f * 0.4;
      fr.rotation.x = 0.1 + f * 0.4;
      g.position.y = Math.sin(t * 1.4 + st.seed * 4) * 0.05;
      g.scale.set(1 + Math.sin(t * 2.2) * 0.03, 1 - Math.sin(t * 2.2) * 0.03, 1);
      const left = e.state.pods ?? 3;
      for (let i = 0; i < pods.length; i++) {
        pods[i].visible = i < left;
        pods[i].rotation.z = Math.sin(t * 2 + i) * 0.25;
      }
    },
  });
};

// ------------------------------------------------------------------ Censer Monk (cleanser)
FROST_MODELS.purifier = (def) => {
  const c = def.color;
  const G = cached('purifier', () => ({
    body: build((b) => {
      b.add('cone6', c, [0, 0.42, 0], [0.3, 0.84, 0.3]); // robe
      b.add('cyl6', '#8d6e63', [0, 0.6, 0], [0.2, 0.06, 0.2]); // sash
      b.add('box', '#8d6e63', [0.15, 0.48, 0.05], [0.03, 0.22, 0.06]);
      b.add('ico', sh(c, -0.1), [0, 0.8, 0], [0.22, 0.12, 0.24]); // shoulders
      b.add('ico1', '#d7a77a', [0.04, 0.98, 0], [0.12, 0.13, 0.12]); // bald head
      b.add('cone5', '#b71c1c', [0.0, 1.0, 0], [0.15, 0.18, 0.15], [0, 0, 0.35]); // hood back
      b.add('box', '#fff8e1', [0.05, 0.74, 0], [0.04, 0.3, 0.06]); // stole
      b.seg('cyl4', '#d7a77a', [0.12, 0.78, 0.18], [0.3, 0.72, 0.2], 0.035); // arm
    }),
    eyes: build((b) => b.mirror('box', '#fff', [0.155, 1.0, 0.045], [0.01, 0.012, 0.03])),
    censer: build((b) => {
      b.seg('cyl4', '#9e9e9e', [0, 0, 0], [0, -0.3, 0], 0.008); // chain
      b.add('dome', '#c9a227', [0, -0.36, 0], [0.08, 0.07, 0.08]);
      b.add('dome', '#c9a227', [0, -0.36, 0], [0.08, 0.07, 0.08], [PI, 0, 0]);
      b.add('cone6', '#c9a227', [0, -0.26, 0], [0.03, 0.05, 0.03]);
    }),
    ember: build((b) => b.add('oct', '#fff', [0, -0.36, 0], 0.05)),
  }));
  const { root, body } = rig(def);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  mesh(G.eyes, GLOW('#ffd54f', 2.4), torso);
  const censer = group(torso, 0.32, 0.72, 0.2);
  mesh(G.censer, VC(), censer);
  const ember = mesh(G.ember, GLOW('#ffca28', 3.5), censer);
  return finish(root, {
    height: 1.3,
    walkRate: 5,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      torso.position.y = Math.abs(s) * 0.03;
      torso.rotation.x = s * 0.05;
      const since = t - (e.state.cleanseT ?? -9);
      const p = since >= 0 && since < 0.8 ? 1 - since / 0.8 : 0;
      censer.rotation.z = Math.sin(t * 3 + st.seed * 5) * (0.5 + p * 0.6);
      ember.scale.setScalar(1 + p * 1.6 + Math.sin(t * 13) * 0.12);
    },
  });
};

// ------------------------------------------------------------------ Rime Colossus (boss)
FROST_MODELS.boss_rime = (def) => {
  const c = mix(def.color, '#90a4ae', 0.45).getStyle();
  const ice = mix(def.color, '#ffffff', 0.45);
  const G = cached('boss_rime', () => ({
    body: build((b) => {
      b.add('dod', sh(c, -0.25), [0, 0.95, 0], [0.42, 0.46, 0.5]); // torso
      b.add('dod', sh(c, -0.05), [0.12, 0.9, 0], [0.3, 0.36, 0.42]); // chest
      b.add('box', sh(c, -0.45), [0, 0.55, 0], [0.34, 0.16, 0.44]); // belt of rock
      b.mirror('dod', '#cfd8dc', [-0.02, 1.25, 0.42], [0.22, 0.2, 0.22]); // shoulder boulders
      for (const [x, y, z, rx, rz, l] of [[-0.05, 1.42, 0.45, 0.4, 0.3, 0.5], [-0.15, 1.38, 0.35, 0.8, 0.6, 0.4], [-0.05, 1.42, -0.45, -0.4, 0.3, 0.5], [-0.15, 1.38, -0.35, -0.8, 0.6, 0.4], [-0.3, 1.25, 0, 0, 0.9, 0.55], [-0.28, 1.05, 0.15, 0.4, 1.2, 0.4], [-0.28, 1.05, -0.15, -0.4, 1.2, 0.4]])
        b.add('cone5', ice, [x, y, z], [0.07, l, 0.07], [rx, 0, rz]); // ice spikes
      b.add('dod', sh(c, -0.1), [0.22, 1.36, 0], [0.18, 0.17, 0.18]); // head
      b.add('box', '#455a64', [0.36, 1.32, 0], [0.06, 0.05, 0.2]); // mouth
      for (let i = 0; i < 5; i++) b.add('cone4', ice, [0.33, 1.22, -0.1 + i * 0.05], [0.025, 0.14, 0.025], [0, 0, PI]); // icicle beard
      b.add('cone4', ice, [0.18, 1.58, 0], [0.06, 0.22, 0.06], [0, 0, -0.2]); // crown spike
    }),
    eyes: build((b) => b.mirror('box', '#fff', [0.38, 1.4, 0.07], [0.02, 0.035, 0.06])),
    core: build((b) => {
      b.add('oct', '#fff', [0.3, 0.95, 0], [0.08, 0.13, 0.1]);
      for (const [x, y, z] of [[-0.05, 1.5, 0.45], [-0.05, 1.5, -0.45], [-0.32, 1.4, 0]]) b.add('oct', '#fff', [x, y, z], 0.04);
    }),
    arm: build((b) => {
      b.seg('cyl6', sh(c, -0.2), [0, 0, 0], [0.06, -0.5, 0], 0.13);
      b.add('dod', ice, [0.08, -0.66, 0], [0.2, 0.2, 0.2]); // ice fist
      b.add('cone4', ice, [0.1, -0.72, 0.1], [0.04, 0.16, 0.04], [0.6, 0, -0.4]);
    }),
    leg: build((b) => {
      b.seg('cyl6', sh(c, -0.35), [0, 0, 0], [0.04, -0.5, 0], 0.15);
      b.add('dod', sh(c, -0.4), [0.08, -0.52, 0], [0.22, 0.08, 0.18]);
    }),
  }));
  const { root, body } = rig(def, 0.88);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  const eyes = mesh(G.eyes, GLOW('#80d8ff', 3.2), torso);
  const core = mesh(G.core, GLOW('#40c4ff', 3), torso);
  const armL = mesh(G.arm, VC(), torso, 0.05, 1.2, 0.56);
  const armR = mesh(G.arm, VC(), torso, 0.05, 1.2, -0.56);
  const legL = mesh(G.leg, VC(), body, 0, 0.55, 0.2);
  const legR = mesh(G.leg, VC(), body, 0, 0.55, -0.2);
  return finish(root, {
    height: 1.75,
    walkRate: 3.5,
    reset(st) {
      st.breath = 0;
    },
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      legL.rotation.z = s * 0.35;
      legR.rotation.z = -s * 0.35;
      const br = e.state.breath || 0;
      st.breath = damp(st.breath, br > 0 ? 1 : 0, 6, dt);
      armL.rotation.z = -s * 0.25 - st.breath * 0.7;
      armR.rotation.z = s * 0.25 - st.breath * 0.7;
      armL.rotation.x = -st.breath * 0.4;
      armR.rotation.x = st.breath * 0.4;
      torso.rotation.z = -st.breath * 0.2 + (br > 0.85 ? 0.35 : 0) + s * 0.03;
      torso.position.y = Math.abs(Math.cos(st.walk)) * 0.03 + Math.sin(t * 1.2) * 0.015;
      core.scale.setScalar(1 + st.breath * 0.6 + Math.sin(t * 3) * 0.08);
      eyes.scale.setScalar(1 + st.breath * 0.5);
    },
  });
};
