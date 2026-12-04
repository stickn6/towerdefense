import { TowerBehaviors } from '../../sim/registry.js';
import { turnToward } from '../../core/util.js';
import { validTarget } from '../../sim/towerHelpers.js';
import { bestTarget, describeStatuses, num, scaledStatuses } from './common.js';

/**
 * 'beam' — Prism Lens. Continuous beam(s): damage per second = dps * rateMul * ramp, where ramp grows
 * linearly from 1 to `rampMax` over `rampTime` seconds while the beam stays on the same target and
 * resets when it retargets. `beams` (default 1) separate beams lock onto different enemies (Refractor).
 * Damage is applied in 0.1 s pulses. stats.statuses are applied on every pulse.
 *
 * View contract — tower.state.beams: [{ target: Enemy|null, t: seconds on target, ramp: 0..1, power: mul }]
 * and tower.state.beamTime (game time of the last update with an active beam).
 */
const PULSE = 0.1;

function ensureBeams(tower) {
  const n = Math.max(1, tower.stats.beams || 1);
  const st = tower.state;
  const arr = st.beams || (st.beams = []);
  while (arr.length < n) arr.push({ target: null, t: 0, ramp: 0, power: 1, acc: 0, pulse: 0, index: arr.length });
  if (arr.length > n) arr.length = n;
  return arr;
}

TowerBehaviors.beam = {
  init(tower) {
    ensureBeams(tower);
  },
  update(tower, dt, game) {
    const s = tower.stats;
    const st = tower.state;
    const beams = ensureBeams(tower);
    const rampMax = Math.max(1, s.rampMax ?? 3);
    const rampTime = Math.max(0.1, s.rampTime ?? 3);
    const base = (s.dps || 0) * (s.rateMul ?? 1);
    const type = s.damageType || tower.def.damageType || 'arcane';
    const skip = st.skip || (st.skip = []);
    if (st.mode !== tower.targeting) {
      st.mode = tower.targeting;
      for (const b of beams) b.target = null;
    }
    let active = 0;
    for (let i = 0; i < beams.length; i++) {
      const b = beams[i];
      let ok = validTarget(tower, b.target, game);
      if (ok) {
        for (let k = 0; k < i; k++)
          if (beams[k].target === b.target) {
            ok = false;
            break;
          }
      }
      if (!ok) {
        skip.length = 0;
        for (let k = 0; k < beams.length; k++) if (k !== i && beams[k].target) skip.push(beams[k].target);
        b.target = bestTarget(tower, game, s.range, skip, skip.length);
        b.t = 0;
        b.acc = 0;
        b.pulse = 0;
        if (!b.target) {
          b.ramp = 0;
          b.power = 1;
          continue;
        }
      }
      active++;
      b.t += dt;
      b.ramp = Math.min(1, b.t / rampTime);
      b.power = 1 + (rampMax - 1) * b.ramp;
      b.acc += base * b.power * dt;
      b.pulse += dt;
      if (b.pulse >= PULSE) {
        b.pulse = 0;
        const e = b.target;
        game.damageEnemy(e, b.acc, type, tower, { dot: true });
        b.acc = 0;
        if (e.alive) {
          const sts = scaledStatuses(tower);
          if (sts) for (const x of sts) game.applyStatus(e, x.id, x, tower);
        }
      }
    }
    let main = null;
    for (let i = 0; i < beams.length && !main; i++) main = beams[i].target;
    tower.target = main;
    if (main) {
      const want = Math.atan2(main.z - tower.z, main.x - tower.x);
      tower.aim = turnToward(tower.aim, want, 10 * dt);
      st.beamTime = game.time;
      if (!st.wasActive) game.emit('towerFired', { tower, target: main });
    }
    st.wasActive = !!main;
    st.activeBeams = active;
  },
  describe(tower) {
    const s = tower.stats || {};
    const out = [];
    const dps = (s.dps || 0) * (s.rateMul ?? 1);
    out.push(`Beam: ${num(dps)} → ${num(dps * (s.rampMax ?? 3))} dps`);
    out.push(`Ramp: x${num(s.rampMax ?? 3)} over ${num(s.rampTime ?? 3)}s on the same target`);
    if ((s.beams || 1) > 1) out.push(`Beams: ${s.beams} (separate targets)`);
    describeStatuses(s.statuses, out);
    return out;
  },
};
