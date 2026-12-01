import * as THREE from 'three';
import { build, cached, finishHero, glowMat, levelParts, mesh, PI, pivot, sh, VC } from './kit.js';

/**
 * Brann Stoneheart: a hulking rune-carved stone golem knight. Glowing amber rune cracks, mossy
 * boulder shoulders, a tower shield and a great rune hammer (overhead smash on attack).
 * Level parts: L5 amber crystal spikes on the shoulders, L10 a burning core + orbiting rune stones.
 */
const STONE = '#8d8f94';
const STONE_D = '#5f6168';
const STONE_L = '#b0b3b8';
const MOSS = '#6b8e3a';
const IRON = '#455a64';

export function brannModel(def) {
  const c = def.color || '#ffb74d';
  const G = cached('hero:brann', () => ({
    leg: build((b) => {
      b.seg('cyl6', STONE_D, [0, 0, 0], [0.01, -0.13, 0], 0.062);
      b.add('dod', STONE, [0.01, -0.14, 0], 0.06);
      b.seg('cyl6', STONE_D, [0.01, -0.14, 0], [0.02, -0.22, 0], 0.055);
      b.add('box', STONE, [0.04, -0.225, 0], [0.15, 0.06, 0.11]); // foot block
    }),
    torso: build((b) => {
      b.add('dod', STONE, [0, 0.33, 0], [0.13, 0.1, 0.14]); // hips
      b.add('dod', STONE, [0.0, 0.5, 0], [0.18, 0.19, 0.21]); // chest
      b.add('dod', STONE_L, [0.07, 0.53, 0], [0.11, 0.13, 0.15]); // chest plate highlight
      b.add('box', IRON, [0.0, 0.36, 0], [0.24, 0.04, 0.26]); // belt
      b.add('box', sh(c, -0.35), [0.12, 0.36, 0], [0.03, 0.06, 0.07]); // belt plate
      b.add('ico', MOSS, [-0.06, 0.66, 0.08], [0.07, 0.03, 0.06]); // moss
      b.add('ico', MOSS, [-0.1, 0.45, -0.1], [0.05, 0.06, 0.03]);
      b.mirror('dod', STONE, [0, 0.62, 0.2], [0.1, 0.09, 0.1]); // boulder shoulders
      b.mirror('ico', MOSS, [-0.01, 0.69, 0.21], [0.07, 0.025, 0.07]);
    }),
    runes: build((b) => {
      b.add('box', '#ffffff', [0.172, 0.53, 0.0], [0.01, 0.12, 0.018]);
      b.add('box', '#ffffff', [0.17, 0.56, 0.0], [0.01, 0.018, 0.09]);
      b.add('box', '#ffffff', [0.16, 0.47, 0.05], [0.01, 0.06, 0.015], [0.5, 0, 0]);
      b.add('box', '#ffffff', [0.16, 0.47, -0.05], [0.01, 0.06, 0.015], [-0.5, 0, 0]);
      b.mirror('box', '#ffffff', [0.05, 0.62, 0.27], [0.06, 0.012, 0.01], [0, 0.3, 0.4]);
    }),
    head: build((b) => {
      b.add('box', STONE, [0, 0.06, 0], [0.13, 0.12, 0.13]);
      b.add('box', STONE_L, [0.03, 0.12, 0], [0.09, 0.03, 0.14]); // brow ridge
      b.add('cone4', STONE_D, [-0.02, 0.15, 0], [0.07, 0.06, 0.07], [0, PI / 4, 0]); // crest
      b.add('box', IRON, [0.066, 0.03, 0], [0.01, 0.05, 0.1]); // jaw guard
    }),
    visor: build((b) => b.add('box', '#ffffff', [0.068, 0.08, 0], [0.012, 0.022, 0.1])),
    arm: build((b) => {
      b.seg('cyl6', STONE_D, [0, 0, 0], [0.01, -0.14, 0], 0.055);
      b.add('dod', STONE, [0.01, -0.15, 0], 0.055); // elbow
      b.seg('cyl6', STONE, [0.01, -0.15, 0], [0.03, -0.26, 0], 0.058);
      b.add('box', IRON, [0.025, -0.22, 0], [0.13, 0.04, 0.13]); // bracer
      b.add('dod', STONE_L, [0.035, -0.3, 0], 0.065); // fist
    }),
    hammer: build((b) => {
      b.seg('cyl6', '#5d4037', [0, -0.14, 0], [0, 0.4, 0], 0.022);
      b.add('cyl6', IRON, [0, 0.0, 0], [0.028, 0.03, 0.028]);
      b.add('cyl6', IRON, [0, 0.25, 0], [0.028, 0.03, 0.028]);
      b.add('box', STONE_D, [0, 0.44, 0], [0.22, 0.13, 0.15]); // head
      b.add('box', IRON, [0, 0.44, 0], [0.235, 0.03, 0.16]); // band
      b.mirror('box', STONE_L, [0, 0.44, 0.08], [0.16, 0.08, 0.01]);
      b.add('cone4', IRON, [0, 0.52, 0], [0.04, 0.06, 0.04], [0, PI / 4, 0]);
    }),
    hammerRune: build((b) => b.mirror('box', '#ffffff', [0, 0.44, 0.086], [0.07, 0.05, 0.005])),
    shield: build((b) => {
      b.add('box', IRON, [0, 0, 0], [0.04, 0.4, 0.27]);
      b.add('box', STONE_L, [0.006, 0, 0], [0.04, 0.36, 0.23]);
      b.add('box', STONE, [0.012, 0, 0], [0.04, 0.3, 0.17]);
      b.add('cone4', IRON, [0, -0.23, 0], [0.135, 0.08, 0.025], [PI, PI / 2, 0]);
    }),
    emblem: build((b) => {
      // Bastion crest: a crystal over two chevrons
      b.add('oct', '#ffffff', [0.035, 0.07, 0], [0.012, 0.07, 0.04]);
      b.add('box', '#ffffff', [0.035, -0.02, 0.035], [0.01, 0.025, 0.07], [0.6, 0, 0]);
      b.add('box', '#ffffff', [0.035, -0.02, -0.035], [0.01, 0.025, 0.07], [-0.6, 0, 0]);
      b.add('box', '#ffffff', [0.035, -0.08, 0.035], [0.01, 0.025, 0.07], [0.6, 0, 0]);
      b.add('box', '#ffffff', [0.035, -0.08, -0.035], [0.01, 0.025, 0.07], [-0.6, 0, 0]);
    }),
    spikes: build((b) => {
      b.mirror('oct', '#ffffff', [-0.02, 0.73, 0.22], [0.03, 0.09, 0.03], [0.3, 0, 0.2]);
      b.mirror('oct', '#ffffff', [-0.08, 0.7, 0.18], [0.022, 0.065, 0.022], [0.5, 0, 0.6]);
    }),
    core: build((b) => b.add('ico1', '#ffffff', 0, 0.06)),
    stone: build((b) => b.add('dod', STONE_L, 0, 0.035)),
  }));
  const runeMat = glowMat('brann:runes', c, 1.6);
  const visorMat = glowMat('brann:visor', '#ffcc80', 2.2);
  const root = new THREE.Group();
  const body = pivot(root);
  const legL = pivot(body, 0, 0.25, -0.085);
  const legR = pivot(body, 0, 0.25, 0.085);
  mesh(G.leg, VC(), legL);
  mesh(G.leg, VC(), legR);
  const torso = pivot(body);
  mesh(G.torso, VC(), torso);
  mesh(G.runes, runeMat, torso);
  const head = pivot(torso, 0.03, 0.66, 0);
  mesh(G.head, VC(), head);
  mesh(G.visor, visorMat, head);
  const armL = pivot(torso, 0, 0.6, -0.25);
  const armR = pivot(torso, 0, 0.6, 0.25);
  armL.rotation.x = 0.15;
  armR.rotation.x = -0.15;
  mesh(G.arm, VC(), armL);
  mesh(G.arm, VC(), armR);
  const handL = pivot(armL, 0.035, -0.3, -0.04);
  const handR = pivot(armR, 0.035, -0.3, 0);
  const hammer = pivot(handR);
  mesh(G.hammer, VC(), hammer);
  mesh(G.hammerRune, runeMat, hammer);
  const shield = pivot(handL, 0.06, 0.07, -0.02);
  mesh(G.shield, VC(), shield);
  mesh(G.emblem, runeMat, shield);
  // level parts
  const spikes = mesh(G.spikes, glowMat('brann:spikes', c, 1.2), torso);
  const core = mesh(G.core, glowMat('brann:core', '#ffab40', 3), torso, 0.12, 0.5, 0);
  const orbit = pivot(body, 0, 0.45, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2;
    mesh(G.stone, VC(), orbit, Math.cos(a) * 0.34, Math.sin(i * 1.7) * 0.05, Math.sin(a) * 0.34);
  }
  const parts = [
    { level: 5, obj: spikes },
    { level: 10, obj: core },
    { level: 10, obj: orbit },
  ];

  return finishHero(root, {
    height: 0.85,
    glows: [{ mat: runeMat, pulse: 2 }, { mat: visorMat }],
    update(dt, hero, t, st) {
      const s = Math.sin(st.walk * 0.85);
      const mv = st.mv;
      legL.rotation.z = s * 0.45 * mv;
      legR.rotation.z = -s * 0.45 * mv;
      // heavy, rolling gait + slow breathing idle
      body.position.y = Math.abs(Math.cos(st.walk * 0.85)) * 0.035 * mv + Math.sin(t * 1.6) * 0.008 * (1 - mv);
      body.rotation.x = s * 0.06 * mv;
      body.rotation.z = -0.06 * mv;
      // overhead hammer smash: raise (0..0.3) -> slam (0.3..0.45) -> recover
      const p = 1 - st.atk;
      let smash = 0;
      if (st.atk > 0) smash = p < 0.3 ? (p / 0.3) * 2.7 : p < 0.45 ? 2.7 - ((p - 0.3) / 0.15) * 1.9 : 0.8 * (1 - (p - 0.45) / 0.55);
      const cast = st.cast;
      const slam = cast > 0.6 ? (1 - cast) / 0.4 : cast / 0.6; // 0 -> 1 -> 0 over the cast
      armR.rotation.z = -s * 0.3 * mv + smash + slam * 2.4;
      armL.rotation.z = s * 0.3 * mv + 0.25 + slam * 2.2;
      // idle: hammer head rests forward-down; the overhead swing rotates it up and over
      hammer.rotation.z = -1.9 + Math.min(1, smash) * 0.5 + slam * 0.6;
      torso.rotation.z = -(smash > 1.5 ? (smash - 1.5) * 0.08 : 0) - slam * 0.15;
      body.position.y -= cast > 0 && cast < 0.6 ? Math.sin((cast / 0.6) * PI) * 0.05 : 0;
      levelParts(parts, st.level);
      if (orbit.visible) {
        orbit.rotation.y += dt * 1.4;
        core.scale.setScalar(1 + Math.sin(t * 5) * 0.12);
      }
    },
  });
}
