import { TowerBehaviors } from '../../sim/registry.js';
import { acquireTarget, aimAt, canHitAir, canHitGround, makeHit, projectileVisual, validTarget } from '../../sim/towerHelpers.js';
import { IMPACTS, bestTarget, describeHitMods, describeStatuses, muzzle, num, scaledStatuses } from './common.js';

/**
 * Projectile towers with branch mechanics (an extended version of the core 'projectile' behaviour).
 * Registered as several behaviour names that share this engine:
 *   'ballista'  Ballista                      (multishot volleys, crits)
 *   'artillery' Cannon & Mortar               (cluster bomblets, napalm pools, quake impacts)
 *   'frost'     Frost Spire                   (slowing shards; Blizzard aura when stats.aura)
 *   'venom'     Venom Hive                    (poison; Plague spreads on death when stats.plagueSpread)
 *   'rocket'    Skyhammer Battery             (ripple-fired missile salvos)
 *
 * Stats (in addition to the core projectile stats):
 *   salvo: bool          multishot fills every shot (cycling targets) and ripple-fires (salvoDelay s apart)
 *   cluster, clusterDamage, clusterRadius   bomblets scattered around each impact
 *   napalm (dps), napalmDuration, napalmRadius   burning pool on impact
 *   quake: bool          heavy impacts shake the screen
 *   aura: bool, dps      damage + statuses to everything in range every 1/rate s (no projectile)
 *   plagueSpread: radius poisoned enemies that die spread their poison (see 'plague' status)
 *   turnRate             turret turn speed (rad/s)
 */

const _m = { x: 0, y: 0, z: 0 };
const IMP = {
  c: ['cluster'],
  n: ['napalm'],
  q: ['quake'],
  cn: ['cluster', 'napalm'],
  nq: ['napalm', 'quake'],
  cq: ['cluster', 'quake'],
  cnq: ['cluster', 'napalm', 'quake'],
};
function impactsFor(s) {
  const k = (s.cluster > 0 ? 'c' : '') + (s.napalm > 0 ? 'n' : '') + (s.quake ? 'q' : '');
  return k ? IMP[k] : null;
}

/** plague marker appended to the venom statuses (dps already scaled) */
const PLAGUE_EXTRA = {
  key: (s) => s.plagueSpread || null,
  add(s, list) {
    if (!s.plagueSpread) return;
    const p = list.find((st) => st.id === 'poison');
    list.push({
      id: 'plague',
      radius: s.plagueSpread,
      dps: p?.dps ?? 5,
      maxStacks: p?.maxStacks ?? 5,
      poisonDuration: p?.duration ?? 4,
      duration: p?.duration ?? 4,
    });
  },
};

function shotHit(tower) {
  const hit = makeHit(tower);
  hit.statuses = scaledStatuses(tower, tower.stats.plagueSpread ? PLAGUE_EXTRA : null);
  return hit;
}

function launch(tower, target, game, hit, idx, count) {
  const s = tower.stats;
  muzzle(tower, _m);
  if (count > 1) {
    const lanes = Math.min(count, s.barrels || count);
    const lat = ((idx % lanes) - (lanes - 1) / 2) * (s.barrelSpread ?? 0.1);
    _m.x += -Math.sin(tower.aim) * lat;
    _m.z += Math.cos(tower.aim) * lat;
  }
  let type = s.projectile || 'bullet';
  const data = {};
  const imp = impactsFor(s);
  if (imp && (type === 'arc' || type === 'bomb')) {
    type = 'bomb';
    data.impacts = imp;
    const mul = s.damageMul ?? 1;
    if (s.cluster > 0) {
      data.cluster = s.cluster;
      data.clusterDamage = (s.clusterDamage || 10) * mul;
      data.clusterRadius = s.clusterRadius ?? 1.3;
    }
    if (s.napalm > 0) {
      data.napalm = s.napalm * mul;
      data.napalmDuration = s.napalmDuration ?? 4;
      data.napalmRadius = s.napalmRadius ?? Math.max(0.7, (s.splash || 1) * 0.75);
    }
    if (s.quake) data.quake = s.splash || 1.5;
  }
  if (type === 'missile') {
    const spread = count > 1 ? ((idx % count) / Math.max(1, count - 1) - 0.5) * 2.2 : 0;
    data.launchAngle = tower.aim + spread + (game.rng.next() - 0.5) * 0.3;
    data.turn = s.missileTurn ?? 6;
  }
  if (type === 'arc' || type === 'bomb') data.apex = s.apex;
  game.spawnProjectile({
    type,
    x: _m.x,
    y: _m.y,
    z: _m.z,
    target,
    speed: s.projectileSpeed || 12,
    pierce: s.pierce || 0,
    hit,
    visual: projectileVisual(tower),
    source: tower,
    data,
  });
}

function auraUpdate(tower, dt, game) {
  const s = tower.stats;
  const st = tower.state;
  st.auraT = (st.auraT ?? 0) - dt;
  if (st.auraT > 0) return;
  const interval = 1 / Math.max(0.2, s.rate || 2);
  st.auraT = Math.max(st.auraT + interval, interval * 0.5);
  const list = game.enemiesInRadius(tower.x, tower.z, s.range, {
    air: canHitAir(tower),
    ground: canHitGround(tower),
    includeHidden: true,
  });
  if (!list.length) return;
  st.auraTime = game.time;
  st.auraCount = list.length;
  const dmg = (s.dps || 0) * (s.rateMul ?? 1) * interval;
  const type = s.damageType || tower.def.damageType || 'ice';
  const sts = scaledStatuses(tower);
  for (const e of list) {
    if (dmg > 0) game.damageEnemy(e, dmg, type, tower, { dot: true });
    if (!e.alive || !sts) continue;
    for (const x of sts) {
      if (x.chance != null && game.rng.next() >= x.chance) continue;
      game.applyStatus(e, x.id, x, tower);
    }
  }
}

function fireSalvo(tower, game, dt) {
  const s = tower.stats;
  const st = tower.state;
  st.salvoT -= dt;
  while (st.salvoLeft > 0 && st.salvoT <= 0) {
    let tgt = st.salvoTargets[st.salvoIdx % st.salvoCount];
    if (!tgt || !tgt.alive || tgt.untargetable) {
      tgt = validTarget(tower, tower.target, game, s.range * 1.15) ? tower.target : bestTarget(tower, game, s.range);
    }
    if (!tgt) {
      st.salvoLeft = 0;
      break;
    }
    launch(tower, tgt, game, st.salvoHit, st.salvoIdx, st.salvoTotal);
    st.salvoIdx++;
    st.salvoLeft--;
    st.salvoT += s.salvoDelay ?? 0.07;
    game.emit('towerFired', { tower, target: tgt, shot: st.salvoIdx - 1 });
  }
}

function shooterUpdate(tower, dt, game) {
  const s = tower.stats;
  const st = tower.state;
  if (s.aura) auraUpdate(tower, dt, game);
  if (st.salvoLeft > 0) fireSalvo(tower, game, dt);
  if (!s.damage) return;
  tower.cooldown -= dt;
  const ready = tower.cooldown <= 0;
  const target = acquireTarget(tower, game, ready);
  if (!target) return;
  const aligned = aimAt(tower, target, dt, s.turnRate ?? tower.def.turnRate ?? 12);
  if (!ready || !aligned || st.salvoLeft > 0) return;
  tower.cooldown = 1 / Math.max(0.05, s.rate);
  const count = Math.max(1, s.multishot || 1);
  const hit = shotHit(tower);
  if (count === 1) {
    launch(tower, target, game, hit, 0, 1);
    game.emit('towerFired', { tower, target, shot: 0 });
    return;
  }
  // gather distinct secondary targets (allocation free: reuse a per-tower array)
  const list = st.salvoTargets || (st.salvoTargets = []);
  list.length = 0;
  list.push(target);
  for (let k = 1; k < count; k++) {
    const o = bestTarget(tower, game, s.range, list, list.length);
    if (!o) break;
    list.push(o);
  }
  if (s.salvo) {
    st.salvoCount = list.length;
    st.salvoTotal = count;
    st.salvoLeft = count;
    st.salvoIdx = 0;
    st.salvoT = 0;
    st.salvoHit = hit;
    fireSalvo(tower, game, 0);
    return;
  }
  for (let k = 0; k < list.length; k++) launch(tower, list[k], game, hit, k, list.length);
  game.emit('towerFired', { tower, target, shot: 0, count: list.length });
}

// ------------------------------------------------------------------ impacts
IMPACTS.cluster = (p, game) => {
  const d = p.data;
  const n = d.cluster | 0;
  if (n <= 0) return;
  const src = p.source;
  const hit = {
    damage: d.clusterDamage,
    type: p.hit.type,
    splash: 0.55,
    splashFalloff: 0.6,
    armorPierce: p.hit.armorPierce || 0,
    statuses: p.hit.statuses,
    air: false,
    ground: true,
    source: src,
  };
  const base = game.rng.next() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const a = base + (i / n) * Math.PI * 2 + (game.rng.next() - 0.5) * 0.6;
    const r = d.clusterRadius * (0.45 + game.rng.next() * 0.55);
    game.spawnProjectile({
      type: 'arc',
      x: p.tx,
      y: 0.25,
      z: p.tz,
      tx: p.tx + Math.cos(a) * r,
      tz: p.tz + Math.sin(a) * r,
      speed: 2.2 + game.rng.next() * 0.8,
      hit,
      visual: BOMBLET,
      source: src,
      data: { apex: 0.55 + game.rng.next() * 0.35, noLead: true },
    });
  }
};
const BOMBLET = { model: 'bomblet', color: '#ffab40', size: 1 };

IMPACTS.napalm = (p, game) => {
  const d = p.data;
  game.addZone({
    x: p.tx,
    z: p.tz,
    radius: d.napalmRadius,
    duration: d.napalmDuration,
    interval: 0.25,
    immediate: true,
    air: false,
    ground: true,
    source: p.source,
    burn: { dps: d.napalm, duration: 1.25 },
    visual: { kind: 'napalm', color: '#ff6d00' },
    onEnemy(e, zone, g) {
      g.applyStatus(e, 'burn', zone.burn, zone.source);
    },
  });
};

IMPACTS.quake = (p, game) => {
  game.fx('quake', { x: p.tx, z: p.tz, radius: p.data.quake || 1.5, color: '#ffcc80' });
};

// ------------------------------------------------------------------ describe
function targetsLine(tower) {
  const t = tower.def?.targets || {};
  return t.air && t.ground ? 'Hits ground and air' : t.air ? 'Air only' : 'Ground only';
}

function baseLines(tower) {
  const s = tower.stats || {};
  const out = [];
  describeHitMods(s, out);
  describeStatuses(s.statuses, out);
  out.push(targetsLine(tower));
  return out;
}

function describeArtillery(tower) {
  const s = tower.stats || {};
  const out = baseLines(tower);
  if (s.cluster > 0) out.push(`Cluster: ${s.cluster} bomblets x ${num((s.clusterDamage || 0) * (s.damageMul ?? 1))} dmg`);
  if (s.napalm > 0) out.push(`Napalm pool: ${num(s.napalm * (s.damageMul ?? 1))} burn dps for ${num(s.napalmDuration ?? 4)}s`);
  if (s.quake) out.push('Shockwave impacts');
  return out;
}

function describeFrost(tower) {
  const s = tower.stats || {};
  if (s.aura) {
    const out = [`Blizzard aura: ${num((s.dps || 0) * (s.rateMul ?? 1))} ice dps to all in range`];
    describeStatuses(s.statuses, out);
    out.push('Hits air and hidden enemies');
    return out;
  }
  return baseLines(tower);
}

function describeVenom(tower) {
  const s = tower.stats || {};
  const out = baseLines(tower);
  if (s.plagueSpread) out.push(`Plague: poisoned deaths infect enemies within ${num(s.plagueSpread)}`);
  return out;
}

function describeRocket(tower) {
  const s = tower.stats || {};
  const out = baseLines(tower);
  if (s.salvo && s.multishot > 1) out.push('Ripple-fires; spare missiles double up on targets');
  return out;
}

function make(describe) {
  return {
    init(tower) {
      tower.state.salvoLeft = 0;
    },
    update: shooterUpdate,
    describe,
  };
}

TowerBehaviors.ballista = make(baseLines);
TowerBehaviors.artillery = make(describeArtillery);
TowerBehaviors.frost = make(describeFrost);
TowerBehaviors.venom = make(describeVenom);
TowerBehaviors.rocket = make(describeRocket);

