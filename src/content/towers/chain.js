import { TowerBehaviors } from '../../sim/registry.js';
import { acquireTarget, canHitAir, canHitGround, makeHit } from '../../sim/towerHelpers.js';
import { describeHitMods, describeStatuses, hitY, muzzle, nearestEnemy, num, scaledStatuses } from './common.js';

/**
 * 'chain' — Tesla Coil. Every 1/rate s a bolt strikes the target and arcs to up to `chains` enemies
 * in total, each jump reaching `chainRange` tiles and multiplying damage by `chainFalloff`.
 * stats.statuses apply to the FIRST target only (Overcharger stun); stats.chainStatuses to every target.
 * Emits fx 'chain' { points:[{x,y,z}], color, width, tower }.
 */
const _m = { x: 0, y: 0, z: 0 };

function strike(tower, first, game) {
  const s = tower.stats;
  const st = tower.state;
  const hits = st.hits || (st.hits = []);
  hits.length = 0;
  const air = canHitAir(tower);
  const ground = canHitGround(tower);
  const base = makeHit(tower);
  base.statuses = scaledStatuses(tower);
  const chainSts = s.chainStatuses || null;
  muzzle(tower, _m, 0);
  const points = [{ x: _m.x, y: _m.y + 0.1, z: _m.z }];
  const maxN = Math.max(1, s.chains || 1);
  const falloff = s.chainFalloff ?? 0.8;
  const range = s.chainRange ?? 1.6;
  let cur = first;
  let mul = 1;
  for (let i = 0; i < maxN && cur; i++) {
    hits.push(cur);
    points.push({ x: cur.x, y: hitY(cur), z: cur.z });
    const hit = i === 0 ? base : { ...base, statuses: chainSts };
    if (i === 0 && chainSts) hit.statuses = base.statuses ? base.statuses.concat(chainSts) : chainSts;
    game.hitEnemy(cur, hit, mul);
    mul *= falloff;
    cur = nearestEnemy(game, cur.x, cur.z, range, air, ground, hits, hits.length);
  }
  st.lastChain = hits.length;
  game.fx('chain', { points, color: s.boltColor || tower.def.boltColor || '#ffe95c', width: s.boltWidth ?? 1, tower });
  return hits.length;
}

TowerBehaviors.chain = {
  update(tower, dt, game) {
    const s = tower.stats;
    tower.cooldown -= dt;
    const ready = tower.cooldown <= 0;
    const target = acquireTarget(tower, game, ready);
    if (!target) return;
    tower.aim = Math.atan2(target.z - tower.z, target.x - tower.x);
    if (!ready) return;
    tower.cooldown = 1 / Math.max(0.05, s.rate);
    strike(tower, target, game);
    game.emit('towerFired', { tower, target });
  },
  describe(tower) {
    const s = tower.stats || {};
    const out = [];
    const n = s.chains || 1;
    const f = s.chainFalloff ?? 0.8;
    out.push(`Chains: ${n} targets${f < 1 ? ` (x${num(f)} per jump)` : ' (no falloff)'}`);
    out.push(`Jump range: ${num(s.chainRange ?? 1.6)}`);
    if (n > 1) {
      let total = 0;
      let m = 1;
      for (let i = 0; i < n; i++) {
        total += m;
        m *= f;
      }
      out.push(`Full chain: ${num(total * (s.damage || 0))} total dmg`);
    }
    if (s.statuses?.length) {
      const lines = describeStatuses(s.statuses);
      for (const l of lines) out.push(`First target: ${l}`);
    }
    if (s.chainStatuses?.length) describeStatuses(s.chainStatuses, out);
    describeHitMods({ ...s, splash: 0 }, out);
    return out;
  },
};

