import * as THREE from 'three';
import { auraMat, build, cached, finishHero, glowMat, levelParts, mesh, PI, pivot, sh, VC } from './kit.js';

/**
 * Seraphine, the Ashen Phoenix: a hovering pyromancer with great flaming phoenix wings, fiery hair
 * and an ember tail instead of legs. Wings beat faster while she flies; fire gathers in her hands
 * when she attacks. Level parts: L5 flame tiara, L10 a blazing sun-disc halo and larger wings.
 */
const ROBE = '#b71c1c';
const ROBE_D = '#7f0000';
const GOLD = '#ffca28';
const SKIN = '#f6d0b1';

export function seraphineModel(def) {
  const c = def.color || '#ff7a2e';
  const G = cached('hero:seraphine', () => ({
    body: build((b) => {
      b.add('cone8', ROBE, [0, 0.2, 0], [0.12, 0.34, 0.11], [PI, 0, 0]); // flowing skirt (tapers down)
      b.add('cone8', ROBE_D, [-0.02, 0.06, 0], [0.06, 0.14, 0.055], [PI, 0, 0.15]);
      b.add('frus8', ROBE, [0, 0.43, 0], [0.075, 0.17, 0.066], [PI, 0, 0]); // bodice
      b.add('cyl8', GOLD, [0, 0.36, 0], [0.08, 0.025, 0.07]); // sash
      b.add('oct', GOLD, [0.075, 0.36, 0], [0.012, 0.03, 0.02]);
      b.add('cone6', GOLD, [0.0, 0.51, 0], [0.085, 0.05, 0.08]); // gilded collar
      b.mirror('sph', ROBE, [0, 0.5, 0.075], 0.035); // shoulders
    }),
    head: build((b) => {
      b.add('sph', SKIN, [0.0, 0.07, 0], [0.058, 0.064, 0.056]);
      b.add('ico', '#8d1d0e', [-0.015, 0.09, 0], [0.065, 0.058, 0.066]); // hair cap
      b.add('cyl8', GOLD, [0, 0.11, 0], [0.062, 0.012, 0.064], [0, 0, -0.15]); // circlet
    }),
    hair: build((b) => {
      // flame-hair locks streaming back
      b.add('cone4', '#ffffff', [-0.07, 0.11, 0], [0.04, 0.14, 0.03], [0, 0, 1.25]);
      b.add('cone4', '#ffffff', [-0.06, 0.15, 0.03], [0.03, 0.12, 0.025], [0.3, 0, 1.0]);
      b.add('cone4', '#ffffff', [-0.06, 0.15, -0.03], [0.03, 0.12, 0.025], [-0.3, 0, 1.0]);
      b.add('cone4', '#ffffff', [-0.08, 0.06, 0], [0.035, 0.16, 0.025], [0, 0, 1.5]);
    }),
    eyes: build((b) => b.mirror('sph', '#ffffff', [0.054, 0.075, 0.021], 0.009)),
    arm: build((b) => {
      b.seg('cyl6', ROBE, [0, 0, 0], [0.01, -0.11, 0], 0.025);
      b.seg('cyl6', SKIN, [0.01, -0.11, 0], [0.02, -0.2, 0], 0.02);
      b.add('cyl6', GOLD, [0.015, -0.15, 0], [0.025, 0.02, 0.025]);
      b.add('sph', SKIN, [0.02, -0.21, 0], 0.022);
    }),
    flame: build((b) => {
      b.add('ico1', '#ffffff', 0, 0.035);
    }),
    // one wing (extends along +Z): a fan of feathers from the shoulder blade, two layers
    featherIn: build((b) => {
      for (let i = 0; i < 6; i++) {
        const a = 0.85 - (i / 5) * 1.25; // up-out .. down-out
        b.add('leaf', '#ffffff', [-0.01 * i, 0, 0.02], [0.07, 1, 0.2 + Math.sin((i / 5) * PI) * 0.06], [-a, -0.15, 0]);
      }
    }),
    featherOut: build((b) => {
      for (let i = 0; i < 7; i++) {
        const a = 1.0 - (i / 6) * 1.45;
        b.add('leaf', '#ffffff', [-0.015 - 0.008 * i, 0, 0.03], [0.06, 1, 0.34 + Math.sin((i / 6) * PI) * 0.12 - i * 0.015], [-a, -0.25, 0]);
      }
    }),
    wingBone: build((b) => b.seg('cyl4', ROBE_D, [0, 0, 0], [-0.02, 0.05, 0.12], 0.014)),
    tail: build((b) => {
      for (let i = 0; i < 5; i++) b.add('leaf', '#ffffff', [0, 0, 0], [0.05, 1, 0.3 - Math.abs(i - 2) * 0.05], [PI / 2 + (i - 2) * 0.22, 0, 0]);
    }),
    tiara: build((b) => {
      for (let i = 0; i < 5; i++) b.add('cone4', '#ffffff', [0.02, 0.15, (i - 2) * 0.025], [0.012, 0.06 - Math.abs(i - 2) * 0.012, 0.012], [(i - 2) * 0.3, 0, -0.15]);
    }),
    halo: build((b) => {
      b.add('torus', '#ffffff', 0, [0.15, 0.15, 0.3], [0, PI / 2, 0]);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * PI * 2;
        b.add('cone4', '#ffffff', [0, Math.cos(a) * 0.19, Math.sin(a) * 0.19], [0.012, 0.05, 0.012], [a, 0, 0]);
      }
    }),
  }));
  const flameMat = glowMat('sera:flame', c, 2.4);
  const hotMat = glowMat('sera:hot', '#ffd54f', 2.6);
  const wingMat = glowMat('sera:wing', '#ff5a1f', 0.9);
  const tipMat = glowMat('sera:tip', '#ffa726', 1.1);
  const root = new THREE.Group();
  const body = pivot(root, 0, 0.26, 0);
  mesh(G.body, VC(), body);
  const head = pivot(body, 0.01, 0.54, 0);
  mesh(G.head, VC(), head);
  mesh(G.hair, flameMat, head);
  mesh(G.eyes, hotMat, head);
  const armL = pivot(body, 0, 0.49, -0.085);
  const armR = pivot(body, 0, 0.49, 0.085);
  armL.rotation.x = 0.2;
  armR.rotation.x = -0.2;
  mesh(G.arm, VC(), armL);
  mesh(G.arm, VC(), armR);
  const fireL = mesh(G.flame, hotMat, armL, 0.03, -0.24, 0);
  const fireR = mesh(G.flame, hotMat, armR, 0.03, -0.24, 0);
  // ember tail below the skirt
  const tail = pivot(body, -0.03, 0.02, 0);
  mesh(G.tail, flameMat, tail);
  tail.rotation.z = -0.5;
  // wings
  const wings = pivot(body, -0.06, 0.46, 0);
  const mkWing = (side) => {
    const w = pivot(wings, 0, 0, side * 0.03);
    const inner = pivot(w);
    mesh(G.wingBone, VC(), inner);
    const outer = pivot(inner, -0.012, 0, 0);
    mesh(G.featherOut, tipMat, outer);
    mesh(G.featherIn, wingMat, inner);
    if (side < 0) w.scale.z = -1;
    return { w, inner, outer };
  };
  const wl = mkWing(-1);
  const wr = mkWing(1);
  const tiara = mesh(G.tiara, hotMat, head);
  const halo = mesh(G.halo, auraMat('sera:halo', '#ffb300', 0.55), head, -0.09, 0.07, 0);
  const parts = [
    { level: 5, obj: tiara },
    { level: 10, obj: halo },
  ];

  return finishHero(root, {
    height: 1.0,
    glows: [{ mat: flameMat, pulse: 6 }, { mat: hotMat }, { mat: wingMat }, { mat: tipMat, pulse: 4 }],
    update(dt, hero, t, st) {
      const mv = st.mv;
      const diving = !!hero?.state?.dive;
      st.flap = (st.flap || 0) + dt * (3 + mv * 5 + (diving ? 10 : 0));
      const f = Math.sin(st.flap);
      // hover bob (synchronised with the wing beat) and a forward lean when flying
      body.position.y = 0.26 + 0.04 + f * 0.03 * (1 + mv) + Math.sin(t * 1.3) * 0.02;
      body.rotation.z = -0.25 * mv - (diving ? 0.5 : 0);
      for (const w of [wl, wr]) {
        w.inner.rotation.x = -0.35 + f * 0.45; // beat
        w.inner.rotation.y = -0.45 - mv * 0.3;
        w.outer.rotation.x = f * 0.15;
      }
      tail.rotation.x = Math.sin(t * 2.1) * 0.15;
      tail.rotation.z = -0.5 - mv * 0.5;
      // attack: right hand flings a fireball; cast: both arms thrust forward
      const a = st.atk;
      armR.rotation.z = 0.25 + (a > 0 ? Math.sin((1 - a) * PI) * 1.4 : 0) + st.cast * 1.3;
      armL.rotation.z = 0.25 + Math.sin(t * 1.7) * 0.08 + st.cast * 1.3;
      const flare = 1 + a * 0.8 + st.cast * 0.8;
      fireR.scale.setScalar(flare * (1 + Math.sin(t * 17) * 0.1));
      fireL.scale.setScalar((0.8 + st.cast * 0.8) * (1 + Math.sin(t * 13) * 0.1));
      levelParts(parts, st.level);
      const big = st.level >= 10 ? 1.45 : 1.2;
      wings.scale.setScalar(big);
      if (halo.visible) halo.rotation.x += dt * 0.8;
    },
  });
}
