import { build, cached, finish, GLOW, group, mesh, mix, rig, sh, VC, VCglass } from './kit.js';

/**
 * World 5 (Shattered Void) enemies: Voidling, Siphoner, Void Moth, Gob Bombardier, the Void Herald,
 * and the endless bosses' Abyssal Hydra (+ its severed heads).
 */
export const VOID_MODELS = {};
const PI = Math.PI;

// ------------------------------------------------------------------ Voidling (blinker)
VOID_MODELS.voidling = (def) => {
  const c = mix(def.color, '#9575cd', 0.45).getStyle(); // lifted so it reads against the void
  const G = cached('voidling', () => ({
    body: build((b) => {
      b.add('ico1', sh(c, -0.15), [0, 0.5, 0], [0.3, 0.3, 0.3]);
      b.add('ico', sh(c, 0.15), [0.02, 0.62, 0], [0.2, 0.14, 0.2]);
      b.add('cyl8', '#0a0612', [0.24, 0.52, 0], [0.15, 0.06, 0.15], [0, 0, PI / 2]); // eye socket
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * PI * 2;
        b.seg('cone4', sh(c, -0.2), [Math.cos(a) * 0.15, 0.32, Math.sin(a) * 0.15], [Math.cos(a) * 0.3, 0.02, Math.sin(a) * 0.3], 0.045); // tendrils
      }
    }),
    eye: build((b) => b.add('sph', '#fff', [0.27, 0.52, 0], [0.04, 0.11, 0.11])),
    rings: build((b) => {
      b.add('ring', '#fff', 0, [0.48, 0.48, 0.8], [PI / 2, 0, 0.3]);
      b.add('ring', '#fff', 0, [0.4, 0.4, 0.8], [PI / 2 + 0.9, 0.5, 0]);
    }),
  }));
  const { root, body } = rig(def);
  const g = group(body);
  mesh(G.body, VC(), g);
  const eye = mesh(G.eye, GLOW('#ff4081', 3.2), g);
  const rings = mesh(G.rings, GLOW('#7c4dff', 1.5), g, 0, 0.52, 0);
  return finish(root, {
    height: 1.0,
    update(dt, e, t, st) {
      const ch = e.state.blink || 0;
      g.position.y = 0.06 + Math.sin(t * 3 + st.seed * 6) * 0.05;
      rings.rotation.y = t * (2 + ch * 12);
      rings.rotation.x = Math.sin(t * 1.3 + st.seed) * 0.4;
      const shrink = 1 - ch * 0.45;
      g.scale.set(shrink, 1 + ch * 0.3, shrink);
      eye.scale.setScalar(1 + ch * 0.8);
    },
  });
};

// ------------------------------------------------------------------ Siphoner (gold thief)
VOID_MODELS.siphoner = (def) => {
  const c = def.color;
  const hide = '#4a6572';
  const G = cached('siphoner', () => ({
    body: build((b) => {
      b.add('ico1', hide, [0, 0.38, 0], [0.4, 0.17, 0.18]); // sleek body
      b.add('ico', sh(hide, 0.3), [0.44, 0.44, 0], [0.16, 0.1, 0.11], [0, 0, 0.2]); // head
      b.seg('cone4', '#37474f', [0.55, 0.42, 0], [0.82, 0.32, 0], 0.03); // siphon proboscis
      b.add('cyl8', '#455a64', [-0.04, 0.6, 0], [0.13, 0.05, 0.13]); // tank cap
      b.add('cyl8', '#455a64', [-0.04, 0.37, 0], [0.14, 0.04, 0.14]); // tank base
      b.seg('cone4', hide, [-0.36, 0.38, 0], [-0.75, 0.48, 0], 0.06); // tail
      b.mirror('cone4', sh(hide, 0.2), [0.42, 0.56, 0.06], [0.03, 0.12, 0.03], [0.5, 0, 0.4]); // ears
    }),
    tank: build((b) => b.add('cyl8', '#fff', [-0.04, 0.48, 0], [0.11, 0.2, 0.11])),
    glass: build((b) => b.add('cyl8', '#e0f2f1', [-0.04, 0.48, 0], [0.135, 0.22, 0.135])),
    eyes: build((b) => b.mirror('sph', '#fff', [0.54, 0.47, 0.06], 0.028)),
    legsA: build((b) => {
      b.leg(sh(hide, 0.1), 0.22, 0.3, 0.1, { reach: 0.2, knee: 0.08, r: 0.04, fwd: 0.12 });
      b.leg(sh(hide, 0.1), -0.22, 0.3, -0.1, { reach: 0.2, knee: 0.08, r: 0.04, fwd: -0.1 });
    }),
    legsB: build((b) => {
      b.leg(sh(hide, 0.1), 0.22, 0.3, -0.1, { reach: 0.2, knee: 0.08, r: 0.04, fwd: 0.12 });
      b.leg(sh(hide, 0.1), -0.22, 0.3, 0.1, { reach: 0.2, knee: 0.08, r: 0.04, fwd: -0.1 });
    }),
  }));
  const { root, body } = rig(def, 1.1);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  const tank = mesh(G.tank, GLOW(c, 2.4), torso);
  mesh(G.glass, VCglass(0.3), torso);
  mesh(G.eyes, GLOW('#ffd740', 2.6), torso);
  const la = mesh(G.legsA, VC(), body);
  const lb = mesh(G.legsB, VC(), body);
  return finish(root, {
    height: 0.85,
    walkRate: 5,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      la.position.set(s * 0.1, Math.max(0, Math.cos(st.walk)) * 0.06, 0);
      lb.position.set(-s * 0.1, Math.max(0, -Math.cos(st.walk)) * 0.06, 0);
      torso.rotation.z = s * 0.06;
      torso.position.y = Math.abs(Math.cos(st.walk)) * 0.04;
      tank.scale.y = 0.85 + Math.sin(t * 5 + st.seed * 4) * 0.12;
    },
  });
};

// ------------------------------------------------------------------ Void Moth (stealth flyer)
VOID_MODELS.voidmoth = (def) => {
  const c = mix(def.color, '#d1c4e9', 0.3).getStyle();
  const G = cached('voidmoth', () => ({
    body: build((b) => {
      b.add('ico1', sh(c, -0.1), [0, 0.5, 0], [0.22, 0.12, 0.12]); // thorax
      b.add('ico', c, [-0.22, 0.47, 0], [0.18, 0.09, 0.1], [0, 0, 0.15]); // abdomen
      b.add('ico', '#ede7f6', [0.08, 0.56, 0], [0.12, 0.08, 0.13]); // fur collar
      b.add('ico', sh(c, -0.35), [0.22, 0.52, 0], [0.07, 0.07, 0.07]); // head
      b.mseg('cyl4', '#d1c4e9', [0.25, 0.57, 0.03], [0.4, 0.72, 0.14], 0.012); // antennae
      b.mirror('leaf', '#d1c4e9', [0.4, 0.72, 0.14], [0.05, 1, 0.1], [0, -0.6, 0]);
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.27, 0.54, 0.04], 0.025)),
    wing: build((b) => {
      b.add('leaf', c, [0.06, 0, 0], [0.5, 1, 0.6], [0, -0.35, 0]); // fore wing
      b.add('leaf', sh(c, -0.25), [-0.06, -0.01, 0], [0.38, 1, 0.42], [0, -1.15, 0]); // hind wing
    }),
    spots: build((b) => {
      b.add('cyl8', '#fff', [0.12, 0.012, 0.32], [0.065, 0.01, 0.065]);
      b.add('cyl8', '#fff', [-0.14, 0.012, 0.2], [0.04, 0.01, 0.04]);
    }),
  }));
  const { root, body } = rig(def, 1.15);
  const g = group(body);
  mesh(G.body, VC(), g);
  mesh(G.eyes, GLOW('#ff80ab', 2.8), g);
  const wl = group(g, 0.04, 0.55, 0.06);
  const wr = group(g, 0.04, 0.55, -0.06);
  wr.scale.z = -1;
  mesh(G.wing, VC(), wl);
  mesh(G.wing, VC(), wr);
  mesh(G.spots, GLOW('#ea80fc', 2.6), wl);
  mesh(G.spots, GLOW('#ea80fc', 2.6), wr);
  return finish(root, {
    height: 0.9,
    update(dt, e, t, st) {
      const f = Math.sin(t * 9 + st.seed * 9);
      wl.rotation.x = -0.25 - f * 0.65;
      wr.rotation.x = 0.25 + f * 0.65;
      g.position.y = -f * 0.04 + Math.sin(t * 1.7 + st.seed) * 0.05;
      g.rotation.y = Math.sin(t * 1.1 + st.seed * 4) * 0.25;
    },
  });
};

// ------------------------------------------------------------------ Gob Bombardier (balloon flyer)
VOID_MODELS.bombardier = (def) => {
  const c = def.color;
  const G = cached('bombardier', () => ({
    balloon: build((b) => {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * PI * 2;
        b.add('ico1', i % 2 ? c : '#f5f5dc', [Math.cos(a) * 0.08, 1.05, Math.sin(a) * 0.08], [0.34, 0.38, 0.34], [0, -a, 0], 0.03);
      }
      b.add('cone8', sh(c, -0.25), [0, 0.7, 0], [0.18, 0.16, 0.18], [PI, 0, 0]); // skirt
      b.add('cyl6', '#5d4037', [0, 1.45, 0], [0.06, 0.04, 0.06]);
      b.add('leaf', '#ffca28', [-0.05, 1.5, 0], [0.08, 1, 0.24], [PI / 2, -PI / 2, 0]); // pennant
      for (const [x, z] of [[0.12, 0.12], [-0.12, 0.12], [0.12, -0.12], [-0.12, -0.12]]) b.seg('cyl4', '#3e2723', [x * 1.4, 0.72, z * 1.4], [x, 0.38, z], 0.008); // ropes
    }),
    basket: build((b) => {
      b.add('cyl6', '#8d6e63', [0, 0.28, 0], [0.17, 0.18, 0.17]);
      b.add('torus', '#5d4037', [0, 0.37, 0], [0.17, 0.17, 0.17], [PI / 2, 0, 0]);
      b.add('ico', '#8bc34a', [0.04, 0.46, 0], [0.09, 0.09, 0.09]); // goblin head
      b.mirror('cone4', '#8bc34a', [0.0, 0.48, 0.1], [0.025, 0.12, 0.025], [1.3, 0, 0]); // ears
      b.add('box', '#5d4037', [0.06, 0.5, 0], [0.04, 0.03, 0.16]); // goggle strap
      for (const [x, z] of [[0.15, 0.1], [0.1, -0.15], [-0.14, 0.12]]) b.add('sphLo', '#212121', [x, 0.14, z], 0.07); // bombs
    }),
    goggles: build((b) => b.mirror('cyl8', '#fff', [0.12, 0.5, 0.035], [0.03, 0.015, 0.03], [0, 0, PI / 2])),
    fuse: build((b) => {
      for (const [x, z] of [[0.15, 0.1], [0.1, -0.15], [-0.14, 0.12]]) b.add('oct', '#fff', [x, 0.22, z], 0.025);
    }),
  }));
  const { root, body } = rig(def, 0.95);
  const g = group(body);
  mesh(G.balloon, VC(), g);
  const basket = group(g);
  mesh(G.basket, VC(), basket);
  mesh(G.goggles, GLOW('#ffeb3b', 2.6), basket);
  const fuse = mesh(G.fuse, GLOW('#ff9100', 3.5), basket);
  return finish(root, {
    height: 1.55,
    update(dt, e, t, st) {
      g.position.y = Math.sin(t * 1.6 + st.seed * 6) * 0.06 - 0.25;
      basket.rotation.z = Math.sin(t * 2.1 + st.seed * 3) * 0.12;
      basket.rotation.x = Math.sin(t * 1.7 + st.seed) * 0.1;
      const since = t - (e.state.bombT ?? -9);
      basket.position.y = since >= 0 && since < 0.4 ? Math.sin((since / 0.4) * PI) * 0.06 : 0;
      fuse.scale.setScalar(Math.sin(t * 30 + st.seed * 7) > 0 ? 1.3 : 0.7);
    },
  });
};

// ------------------------------------------------------------------ The Void Herald (boss)
VOID_MODELS.boss_herald = (def) => {
  const c = def.color;
  const G = cached('boss_herald', () => ({
    body: build((b) => {
      b.add('cone8', c, [0, 0.85, 0], [0.42, 1.2, 0.42]); // robe
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * PI * 2 + 0.2;
        b.add('cone4', sh(c, -0.35), [Math.cos(a) * 0.36, 0.22, Math.sin(a) * 0.36], [0.08, 0.36, 0.08], [PI + Math.sin(a) * 0.35, 0, Math.cos(a) * 0.35]); // tatters
      }
      b.add('dod', sh(c, -0.15), [0, 1.36, 0], [0.3, 0.15, 0.52]); // broad shoulders
      b.mirror('dod', sh(c, -0.3), [0, 1.42, 0.42], [0.16, 0.12, 0.16]); // pauldrons
      b.mirror('cone5', '#1a0a2e', [-0.02, 1.62, 0.44], [0.07, 0.44, 0.07], [0.35, 0, 0.15]); // void spikes
      b.mirror('cone5', '#1a0a2e', [-0.1, 1.55, 0.3], [0.05, 0.32, 0.05], [0.25, 0, 0.45]);
      b.add('cone5', sh(c, -0.25), [0.02, 1.68, 0], [0.19, 0.5, 0.19], [0, 0, -0.12]); // tall pointed hood
      b.add('ico', '#05020a', [0.11, 1.58, 0], [0.11, 0.14, 0.13]); // faceless void
      for (let i = 0; i < 5; i++) b.add('cone4', '#1a0a2e', [-0.02, 1.86, -0.18 + i * 0.09], [0.03, 0.26 - Math.abs(i - 2) * 0.05, 0.03], [(i - 2) * 0.3, 0, -0.1]); // crown
      b.add('cone8', sh(c, 0.12), [0.02, 1.12, 0], [0.3, 0.3, 0.3], [PI, 0, 0]); // mantle
    }),
    eyes: build((b) => {
      b.mirror('sph', '#fff', [0.2, 1.6, 0.05], 0.035);
      b.add('oct', '#fff', [0.17, 1.74, 0], 0.03); // third eye
    }),
    hand: build((b) => {
      b.add('ico', sh(c, -0.4), [0, 0, 0], [0.12, 0.1, 0.12]);
      for (const z of [-0.06, 0, 0.06]) b.seg('cone4', '#1a0a2e', [0.06, 0, z], [0.28, -0.08, z * 1.8], 0.02); // claws
    }),
    orbs: build((b) => {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * PI * 2;
        b.add('ico1', '#fff', [Math.cos(a) * 0.75, Math.sin(a * 2) * 0.1, Math.sin(a) * 0.75], 0.07);
      }
    }),
  }));
  const { root, body } = rig(def, 0.74);
  const g = group(body);
  mesh(G.body, VC(), g);
  const eyes = mesh(G.eyes, GLOW('#e040fb', 3.4), g);
  const hl = mesh(G.hand, VC(), g, 0.45, 1.0, 0.5);
  const hr = mesh(G.hand, VC(), g, 0.45, 1.0, -0.5);
  const orbs = mesh(G.orbs, GLOW('#b388ff', 3), g, 0, 1.0, 0);
  const calm = GLOW('#e040fb', 3.4);
  const rage = GLOW('#ff1744', 4);
  const calmOrb = GLOW('#b388ff', 3);
  const rageOrb = GLOW('#ff5252', 3.2);
  return finish(root, {
    height: 2.05,
    update(dt, e, t, st, look) {
      const ch = e.state.blink || 0;
      const angry = !!e.state.enraged;
      g.position.y = 0.15 + Math.sin(t * 1.6 + st.seed) * 0.08;
      g.rotation.z = Math.sin(t * 1.1) * 0.04;
      const sq = 1 - ch * 0.35;
      g.scale.set(sq, 1 + ch * 0.25, sq);
      hl.position.y = 1.0 + Math.sin(t * 2.2) * 0.08;
      hr.position.y = 1.0 + Math.sin(t * 2.2 + PI) * 0.08;
      hl.rotation.z = Math.sin(t * 1.4) * 0.2;
      hr.rotation.z = Math.sin(t * 1.4 + 1) * 0.2;
      orbs.rotation.y = t * (angry ? 2.6 : 1.2);
      look.set(eyes, angry ? rage : calm);
      look.set(orbs, angry ? rageOrb : calmOrb);
      eyes.scale.setScalar(angry ? 1.5 + Math.sin(t * 12) * 0.15 : 1);
    },
  });
};

// ------------------------------------------------------------------ Hydra parts (shared)
function hydraHeadGeo(c) {
  return build((b) => {
    b.add('ico1', c, [0.08, 0, 0], [0.16, 0.12, 0.13]);
    b.add('cone4', sh(c, -0.15), [0.26, -0.02, 0], [0.08, 0.2, 0.09], [0, 0, -PI / 2]); // snout
    b.add('box', '#3e1f1f', [0.24, -0.07, 0], [0.14, 0.03, 0.1]); // mouth
    b.mirror('cone4', '#e0f2f1', [0.02, 0.1, 0.07], [0.025, 0.16, 0.025], [0.4, 0, 1.0]); // horns
    b.mirror('leaf', '#4db6ac', [-0.02, 0.02, 0.1], [0.06, 1, 0.16], [0.3, 0.6, 0]); // fins
    b.mirror('cone4', '#fff', [0.28, -0.1, 0.04], [0.012, 0.04, 0.012], [0, 0, PI]); // fangs
  }, 31);
}
function hydraEyesGeo() {
  return build((b) => b.mirror('sph', '#fff', [0.2, 0.05, 0.075], 0.025));
}
function neckGeo(c) {
  return build((b) => {
    b.seg('cone6', c, [0, 0, 0], [0, 0.7, 0], 0.12);
    for (let i = 0; i < 4; i++) b.add('cone4', '#4db6ac', [-0.08, 0.12 + i * 0.15, 0], [0.025, 0.08, 0.025], [0, 0, 0.9]); // neck frills
    b.add('ico', '#c5e1a5', [0.05, 0.2, 0], [0.05, 0.2, 0.07]); // throat scales
  }, 37);
}

VOID_MODELS.boss_hydra = (def) => {
  const c = def.color;
  const G = cached('boss_hydra', () => ({
    body: build((b) => {
      b.add('ico1', c, [0, 0.62, 0], [0.62, 0.4, 0.46]);
      b.add('ico1', '#c5e1a5', [0.05, 0.46, 0], [0.5, 0.2, 0.36]); // belly
      for (let i = 0; i < 6; i++) b.add('cone4', '#4db6ac', [0.3 - i * 0.16, 1.0 - Math.abs(i - 2) * 0.04, 0], [0.05, 0.22, 0.04], [0, 0, 0.5]); // back fins
      b.seg('cone6', c, [-0.5, 0.55, 0], [-1.15, 0.25, 0], 0.18); // tail
      for (const [x, z] of [[0.35, 0.34], [-0.35, -0.34], [0.35, -0.34], [-0.35, 0.34]]) b.seg('cyl6', sh(c, -0.25), [x, 0.4, z], [x + 0.05, 0, z * 1.1], 0.1); // legs
    }),
    neck: neckGeo(c),
    head: hydraHeadGeo(c),
    eyes: hydraEyesGeo(),
  }));
  const { root, body } = rig(def, 0.82);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  const necks = [];
  const eyeMat = GLOW('#ffea00', 3.2);
  const base = [
    [0.48, 0.82, 0, 0, -0.55],
    [0.4, 0.86, 0.18, 0.3, -0.45],
    [0.4, 0.86, -0.18, -0.3, -0.45],
    [0.28, 0.9, 0.3, 0.5, -0.25],
    [0.28, 0.9, -0.3, -0.5, -0.25],
  ];
  for (const [x, y, z, rx, rz] of base) {
    const n = group(torso, x, y, z);
    n.rotation.set(rx, 0, rz);
    mesh(G.neck, VC(), n);
    const h = group(n, 0, 0.72, 0);
    h.rotation.z = -rz - 0.2;
    h.scale.setScalar(1.6);
    mesh(G.head, VC(), h);
    mesh(G.eyes, eyeMat, h);
    necks.push({ n, h, rx, rz });
  }
  // the order in which heads are severed (outer first)
  const order = [4, 3, 2, 1, 0];
  return finish(root, {
    height: 1.75,
    walkRate: 3.5,
    update(dt, e, t, st) {
      const heads = e.state.heads ?? 5;
      for (let i = 0; i < 5; i++) {
        const k = necks[order[i]];
        k.n.visible = i >= 5 - heads;
        const w = t * 1.6 + order[i] * 1.3 + st.seed * 4;
        k.n.rotation.z = k.rz + Math.sin(w) * 0.18;
        k.n.rotation.x = k.rx + Math.cos(w * 0.8) * 0.12;
        k.h.rotation.y = Math.sin(w * 1.3) * 0.35;
      }
      torso.position.y = Math.abs(Math.sin(st.walk)) * 0.03;
      torso.rotation.z = Math.sin(st.walk) * 0.03;
    },
  });
};

VOID_MODELS.hydra_head = (def) => {
  const c = def.color;
  const G = cached('hydra_head', () => ({
    body: build((b) => {
      for (let i = 0; i < 4; i++) b.add('ico1', i % 2 ? c : sh(c, -0.15), [-i * 0.22, 0.2 + (i === 0 ? 0.04 : 0), 0], [0.18 - i * 0.025, 0.15 - i * 0.02, 0.16 - i * 0.025]);
      b.add('ico', '#3e1f1f', [0.12, 0.2, 0], [0.06, 0.1, 0.12]); // severed stump
      for (let i = 0; i < 3; i++) b.add('cone4', '#4db6ac', [-i * 0.22, 0.36 - i * 0.02, 0], [0.025, 0.1, 0.02], [0, 0, 0.5]);
    }),
    neck: neckGeo(c),
    head: hydraHeadGeo(c),
    eyes: hydraEyesGeo(),
  }));
  const { root, body } = rig(def, 1.2);
  const torso = group(body);
  const crawl = mesh(G.body, VC(), torso);
  const n = group(torso, 0.05, 0.25, 0);
  n.rotation.z = -0.9;
  mesh(G.neck, VC(), n);
  const h = group(n, 0, 0.72, 0);
  h.rotation.z = 0.6;
  h.scale.setScalar(1.4);
  mesh(G.head, VC(), h);
  mesh(G.eyes, GLOW('#ffea00', 3), h);
  return finish(root, {
    height: 0.95,
    walkRate: 5,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      crawl.position.z = 0;
      torso.rotation.y = s * 0.15;
      n.rotation.z = -0.9 + Math.sin(t * 2 + st.seed * 4) * 0.12;
      h.rotation.y = Math.sin(t * 2.6 + st.seed) * 0.3;
      torso.position.y = Math.abs(s) * 0.03;
    },
  });
};
