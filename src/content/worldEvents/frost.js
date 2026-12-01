/**
 * World events for Frostpeak Reach (world 3).
 *
 *   'blizzard'   { first=26, interval=40, jitter=5, warn=3, duration=9, slow=0.25, towerRate=0.85 }
 *                A howling blizzard: every enemy is slowed (Frostborn & other slow-immune enemies
 *                shrug it off!) and all towers fire slower (global buff id 'blizzard').
 *                fx: weather { type:'blizzard', active, intensity, warning? }
 *   'aurora'     { first=40, interval=48, jitter=6, duration=10, damage=1.1, nodeDamage=1.3, nodeRange=1.12 }
 *                The aurora flares: all towers deal x`damage`; towers on power nodes are further
 *                empowered (global buffs ids 'aurora' / 'auroraNode'). fx: weather { type:'aurora', active }
 *   'avalanche'  { first=34, interval=42, jitter=6, warn=2.2, radius=1.5, damage=110, stun=1.6 }
 *                Snow thunders down onto the densest knot of ground enemies: a telegraphed impact
 *                (warning zone) that deals damage and stuns. fx: explosion, shake, nova
 * All also emit the plain game event 'worldEvent' { id, phase: 'warn'|'start'|'end', ... }.
 */
import { WorldEvents } from '../../sim/registry.js';
import { announce, cycleEvent, densestEnemy, num } from './eventCycle.js';

const SNOW_COLOR = '#d6f3ff';
const AURORA_COLOR = '#7dffc8';
const AVALANCHE_COLOR = '#eaf6ff';

WorldEvents.blizzard = cycleEvent(
  (ev) => ({
    first: num(ev, 'first', 26),
    interval: num(ev, 'interval', 40),
    jitter: num(ev, 'jitter', 5),
    warn: num(ev, 'warn', 3),
    duration: num(ev, 'duration', 9),
  }),
  (game, ev) => {
    const dur = num(ev, 'duration', 9);
    const buff = { rate: num(ev, 'towerRate', 0.85), id: 'blizzard' };
    const slowParams = { power: num(ev, 'slow', 0.25), duration: 0.65 };
    let slowTimer = 0;
    return {
      warn(c) {
        announce(game, ev, 'warn', 'Blizzard', c.n === 0 ? 'A blizzard descends! Enemies AND towers slow down' : 'A blizzard is coming...', SNOW_COLOR, {
          banner: c.n === 0,
        });
        game.fx('weather', { type: 'blizzard', active: false, warning: true, intensity: 0.3 });
      },
      start() {
        game.addGlobalBuff(buff, dur);
        slowTimer = 0;
        game.fx('weather', { type: 'blizzard', active: true, intensity: 1 });
        game.emit('worldEvent', { id: ev.id, phase: 'start' });
      },
      tick(c, dt) {
        slowTimer -= dt;
        if (slowTimer > 0) return;
        slowTimer = 0.5;
        const list = game.enemies;
        for (let i = 0; i < list.length; i++) if (list[i].alive) game.applyStatus(list[i], 'slow', slowParams);
      },
      end() {
        game.fx('weather', { type: 'blizzard', active: false, intensity: 0 });
        game.emit('worldEvent', { id: ev.id, phase: 'end' });
      },
    };
  },
);

const onNode = (t) => t.onNode;

WorldEvents.aurora = cycleEvent(
  (ev) => ({
    first: num(ev, 'first', 40),
    interval: num(ev, 'interval', 48),
    jitter: num(ev, 'jitter', 6),
    duration: num(ev, 'duration', 10),
  }),
  (game, ev) => {
    const dur = num(ev, 'duration', 10);
    const all = { damage: num(ev, 'damage', 1.1), id: 'aurora' };
    const nodes = { damage: num(ev, 'nodeDamage', 1.3), range: num(ev, 'nodeRange', 1.12), filter: onNode, id: 'auroraNode' };
    return {
      start(c) {
        game.addGlobalBuff(all, dur);
        game.addGlobalBuff(nodes, dur);
        game.fx('weather', { type: 'aurora', active: true, intensity: 1 });
        announce(game, ev, 'start', 'Aurora', c.n === 0 ? 'The aurora blazes! Towers on power nodes surge' : 'The aurora flares!', AURORA_COLOR, {
          banner: c.n === 0,
        });
      },
      end() {
        game.fx('weather', { type: 'aurora', active: false, intensity: 0 });
        game.emit('worldEvent', { id: ev.id, phase: 'end' });
      },
    };
  },
);

WorldEvents.avalanche = cycleEvent(
  (ev) => ({
    first: num(ev, 'first', 34),
    interval: num(ev, 'interval', 42),
    jitter: num(ev, 'jitter', 6),
    warn: num(ev, 'warn', 2.2),
    duration: 0.05,
  }),
  (game, ev) => {
    const warn = num(ev, 'warn', 2.2);
    const radius = num(ev, 'radius', 1.5);
    const hit = { damage: num(ev, 'damage', 110), type: 'physical', statuses: [{ id: 'stun', duration: num(ev, 'stun', 1.6) }] };
    const warningVisual = { kind: 'warning', color: AVALANCHE_COLOR };
    const spot = { x: 0, z: 0, set: false };
    return {
      warn(c) {
        const target = densestEnemy(game, 1.6);
        if (target) {
          const p = game.predictEnemyPos(target, warn * 0.8);
          spot.x = p.x;
          spot.z = p.z;
        } else {
          const p = game.paths[0];
          const pt = p.pointAt(p.length * (0.4 + game.rng.next() * 0.3));
          spot.x = pt.x;
          spot.z = pt.z;
        }
        spot.set = true;
        // telegraph: a pulsing warning ring that lasts until impact
        game.addZone({ x: spot.x, z: spot.z, radius, duration: warn, interval: 1e9, ground: false, air: false, visual: warningVisual });
        if (c.n === 0) announce(game, ev, 'warn', 'Avalanche', 'The mountain rumbles... AVALANCHE!', AVALANCHE_COLOR, { banner: true });
        else {
          game.fx('text', { x: spot.x, y: 1.4, z: spot.z, text: 'Avalanche!', color: AVALANCHE_COLOR, size: 18 });
          game.emit('worldEvent', { id: ev.id, phase: 'warn', x: spot.x, z: spot.z });
        }
      },
      start() {
        if (!spot.set) return;
        spot.set = false;
        for (const e of game.enemiesInRadius(spot.x, spot.z, radius, { air: false, includeHidden: true })) game.hitEnemy(e, hit, 1);
        game.fx('explosion', { x: spot.x, y: 0.3, z: spot.z, radius: radius * 1.2, color: AVALANCHE_COLOR });
        game.fx('nova', { x: spot.x, z: spot.z, radius: radius * 1.4, color: AVALANCHE_COLOR });
        game.fx('shake', { amount: 0.5 });
        game.emit('worldEvent', { id: ev.id, phase: 'start', x: spot.x, z: spot.z });
      },
    };
  },
);
