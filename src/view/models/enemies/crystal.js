import { DAMAGE_TYPE_INFO } from '../../../sim/constants.js';
import { AURA, build, cached, damp, ETHER, finish, GLOW, group, mesh, mix, rig, sh, UNIT, VC, VCglass, VCmetal } from './kit.js';

/**
 * World 4 (Crystal Hollows) enemies: Juggernaut, Wraith, Sparkjack, Prism Golem, Shardling,
 * Mirror Knight, Wyvern, Clockwork Golem, the Prismatic Titan and the Stormwing Roc.
 */
export const CRYSTAL_MODELS = {};
const PI = Math.PI;

/** glow material for a damage type (adapting crystals); cached so per-frame lookups never allocate */
const typeGlowCache = new Map();
function typeGlow(type, fallback) {
  const key = type || fallback;
  let m = typeGlowCache.get(key);
  if (!m) typeGlowCache.set(key, (m = GLOW(DAMAGE_TYPE_INFO[type]?.color || fallback, 3)));
  return m;
}

// ------------------------------------------------------------------ Juggernaut (siege beast)
CRYSTAL_MODELS.juggernaut = (def) => {
  const c = def.color;
  const iron = '#5f6a70';
  const G = cached('juggernaut', () => ({
    body: build((b) => {
      b.add('ico1', c, [0, 0.62, 0], [0.55, 0.38, 0.42]); // body
      b.add('box', iron, [0.02, 0.78, 0], [0.8, 0.3, 0.7], [0, 0, 0.05]); // armor shell
      b.add('box', sh(iron, 0.15), [0.02, 0.95, 0], [0.7, 0.08, 0.6]);
      for (let i = 0; i < 4; i++) b.mirror('cone4', '#cfd8dc', [0.3 - i * 0.2, 0.86, 0.37], [0.04, 0.16, 0.04], [PI / 2, 0, 0]); // side spikes
      b.add('cyl8', iron, [0.55, 0.62, 0], [0.18, 0.36, 0.18], [0, 0, PI / 2]); // battering ram
      b.add('cyl8', sh(iron, -0.3), [0.75, 0.62, 0], [0.22, 0.06, 0.22], [0, 0, PI / 2]);
      b.add('cone8', '#cfd8dc', [0.85, 0.62, 0], [0.12, 0.16, 0.12], [0, 0, -PI / 2]);
      b.mirror('cone4', '#cfd8dc', [0.62, 0.8, 0.12], [0.05, 0.24, 0.05], [0.6, 0, -0.8]); // horns
      b.add('box', '#3e2723', [-0.25, 1.05, 0], [0.24, 0.14, 0.32]); // furnace
      b.mirror('cyl6', '#37474f', [-0.32, 1.2, 0.1], [0.05, 0.2, 0.05]); // chimneys
    }),
    vents: build((b) => {
      b.mirror('box', '#fff', [-0.12, 1.06, 0.165], [0.16, 0.05, 0.01]);
      b.add('box', '#fff', [-0.37, 1.04, 0], [0.01, 0.06, 0.2]);
      b.mirror('sph', '#fff', [0.68, 0.72, 0.13], 0.035); // eyes
    }),
    legsA: build((b) => {
      b.seg('cyl6', sh(c, -0.25), [0.32, 0.4, 0.28], [0.34, 0, 0.3], 0.11);
      b.seg('cyl6', sh(c, -0.25), [-0.32, 0.4, -0.28], [-0.34, 0, -0.3], 0.11);
    }),
    legsB: build((b) => {
      b.seg('cyl6', sh(c, -0.25), [0.32, 0.4, -0.28], [0.34, 0, -0.3], 0.11);
      b.seg('cyl6', sh(c, -0.25), [-0.32, 0.4, 0.28], [-0.34, 0, 0.3], 0.11);
    }),
  }));
  const { root, body } = rig(def, 0.9);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  const vents = mesh(G.vents, GLOW('#ff6d00', 2.8), torso);
  const la = mesh(G.legsA, VC(), body);
  const lb = mesh(G.legsB, VC(), body);
  return finish(root, {
    height: 1.25,
    walkRate: 4,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      la.position.set(s * 0.06, Math.max(0, Math.cos(st.walk)) * 0.05, 0);
      lb.position.set(-s * 0.06, Math.max(0, -Math.cos(st.walk)) * 0.05, 0);
      torso.position.y = Math.abs(s) * 0.03;
      torso.rotation.x = s * 0.03;
      vents.scale.y = 1 + Math.sin(t * 9) * 0.1;
    },
  });
};

// ------------------------------------------------------------------ Wraith (phases out)
CRYSTAL_MODELS.wraith = (def) => {
  const c = def.color;
  const G = cached('wraith', () => ({
    body: build((b) => {
      b.add('cone6', c, [0, 0.72, 0], [0.26, 0.7, 0.26], [0, 0, 0.15]); // upper robe
      b.seg('cone5', sh(c, -0.2), [0.0, 0.5, 0], [-0.55, 0.12, 0], 0.18); // trailing tail
      b.add('dome', sh(c, -0.25), [0.05, 1.08, 0], [0.17, 0.22, 0.17], [0, 0, -0.2]); // hood
      b.add('ico', '#120a1f', [0.12, 1.04, 0], [0.1, 0.1, 0.11]); // face void
      b.mseg('cone4', sh(c, 0.1), [0.08, 0.92, 0.2], [0.42, 0.7, 0.24], 0.05); // arms
      for (const z of [0.18, 0.24, 0.3]) b.mseg('cone4', '#ede7f6', [0.42, 0.7, z], [0.56, 0.58, z + 0.02], 0.015); // claws
      b.add('torus', sh(c, -0.35), [0.02, 0.92, 0], [0.18, 0.18, 0.18], [PI / 2, 0, 0]); // collar
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.21, 1.06, 0.045], 0.028)),
  }));
  const { root, body } = rig(def);
  const g = group(body);
  const bodyM = mesh(G.body, VC(), g);
  const eyes = mesh(G.eyes, GLOW('#b2ff59', 3), g);
  const solid = VC();
  const ghost = ETHER(mix(c, '#ffffff', 0.3).getStyle(), 0.32, 1.1);
  return finish(root, {
    height: 1.3,
    reset(st) {
      st.ph = 0;
    },
    update(dt, e, t, st, look) {
      g.position.y = 0.1 + Math.sin(t * 2.4 + st.seed * 6) * 0.07;
      g.rotation.z = Math.sin(t * 1.9 + st.seed) * 0.06;
      st.ph = damp(st.ph, e.state.phased ? 1 : 0, 8, dt);
      look.set(bodyM, st.ph > 0.5 ? ghost : solid);
      g.scale.set(1 + st.ph * 0.08, 1 + st.ph * 0.08, 1 - st.ph * 0.2);
      eyes.scale.setScalar(1 + st.ph * 0.8);
    },
  });
};

// ------------------------------------------------------------------ Sparkjack (EMP gremlin)
CRYSTAL_MODELS.saboteur = (def) => {
  const c = def.color;
  const skin = '#7cb342';
  const empR = 1.8 / ((def.size ?? 1) * UNIT * 1.1);
  const G = cached('saboteur', () => ({
    body: build((b) => {
      b.add('ico', skin, [0.04, 0.5, 0], [0.18, 0.2, 0.18], [0, 0, -0.3]); // body
      b.add('ico1', skin, [0.2, 0.72, 0], [0.17, 0.15, 0.17]); // big head
      b.mirror('cone4', skin, [0.14, 0.78, 0.24], [0.05, 0.28, 0.05], [1.3, 0, 0.2]); // ears
      b.add('box', '#3e2723', [0.36, 0.66, 0], [0.02, 0.03, 0.18]); // grin
      b.add('torus', '#5d4037', [0.3, 0.78, 0], [0.13, 0.13, 0.13], [0, PI / 2, 0]); // goggle strap
      b.add('box', '#5d4037', [-0.16, 0.6, 0], [0.16, 0.26, 0.22]); // backpack
      b.add('cyl6', c, [-0.18, 0.62, 0], [0.09, 0.24, 0.09]); // battery
      b.add('cyl6', '#b0bec5', [-0.18, 0.86, 0], [0.025, 0.22, 0.025]); // coil rod
      for (let i = 0; i < 3; i++) b.add('torus', '#ffb300', [-0.18, 0.82 + i * 0.06, 0], [0.05 - i * 0.01, 0.05 - i * 0.01, 0.05 - i * 0.01], [PI / 2, 0, 0]);
      b.mseg('cyl4', skin, [0.05, 0.36, 0.08], [0.08, 0, 0.12], 0.04); // legs (static, waddle via body)
      b.mseg('cyl4', skin, [0.12, 0.56, 0.14], [0.32, 0.46, 0.18], 0.03); // arms
      b.add('box', '#9e9e9e', [0.35, 0.46, 0.18], [0.06, 0.03, 0.12]); // wrench
    }),
    goggles: build((b) => b.mirror('cyl8', '#fff', [0.33, 0.78, 0.065], [0.045, 0.02, 0.045], [0, 0, PI / 2])),
    spark: build((b) => b.add('oct', '#fff', [-0.18, 1.0, 0], 0.06)),
    ring: build((b) => b.add('flatRing', '#fff', 0, empR)),
  }));
  const { root, body } = rig(def, 1.1);
  const g = group(body);
  mesh(G.body, VC(), g);
  mesh(G.goggles, GLOW('#ffee58', 2.4), g);
  const spark = mesh(G.spark, GLOW('#fff176', 4), g);
  const ring = mesh(G.ring, AURA('#ffd54f', 0.45), body, 0, 0.17 / ((def.size ?? 1) * UNIT * 1.1), 0); // above the grass
  ring.userData.noPortrait = true; // ground aura: left out of UI portraits (it would dwarf the creature)
  return finish(root, {
    height: 1.0,
    walkRate: 9,
    noShadow: [ring],
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      g.rotation.x = s * 0.12;
      g.position.y = Math.abs(s) * 0.05;
      const danger = e.hp / e.maxHp < 0.5;
      const jit = Math.sin(t * 47 + st.seed * 20) > 0.2 ? 1 : 0.3;
      spark.scale.setScalar((0.6 + jit * 0.7) * (danger ? 1.5 : 1));
      spark.rotation.y = t * 9;
      ring.visible = danger && !e.untargetable;
      ring.scale.setScalar(1 + Math.sin(t * 10) * 0.025);
    },
  });
};

// ------------------------------------------------------------------ Prism Golem (adapts)
function crystalBody(b, c, scale = 1) {
  const k = scale;
  b.add('oct', sh(c, -0.2), [0, 0.95 * k, 0], [0.34 * k, 0.42 * k, 0.36 * k]); // torso
  b.add('oct', c, [0.08 * k, 0.92 * k, 0], [0.22 * k, 0.32 * k, 0.26 * k]);
  b.add('oct', sh(c, 0.2), [0.06 * k, 1.4 * k, 0], [0.14 * k, 0.16 * k, 0.14 * k]); // head
  b.mirror('oct', sh(c, 0.1), [-0.02 * k, 1.2 * k, 0.34 * k], [0.15 * k, 0.2 * k, 0.15 * k], [0.5, 0, 0]); // shoulders
  for (const [x, y, z, rx, rz, l] of [[-0.16, 1.32, 0.16, 0.5, 0.5, 0.36], [-0.2, 1.24, -0.18, -0.6, 0.6, 0.32], [-0.26, 1.08, 0, 0, 1.0, 0.3], [-0.05, 1.45, -0.32, -0.9, 0.2, 0.28]])
    b.add('cone4', mix(c, '#ffffff', 0.35), [x * k, y * k, z * k], [0.06 * k, l * k, 0.06 * k], [rx, 0, rz]);
}

CRYSTAL_MODELS.golem = (def) => {
  const c = def.color;
  const G = cached('golem', () => ({
    body: build((b) => crystalBody(b, c)),
    core: build((b) => b.add('oct', '#fff', [0.2, 0.92, 0], [0.08, 0.13, 0.1])),
    eyes: build((b) => b.mirror('box', '#fff', [0.17, 1.42, 0.05], [0.02, 0.025, 0.04])),
    arm: build((b) => {
      b.seg('cyl5', sh(c, -0.25), [0, 0, 0], [0.06, -0.4, 0], 0.07);
      b.add('oct', sh(c, 0.1), [0.08, -0.52, 0], [0.13, 0.16, 0.13]);
    }),
    leg: build((b) => {
      b.seg('cyl5', sh(c, -0.35), [0, 0, 0], [0.02, -0.48, 0], 0.1);
      b.add('oct', sh(c, -0.3), [0.05, -0.48, 0], [0.13, 0.06, 0.12]);
    }),
  }));
  const { root, body } = rig(def, 0.95);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  const core = mesh(G.core, GLOW('#ea80fc', 3), torso);
  mesh(G.eyes, GLOW('#fff', 2.5), torso);
  const armL = mesh(G.arm, VC(), torso, 0, 1.16, 0.38);
  const armR = mesh(G.arm, VC(), torso, 0, 1.16, -0.38);
  const legL = mesh(G.leg, VC(), body, 0, 0.52, 0.15);
  const legR = mesh(G.leg, VC(), body, 0, 0.52, -0.15);
  return finish(root, {
    height: 1.6,
    walkRate: 5,
    update(dt, e, t, st, look) {
      const s = Math.sin(st.walk);
      legL.rotation.z = s * 0.4;
      legR.rotation.z = -s * 0.4;
      armL.rotation.z = -s * 0.3;
      armR.rotation.z = s * 0.3;
      torso.position.y = Math.abs(Math.cos(st.walk)) * 0.03;
      look.set(core, typeGlow(e.state.adaptType, '#ea80fc'));
      core.rotation.y = t * 2.5;
      core.scale.setScalar(1 + (e.state.adaptLevel || 0) * 0.5 + Math.sin(t * 5) * 0.08);
    },
  });
};

// ------------------------------------------------------------------ Shardling (crystal sliver)
CRYSTAL_MODELS.shardling = (def) => {
  const c = def.color;
  const G = cached('shardling', () => ({
    body: build((b) => {
      b.add('oct', c, [0, 0.36, 0], [0.24, 0.2, 0.2]);
      b.add('cone4', mix(c, '#ffffff', 0.4), [-0.04, 0.6, 0], [0.08, 0.42, 0.08], [0, 0, 0.3]);
      b.mirror('cone4', sh(c, -0.1), [-0.08, 0.5, 0.12], [0.06, 0.3, 0.06], [0.6, 0, 0.5]);
      b.add('cone4', sh(c, 0.1), [0.18, 0.4, 0], [0.05, 0.2, 0.05], [0, 0, -1.2]);
    }),
    tip: build((b) => b.add('oct', '#fff', [-0.1, 0.82, 0], 0.05)),
    legsA: build((b) => {
      b.leg(sh(c, -0.3), 0.12, 0.3, 0.12, { reach: 0.18, knee: 0.08, r: 0.035, fwd: 0.06 });
      b.leg(sh(c, -0.3), -0.12, 0.3, -0.12, { reach: 0.18, knee: 0.08, r: 0.035, fwd: -0.06 });
    }),
    legsB: build((b) => {
      b.leg(sh(c, -0.3), 0.12, 0.3, -0.12, { reach: 0.18, knee: 0.08, r: 0.035, fwd: 0.06 });
      b.leg(sh(c, -0.3), -0.12, 0.3, 0.12, { reach: 0.18, knee: 0.08, r: 0.035, fwd: -0.06 });
    }),
  }));
  const { root, body } = rig(def, 1.25);
  const g = group(body);
  mesh(G.body, VCglass(0.9), g);
  mesh(G.tip, GLOW('#f8bbd0', 3), g);
  const la = mesh(G.legsA, VC(), body);
  const lb = mesh(G.legsB, VC(), body);
  return finish(root, {
    height: 0.9,
    walkRate: 9,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      la.position.set(s * 0.05, Math.max(0, Math.cos(st.walk)) * 0.04, 0);
      lb.position.set(-s * 0.05, Math.max(0, -Math.cos(st.walk)) * 0.04, 0);
      g.position.y = Math.abs(s) * 0.03;
      g.rotation.y = Math.sin(t * 3 + st.seed * 5) * 0.2;
    },
  });
};

// ------------------------------------------------------------------ Mirror Knight (reflects)
CRYSTAL_MODELS.mirrorknight = (def) => {
  const c = def.color;
  const G = cached('mirrorknight', () => ({
    body: build((b) => {
      b.add('box', c, [0, 0.74, 0], [0.3, 0.36, 0.38]); // cuirass
      b.add('cone6', sh(c, -0.25), [0, 0.5, 0], [0.24, 0.24, 0.24], [PI, 0, 0]); // tasset skirt
      b.mirror('dome', sh(c, 0.15), [0, 0.92, 0.2], [0.14, 0.12, 0.12]); // pauldrons
      b.add('cyl8', sh(c, 0.05), [0.02, 1.05, 0], [0.13, 0.2, 0.13]); // great helm
      b.add('dome', sh(c, 0.05), [0.02, 1.15, 0], [0.13, 0.08, 0.13]);
      b.add('box', '#263238', [0.15, 1.06, 0], [0.01, 0.025, 0.16]); // visor slit
      b.add('cone4', '#7e57c2', [-0.04, 1.28, 0], [0.04, 0.2, 0.03], [0, 0, 0.5]); // plume
      b.add('box', '#4a148c', [-0.17, 0.72, 0], [0.03, 0.5, 0.32]); // cape
      b.seg('box', '#eceff1', [0.1, 0.62, -0.26], [0.62, 0.95, -0.28], [0.03, 1, 0.07]); // sword blade
      b.add('box', '#ffd54f', [0.12, 0.63, -0.26], [0.04, 0.03, 0.16]); // crossguard
    }),
    visor: build((b) => b.add('box', '#fff', [0.155, 1.06, 0], [0.01, 0.02, 0.13])),
    shield: build((b) => {
      b.add('cyl8', '#78909c', [0, 0, 0], [0.32, 0.05, 0.32], [0, 0, PI / 2]); // frame
      b.add('cyl8', '#eceff1', [0.03, 0, 0], [0.28, 0.02, 0.28], [0, 0, PI / 2]); // mirror face
      b.add('oct', '#b39ddb', [0.05, 0, 0], [0.02, 0.08, 0.08]);
    }),
    rim: build((b) => b.add('torus', '#fff', [0.035, 0, 0], [0.3, 0.3, 0.12], [0, PI / 2, 0])),
    leg: build((b) => {
      b.seg('box', sh(c, -0.2), [0, 0, 0], [0, -0.42, 0], [0.11, 1, 0.11]);
      b.add('box', sh(c, -0.35), [0.05, -0.44, 0], [0.18, 0.06, 0.12]);
    }),
  }));
  const { root, body } = rig(def);
  const torso = group(body);
  mesh(G.body, VCmetal(), torso);
  mesh(G.visor, GLOW('#b388ff', 2.6), torso);
  const shield = group(torso, 0.3, 0.75, 0.24);
  mesh(G.shield, VCmetal(), shield);
  const rim = mesh(G.rim, GLOW('#e1f5fe', 3), shield);
  const legL = mesh(G.leg, VC(), body, 0, 0.46, 0.1);
  const legR = mesh(G.leg, VC(), body, 0, 0.46, -0.1);
  return finish(root, {
    height: 1.4,
    walkRate: 6,
    update(dt, e, t, st) {
      const s = Math.sin(st.walk);
      legL.rotation.z = s * 0.4;
      legR.rotation.z = -s * 0.4;
      torso.position.y = Math.abs(Math.cos(st.walk)) * 0.03;
      const since = t - (e.state.reflectT ?? -9);
      const flash = since >= 0 && since < 0.35 ? 1 - since / 0.35 : 0;
      rim.visible = !!e.state.reflectReady || flash > 0;
      rim.scale.setScalar(1 + flash * 0.6 + (e.state.reflectReady ? Math.sin(t * 6) * 0.05 : 0));
      shield.rotation.z = flash * 0.4;
      shield.rotation.y = -0.35 + Math.sin(t * 1.5) * 0.05;
    },
  });
};

// ------------------------------------------------------------------ Wyvern (armored flyer)
CRYSTAL_MODELS.wyvern = (def) => {
  const c = def.color;
  const G = cached('wyvern', () => ({
    body: build((b) => {
      b.add('ico1', c, [0, 0.5, 0], [0.32, 0.18, 0.2]); // body
      b.add('ico', '#c8b88a', [0.02, 0.42, 0], [0.26, 0.1, 0.15]); // belly scales
      for (let i = 0; i < 4; i++) b.add('box', '#8d9a8f', [0.22 - i * 0.14, 0.66 - Math.abs(i - 1) * 0.03, 0], [0.1, 0.05, 0.22], [0, 0, 0.15]); // armor plates
      b.seg('cone6', c, [0.22, 0.56, 0], [0.48, 0.7, 0], 0.08); // neck
      b.add('ico', sh(c, -0.1), [0.55, 0.72, 0], [0.13, 0.09, 0.09], [0, 0, -0.2]); // head
      b.add('cone4', sh(c, -0.2), [0.68, 0.7, 0], [0.05, 0.12, 0.05], [0, 0, -1.7]); // snout
      b.mirror('cone4', '#eceff1', [0.5, 0.8, 0.05], [0.025, 0.14, 0.025], [0.3, 0, 1.0]); // horns
      b.seg('cone5', c, [-0.25, 0.48, 0], [-0.8, 0.42, 0], 0.08); // tail
      b.add('blade', sh(c, -0.25), [-0.78, 0.42, 0], [0.12, 1, 0.16], [0, -PI / 2, 0]); // tail fin
      b.mseg('cyl4', sh(c, -0.25), [0.05, 0.4, 0.08], [0.0, 0.2, 0.1], 0.035); // tucked legs
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.62, 0.75, 0.05], 0.025)),
    wing: build((b) => {
      b.seg('cyl4', sh(c, -0.3), [0, 0, 0], [0.05, 0.1, 0.7], 0.03);
      b.add('blade', sh(c, 0.12), [-0.02, 0.02, 0], [0.42, 1, 0.72], [0, 0.25, 0]);
      b.add('blade', sh(c, 0.02), [-0.12, 0.03, 0.12], [0.28, 1, 0.55], [0, 0.9, 0]);
    }),
  }));
  const { root, body } = rig(def, 1.05);
  const g = group(body);
  mesh(G.body, VC(), g);
  mesh(G.eyes, GLOW('#ffea00', 2.8), g);
  const wl = mesh(G.wing, VC(), g, 0.08, 0.58, 0.12);
  const wr = mesh(G.wing, VC(), g, 0.08, 0.58, -0.12);
  wr.scale.z = -1;
  return finish(root, {
    height: 1.0,
    reset(st) {
      st.dive = 0;
    },
    update(dt, e, t, st) {
      st.dive = damp(st.dive, e.state.dash === 2 ? 1 : 0, 8, dt);
      const f = Math.sin(t * 7 + st.seed * 9) * (1 - st.dive);
      wl.rotation.x = -0.15 - f * 0.6 + st.dive * 0.9;
      wr.rotation.x = 0.15 + f * 0.6 - st.dive * 0.9;
      wl.rotation.y = st.dive * 0.7;
      wr.rotation.y = st.dive * 0.7;
      g.rotation.z = -st.dive * 0.25;
      g.position.y = -f * 0.05 - st.dive * 0.15;
    },
  });
};

// ------------------------------------------------------------------ Clockwork Golem (frenzy)
CRYSTAL_MODELS.clockwork = (def) => {
  const c = def.color;
  const brass = '#c9a227';
  const G = cached('clockwork', () => ({
    body: build((b) => {
      b.add('cyl8', c, [0, 0.86, 0], [0.32, 0.5, 0.32]); // boiler body
      b.add('cyl8', sh(c, -0.3), [0, 0.6, 0], [0.34, 0.06, 0.34]);
      b.add('cyl8', sh(c, -0.3), [0, 1.1, 0], [0.34, 0.06, 0.34]);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * PI * 2;
        b.add('box', brass, [Math.cos(a) * 0.33, 0.86, Math.sin(a) * 0.33], [0.03, 0.03, 0.03]); // rivets
      }
      b.add('box', sh(c, 0.1), [0.04, 1.26, 0], [0.24, 0.2, 0.26]); // head box
      b.add('box', '#263238', [0.17, 1.26, 0], [0.01, 0.06, 0.18]); // face grill
      b.add('cyl6', '#37474f', [-0.05, 1.42, 0.08], [0.04, 0.14, 0.04]); // exhaust
      b.add('cyl8', brass, [0.33, 0.86, 0], [0.1, 0.03, 0.1], [0, 0, PI / 2]); // gauge
      b.add('box', '#3e2723', [0.34, 0.88, 0], [0.005, 0.07, 0.01]);
    }),
    eyes: build((b) => {
      b.mirror('cyl8', '#fff', [0.18, 1.3, 0.06], [0.04, 0.01, 0.04], [0, 0, PI / 2]);
      b.add('box', '#fff', [0.32, 0.72, 0], [0.01, 0.08, 0.2]); // furnace slit
    }),
    key: build((b) => {
      b.seg('cyl6', brass, [0, 0, 0], [-0.22, 0, 0], 0.03);
      b.add('torus', brass, [-0.3, 0, 0], [0.1, 0.1, 0.1], [0, PI / 2, 0]);
      b.add('box', brass, [-0.3, 0, 0], [0.02, 0.2, 0.02]);
    }),
    gear: build((b) => {
      b.add('cyl8', brass, 0, [0.18, 0.04, 0.18], [PI / 2, 0, 0]);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * PI * 2;
        b.add('box', brass, [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0], [0.05, 0.05, 0.035], [0, 0, a]);
      }
      b.add('cyl6', '#5d4037', 0, [0.05, 0.06, 0.05], [PI / 2, 0, 0]);
    }),
    arm: build((b) => {
      b.seg('cyl6', '#5f5f5f', [0, 0, 0], [0.05, -0.42, 0], 0.06);
      b.add('box', sh(c, -0.2), [0.06, -0.5, 0], [0.16, 0.16, 0.16]); // piston fist
    }),
    leg: build((b) => {
      b.seg('cyl6', '#5f5f5f', [0, 0, 0], [0.02, -0.44, 0], 0.07);
      b.add('box', sh(c, -0.3), [0.06, -0.46, 0], [0.22, 0.06, 0.16]);
    }),
  }));
  const { root, body } = rig(def, 0.95);
  const torso = group(body);
  mesh(G.body, VCmetal(), torso);
  const eyes = mesh(G.eyes, GLOW('#ff9100', 2.6), torso);
  const key = mesh(G.key, VCmetal(), torso, -0.32, 0.92, 0);
  const gear = mesh(G.gear, VCmetal(), torso, 0, 0.9, 0.34);
  const armL = mesh(G.arm, VC(), torso, 0.0, 1.0, 0.4);
  const armR = mesh(G.arm, VC(), torso, 0.0, 1.0, -0.4);
  const legL = mesh(G.leg, VC(), body, 0, 0.5, 0.15);
  const legR = mesh(G.leg, VC(), body, 0, 0.5, -0.15);
  return finish(root, {
    height: 1.55,
    walkRate: 5,
    update(dt, e, t, st) {
      const fr = e.state.frenzy || 0;
      const s = Math.sin(st.walk);
      legL.rotation.z = s * (0.35 + fr * 0.2);
      legR.rotation.z = -s * (0.35 + fr * 0.2);
      armL.rotation.z = -s * 0.4;
      armR.rotation.z = s * 0.4;
      torso.position.y = Math.abs(Math.cos(st.walk)) * 0.03;
      torso.rotation.z = -fr * 0.2;
      key.rotation.x += dt * (1.5 + fr * 14);
      gear.rotation.z -= dt * (1 + fr * 10);
      eyes.scale.setScalar(1 + fr * 0.8 + (fr > 0.5 ? Math.sin(t * 20) * 0.15 : 0));
    },
  });
};

// ------------------------------------------------------------------ Prismatic Titan (boss)
CRYSTAL_MODELS.boss_prism = (def) => {
  const c = def.color;
  const G = cached('boss_prism', () => ({
    body: build((b) => {
      crystalBody(b, c, 1.15);
      b.add('oct', sh(c, -0.3), [0, 0.6, 0], [0.3, 0.2, 0.4]); // hips
    }),
    core: build((b) => b.add('oct', '#fff', [0.28, 1.05, 0], [0.11, 0.17, 0.13])),
    eyes: build((b) => b.mirror('box', '#fff', [0.2, 1.64, 0.06], [0.02, 0.03, 0.05])),
    halo: build((b) => {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * PI * 2;
        b.add('oct', i % 2 ? '#f8bbd0' : '#b3e5fc', [Math.cos(a) * 0.62, Math.sin(i * 1.7) * 0.08, Math.sin(a) * 0.62], [0.06, 0.16, 0.06]);
      }
    }),
    shell: build((b) => b.add('ico1', '#fff', [0.02, 1.0, 0], [0.62, 0.85, 0.62])),
    arm: build((b) => {
      b.seg('cyl5', sh(c, -0.25), [0, 0, 0], [0.08, -0.5, 0], 0.09);
      b.add('oct', sh(c, 0.15), [0.1, -0.66, 0], [0.18, 0.22, 0.18]);
      b.add('cone4', mix(c, '#ffffff', 0.4), [0.12, -0.8, 0], [0.06, 0.2, 0.06], [0, 0, PI]);
    }),
    leg: build((b) => {
      b.seg('cyl5', sh(c, -0.35), [0, 0, 0], [0.03, -0.55, 0], 0.13);
      b.add('oct', sh(c, -0.3), [0.06, -0.56, 0], [0.18, 0.08, 0.16]);
    }),
  }));
  const { root, body } = rig(def, 0.95);
  const torso = group(body);
  mesh(G.body, VC(), torso);
  const core = mesh(G.core, GLOW('#ea80fc', 3), torso);
  mesh(G.eyes, GLOW('#ffffff', 3), torso);
  const halo = mesh(G.halo, GLOW('#f3e5f5', 2.2), torso, 0, 1.25, 0);
  const shell = mesh(G.shell, VCglass(0.25), torso);
  const armL = mesh(G.arm, VC(), torso, 0, 1.36, 0.46);
  const armR = mesh(G.arm, VC(), torso, 0, 1.36, -0.46);
  const legL = mesh(G.leg, VC(), body, 0, 0.6, 0.2);
  const legR = mesh(G.leg, VC(), body, 0, 0.6, -0.2);
  return finish(root, {
    height: 1.9,
    walkRate: 3.5,
    update(dt, e, t, st, look) {
      const s = Math.sin(st.walk);
      legL.rotation.z = s * 0.35;
      legR.rotation.z = -s * 0.35;
      const ch = e.state.channel ? 1 : 0;
      armL.rotation.z = -s * 0.25 - ch * 1.2;
      armR.rotation.z = s * 0.25 - ch * 1.2;
      torso.position.y = Math.abs(Math.cos(st.walk)) * 0.03;
      const over = (e.state.phase || 0) >= 2 ? 2.2 : 1;
      halo.rotation.y = t * 0.8 * over;
      halo.position.y = 1.25 + Math.sin(t * 1.5) * 0.06;
      look.set(core, typeGlow(e.state.adaptType, '#ea80fc'));
      core.scale.setScalar(1 + (e.state.adaptLevel || 0) * 0.4 + Math.sin(t * 4) * 0.08);
      shell.visible = e.shield > 0;
      shell.rotation.y = t * 0.3;
    },
  });
};

// ------------------------------------------------------------------ Stormwing Roc (flying boss)
CRYSTAL_MODELS.boss_stormwing = (def) => {
  const c = def.color;
  const G = cached('boss_stormwing', () => ({
    body: build((b) => {
      b.add('ico1', c, [0, 0.5, 0], [0.42, 0.26, 0.28]); // body
      b.add('ico1', '#cfd8dc', [0.08, 0.42, 0], [0.3, 0.16, 0.2]); // chest
      b.add('ico1', sh(c, 0.1), [0.42, 0.66, 0], [0.16, 0.15, 0.15]); // head
      b.add('cone4', '#ffca28', [0.6, 0.62, 0], [0.06, 0.2, 0.07], [0, 0, -2.0]); // beak
      for (let i = 0; i < 4; i++) b.add('leaf', i % 2 ? '#90caf9' : sh(c, 0.2), [0.34 - i * 0.04, 0.78, 0], [0.06, 1, 0.3], [0, PI / 2 + 0.2, 0.5 + i * 0.25]); // crest
      for (let i = 0; i < 5; i++) b.add('leaf', i % 2 ? sh(c, -0.2) : '#90caf9', [-0.32, 0.48, 0], [0.12, 1, 0.65], [0, -PI / 2 + (i - 2) * 0.22, 0]); // tail fan
      b.mseg('cyl4', '#ffca28', [0.05, 0.3, 0.1], [0.12, 0.08, 0.12], 0.035); // talons
    }),
    eyes: build((b) => b.mirror('sph', '#fff', [0.53, 0.7, 0.07], 0.03)),
    wing: build((b) => {
      b.seg('cyl4', sh(c, -0.3), [0, 0, 0], [-0.05, 0.05, 1.15], 0.045); // wing bone
      b.add('blade', c, [-0.02, 0.02, 0], [0.6, 1, 1.15], [0, 0.12, 0]); // membrane
      b.add('blade', sh(c, 0.15), [-0.1, 0.04, 0.05], [0.45, 1, 0.9], [0, 0.5, 0]);
      for (let i = 0; i < 5; i++) b.add('leaf', i % 2 ? '#e3f2fd' : sh(c, -0.15), [-0.16 - i * 0.02, 0.0, 0.25 + i * 0.2], [0.12, 1, 0.42 - i * 0.03], [0, -1.35 - i * 0.08, 0]); // trailing feathers
    }),
    bolts: build((b) => {
      for (let i = 0; i < 4; i++) b.add('box', '#fff', [-0.35 - i * 0.04, 0.02, 0.35 + i * 0.2], [0.03, 0.02, 0.18], [0, 0.6, 0]); // lightning veins
    }),
  }));
  const { root, body } = rig(def, 0.95);
  const g = group(body);
  mesh(G.body, VC(), g);
  const eyes = mesh(G.eyes, GLOW('#e3f2fd', 3.5), g);
  const wl = group(g, 0.05, 0.6, 0.18);
  const wr = group(g, 0.05, 0.6, -0.18);
  wr.scale.z = -1;
  mesh(G.wing, VC(), wl);
  mesh(G.wing, VC(), wr);
  const bl = mesh(G.bolts, GLOW('#82b1ff', 3), wl);
  const br = mesh(G.bolts, GLOW('#82b1ff', 3), wr);
  return finish(root, {
    height: 1.1,
    update(dt, e, t, st) {
      const f = Math.sin(t * 3 + st.seed * 9);
      wl.rotation.x = -0.1 - f * 0.45;
      wr.rotation.x = 0.1 + f * 0.45;
      g.position.y = -f * 0.08;
      const storm = (e.state.storm || 0) > 0 || e.state.enraged;
      const flick = storm ? (Math.sin(t * 40) > 0 ? 1.4 : 0.6) : 1;
      bl.scale.setScalar(flick);
      br.scale.setScalar(flick);
      eyes.scale.setScalar(storm ? 1.6 : 1);
    },
  });
};
