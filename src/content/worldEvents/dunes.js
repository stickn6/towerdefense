/**
 * World events for the Sunscorch Dunes (world 2).
 *
 *   'sandstorm'  { first=24, interval=38, jitter=5, warn=3, duration=8, rangeMul=0.75 }
 *                Periodically a sandstorm sweeps the dunes: tower & hero range x rangeMul while it
 *                rages. Announced a few seconds in advance. Restores game.rangeMul exactly.
 *                fx: weather { type:'sandstorm', active, intensity }
 *   'dustdevil'  { first=30, interval=34, jitter=5, warn=1.5, duration=7, speed=2.2, radius=0.95, carry=1.6 }
 *                A whirlwind forms at the core end of a road and races back toward the portal,
 *                hurling the ground enemies it catches backwards (each enemy at most `carry` seconds;
 *                bosses are immune). Rendered as a moving zone (visual kind 'dustdevil').
 *                fx: weather { type:'dustdevil', active, x, z }
 */
import { WorldEvents } from '../../sim/registry.js';
import { announce, num, runCycle } from './eventCycle.js';

const SAND_COLOR = '#ffcc80';
const DEVIL_COLOR = '#e8b56a';

WorldEvents.sandstorm = {
  update(game, dt, ev) {
    runCycle(
      game,
      ev,
      dt,
      {
        first: num(ev, 'first', 24),
        interval: num(ev, 'interval', 38),
        jitter: num(ev, 'jitter', 5),
        warn: num(ev, 'warn', 3),
        duration: num(ev, 'duration', 8),
      },
      {
        warn(c) {
          const pct = Math.round((1 - num(ev, 'rangeMul', 0.75)) * 100);
          announce(game, ev, 'warn', 'Sandstorm', c.n === 0 ? `A sandstorm approaches! Tower range -${pct}%` : 'Sandstorm approaching!', SAND_COLOR, {
            banner: c.n === 0,
          });
          game.fx('weather', { type: 'sandstorm', active: false, warning: true, intensity: 0.3 });
        },
        start() {
          const f = num(ev, 'rangeMul', 0.75);
          ev._applied = f;
          game.rangeMul *= f;
          game.fx('weather', { type: 'sandstorm', active: true, intensity: 1 });
          game.emit('worldEvent', { id: ev.id, phase: 'start' });
        },
        end() {
          if (ev._applied) game.rangeMul /= ev._applied;
          ev._applied = 0;
          if (Math.abs(game.rangeMul - 1) < 1e-9) game.rangeMul = 1;
          game.fx('weather', { type: 'sandstorm', active: false, intensity: 0 });
          game.emit('worldEvent', { id: ev.id, phase: 'end' });
        },
      },
    );
  },
};

WorldEvents.dustdevil = {
  update(game, dt, ev) {
    runCycle(
      game,
      ev,
      dt,
      {
        first: num(ev, 'first', 30),
        interval: num(ev, 'interval', 34),
        jitter: num(ev, 'jitter', 5),
        warn: num(ev, 'warn', 1.5),
        duration: 0.05,
      },
      {
        warn(c) {
          if (c.n === 0) announce(game, ev, 'warn', 'Dust Devil', 'A dust devil whirls up the road!', DEVIL_COLOR, { banner: true });
          else game.emit('worldEvent', { id: ev.id, phase: 'warn' });
        },
        start() {
          spawnDevil(game, ev);
        },
      },
    );
  },
};

function spawnDevil(game, ev) {
  // pick the lane with the most ground enemies on it
  const counts = new Array(game.paths.length).fill(0);
  for (const e of game.enemies) if (e.alive && !e.flying) counts[e.lane]++;
  let lane = 0;
  for (let i = 1; i < counts.length; i++) if (counts[i] > counts[lane]) lane = i;
  const path = game.paths[lane];
  const speed = num(ev, 'speed', 2.2);
  const radius = num(ev, 'radius', 0.95);
  const carry = num(ev, 'carry', 1.6);
  const duration = num(ev, 'duration', 7);
  const start = path.pointAt(path.length - 0.6);
  const caught = new Map(); // enemy -> seconds carried
  const pt = { x: 0, z: 0 };
  const slowParams = { power: 0.5, duration: 0.5 };
  const zone = game.addZone({
    x: start.x,
    z: start.z,
    radius,
    duration,
    interval: 1e9, // no ticking: all work happens in update()
    ground: true,
    air: false,
    visual: { kind: 'dustdevil', color: DEVIL_COLOR },
    update(z, dt, g) {
      z.d = (z.d ?? path.length - 0.6) - speed * dt;
      if (z.d <= 0.2) {
        z.age = z.duration; // dissipate at the portal
        return;
      }
      path.pointAt(z.d, pt);
      z.x = pt.x;
      z.z = pt.z;
      const r2 = radius * radius;
      for (const e of g.enemies) {
        if (!e.alive || e.flying || e.boss || e.untargetable) continue;
        if ((e.x - z.x) ** 2 + (e.z - z.z) ** 2 > r2) continue;
        const t = caught.get(e) || 0;
        if (t >= carry) continue;
        caught.set(e, t + dt);
        // ride the whirlwind backwards (cancel own motion + travel with the devil)
        e.dist = Math.max(0, e.dist - (e.speed + speed * 0.9) * dt);
        g.applyStatus(e, 'slow', slowParams);
      }
    },
    onEnd() {
      game.fx('weather', { type: 'dustdevil', active: false });
    },
  });
  game.fx('weather', { type: 'dustdevil', active: true, x: zone.x, z: zone.z, zone });
  game.fx('nova', { x: zone.x, z: zone.z, radius: 1.2, color: DEVIL_COLOR });
  game.emit('worldEvent', { id: ev.id, phase: 'start' });
}
