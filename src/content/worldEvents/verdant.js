/**
 * World events for Verdant Vale (world 1). Both are gentle, player-friendly mechanics that teach
 * the player to read the battlefield.
 *
 *   'gale'        { first=22, interval=30, jitter=4, warn=2, duration=4.5, strength=0.45 }
 *                 A gust of wind sweeps the Vale: flying enemies are blown backwards along their
 *                 flight path (net backward speed = strength x their own speed). Bosses resist.
 *                 fx: weather { type:'gale', active, intensity, dirX, dirZ }
 *   'thornbloom'  { first=18, interval=24, jitter=4, duration=7, radius=1.15, slow=0.45, dps=10 }
 *                 Bramble thickets erupt on the road ahead of the swarm: a zone that slows and
 *                 scratches ground enemies. fx: nova (green) at the bloom spot; zone visual kind 'thorns'.
 */
import { WorldEvents } from '../../sim/registry.js';
import { announce, num, pointOnLane, runCycle } from './eventCycle.js';

const GALE_COLOR = '#c8f5ff';
const THORN_COLOR = '#8bd450';

WorldEvents.gale = {
  init(game, ev) {
    ev._wind = { x: 1, z: 0 };
  },
  update(game, dt, ev) {
    runCycle(
      game,
      ev,
      dt,
      {
        first: num(ev, 'first', 22),
        interval: num(ev, 'interval', 30),
        jitter: num(ev, 'jitter', 4),
        warn: num(ev, 'warn', 2),
        duration: num(ev, 'duration', 4.5),
      },
      {
        warn(c) {
          // the wind blows from the core back toward the portals
          const p = game.paths[0];
          const dx = p.start.x - p.end.x;
          const dz = p.start.z - p.end.z;
          const len = Math.hypot(dx, dz) || 1;
          ev._wind.x = dx / len;
          ev._wind.z = dz / len;
          announce(game, ev, 'warn', 'Verdant Gale', c.n === 0 ? 'A gale rises — flyers are blown back!' : 'The wind is rising...', GALE_COLOR, {
            banner: c.n === 0,
          });
        },
        start() {
          game.fx('weather', { type: 'gale', active: true, intensity: 1, dirX: ev._wind.x, dirZ: ev._wind.z });
          game.emit('worldEvent', { id: ev.id, phase: 'start' });
        },
        tick(c, dt) {
          const strength = num(ev, 'strength', 0.45);
          // ramp in/out so the gust feels like wind rather than a teleport
          const dur = num(ev, 'duration', 4.5);
          const k = Math.min(1, c.age / 0.8, Math.max(0, dur - c.age) / 0.8);
          for (const e of game.enemies) {
            if (!e.alive || !e.flying || e.untargetable) continue;
            const resist = e.boss ? 0.25 : 1 - (e.def.ccResist || 0);
            // undo this tick's forward motion and add a backward drift
            const back = e.baseSpeed * (1 + strength) * k * resist * dt;
            e.dist = Math.max(0, e.dist - back);
          }
        },
        end() {
          game.fx('weather', { type: 'gale', active: false, intensity: 0 });
          game.emit('worldEvent', { id: ev.id, phase: 'end' });
        },
      },
    );
  },
};

WorldEvents.thornbloom = {
  update(game, dt, ev) {
    runCycle(
      game,
      ev,
      dt,
      {
        first: num(ev, 'first', 18),
        interval: num(ev, 'interval', 24),
        jitter: num(ev, 'jitter', 4),
        duration: 0.05,
      },
      {
        start(c) {
          bloom(game, ev, c.n === 0);
        },
      },
    );
  },
};

function bloom(game, ev, first) {
  // bloom on the road somewhat ahead of the leading ground enemy (or mid-path)
  let lead = null;
  for (const e of game.enemies) if (e.alive && !e.flying && (!lead || e.progress > lead.progress)) lead = e;
  let spot;
  if (lead) {
    const p = lead.path;
    const d = Math.min(p.length * 0.9, lead.dist + 2 + game.rng.next() * 2.5);
    const pt = p.pointAt(d);
    spot = { x: pt.x, z: pt.z };
  } else spot = pointOnLane(game, 0.35 + game.rng.next() * 0.4);

  const radius = num(ev, 'radius', 1.15);
  const slowParams = { power: num(ev, 'slow', 0.45), duration: 0.4 };
  const dps = num(ev, 'dps', 10);
  const interval = 0.25;
  game.addZone({
    x: spot.x,
    z: spot.z,
    radius,
    duration: num(ev, 'duration', 7),
    interval,
    ground: true,
    air: false,
    visual: { kind: 'thorns', color: THORN_COLOR },
    onEnemy(e, zone, g) {
      g.applyStatus(e, 'slow', slowParams);
      g.damageEnemy(e, dps * interval, 'physical', null, { dot: true });
    },
  });
  game.fx('nova', { x: spot.x, z: spot.z, radius, color: THORN_COLOR });
  if (first) announce(game, ev, 'start', 'Thornbloom', 'Brambles burst from the road!', THORN_COLOR, { banner: true });
  else game.emit('worldEvent', { id: ev.id, phase: 'start' });
}
