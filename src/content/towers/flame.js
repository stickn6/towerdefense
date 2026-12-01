import { TowerBehaviors } from '../../sim/registry.js';
import { acquireTarget, aimAt, canHitAir, canHitGround } from '../../sim/towerHelpers.js';
import { angleDiff } from '../../core/util.js';
import { deg, describeStatuses, muzzle, num, scaledStatuses } from './common.js';

/**
 * 'flame' — Flame Brazier. Sprays a cone (stats.cone = half-angle in radians) of fire up to `range`:
 * every 0.1 s everything inside takes dps * rateMul fire damage and gets the tower's statuses (burn).
 *   burnExplode: Inferno Core — burning enemies that die explode for this much fire damage within
 *                burnRadius (default 1.2), igniting survivors (chain reactions). Uses the 'inferno' status.
 *   groundFire:  Dragon's Maw — leaves burning ground patches (zones) along the breath, burn dps = groundFire.
 * View state: tower.state.flameTime (game time of the last spray), emits fx 'cone' every tick.
 */
const TICK = 0.1;
const _m = { x: 0, y: 0, z: 0 };

const INFERNO_EXTRA = {
  key: (s) => s.burnExplode || null,
  add(s, list, mul) {
    if (!s.burnExplode) return;
    const burn = list.find((x) => x.id === 'burn') || null;
    list.push({
      id: 'inferno',
      damage: s.burnExplode * mul,
      radius: s.burnRadius ?? 1.2,
      duration: (burn?.duration ?? 3) + 0.25,
      burn: burn ? { dps: burn.dps * 0.75, duration: burn.duration } : null,
    });
  },
};

function spray(tower, game, step) {
  const s = tower.stats;
  const st = tower.state;
  const range = s.range;
  const r2 = range * range;
  const half = s.cone ?? 0.6;
  const air = canHitAir(tower);
  const ground = canHitGround(tower);
  const dmg = (s.dps || 0) * (s.rateMul ?? 1) * step;
  const sts = scaledStatuses(tower, s.burnExplode ? INFERNO_EXTRA : null);
  const aim = tower.aim;
  const list = game.enemies;
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!e.alive || e.untargetable) continue;
    if (e.flying ? !air : !ground) continue;
    const dx = e.x - tower.x;
    const dz = e.z - tower.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > r2) continue;
    if (d2 > 0.2 && Math.abs(angleDiff(aim, Math.atan2(dz, dx))) > half + 0.12 / Math.sqrt(d2)) continue;
    n++;
    if (dmg > 0) game.damageEnemy(e, dmg, 'fire', tower, { dot: true });
    if (!e.alive || !sts) continue;
    for (const x of sts) game.applyStatus(e, x.id, x, tower);
  }
  return n;
}

function groundFire(tower, game, target) {
  const s = tower.stats;
  const st = tower.state;
  if ((st.zones || 0) >= 4) return;
  const d = Math.min(Math.hypot(target.x - tower.x, target.z - tower.z), s.range * 0.8);
  const a = tower.aim + (game.rng.next() - 0.5) * (s.cone ?? 0.6);
  const x = tower.x + Math.cos(a) * d;
  const z = tower.z + Math.sin(a) * d;
  st.zones = (st.zones || 0) + 1;
  game.addZone({
    x,
    z,
    radius: s.groundFireRadius ?? 0.6,
    duration: s.groundFireDuration ?? 3,
    interval: 0.25,
    immediate: true,
    air: false,
    ground: true,
    source: tower,
    burn: { dps: s.groundFire * (s.damageMul ?? 1), duration: 1.25 },
    visual: { kind: 'napalm', color: '#ff7a2e' },
    onEnemy(e, zone, g) {
      g.applyStatus(e, 'burn', zone.burn, zone.source);
    },
    onEnd() {
      st.zones = Math.max(0, (st.zones || 0) - 1);
    },
  });
}

TowerBehaviors.flame = {
  update(tower, dt, game) {
    const s = tower.stats;
    const st = tower.state;
    st.reacq = (st.reacq ?? 0) - dt;
    const force = st.reacq <= 0;
    if (force) st.reacq = 0.25;
    const target = acquireTarget(tower, game, force);
    if (!target) {
      st.tick = 0;
      return;
    }
    const aligned = aimAt(tower, target, dt, s.turnRate ?? 7);
    if (!aligned) return;
    st.flameTime = game.time;
    st.tick = (st.tick ?? 0) + dt;
    if (st.tick < TICK) return;
    const step = Math.min(st.tick, 0.25);
    st.tick = 0;
    spray(tower, game, step);
    if (s.groundFire > 0) {
      st.gfT = (st.gfT ?? 0) - step;
      if (st.gfT <= 0) {
        st.gfT = s.groundFireInterval ?? 0.8;
        groundFire(tower, game, target);
      }
    }
    muzzle(tower, _m);
    game.fx('cone', {
      x: _m.x,
      y: _m.y,
      z: _m.z,
      angle: tower.aim,
      spread: s.cone ?? 0.6,
      range: s.range,
      color: s.flameColor || (s.burnExplode ? '#ff3d00' : '#ff8a1e'),
      tower,
    });
    st.fireT = (st.fireT ?? 0) - step;
    if (st.fireT <= 0) {
      st.fireT = 0.6;
      game.emit('towerFired', { tower, target });
    }
  },
  describe(tower) {
    const s = tower.stats || {};
    const out = [`Fire stream: ${num((s.dps || 0) * (s.rateMul ?? 1))} dps to all in a ${deg(s.cone ?? 0.6)} cone`];
    describeStatuses(s.statuses, out);
    if (s.burnExplode) out.push(`Burning deaths explode: ${num(s.burnExplode * (s.damageMul ?? 1))} fire dmg (chain reacts)`);
    if (s.groundFire) out.push(`Scorched earth: ${num(s.groundFire * (s.damageMul ?? 1))} burn dps patches`);
    out.push('Ground only');
    return out;
  },
};
