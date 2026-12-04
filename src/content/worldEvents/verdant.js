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
 * Both also emit the plain game event 'worldEvent' { id, phase: 'warn'|'start'|'end', ... }.
 */
import { WorldEvents } from '../../sim/registry.js';
import { announce, cycleEvent, num, pointOnLane } from './eventCycle.js';

const GALE_COLOR = '#c8f5ff';
const THORN_COLOR = '#8bd450';

WorldEvents.gale = cycleEvent(
  (ev) => ({
    first: num(ev, 'first', 22),
    interval: num(ev, 'interval', 30),
    jitter: num(ev, 'jitter', 4),
    warn: num(ev, 'warn', 2),
    duration: num(ev, 'duration', 4.5),
  }),
  (game, ev) => {
    const strength = num(ev, 'strength', 0.45);
    const dur = num(ev, 'duration', 4.5);
    // the wind blows from the core back toward the portals
    const p = game.paths[0];
    const len = Math.hypot(p.start.x - p.end.x, p.start.z - p.end.z) || 1;
    const dirX = (p.start.x - p.end.x) / len;
    const dirZ = (p.start.z - p.end.z) / len;
    return {
      warn(c) {
        announce(game, ev, 'warn', 'Verdant Gale', c.n === 0 ? 'A gale rises — flyers are blown back!' : 'The wind is rising...', GALE_COLOR, {
          banner: c.n === 0,
        });
      },
      start() {
        game.fx('weather', { type: 'gale', active: true, intensity: 1, dirX, dirZ });
        game.emit('worldEvent', { id: ev.id, phase: 'start' });
      },
      tick(c, dt) {
        // ramp in/out so the gust feels like wind rather than a teleport
        const k = Math.min(1, c.age / 0.8, Math.max(0, dur - c.age) / 0.8);
        if (k <= 0) return;
        const list = game.enemies;
        for (let i = 0; i < list.length; i++) {
          const e = list[i];
          if (!e.alive || !e.flying || e.untargetable) continue;
          const resist = e.boss ? 0.25 : 1 - (e.def.ccResist || 0);
          // cancel this tick's forward motion and add a backward drift
          e.dist = Math.max(0, e.dist - e.baseSpeed * (1 + strength) * k * resist * dt);
        }
      },
      end() {
        game.fx('weather', { type: 'gale', active: false, intensity: 0 });
        game.emit('worldEvent', { id: ev.id, phase: 'end' });
      },
    };
  },
);

WorldEvents.thornbloom = cycleEvent(
  (ev) => ({
    first: num(ev, 'first', 18),
    interval: num(ev, 'interval', 24),
    jitter: num(ev, 'jitter', 4),
    duration: 0.05,
  }),
  (game, ev) => {
    const radius = num(ev, 'radius', 1.15);
    const duration = num(ev, 'duration', 7);
    const dps = num(ev, 'dps', 10);
    const interval = 0.25;
    const slowParams = { power: num(ev, 'slow', 0.45), duration: 0.4 };
    const onEnemy = (e, zone, g) => {
      g.applyStatus(e, 'slow', slowParams);
      g.damageEnemy(e, dps * interval, 'physical', null, { dot: true });
    };
    return {
      start(c) {
        // bloom on the road a little ahead of the leading ground enemy (or somewhere mid-path)
        let lead = null;
        for (const e of game.enemies) if (e.alive && !e.flying && !e.untargetable && (!lead || e.progress > lead.progress)) lead = e;
        let x;
        let z;
        if (lead) {
          const p = lead.path;
          const pt = p.pointAt(Math.min(p.length * 0.9, lead.dist + 2 + game.rng.next() * 2.5));
          x = pt.x;
          z = pt.z;
        } else {
          const pt = pointOnLane(game, 0.35 + game.rng.next() * 0.4);
          x = pt.x;
          z = pt.z;
        }
        game.addZone({ x, z, radius, duration, interval, ground: true, air: false, visual: { kind: 'thorns', color: THORN_COLOR }, onEnemy });
        game.fx('nova', { x, z, radius, color: THORN_COLOR });
        if (c.n === 0) announce(game, ev, 'start', 'Thornbloom', 'Brambles burst from the road!', THORN_COLOR, { banner: true });
        else game.emit('worldEvent', { id: ev.id, phase: 'start', x, z });
      },
    };
  },
);
