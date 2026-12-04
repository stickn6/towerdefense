import * as THREE from 'three';
import { build, cached, mesh, pivot, VC } from './kit.js';

/**
 * Shared humanoid rig for the mage/ranger/engineer heroes.
 *   const r = humanoid('kael', { ... });   // returns pivots to hang parts on
 * Structure (facing +X, right side = +Z):
 *   root
 *    └ body (bob / lean)
 *       ├ legL / legR   (hip pivots; geometry hangs down to y = 0)
 *       └ torso (static merged geometry built by opts.torso(builder))
 *          ├ armL / armR (shoulder pivots; geometry hangs down; handL/handR groups at the hand)
 *          └ head (group at neck height; geometry from opts.head(builder))
 */
export function humanoid(key, o) {
  const hipY = o.hipY ?? 0.3;
  const shY = o.shoulderY ?? 0.58;
  const shW = o.shoulderW ?? 0.115;
  const armLen = o.armLen ?? 0.22;
  const legLen = hipY;
  const G = cached('hero:' + key + ':rig', () => ({
    leg: build((b) => {
      b.seg('cyl6', o.legColor, [0, 0, 0], [0, -legLen * 0.55, 0], o.legR ?? 0.034);
      b.seg('cyl6', o.legColor2 ?? o.legColor, [0, -legLen * 0.55, 0], [0, -legLen + 0.03, 0], (o.legR ?? 0.034) * 0.9);
      b.add('box', o.bootColor, [0.025, -legLen + 0.025, 0], [0.1, 0.05, 0.065]);
      if (o.bootCuff) b.add('cyl6', o.bootCuff, [0, -legLen + 0.07, 0], [0.04, 0.03, 0.04]);
    }),
    arm: build((b) => {
      b.add('sph', o.shoulderColor ?? o.sleeveColor, [0, 0, 0], o.shoulderR ?? 0.045);
      b.seg('cyl6', o.sleeveColor, [0, 0, 0], [0.01, -armLen * 0.55, 0], o.armR ?? 0.032);
      b.seg('cyl6', o.sleeveColor2 ?? o.sleeveColor, [0.01, -armLen * 0.55, 0], [0.02, -armLen + 0.02, 0], (o.armR ?? 0.032) * 0.85);
      if (o.cuffColor) b.add('cyl6', o.cuffColor, [0.02, -armLen + 0.03, 0], [0.034, 0.025, 0.034]);
      b.add('sph', o.handColor ?? o.skin, [0.02, -armLen, 0], 0.028);
    }),
    torso: build((b) => o.torso(b)),
    head: build((b) => o.head(b)),
  }));
  const root = new THREE.Group();
  const body = pivot(root);
  const legL = pivot(body, 0, hipY, -0.06);
  const legR = pivot(body, 0, hipY, 0.06);
  mesh(G.leg, VC(), legL);
  mesh(G.leg, VC(), legR);
  const torso = pivot(body);
  mesh(G.torso, VC(), torso);
  const armL = pivot(torso, 0, shY, -shW);
  const armR = pivot(torso, 0, shY, shW);
  armL.rotation.x = 0.12;
  armR.rotation.x = -0.12;
  mesh(G.arm, VC(), armL);
  mesh(G.arm, VC(), armR);
  const handL = pivot(armL, 0.02, -armLen, 0);
  const handR = pivot(armR, 0.02, -armLen, 0);
  const head = pivot(torso, o.headX ?? 0, o.neckY ?? shY + 0.06, 0);
  mesh(G.head, VC(), head);
  return { root, body, torso, legL, legR, armL, armR, handL, handR, head, hipY, shY };
}

/** standard locomotion for humanoids: legs + counter-swinging arms + bob */
export function locomote(r, st, { legAmp = 0.6, armAmp = 0.45, bob = 0.03, idleBob = 0.01, lean = 0.08 } = {}) {
  const s = Math.sin(st.walk);
  const mv = st.mv;
  r.legL.rotation.z = s * legAmp * mv;
  r.legR.rotation.z = -s * legAmp * mv;
  r.body.position.y = Math.abs(Math.cos(st.walk)) * bob * mv + Math.sin(st.t * 2.2) * idleBob * (1 - mv);
  r.body.rotation.z = -lean * mv;
  return -s * armAmp * mv; // arm swing for the left arm (right arm uses the negative)
}
