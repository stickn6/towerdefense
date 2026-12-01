import { TowerBehaviors } from '../../sim/registry.js';
import { acquireTarget, aimAt, canHitAir, canHitGround, makeHit, validTarget } from '../../sim/towerHelpers.js';
import { describeHitMods, describeStatuses, hitY, muzzle, num, scaledStatuses } from './common.js';

/**
 * 'rail' — Railgun. Turns toward its target (slowly), charges for `charge` seconds (default 0.45),
 * then fires a hitscan slug along its aim that hits EVERY enemy (ground and air, including hidden ones)
 * within `width` (default 0.32 + enemy size) of the line, out to `range` (+0.5).
 * Each successive enemy along the line takes `pierceFalloff` (default 1 = none) times the previous damage.
 * Annihilator: stats.execute (core HitSpec). Emits fx 'rail' {from, to, color, width, tower}.
 * View state: tower.state.charge (0..1 while charging), tower.state.charging.
 */
const _m = { x: 0, y: 0, z: 0 };

function fire(tower, game) {
  const s = tower.stats;
  const st = tower.state;
  muzzle(tower, _m, s.muzzleForward ?? 0.45);
  const ca = Math.cos(tower.aim);
  const sa = Math.sin(tower.aim);
  const len = s.range + 0.5;
  const air = canHitAir(tower);
  const ground = canHitGround(tower);
  const hit = makeHit(tower);
  hit.statuses = scaledStatuses(tower);
  const w = s.width ?? 0.32;
  // collect enemies along the line, sorted by distance along it
  const hits = st.hits || (st.hits = []);
  const along = st.along || (st.along = []);
  hits.length = 0;
  along.length = 0;
  for (const e of game.enemies) {
    if (!e.alive || e.untargetable) continue;
    if (e.flying ? !air : !ground) continue;
    const dx = e.x - tower.x;
    const dz = e.z - tower.z;
    const t = dx * ca + dz * sa;
    if (t < 0 || t > len) continue;
    const perp = Math.abs(-dx * sa + dz * ca);
    if (perp > w + 0.18 * (e.size || 1)) continue;
    // insertion sort by t (lists are short)
    let k = along.length;
    hits.push(e);
    along.push(t);
    while (k > 0 && along[k - 1] > t) {
      along[k] = along[k - 1];
      hits[k] = hits[k - 1];
      k--;
    }
    along[k] = t;
    hits[k] = e;
  }
  const falloff = s.pierceFalloff ?? 1;
  let mul = 1;
  for (const e of hits) {
    game.hitEnemy(e, hit, mul);
    mul *= falloff;
  }
  const tgt = tower.target;
  const endY = tgt ? hitY(tgt) : 0.4;
  game.fx('rail', {
    from: { x: _m.x, y: _m.y, z: _m.z },
    to: { x: tower.x + ca * len, y: endY, z: tower.z + sa * len },
    color: s.railColor || '#4dd0e1',
    width: s.railWidth ?? 1,
    hits: hits.length,
    tower,
  });
  game.emit('towerFired', { tower, target: tgt, hits: hits.length });
  st.lastHits = hits.length;
}

TowerBehaviors.rail = {
  init(tower) {
    tower.state.charge = 0;
    tower.state.charging = false;
  },
  update(tower, dt, game) {
    const s = tower.stats;
    const st = tower.state;
    tower.cooldown -= dt;
    const turn = s.turnRate ?? 4.5;
    if (st.charging) {
      let target = tower.target;
      if (!validTarget(tower, target, game, s.range * 1.1)) target = acquireTarget(tower, game, true);
      if (target) aimAt(tower, target, dt, turn * 0.6);
      st.charge = Math.min(1, st.charge + dt / Math.max(0.05, s.charge ?? 0.45));
      if (st.charge >= 1) {
        st.charging = false;
        st.charge = 0;
        tower.cooldown = 1 / Math.max(0.05, s.rate);
        fire(tower, game);
      } else if (!target && st.charge > 0.2) {
        // target lost: discharge harmlessly slower
        st.charge = Math.max(0, st.charge - dt * 2);
      }
      return;
    }
    const ready = tower.cooldown <= 0;
    const target = acquireTarget(tower, game, ready);
    if (!target) return;
    const aligned = aimAt(tower, target, dt, turn);
    if (ready && aligned) {
      st.charging = true;
      st.charge = 0;
    }
  },
  describe(tower) {
    const s = tower.stats || {};
    const out = ['Pierces every enemy along its line'];
    out.push(`Charge time: ${num(s.charge ?? 0.45)}s`);
    if ((s.pierceFalloff ?? 1) < 1) out.push(`Each pierce: x${num(s.pierceFalloff)} damage`);
    describeHitMods(s, out);
    describeStatuses(s.statuses, out);
    return out;
  },
};
