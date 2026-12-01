import { TowerBehaviors } from '../../sim/registry.js';
import { canHitAir, canHitGround, makeHit } from '../../sim/towerHelpers.js';
import { applyBestBuff, buffable, describeStatuses, num, pct, scaledStatuses } from './common.js';

/**
 * 'vortex' — Gravity Well. Every 1/rate s, if any (ground) enemy is in range, emits a gravity pulse:
 * each enemy in range is dragged `pull` tiles BACK along its path (never below dist 0), then takes the
 * tower's hit (damage + statuses, e.g. slow).
 *   Pull strength x (1 - ccResist), bosses x0.35, and "gravity fatigue": every pull an enemy suffers
 *   reduces further pulls by 30% (max 85%), recovering at 12%/s — so stacked wells cannot stall forever.
 *   timeField: Time Distorter — continuous slow of this power on ALL enemies in range (air too).
 *   buffRate:  Time Distorter — towers in range attack faster (strongest Time Distorter applies).
 * Emits fx 'pull' {x, z, radius, color, tower}. View state: tower.state.pulseTime.
 */
const FIELD_TICK = 0.2;

export function gravityPull(e, amount, game) {
  if (!e.alive || e.untargetable || e.flying || !(amount > 0)) return 0;
  const st = e.state;
  const now = game.time;
  let fat = st.gravFatigue || 0;
  if (fat > 0) fat = Math.max(0, fat - (now - (st.gravTime || 0)) * 0.12);
  let mul = (1 - (e.def.ccResist || 0)) * (e.boss ? 0.35 : 1) * (1 - fat);
  st.gravFatigue = Math.min(0.85, fat + 0.3);
  st.gravTime = now;
  const d = Math.min(e.dist, amount * mul);
  if (d <= 0) return 0;
  e.dist -= d;
  e.updatePosition();
  return d;
}

TowerBehaviors.vortex = {
  support: true,
  applyBuffs(tower, game) {
    const s = tower.stats;
    if (!(s.buffRate > 0)) return;
    const r = (s.range || 0) + 0.05;
    for (const t of game.towers) {
      if (!buffable(t, tower)) continue;
      if ((t.x - tower.x) ** 2 + (t.z - tower.z) ** 2 > r * r) continue;
      applyBestBuff(t, 'timeRate', 'rate', s.buffRate);
    }
  },
  update(tower, dt, game) {
    const s = tower.stats;
    const st = tower.state;
    if (s.timeField > 0) {
      st.fieldT = (st.fieldT ?? 0) - dt;
      if (st.fieldT <= 0) {
        st.fieldT = FIELD_TICK;
        const slow = st.fieldSlow || (st.fieldSlow = { power: 0, duration: 0.45 });
        slow.power = s.timeField;
        for (const e of game.enemiesInRadius(tower.x, tower.z, s.range, { air: true, ground: true, includeHidden: true })) {
          game.applyStatus(e, 'slow', slow, tower);
        }
      }
    }
    tower.cooldown -= dt;
    if (tower.cooldown > 0) return;
    const list = game.enemiesInRadius(tower.x, tower.z, s.range, {
      air: canHitAir(tower),
      ground: canHitGround(tower),
      includeHidden: true,
    });
    if (!list.length) return;
    tower.cooldown = 1 / Math.max(0.05, s.rate);
    const hit = makeHit(tower);
    hit.statuses = scaledStatuses(tower);
    let pulled = 0;
    for (const e of list) {
      pulled += gravityPull(e, s.pull || 0, game);
      game.hitEnemy(e, hit, 1);
    }
    st.pulseTime = game.time;
    st.lastPulled = pulled;
    tower.target = list[0];
    game.fx('pull', { x: tower.x, z: tower.z, radius: s.range, color: s.pullColor || (s.timeField ? '#ffd27a' : '#8c9eff'), tower, count: list.length });
    game.emit('towerFired', { tower, target: list[0], count: list.length });
  },
  describe(tower) {
    const s = tower.stats || {};
    const out = [];
    const every = 1 / Math.max(0.05, s.rate || 0.25);
    out.push(`Gravity pulse every ${num(every)}s: pulls enemies ${num(s.pull || 0)} tiles back`);
    out.push('Bosses and CC-resistant foes are pulled less; repeated pulls weaken');
    describeStatuses(s.statuses, out);
    if (s.timeField) out.push(`Time field: enemies in range (incl. air) slowed ${pct(s.timeField)}`);
    if (s.buffRate) out.push(`Towers in range: +${pct(s.buffRate)} attack speed`);
    out.push('Pulses hit ground enemies only');
    return out;
  },
};
