import { build, cached, damp, ETHER, finish, GLOW, group, mesh, mix, rig, sh, VC } from './kit.js';

/**
 * World 1 (Verdant Vale) enemies: Scuttler, Skitter, Bramble Brute, Gnatling, Wisp, Bulwark,
 * Mender, Grave Ghoul and the Thornback Behemoth.
 * All models face +X, feet at y = 0, authored in kit model units (see kit.js).
 */
export const VALE_MODELS = {};
const PI = Math.PI;

// ------------------------------------------------------------------ Scuttler (husk beetle)
VALE_MODELS.scuttler = (def) => {
  const c = def.color;
  const G = cached('scuttler', () => ({
    body: build((b) => {
      b.add('ico', sh(c, -0.18), [0, 0.2, 0], [0.5, 0.14, 0.36]); // underside
      b.add('dome', c, [-0.05, 0.22, 0], [0.55, 0.36, 0.4]); // shell
      b.add('box', sh(c, -0.25), [-0.05, 0.5, 0], [0.9, 0.025, 0.03]); // elytra split
      b.mirror('dome', sh(c, 0.08), [-0.12, 0.3, 0.14], [0.28, 0.18, 0.14]); // shell highlights
      b.add('ico', sh(c, -0.3), [0.46, 0.26, 0], [0.2, 0.15, 0.19]); // head
      b.mirror('cone4', '#2b2b1a', [0.66, 0.2, 0.08], [0.04, 0.16, 0.04], [0, 0, -PI / 2 - 0.3]); // mandibles
      b.mseg('cyl4', '#2b2b1a', [0.55, 0.36, 0.06], [0.78, 0.6, 0.18], 0.012); // antennae
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.6, 0.31, 0.1], 0.045)),
    legsA: build((b) => {
      b.leg('#33301f', 0.22, 0.2, 0.25, { fwd: 0.12 });
      b.leg('#33301f', 0, 0.2, -0.28, {});
      b.leg('#33301f', -0.22, 0.2, 0.25, { fwd: -0.12 });
    }),
    legsB: build((b) => {
      b.leg('#33301f', 0.22, 0.2, -0.25, { fwd: 0.12 });
      b.leg('#33301f', 0, 0.2, 0.28, {});
      b.leg('#33301f', -0.22, 0.2, -0.25, { fwd: -0.12 });
    }),
  }));
  const { root, body } = rig(def);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  mesh(G.eyes, GLOW('#fff59d', 2.2), torso);
  const la = mesh(G.legsA, VC(), body);
  const lb = mesh(G.legsB, VC(), body);
  return finish(root, {
    height: 0.6,
    walkRate: 9,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      la.position.set(s * 0.06, Math.max(0, Math.cos(st.walk)) * 0.05, 0);
      lb.position.set(-s * 0.06, Math.max(0, -Math.cos(st.walk)) * 0.05, 0);
      torso.position.y = Math.abs(s) * 0.025;
      torso.rotation.x = s * 0.06;
    },
  });
};

// ------------------------------------------------------------------ Skitter (sprinting lizard)
VALE_MODELS.runner = (def) => {
  const c = def.color;
  const G = cached('runner', () => ({
    body: build((b) => {
      b.add('ico', c, [0, 0.32, 0], [0.42, 0.2, 0.22]); // torso
      b.add('ico', sh(c, 0.2), [0.02, 0.25, 0], [0.36, 0.1, 0.17]); // belly
      b.add('ico', c, [0.42, 0.42, 0], [0.21, 0.14, 0.15], [0, 0, 0.25]); // head
      b.add('cone4', sh(c, -0.1), [0.62, 0.38, 0], [0.09, 0.18, 0.09], [0, 0, -PI / 2]); // snout
      for (let i = 0; i < 5; i++) b.add('cone4', '#d84315', [0.25 - i * 0.12, 0.52 - i * 0.015, 0], [0.05, 0.14, 0.04]); // crest
      b.mirror('leaf', '#e64a19', [0.38, 0.5, 0.08], [0.1, 1, 0.16], [0.4, 0, 0.3]); // frills
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.52, 0.48, 0.09], 0.045)),
    tail: build((b) => {
      b.add('cone4', c, [-0.32, 0, 0], [0.12, 0.66, 0.1], [0, 0, PI / 2]);
      b.add('cone4', '#d84315', [-0.2, 0.08, 0], [0.04, 0.1, 0.03]);
    }),
    legsA: build((b) => {
      b.leg(sh(c, -0.25), 0.22, 0.28, 0.15, { reach: 0.22, knee: 0.06, r: 0.05, fwd: 0.1 });
      b.leg(sh(c, -0.25), -0.22, 0.28, -0.15, { reach: 0.22, knee: 0.06, r: 0.055, fwd: -0.06 });
    }),
    legsB: build((b) => {
      b.leg(sh(c, -0.25), 0.22, 0.28, -0.15, { reach: 0.22, knee: 0.06, r: 0.05, fwd: 0.1 });
      b.leg(sh(c, -0.25), -0.22, 0.28, 0.15, { reach: 0.22, knee: 0.06, r: 0.055, fwd: -0.06 });
    }),
  }));
  const { root, body } = rig(def);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  mesh(G.eyes, GLOW('#ffcc80', 2), torso);
  const tail = mesh(G.tail, VC(), torso, -0.36, 0.3, 0);
  const la = mesh(G.legsA, VC(), body);
  const lb = mesh(G.legsB, VC(), body);
  return finish(root, {
    height: 0.6,
    walkRate: 5,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      torso.rotation.y = s * 0.18;
      torso.position.y = Math.abs(Math.cos(st.walk)) * 0.03;
      tail.rotation.y = -s * 0.45;
      la.position.set(s * 0.1, Math.max(0, Math.cos(st.walk)) * 0.06, 0);
      lb.position.set(-s * 0.1, Math.max(0, -Math.cos(st.walk)) * 0.06, 0);
    },
  });
};

// ------------------------------------------------------------------ Bramble Brute
VALE_MODELS.brute = (def) => {
  const c = def.color;
  const G = cached('brute', () => ({
    body: build((b) => {
      b.add('ico1', c, [0, 0.78, 0], [0.4, 0.38, 0.42], [0, 0, -0.35]); // hunched torso
      b.add('ico', sh(c, 0.1), [0.14, 0.7, 0], [0.26, 0.26, 0.3], [0, 0, -0.3]); // chest
      b.add('ico', sh(c, -0.08), [0.36, 0.86, 0], [0.17, 0.16, 0.18]); // head
      b.add('box', sh(c, -0.2), [0.47, 0.8, 0], [0.08, 0.06, 0.18]); // jaw
      b.mirror('cone4', '#e8dcc0', [0.5, 0.88, 0.09], [0.03, 0.1, 0.03], [0, 0, -0.4]); // tusks
      // bark plates & brambles on the back
      for (const [x, y, z, s] of [[-0.12, 1.08, 0.12, 0.17], [-0.2, 1.0, -0.16, 0.15], [0.05, 1.12, -0.05, 0.14], [-0.3, 0.86, 0.1, 0.13]])
        b.add('dod', sh(c, -0.12), [x, y, z], s);
      for (const [x, y, z, rx] of [[-0.08, 1.22, 0.1, 0.3], [-0.24, 1.12, -0.12, -0.4], [0.08, 1.24, -0.1, -0.2], [-0.32, 1.0, 0.16, 0.6]])
        b.add('cone4', '#3e2a1e', [x, y, z], [0.03, 0.18, 0.03], [rx, 0, 0.4]);
      b.mirror('ico', '#7cb342', [0.12, 1.06, 0.22], [0.11, 0.07, 0.1]); // moss on shoulders
      b.add('ico', '#8bc34a', [-0.2, 1.12, 0.02], [0.1, 0.06, 0.12]);
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.5, 0.92, 0.07], 0.04)),
    arm: build((b) => {
      b.seg('cyl6', c, [0, 0, 0], [0.12, -0.4, 0], 0.09);
      b.add('ico', sh(c, -0.1), [0.14, -0.5, 0], [0.13, 0.12, 0.12]); // fist
      b.add('cone4', '#3e2a1e', [0.08, -0.15, 0], [0.025, 0.12, 0.025], [0, 0, 1.1]);
    }),
    leg: build((b) => {
      b.seg('cyl6', sh(c, -0.15), [0, 0, 0], [0.02, -0.38, 0], 0.1);
      b.add('box', sh(c, -0.25), [0.06, -0.4, 0], [0.2, 0.06, 0.14]);
    }),
  }));
  const { root, body } = rig(def);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  mesh(G.eyes, GLOW('#ffab40', 2.4), torso);
  const armL = mesh(G.arm, VC(), torso, 0.22, 0.98, 0.36);
  const armR = mesh(G.arm, VC(), torso, 0.22, 0.98, -0.36);
  const legL = mesh(G.leg, VC(), body, -0.05, 0.42, 0.16);
  const legR = mesh(G.leg, VC(), body, -0.05, 0.42, -0.16);
  return finish(root, {
    height: 1.35,
    walkRate: 5,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      armL.rotation.z = s * 0.5 - 0.1;
      armR.rotation.z = -s * 0.5 - 0.1;
      legL.rotation.z = -s * 0.45;
      legR.rotation.z = s * 0.45;
      torso.position.y = Math.abs(Math.cos(st.walk)) * 0.04;
      torso.rotation.x = s * 0.05;
    },
  });
};

// ------------------------------------------------------------------ Gnatling (buzzing pest)
VALE_MODELS.swarmling = (def) => {
  const c = def.color;
  const G = cached('swarmling', () => ({
    body: build((b) => {
      b.add('ico', '#3a3a1a', [0.12, 0, 0], [0.13, 0.12, 0.12]); // thorax
      b.add('ico', c, [-0.12, -0.02, 0], [0.17, 0.12, 0.12], [0, 0, 0.3]); // abdomen
      b.add('ico', '#2a2a14', [-0.16, 0.0, 0], [0.06, 0.125, 0.125], [0, 0, 0.3]); // stripe
      b.add('ico', '#2a2a14', [0.26, 0.02, 0], [0.08, 0.08, 0.08]); // head
      b.add('cone4', '#2a2a14', [0.36, -0.03, 0], [0.015, 0.1, 0.015], [0, 0, -2]); // stinger-nose
      b.mseg('cyl4', '#2a2a14', [0.1, -0.08, 0.05], [0.14, -0.26, 0.1], 0.012);
      b.mseg('cyl4', '#2a2a14', [0.0, -0.08, 0.05], [-0.04, -0.26, 0.12], 0.012);
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.3, 0.05, 0.05], 0.035)),
    wing: build((b) => b.add('leaf', '#ffffff', [0, 0, 0], [0.22, 1, 0.34], [0, 0.3, 0])),
  }));
  const { root, body } = rig(def, 1.5);
  const hover = group(body, 0, 0.55, 0);
  mesh(G.body, VC(), hover);
  mesh(G.eyes, GLOW('#ff5252', 2.2), hover);
  const wingMat = ETHER('#e0f7fa', 0.45, 0.6);
  const wl = mesh(G.wing, wingMat, hover, 0.08, 0.08, 0.04);
  const wr = mesh(G.wing, wingMat, hover, 0.08, 0.08, -0.04);
  wr.scale.z = -1;
  return finish(root, {
    height: 0.9,
    update(dt, e, t, st) {
      const f = Math.sin(t * 55 + st.seed * 10) * 0.6;
      wl.rotation.x = -0.25 + f;
      wr.rotation.x = 0.25 - f;
      hover.position.y = 0.55 + Math.sin(t * 7 + st.seed * 6) * 0.06;
      hover.rotation.z = Math.sin(t * 5 + st.seed * 3) * 0.12;
    },
  });
};

// ------------------------------------------------------------------ Wisp (drifting spirit, flyer)
VALE_MODELS.wisp = (def) => {
  const c = def.color;
  const G = cached('wisp', () => ({
    core: build((b) => b.add('ico1', '#fff', 0, 0.2)),
    shell: build((b) => {
      b.add('ico1', '#fff', 0, 0.34);
      b.add('cone6', '#fff', [-0.4, 0, 0], [0.24, 0.6, 0.24], [0, 0, PI / 2]); // flame tail
    }),
    sparks: build((b) => {
      b.add('oct', '#fff', [0.5, 0.05, 0], 0.06);
      b.add('oct', '#fff', [-0.25, 0.1, 0.43], 0.05);
      b.add('oct', '#fff', [-0.25, -0.1, -0.43], 0.05);
    }),
  }));
  const { root, body } = rig(def);
  const g = group(body, 0, 0.5, 0);
  const core = mesh(G.core, GLOW(mix(c, '#ffffff', 0.5).getStyle(), 3), g);
  const shell = mesh(G.shell, ETHER(c, 0.42, 1.2), g);
  const orbit = mesh(G.sparks, GLOW(c, 3), g);
  return finish(root, {
    height: 1.0,
    update(dt, e, t, st) {
      const p = 1 + Math.sin(t * 6 + st.seed * 9) * 0.12;
      core.scale.setScalar(p);
      shell.scale.set(1 + Math.sin(t * 9) * 0.06, 1 / p, 1 / p);
      orbit.rotation.y = t * 2.6 + st.seed * 6;
      orbit.rotation.z = Math.sin(t * 1.3) * 0.4;
      g.position.y = 0.5 + Math.sin(t * 2.2 + st.seed * 5) * 0.06;
    },
  });
};

// ------------------------------------------------------------------ Bulwark (shield-bearer)
VALE_MODELS.shieldbearer = (def) => {
  const c = def.color;
  const G = cached('shieldbearer', () => ({
    body: build((b) => {
      b.add('box', c, [0, 0.72, 0], [0.32, 0.38, 0.4]); // breastplate
      b.add('box', sh(c, -0.2), [0, 0.5, 0], [0.28, 0.12, 0.36]); // belt
      b.mirror('dome', sh(c, 0.1), [0, 0.88, 0.22], [0.15, 0.13, 0.13]); // pauldrons
      b.add('dome', sh(c, 0.05), [0.02, 0.96, 0], [0.16, 0.2, 0.15]); // helm
      b.add('box', '#263238', [0.15, 1.02, 0], [0.04, 0.035, 0.2]); // visor slit
      b.add('cone4', '#b71c1c', [-0.02, 1.2, 0], [0.04, 0.14, 0.04]); // plume
      b.add('box', '#37474f', [0.36, 0.62, 0], [0.06, 0.74, 0.58]); // tower shield
      b.add('box', '#cfd8dc', [0.395, 0.62, 0], [0.02, 0.6, 0.44]); // shield face
      b.add('oct', '#ffd54f', [0.41, 0.68, 0], [0.04, 0.12, 0.09]); // emblem
    }),
    visor: build((b) => b.add('box', '#fff', [0.17, 1.02, 0], [0.02, 0.025, 0.16])),
    leg: build((b) => {
      b.seg('box', sh(c, -0.25), [0, 0, 0], [0, -0.42, 0], [0.12, 1, 0.12]);
      b.add('box', '#37474f', [0.05, -0.44, 0], [0.2, 0.06, 0.13]);
    }),
    barrier: build((b) => b.add('ico1', '#fff', 0, [0.25, 0.62, 0.55])),
  }));
  const { root, body } = rig(def);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  mesh(G.visor, GLOW('#80d8ff', 2.4), torso);
  const legL = mesh(G.leg, VC(), body, 0, 0.45, 0.11);
  const legR = mesh(G.leg, VC(), body, 0, 0.45, -0.11);
  const barrier = mesh(G.barrier, ETHER('#7fdcff', 0.35, 1.6), torso, 0.48, 0.66, 0);
  return finish(root, {
    height: 1.35,
    walkRate: 6,
    reset(st) {
      st.b = 1;
    },
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      legL.rotation.z = s * 0.4;
      legR.rotation.z = -s * 0.4;
      torso.position.y = Math.abs(Math.cos(st.walk)) * 0.03;
      const frac = e.maxShield > 0 ? e.shield / e.maxShield : 0;
      st.b = damp(st.b, frac > 0 ? 0.55 + frac * 0.45 : 0, 10, dt);
      barrier.visible = st.b > 0.03;
      const flick = e.state.shieldCharging ? 0.85 + Math.sin(t * 30) * 0.15 : 1;
      barrier.scale.set(st.b, st.b * flick, st.b);
      barrier.rotation.x = t * 0.8;
    },
  });
};

// ------------------------------------------------------------------ Mender (healer shaman)
VALE_MODELS.shaman = (def) => {
  const c = def.color;
  const G = cached('shaman', () => ({
    body: build((b) => {
      b.add('cone6', c, [0, 0.42, 0], [0.3, 0.84, 0.3]); // robe
      b.add('cone6', sh(c, -0.18), [0, 0.07, 0], [0.33, 0.14, 0.33], [PI, 0, 0]); // hem
      b.add('ico', '#8d6e63', [0, 0.74, 0], [0.22, 0.12, 0.24]); // mantle
      b.add('cone5', '#6d4c41', [-0.02, 1.0, 0], [0.16, 0.34, 0.16], [0, 0, 0.15]); // hood
      b.add('box', '#efebe9', [0.11, 0.9, 0], [0.04, 0.13, 0.13]); // bone mask
      for (const [z, col] of [[0.12, '#ffca28'], [-0.12, '#29b6f6'], [0, '#ef5350']])
        b.add('leaf', col, [-0.08, 1.0, z], [0.05, 1, 0.18], [0.3, PI, 0.9]); // feathers
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.135, 0.93, 0.035], 0.022)),
    staff: build((b) => {
      b.seg('cyl5', '#5d4037', [0, -0.85, 0], [0, 0.35, 0], 0.03);
      b.add('torus', '#8d6e63', [0, 0.42, 0], [0.09, 0.09, 0.09]);
      b.add('leaf', '#81c784', [0, 0.2, 0.02], [0.05, 1, 0.12], [0, 0, 0.5]);
    }),
    orb: build((b) => b.add('ico1', '#fff', 0, 0.075)),
  }));
  const { root, body } = rig(def);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  mesh(G.eyes, GLOW('#b9f6ca', 2.6), torso);
  const staff = group(torso, 0.14, 0.82, 0.26);
  mesh(G.staff, VC(), staff);
  const orb = mesh(G.orb, GLOW('#69f0ae', 3), staff, 0, 0.42, 0);
  return finish(root, {
    height: 1.35,
    walkRate: 5,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      torso.rotation.x = s * 0.07;
      torso.position.y = Math.abs(s) * 0.03;
      const since = t - (e.state.healT ?? -9);
      const pulse = since >= 0 && since < 0.7 ? 1 - since / 0.7 : 0;
      orb.scale.setScalar(1 + pulse * 1.4 + Math.sin(t * 4) * 0.08);
      staff.rotation.z = -0.15 + pulse * 0.5 + s * 0.05;
    },
  });
};

// ------------------------------------------------------------------ Grave Ghoul (revives once)
VALE_MODELS.ghoul = (def) => {
  const c = def.color;
  const G = cached('ghoul', () => ({
    body: build((b) => {
      b.add('ico', c, [0, 0.62, 0], [0.22, 0.28, 0.2], [0, 0, -0.5]); // gaunt torso
      for (let i = 0; i < 3; i++) b.add('box', sh(c, -0.25), [0.1, 0.6 - i * 0.07, 0], [0.02, 0.025, 0.3]); // ribs
      b.add('ico', sh(c, 0.06), [0.28, 0.76, 0], [0.13, 0.12, 0.12]); // skull
      b.add('box', '#3b2f2f', [0.38, 0.7, 0], [0.06, 0.05, 0.12]); // jaw
      b.add('cone4', '#5d4037', [-0.05, 0.36, 0], [0.2, 0.22, 0.2], [PI, 0, 0]); // tattered loincloth
      b.add('ico', '#4e5b31', [-0.08, 0.9, 0.05], [0.08, 0.05, 0.1]); // grave moss
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.37, 0.79, 0.055], 0.03)),
    arm: build((b) => {
      b.seg('cyl4', c, [0, 0, 0], [0.18, -0.3, 0], 0.045);
      b.seg('cyl4', c, [0.18, -0.3, 0], [0.32, -0.42, 0], 0.035);
      for (const z of [-0.03, 0, 0.03]) b.seg('cone4', '#e0e0d0', [0.32, -0.42, z], [0.4, -0.52, z * 1.6], 0.012);
    }),
    leg: build((b) => {
      b.seg('cyl4', sh(c, -0.12), [0, 0, 0], [0.1, -0.2, 0], 0.05);
      b.seg('cyl4', sh(c, -0.12), [0.1, -0.2, 0], [0, -0.4, 0], 0.04);
    }),
  }));
  const { root, body } = rig(def);
  const pose = group(body);
  const torso = group(pose);
  mesh(G.body, VC(), torso);
  mesh(G.eyes, GLOW('#76ff03', 2.6), torso);
  const armL = mesh(G.arm, VC(), torso, 0.15, 0.78, 0.18);
  const armR = mesh(G.arm, VC(), torso, 0.15, 0.78, -0.18);
  const legL = mesh(G.leg, VC(), pose, -0.02, 0.42, 0.1);
  const legR = mesh(G.leg, VC(), pose, -0.02, 0.42, -0.1);
  return finish(root, {
    height: 1.05,
    walkRate: 6,
    reset(st) {
      st.fall = 0;
    },
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      const down = e.state.reviving > 0.2 ? 1 : 0;
      st.fall = damp(st.fall, down, down ? 9 : 4, dt);
      pose.rotation.z = st.fall * 1.45;
      pose.position.y = st.fall * 0.12;
      pose.position.x = -st.fall * 0.35;
      armL.rotation.z = s * 0.4 + Math.sin(t * 3) * 0.1 - st.fall * 0.8;
      armR.rotation.z = -s * 0.4 + Math.cos(t * 3) * 0.1 - st.fall * 0.8;
      legL.rotation.z = -s * 0.5;
      legR.rotation.z = s * 0.5;
      torso.rotation.y = Math.sin(t * 2 + st.seed * 5) * 0.15;
      torso.position.y = Math.abs(Math.cos(st.walk)) * 0.03;
    },
  });
};

// ------------------------------------------------------------------ Thornback Behemoth (boss)
VALE_MODELS.boss_thornback = (def) => {
  const c = def.color;
  const G = cached('boss_thornback', () => ({
    body: build((b) => {
      b.add('ico1', sh(c, -0.05), [0, 0.62, 0], [0.75, 0.42, 0.5]); // belly/body
      b.add('dome', sh(c, -0.12), [-0.05, 0.72, 0], [0.82, 0.5, 0.56]); // carapace
      b.add('torus', '#5d4037', [-0.05, 0.72, 0], [0.8, 0.55, 0.45], [PI / 2, 0, 0]); // carapace rim
      // thorns: rows of spikes along the back
      let seed = 3;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 26; i++) {
        const a = rnd() * PI * 2;
        const r = 0.25 + rnd() * 0.5;
        const x = Math.cos(a) * r * 0.85 - 0.05;
        const z = Math.sin(a) * r * 0.55;
        const y = 0.72 + Math.sqrt(Math.max(0, 1 - (x / 0.82) ** 2 - (z / 0.56) ** 2)) * 0.48;
        b.add('cone4', mix('#d7ccc8', '#6d4c41', rnd() * 0.5), [x, y + 0.07, z], [0.05, 0.22 + rnd() * 0.12, 0.05], [z * 0.9, 0, -x * 0.6]);
      }
      for (const [x, z, s] of [[0.2, 0.2, 0.18], [-0.35, -0.15, 0.2], [-0.1, 0.32, 0.12], [0.35, -0.2, 0.14]])
        b.add('ico', '#7cb342', [x, 1.05 - Math.abs(x) * 0.3, z], [s, s * 0.45, s]); // moss
      b.add('ico', sh(c, -0.2), [0.7, 0.5, 0], [0.24, 0.2, 0.3]); // neck
    }),
    head: build((b) => {
      b.add('ico1', sh(c, -0.02), [0.18, 0, 0], [0.26, 0.2, 0.24]);
      b.add('box', sh(c, -0.25), [0.32, -0.1, 0], [0.24, 0.08, 0.26]); // jaw
      b.mirror('cone4', '#efebe9', [0.08, 0.16, 0.16], [0.05, 0.3, 0.05], [0.5, 0, 0.6]); // horns
      b.add('cone4', '#efebe9', [0.42, 0.06, 0], [0.04, 0.16, 0.04], [0, 0, -1.2]); // nose horn
      b.mirror('cone4', '#fff', [0.38, -0.05, 0.09], [0.02, 0.06, 0.02], [0, 0, PI]); // fangs
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.36, 0.07, 0.12], 0.04)),
    tail: build((b) => {
      b.seg('cone6', sh(c, -0.1), [0, 0, 0], [-0.55, -0.15, 0], 0.16);
      b.add('dod', '#5d4037', [-0.58, -0.17, 0], 0.13);
      for (const r of [0, 2.1, 4.2]) b.add('cone4', '#d7ccc8', [-0.58 + Math.cos(r) * 0.02, -0.17 + Math.sin(r) * 0.12, Math.cos(r) * 0.12], [0.03, 0.12, 0.03], [Math.cos(r), 0, Math.sin(r)]);
    }),
    legs: build((b) => {
      for (const [x, z] of [[0.42, 0.36], [-0.42, -0.36]]) {
        b.seg('cyl6', sh(c, -0.18), [x, 0.5, z], [x + 0.02, 0.05, z * 1.05], 0.13);
        b.add('cyl6', '#3e2723', [x + 0.04, 0.04, z * 1.05], [0.16, 0.08, 0.16]);
      }
    }),
    legs2: build((b) => {
      for (const [x, z] of [[0.42, -0.36], [-0.42, 0.36]]) {
        b.seg('cyl6', sh(c, -0.18), [x, 0.5, z], [x + 0.02, 0.05, z * 1.05], 0.13);
        b.add('cyl6', '#3e2723', [x + 0.04, 0.04, z * 1.05], [0.16, 0.08, 0.16]);
      }
    }),
    bloom: build((b) => {
      for (const [x, z] of [[0.18, 0.24], [-0.36, -0.1], [-0.12, 0.34], [0.34, -0.22], [0, -0.3]]) b.add('oct', '#fff', [x, 1.12 - Math.abs(x) * 0.3, z], 0.05);
    }),
  }));
  const { root, body } = rig(def, 0.82);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  const head = group(torso, 0.82, 0.55, 0);
  mesh(G.head, VC(), head);
  const eyes = mesh(G.eyes, GLOW('#ff3d00', 3), head);
  const tail = mesh(G.tail, VC(), torso, -0.75, 0.6, 0);
  const la = mesh(G.legs, VC(), body);
  const lb = mesh(G.legs2, VC(), body);
  const bloom = mesh(G.bloom, GLOW('#b2ff59', 2.5), torso);
  return finish(root, {
    height: 1.35,
    walkRate: 4,
    reset(st) {
      st.roar = 0;
    },
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      la.position.set(s * 0.06, Math.max(0, Math.cos(st.walk)) * 0.05, 0);
      lb.position.set(-s * 0.06, Math.max(0, -Math.cos(st.walk)) * 0.05, 0);
      const breathe = Math.sin(t * 1.6);
      torso.scale.set(1, 1 + breathe * 0.025, 1 + breathe * 0.015);
      torso.rotation.z = s * 0.025;
      const roarTarget = e.state.roar > 0 ? 1 : t - (e.state.roarT ?? -9) < 0.6 ? 1 : 0;
      st.roar = damp(st.roar, roarTarget, 8, dt);
      head.rotation.z = st.roar * 0.55 + Math.sin(t * 0.9) * 0.06;
      head.rotation.y = Math.sin(t * 0.7 + st.seed * 4) * 0.2 * (1 - st.roar);
      tail.rotation.y = Math.sin(t * 1.4) * 0.3;
      const fury = (e.state.phase || 0) >= 1 ? 1 : 0;
      eyes.scale.setScalar(1 + st.roar * 0.6 + fury * 0.4);
      bloom.visible = !!e.state.regenerating;
      bloom.scale.setScalar(1 + Math.sin(t * 5) * 0.2);
    },
  });
};
