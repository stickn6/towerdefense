import { AURA, build, cached, damp, finish, GLOW, group, mesh, mix, rig, sh, UNIT, VC, VCmetal } from './kit.js';

/**
 * World 2 (Sunscorch Dunes) enemies: Blobber, Blobling, Shade, Ironhide, Runeward, Tunneler,
 * Harpy, Lantern Bearer, Dune Shellback and the Dune Wyrm.
 */
export const DUNES_MODELS = {};
const PI = Math.PI;

// ------------------------------------------------------------------ oozes
function ooze(key, def, big) {
  const c = def.color;
  const G = cached(key, () => ({
    body: build((b) => {
      b.add('ico1', c, [0, 0.38, 0], [0.48, 0.4, 0.46]);
      b.add('ico1', sh(c, 0.25), [0.05, 0.6, 0.05], [0.24, 0.14, 0.22]); // glossy top
      b.add('ico', sh(c, -0.2), [0, 0.08, 0], [0.5, 0.1, 0.48]); // puddle base
      for (const [x, z] of [[0.3, 0.3], [-0.32, 0.22], [-0.2, -0.34], [0.28, -0.28]]) b.add('cone4', c, [x, 0.12, z], [0.07, 0.2, 0.07], [PI, 0, 0]); // drips
      if (big) for (const [x, y, z, s] of [[-0.12, 0.45, 0.2, 0.07], [0.1, 0.32, -0.25, 0.06], [-0.25, 0.55, -0.05, 0.05]]) b.add('ico', sh(c, 0.4), [x, y, z], s); // bubbles
    }),
    eyes: build((b) => {
      if (big) b.mirror('sph', '#fff', [0.38, 0.5, 0.13], 0.085);
      else b.add('sph', '#fff', [0.38, 0.45, 0], 0.11);
    }),
    pupils: build((b) => {
      if (big) b.mirror('sph', '#1a0a20', [0.45, 0.5, 0.13], 0.045);
      else b.add('sph', '#1a0a20', [0.47, 0.45, 0], 0.055);
    }),
    core: build((b) => b.add('oct', '#fff', [-0.05, 0.36, 0], big ? 0.14 : 0.1)),
  }));
  const { root, body } = rig(def);
  const blob = group(body);
  mesh(G.body, VC(), blob);
  mesh(G.eyes, VC(), blob);
  mesh(G.pupils, VC(), blob);
  const core = mesh(G.core, GLOW(mix(c, '#ffffff', 0.4).getStyle(), 2.2), blob);
  return finish(root, {
    height: 0.95,
    walkRate: big ? 4 : 6,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      const sq = 1 + s * 0.09;
      blob.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
      blob.position.y = Math.max(0, Math.sin(st.walk)) * 0.06;
      core.rotation.y = t * 2;
      core.rotation.x = t * 1.3;
    },
  });
}
DUNES_MODELS.splitter = (def) => ooze('splitter', def, true);
DUNES_MODELS.splitling = (def) => ooze('splitling', def, false);

// ------------------------------------------------------------------ Shade (stealth wraith-cloak)
DUNES_MODELS.phantom = (def) => {
  const c = def.color;
  const G = cached('phantom', () => ({
    body: build((b) => {
      b.add('cone6', c, [0, 0.6, 0], [0.3, 0.9, 0.3]); // cloak
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * PI * 2 + 0.3;
        b.add('cone4', sh(c, -0.25), [Math.cos(a) * 0.24, 0.18, Math.sin(a) * 0.24], [0.06, 0.24, 0.06], [PI + Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3]); // tatters
      }
      b.add('dome', sh(c, -0.1), [0.02, 0.98, 0], [0.2, 0.24, 0.2]); // hood
      b.add('ico', '#0b0614', [0.1, 0.96, 0], [0.12, 0.12, 0.13]); // void face
      b.mseg('cone4', sh(c, -0.15), [0.05, 0.85, 0.2], [0.38, 0.55, 0.26], 0.06); // wispy arms
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.21, 0.98, 0.05], 0.03)),
  }));
  const { root, body } = rig(def);
  const g = group(body);
  mesh(G.body, VC(), g);
  mesh(G.eyes, GLOW('#ea80fc', 3), g);
  return finish(root, {
    height: 1.25,
    update(dt, e, t, st) {
      g.position.y = 0.08 + Math.sin(t * 2.5 + st.seed * 6) * 0.06;
      g.rotation.z = -0.12 + Math.sin(t * 1.7 + st.seed) * 0.05;
      g.rotation.x = Math.sin(t * 2.1 + st.seed * 3) * 0.06;
    },
  });
};

// ------------------------------------------------------------------ Ironhide (plated beast)
DUNES_MODELS.ironclad = (def) => {
  const c = def.color;
  const G = cached('ironclad', () => ({
    body: build((b) => {
      const hide = '#4f5f68';
      const steel = '#a7b6be';
      b.add('ico1', hide, [0, 0.42, 0], [0.48, 0.3, 0.34]); // hide
      b.add('dome', steel, [-0.02, 0.4, 0], [0.5, 0.36, 0.4]); // carapace
      for (let i = 0; i < 4; i++) {
        const x = 0.33 - i * 0.22;
        b.add('box', i % 2 ? sh(steel, 0.12) : steel, [x, 0.62 - Math.abs(x) * 0.25, 0], [0.12, 0.08, 0.66], [0, 0, x * 0.9]); // plate bands
        b.mirror('box', '#e0e6ea', [x, 0.67 - Math.abs(x) * 0.25, 0.2], 0.04); // rivets
      }
      b.mirror('box', sh(steel, -0.15), [0, 0.42, 0.36], [0.7, 0.18, 0.04]); // side skirts
      b.add('box', hide, [0.5, 0.4, 0], [0.22, 0.2, 0.24]); // head
      b.add('box', steel, [0.56, 0.49, 0], [0.2, 0.06, 0.28]); // brow plate
      b.add('cone4', '#eceff1', [0.68, 0.52, 0], [0.06, 0.22, 0.06], [0, 0, -1.1]); // horn
    }),
    eyes: build((b) => b.mirror('box', '#fff', [0.62, 0.43, 0.08], [0.02, 0.025, 0.06])),
    legsA: build((b) => {
      b.seg('cyl5', '#5f6f78', [0.28, 0.3, 0.2], [0.3, 0, 0.24], 0.08);
      b.seg('cyl5', '#5f6f78', [-0.28, 0.3, -0.2], [-0.28, 0, -0.24], 0.08);
    }),
    legsB: build((b) => {
      b.seg('cyl5', '#5f6f78', [0.28, 0.3, -0.2], [0.3, 0, -0.24], 0.08);
      b.seg('cyl5', '#5f6f78', [-0.28, 0.3, 0.2], [-0.28, 0, 0.24], 0.08);
    }),
  }));
  const { root, body } = rig(def);
  const torso = group(body);
  mesh(G.body, VCmetal(), torso);
  mesh(G.eyes, GLOW('#ff9100', 2.6), torso);
  const la = mesh(G.legsA, VC(), body);
  const lb = mesh(G.legsB, VC(), body);
  return finish(root, {
    height: 0.9,
    walkRate: 5,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      la.position.set(s * 0.05, Math.max(0, Math.cos(st.walk)) * 0.04, 0);
      lb.position.set(-s * 0.05, Math.max(0, -Math.cos(st.walk)) * 0.04, 0);
      torso.rotation.x = s * 0.04;
      torso.position.y = Math.abs(s) * 0.015;
    },
  });
};

// ------------------------------------------------------------------ Runeward (rune golem)
DUNES_MODELS.spellward = (def) => {
  const c = def.color;
  const stone = '#8d9a96';
  const G = cached('spellward', () => ({
    body: build((b) => {
      b.add('dod', stone, [0, 0.8, 0], [0.3, 0.32, 0.36]); // chest
      b.add('box', sh(c, -0.2), [-0.02, 0.84, 0], [0.4, 0.3, 0.3], [0, 0, -0.08]); // teal rune slab
      b.add('box', sh(stone, -0.25), [0, 0.52, 0], [0.26, 0.14, 0.32]); // waist
      b.mirror('dod', sh(stone, 0.1), [-0.02, 1.0, 0.27], 0.15); // shoulder stones
      b.add('box', sh(stone, 0.08), [0.04, 1.14, 0], [0.2, 0.18, 0.2]); // head
      b.add('cone4', sh(stone, -0.2), [0.04, 1.29, 0], [0.12, 0.12, 0.12], [0, PI / 4, 0]);
    }),
    runes: build((b) => {
      for (const y of [0.74, 0.86, 0.98]) b.add('box', '#fff', [0.19, y, 0], [0.012, 0.035, 0.24]); // chest rune lines
      b.add('box', '#fff', [0.19, 0.86, 0], [0.012, 0.28, 0.035]);
      b.mirror('box', '#fff', [0.0, 0.86, 0.155], [0.22, 0.035, 0.012]); // side runes
      b.add('box', '#fff', [0.145, 1.15, 0], [0.012, 0.04, 0.12]); // brow rune
    }),
    ring: build((b) => {
      b.add('ring', '#fff', 0, [0.48, 0.48, 0.48], [PI / 2, 0, 0]);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * PI * 2;
        b.add('box', '#fff', [Math.cos(a) * 0.48, 0, Math.sin(a) * 0.48], [0.05, 0.09, 0.02], [0, -a, 0]);
      }
    }),
    leg: build((b) => {
      b.seg('box', sh(stone, -0.15), [0, 0, 0], [0, -0.44, 0], [0.13, 1, 0.14]);
      b.add('box', sh(stone, -0.3), [0.05, -0.45, 0], [0.22, 0.06, 0.16]);
    }),
    arm: build((b) => {
      b.seg('box', stone, [0, 0, 0], [0.04, -0.42, 0], [0.1, 1, 0.1]);
      b.add('dod', sh(stone, -0.1), [0.04, -0.48, 0], 0.1);
    }),
  }));
  const { root, body } = rig(def);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  mesh(G.runes, GLOW('#64ffda', 2.2), torso);
  const ring = mesh(G.ring, GLOW('#64ffda', 2.4), torso, 0, 0.62, 0);
  const armL = mesh(G.arm, VC(), torso, 0.02, 0.98, 0.3);
  const armR = mesh(G.arm, VC(), torso, 0.02, 0.98, -0.3);
  const legL = mesh(G.leg, VC(), body, 0, 0.47, 0.12);
  const legR = mesh(G.leg, VC(), body, 0, 0.47, -0.12);
  return finish(root, {
    height: 1.35,
    walkRate: 5,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      legL.rotation.z = s * 0.4;
      legR.rotation.z = -s * 0.4;
      armL.rotation.z = -s * 0.3;
      armR.rotation.z = s * 0.3;
      torso.position.y = Math.abs(Math.cos(st.walk)) * 0.025;
      ring.rotation.y = t * 1.5;
      ring.position.y = 0.62 + Math.sin(t * 2 + st.seed * 4) * 0.05;
    },
  });
};

// ------------------------------------------------------------------ Tunneler (drill mole)
DUNES_MODELS.burrower = (def) => {
  const c = def.color;
  const G = cached('burrower', () => ({
    body: build((b) => {
      b.add('ico1', c, [-0.05, 0.36, 0], [0.42, 0.3, 0.32]);
      b.add('ico', sh(c, 0.18), [0.0, 0.26, 0], [0.34, 0.16, 0.26]); // belly
      for (let i = 0; i < 3; i++) b.add('dome', sh(c, -0.3), [-0.2 + i * 0.14, 0.5, 0], [0.12, 0.16, 0.26], [0, 0, 0.25]); // back plates
      b.add('cyl8', '#5d4037', [0.33, 0.38, 0], [0.18, 0.1, 0.18], [0, 0, PI / 2]); // drill collar
      b.mirror('cone4', '#eceff1', [0.3, 0.16, 0.2], [0.03, 0.14, 0.03], [0.4, 0, -1.3]); // claws
      b.mirror('cone4', '#eceff1', [0.32, 0.16, 0.25], [0.03, 0.14, 0.03], [0.6, 0, -1.3]);
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.3, 0.52, 0.13], 0.035)),
    drill: build((b) => {
      b.add('cone8', '#9e9e9e', [0.2, 0, 0], [0.16, 0.42, 0.16], [0, 0, -PI / 2]);
      for (let i = 0; i < 3; i++) b.add('torus', '#616161', [0.08 + i * 0.1, 0, 0], [0.13 - i * 0.035, 0.13 - i * 0.035, 0.13 - i * 0.035], [0, PI / 2, 0]);
    }),
    legsA: build((b) => {
      b.seg('cyl5', sh(c, -0.35), [0.18, 0.25, 0.22], [0.2, 0, 0.26], 0.06);
      b.seg('cyl5', sh(c, -0.35), [-0.25, 0.25, -0.22], [-0.27, 0, -0.26], 0.06);
    }),
    legsB: build((b) => {
      b.seg('cyl5', sh(c, -0.35), [0.18, 0.25, -0.22], [0.2, 0, -0.26], 0.06);
      b.seg('cyl5', sh(c, -0.35), [-0.25, 0.25, 0.22], [-0.27, 0, 0.26], 0.06);
    }),
  }));
  const { root, body } = rig(def);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  mesh(G.eyes, GLOW('#ffd180', 2.2), torso);
  const drill = mesh(G.drill, VCmetal(), torso, 0.38, 0.38, 0);
  const la = mesh(G.legsA, VC(), body);
  const lb = mesh(G.legsB, VC(), body);
  return finish(root, {
    height: 0.85,
    walkRate: 7,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      la.position.set(s * 0.05, Math.max(0, Math.cos(st.walk)) * 0.04, 0);
      lb.position.set(-s * 0.05, Math.max(0, -Math.cos(st.walk)) * 0.04, 0);
      const digging = e.untargetable ? 1 : 0;
      drill.rotation.x += dt * (6 + digging * 30);
      torso.rotation.z = -digging * 0.5 * (e.state.burrowDepth ?? 0);
    },
  });
};

// ------------------------------------------------------------------ Harpy (flyer)
DUNES_MODELS.harpy = (def) => {
  const c = def.color;
  const G = cached('harpy', () => ({
    body: build((b) => {
      b.add('ico', sh(c, 0.1), [0, 0.45, 0], [0.2, 0.22, 0.16], [0, 0, -0.5]); // torso
      b.add('ico', '#f1c27d', [0.16, 0.66, 0], [0.1, 0.11, 0.1]); // face
      b.add('cone4', '#6a1b9a', [0.06, 0.74, 0], [0.11, 0.3, 0.11], [0, 0, 1.9]); // wild hair
      b.add('cone4', '#ffb300', [0.27, 0.64, 0], [0.025, 0.07, 0.025], [0, 0, -1.6]); // beak-nose
      for (const z of [-0.08, 0, 0.08]) b.add('leaf', sh(c, -0.2), [-0.18, 0.4, z], [0.08, 1, 0.3], [0, -PI / 2 + z * 2, 0]); // tail
      b.mseg('cyl4', '#ffb300', [0.02, 0.3, 0.06], [0.08, 0.08, 0.08], 0.025); // talons
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.24, 0.68, 0.04], 0.022)),
    wing: build((b) => {
      for (let i = 0; i < 4; i++) b.add('leaf', i % 2 ? c : sh(c, -0.15), [0.05 - i * 0.08, 0, 0], [0.1, 1, 0.55 - i * 0.06], [0, -0.15 - i * 0.18, 0]);
    }),
  }));
  const { root, body } = rig(def, 1.15);
  const g = group(body);
  mesh(G.body, VC(), g);
  mesh(G.eyes, GLOW('#ffeb3b', 2.6), g);
  const wl = mesh(G.wing, VC(), g, 0, 0.55, 0.08);
  const wr = mesh(G.wing, VC(), g, 0, 0.55, -0.08);
  wr.scale.z = -1;
  return finish(root, {
    height: 0.9,
    update(dt, e, t, st) {
      const f = Math.sin(t * 13 + st.seed * 9);
      wl.rotation.x = -0.1 - f * 0.7;
      wr.rotation.x = 0.1 + f * 0.7;
      g.position.y = -f * 0.05;
    },
  });
};

// ------------------------------------------------------------------ Lantern Bearer (cloak aura)
DUNES_MODELS.lantern = (def) => {
  const c = def.color;
  const auraR = 1.8 / ((def.size ?? 1) * UNIT);
  const G = cached('lantern', () => ({
    body: build((b) => {
      b.add('cone6', c, [0, 0.42, 0], [0.28, 0.84, 0.28], [0, 0, -0.12]); // robe
      b.add('cone6', sh(c, -0.3), [-0.02, 0.05, 0], [0.3, 0.1, 0.3], [PI, 0, 0]);
      b.add('cone5', sh(c, -0.2), [0.06, 0.88, 0], [0.17, 0.38, 0.17], [0, 0, -0.5]); // drooping hood
      b.add('ico', '#120c1a', [0.13, 0.78, 0], [0.09, 0.09, 0.1]); // face shadow
      b.seg('cyl5', '#4e342e', [-0.25, 0.4, -0.12], [0.45, 1.25, -0.12], 0.025); // pole
      b.add('box', '#4e342e', [0.18, 0.72, -0.05], [0.08, 0.06, 0.12]); // hand
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.2, 0.8, 0.03], 0.02)),
    lamp: build((b) => {
      b.seg('cyl4', '#3e2723', [0, 0, 0], [0, -0.2, 0], 0.008); // chain
      b.add('cyl6', '#3e2723', [0, -0.21, 0], [0.08, 0.03, 0.08]); // cap
      b.add('cone6', '#3e2723', [0, -0.17, 0], [0.07, 0.06, 0.07]);
      b.add('cyl6', '#3e2723', [0, -0.37, 0], [0.08, 0.025, 0.08]); // base
      for (let i = 0; i < 4; i++) b.add('box', '#3e2723', [Math.cos((i * PI) / 2) * 0.07, -0.29, Math.sin((i * PI) / 2) * 0.07], [0.015, 0.16, 0.015]);
    }),
    flame: build((b) => b.add('oct', '#fff', [0, -0.29, 0], [0.05, 0.075, 0.05])),
    aura: build((b) => b.add('flatRing', '#fff', 0, auraR)),
  }));
  const { root, body } = rig(def);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  mesh(G.eyes, GLOW('#ffee58', 2.4), torso);
  const lamp = group(torso, 0.45, 1.25, -0.12);
  mesh(G.lamp, VC(), lamp);
  const flame = mesh(G.flame, GLOW('#d4ff6b', 4), lamp);
  const aura = mesh(G.aura, AURA('#b388ff', 0.35), body, 0, 0.17 / ((def.size ?? 1) * UNIT), 0); // above the grass
  aura.userData.noPortrait = true; // ground aura: left out of UI portraits (it would dwarf the creature)
  return finish(root, {
    height: 1.35,
    walkRate: 5,
    noShadow: [aura],
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      torso.position.y = Math.abs(s) * 0.03;
      torso.rotation.x = s * 0.05;
      lamp.rotation.z = Math.sin(st.walk * 0.5 + 0.6) * 0.35;
      lamp.rotation.x = Math.sin(t * 1.7) * 0.15;
      flame.scale.setScalar(1 + Math.sin(t * 17 + st.seed * 9) * 0.15);
      aura.rotation.z = t * 0.6;
      aura.scale.setScalar(1 + Math.sin(t * 2.2) * 0.03);
      aura.visible = !e.untargetable;
    },
  });
};

// ------------------------------------------------------------------ Dune Shellback (tortoise)
DUNES_MODELS.shellback = (def) => {
  const c = def.color;
  const G = cached('shellback', () => ({
    body: build((b) => {
      b.add('dome', sh(c, -0.15), [0, 0.22, 0], [0.55, 0.52, 0.46]); // shell
      b.add('cyl8', sh(c, -0.4), [0, 0.24, 0], [0.57, 0.06, 0.48]); // rim
      const hex = [[0, 0.7, 0, 0.17], [0.28, 0.58, 0, 0.12], [-0.28, 0.58, 0, 0.12], [0.12, 0.56, 0.3, 0.12], [-0.14, 0.56, 0.3, 0.12], [0.12, 0.56, -0.3, 0.12], [-0.14, 0.56, -0.3, 0.12]];
      for (const [x, y, z, s] of hex) {
        b.add('cyl6', sh(c, 0.12), [x, y, z], [s, 0.05, s], [z * 1.2, 0, -x * 1.2]); // scutes
        b.add('cone6', '#6d4c2f', [x * 1.1, y + 0.08, z * 1.1], [s * 0.35, 0.16, s * 0.35], [z * 1.2, 0, -x * 1.2]); // spikes
      }
      b.add('ico', '#d7c29e', [0, 0.16, 0], [0.5, 0.08, 0.42]); // plastron
    }),
    head: build((b) => {
      b.seg('cyl6', '#9c8a62', [-0.1, 0, 0], [0.12, 0.06, 0], 0.08);
      b.add('ico', '#9c8a62', [0.18, 0.08, 0], [0.13, 0.1, 0.1]);
      b.add('cone4', '#5d4037', [0.3, 0.06, 0], [0.04, 0.07, 0.05], [0, 0, -PI / 2]); // beak
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.25, 0.13, 0.07], 0.025)),
    legs: build((b) => {
      for (const [x, z] of [[0.3, 0.3], [-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3]]) b.seg('cyl6', '#9c8a62', [x * 0.9, 0.2, z * 0.9], [x, 0, z * 1.05], 0.09);
    }),
  }));
  const { root, body } = rig(def);
  const shell = group(body);
  mesh(G.body, VC(), shell);
  const head = group(shell, 0.5, 0.26, 0);
  mesh(G.head, VC(), head);
  mesh(G.eyes, GLOW('#ffab40', 2.2), head);
  const legs = mesh(G.legs, VC(), body);
  return finish(root, {
    height: 0.85,
    walkRate: 7,
    reset(st) {
      st.hide = 0;
    },
    update(dt, e, t, st) {
      st.hide = damp(st.hide, e.state.shell ? 1 : 0, 10, dt);
      const out = 1 - st.hide;
      const s = Math.sin(st.walk);
      head.position.x = 0.5 - st.hide * 0.28;
      head.scale.setScalar(0.25 + out * 0.75);
      head.rotation.y = Math.sin(t * 1.3 + st.seed * 4) * 0.25 * out;
      legs.scale.set(1, 0.3 + out * 0.7, 1);
      shell.position.y = Math.abs(s) * 0.02 * out - st.hide * 0.12;
      shell.rotation.z = s * 0.04 * out;
    },
  });
};

// ------------------------------------------------------------------ Dune Wyrm (boss)
DUNES_MODELS.boss_sandwyrm = (def) => {
  const c = def.color;
  const N = 6;
  const G = cached('boss_sandwyrm', () => {
    const segs = [];
    for (let i = 0; i < N; i++) {
      const r = 0.42 - i * 0.05;
      segs.push(
        build((b) => {
          b.add('ico1', i % 2 ? c : sh(c, -0.08), [0, 0, 0], [r * 0.9, r, r]);
          b.add('dome', sh(c, -0.35), [0, r * 0.35, 0], [r * 0.7, r * 0.75, r * 0.95], [0, 0, 0.15]); // armor plate
          b.add('cone4', '#5d4a2a', [0, r * 1.05, 0], [0.05, 0.2, 0.05], [0, 0, 0.5]); // dorsal spike
          b.mirror('cone4', '#5d4a2a', [0, r * 0.4, r * 0.85], [0.04, 0.14, 0.04], [1.1, 0, 0.4]);
        }, 11 + i),
      );
    }
    return {
      segs,
      head: build((b) => {
        b.add('ico1', sh(c, 0.05), [0.1, 0, 0], [0.42, 0.48, 0.48]);
        b.add('cyl8', '#3e2723', [0.45, 0, 0], [0.3, 0.08, 0.3], [0, 0, PI / 2]); // maw ring
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * PI * 2;
          b.seg('cone4', '#fff8e1', [0.5, Math.sin(a) * 0.27, Math.cos(a) * 0.27], [0.53, Math.sin(a) * 0.1, Math.cos(a) * 0.1], 0.035, 0.02);
        }
        b.mirror('cone4', '#5d4a2a', [0.32, 0.3, 0.3], [0.07, 0.42, 0.07], [0.6, 0, -1.2]); // mandibles
        b.mirror('cone4', '#5d4a2a', [0.32, -0.3, 0.3], [0.06, 0.32, 0.06], [-0.4, 0, -1.6]);
        b.add('dome', sh(c, -0.35), [0, 0.18, 0], [0.4, 0.45, 0.5], [0, 0, 0.35]); // head plate
      }),
      throat: build((b) => b.add('cyl8', '#fff', [0.48, 0, 0], [0.18, 0.02, 0.18], [0, 0, PI / 2])),
      eyes: build((b) => {
        for (const [y, z] of [[0.3, 0.2], [0.36, 0.08], [0.3, -0.2], [0.36, -0.08]]) b.add('sph', '#fff', [0.38, y, z], 0.035);
      }),
    };
  });
  const { root, body } = rig(def, 0.95);
  const segs = [];
  for (let i = 0; i < N; i++) segs.push(mesh(G.segs[i], VC(), body, -i * 0.36, 0.42, 0));
  const head = group(body, 0.4, 0.55, 0);
  mesh(G.head, VC(), head);
  mesh(G.throat, GLOW('#ff6e40', 2.8), head);
  mesh(G.eyes, GLOW('#ffea00', 3), head);
  return finish(root, {
    height: 1.25,
    walkRate: 3.5,
    update(dt, e, t, st) {
      for (let i = 0; i < N; i++) {
        const k = st.walk - i * 0.9;
        segs[i].position.z = Math.sin(k) * 0.16;
        segs[i].position.y = 0.42 - i * 0.03 + Math.max(0, Math.sin(k + 1.2)) * 0.06;
        segs[i].rotation.y = Math.cos(k) * 0.3;
      }
      const roar = e.state.burrowDepth > 0 ? e.state.burrowDepth : 0;
      head.position.z = Math.sin(st.walk + 0.9) * 0.16;
      head.rotation.z = 0.25 + Math.sin(t * 1.5) * 0.08 + roar * 0.4;
      head.rotation.y = Math.cos(st.walk + 0.9) * 0.3;
      head.position.y = 0.55 + Math.sin(t * 1.2) * 0.04;
    },
  });
};
