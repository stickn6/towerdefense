/**
 * World events of the Shattered Void (world 5). Registered into WorldEvents (src/sim/registry.js).
 * Headless & deterministic: randomness only through game.rng. Conventions: see ./eventKit.js.
 *
 *   riftStorm  { first=22, every=34, jitter=4, warn=2.5, duration=9, rifts=1, jump=5, from=0.3, to=0.6,
 *                maxTeleports=8, spawn='voidling', spawnCount=2, spawnEvery=3, hpMul=1 }
 *              Rifts tear open on the road: a MOUTH at `from`..`to` of a random lane and an EXIT `jump` tiles
 *              further on. Ground enemies stepping into the mouth are flung to the exit (bosses never; each
 *              enemy once per rift, at most `maxTeleports` per rift) and Voidlings crawl out of the exit.
 *              Rift spawns use wave: -1 (outside wave bookkeeping; victory still waits for them) and scale
 *              with the current wave. fx: portal {x, z, color, radius, duration, kind:'mouth'|'exit'} x2,
 *              telegraph, blink {from, to}, summon, weather {type:'riftStorm', active, intensity, duration}.
 *   starfall   { first=18, every=26, jitter=3, count=3, damage=60, perWave=0.12, radius=1.1, delay=1.2 }
 *              Dying stars rain on the swarm (a blessing): meteors strike the densest packs (true damage,
 *              ground and air) — damage grows with the wave number. fx: meteor, explosion.
 *   voidSurge  { first=30, every=40, jitter=4, warn=2, duration=6, haste=0.35, vulnerable=0.25 }
 *              The Void breathes: every enemy surges forward (+haste speed) but takes +vulnerable damage
 *              while it does. fx: weather {type:'voidSurge'}, shake.
 * Every event emits the game event 'worldEvent' { id, phase:'warn'|'start'|'end', title, text, color }.
 */
import { WorldEvents } from '../../sim/registry.js';
import { ENEMIES } from '../../data/enemies.js';
import { announce, tickCycle } from './eventKit.js';

const RIFT_COLOR = '#b14dff';
const STAR_COLOR = '#ffe9a8';
const SURGE_COLOR = '#ff4fd8';

// ------------------------------------------------------------------ rift storm
WorldEvents.riftStorm = {
  name: 'Rift Storm',
  desc: 'Rifts tear open along the road: enemies stepping into a rift are flung forward and Voidlings crawl out of the exit.',
  init(game, p) {
    p.first ??= 22;
    p.every ??= 34;
    p.jitter ??= 4;
    p.warn ??= 2.5;
    p.duration ??= 9;
    p.rifts ??= 1;
    p.jump ??= 5;
    p.from ??= 0.3;
    p.to ??= 0.6;
    p.maxTeleports ??= 8;
    p.spawn ??= 'voidling';
    p.spawnCount ??= 2;
    p.spawnEvery ??= 3;
    p.hpMul ??= 1;
    p.open = [];
    p.serial = 0;
    p._from = { x: 0, y: 0, z: 0 };
    p._to = { x: 0, y: 0, z: 0 };
    p.hooks = {
      warn(n) {
        p.open.length = 0;
        for (let k = 0; k < p.rifts; k++) openRift(game, p);
        if (!p.open.length) return;
        game.fx('weather', { type: 'riftStorm', active: true, intensity: Math.min(1, 0.5 + p.open.length * 0.25), duration: p.warn + p.duration });
        announce(game, 'riftStorm', 'warn', 'Rift Storm', n === 0 ? 'A rift tears open on the road! Enemies stepping in are flung forward.' : 'A rift tears open!', RIFT_COLOR, n === 0);
      },
      start() {
        for (const r of p.open) r.active = true;
        if (p.open.length) game.emit('worldEvent', { id: 'riftStorm', phase: 'start' });
      },
      tick(dt) {
        for (const r of p.open) updateRift(game, r, dt, p);
      },
      end() {
        if (!p.open.length) return;
        p.open.length = 0;
        game.fx('weather', { type: 'riftStorm', active: false, intensity: 0 });
        game.emit('worldEvent', { id: 'riftStorm', phase: 'end' });
      },
    };
  },
  update(game, dt, p) {
    tickCycle(game, p, dt, p.hooks);
  },
};

function openRift(game, p) {
  // prefer lanes long enough to hold a rift; inner rift lanes can be very short
  let lane = Math.floor(game.rng.next() * game.paths.length);
  for (let tries = 0; tries < game.paths.length && game.paths[lane].length < p.jump * 2.5; tries++) lane = (lane + 1) % game.paths.length;
  const path = game.paths[lane];
  const mouth = path.length * (p.from + game.rng.next() * (p.to - p.from));
  const exit = Math.min(path.length - 3, mouth + p.jump);
  if (exit <= mouth + 1) return;
  const a = path.pointAt(mouth);
  const b = path.pointAt(exit);
  const r = { id: ++p.serial, lane, path, mouth, exit, ax: a.x, az: a.z, bx: b.x, bz: b.z, active: false, teleports: 0, spawnLeft: p.spawnCount, spawnT: 0.8 };
  p.open.push(r);
  const life = p.warn + p.duration;
  game.fx('portal', { x: r.ax, z: r.az, color: RIFT_COLOR, radius: 0.7, duration: life, kind: 'mouth' });
  game.fx('portal', { x: r.bx, z: r.bz, color: RIFT_COLOR, radius: 0.7, duration: life, kind: 'exit' });
  game.fx('telegraph', { x: r.ax, z: r.az, radius: 0.9, duration: p.warn, color: RIFT_COLOR });
  game.fx('telegraph', { x: r.bx, z: r.bz, radius: 0.9, duration: p.warn, color: RIFT_COLOR });
}

function updateRift(game, r, dt, p) {
  if (!r.active) return;
  // fling ground walkers that step into the mouth
  if (r.teleports < p.maxTeleports) {
    const lo = r.mouth - 0.15;
    const hi = r.mouth + 0.35;
    const list = game.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive || e.path !== r.path || e.boss || e.untargetable) continue;
      if (e.dist < lo || e.dist > hi || e.state.riftId === r.id) continue;
      e.state.riftId = r.id;
      const from = p._from;
      from.x = e.x;
      from.y = e.y + 0.4;
      from.z = e.z;
      e.dist = r.exit;
      e.updatePosition();
      const to = p._to;
      to.x = e.x;
      to.y = e.y + 0.4;
      to.z = e.z;
      game.fx('blink', { from, to, color: RIFT_COLOR });
      if (++r.teleports >= p.maxTeleports) break;
    }
  }
  // voidlings crawl out of the exit
  if (r.spawnLeft > 0 && ENEMIES[p.spawn]) {
    r.spawnT -= dt;
    if (r.spawnT <= 0) {
      r.spawnT += p.spawnEvery;
      r.spawnLeft--;
      const wave = Math.max(0, game.waves.index);
      const e = game.spawnEnemy(p.spawn, { lane: r.lane, wave: -1, dist: r.exit, hpMul: p.hpMul * (1 + wave * 0.06) });
      if (e) game.fx('summon', { x: e.x, z: e.z, color: RIFT_COLOR, radius: 0.6, count: 1, enemy: e });
    }
  }
}

// ------------------------------------------------------------------ starfall
WorldEvents.starfall = {
  name: 'Starfall',
  desc: 'Dying stars rain down on the swarm: meteors periodically strike the densest packs of enemies.',
  init(game, p) {
    p.first ??= 18;
    p.every ??= 26;
    p.jitter ??= 3;
    p.warn = 0;
    p.duration = 0.01;
    p.count ??= 3;
    p.damage ??= 60;
    p.perWave ??= 0.12;
    p.radius ??= 1.1;
    p.delay ??= 1.2;
    p.pending = [];
    p.used = new Set();
    p._pos = { x: 0, z: 0 };
    p.hooks = {
      start(n) {
        const wave = Math.max(0, game.waves.index);
        const damage = p.damage * (1 + wave * p.perWave);
        const used = p.used;
        used.clear();
        for (let k = 0; k < p.count; k++) {
          const target = densest(game, used);
          if (!target) break;
          used.add(target);
          const pos = game.predictEnemyPos(target, p.delay, p._pos);
          p.pending.push({ x: pos.x, z: pos.z, t: p.delay, damage });
          game.fx('meteor', { x: pos.x, z: pos.z, radius: p.radius, delay: p.delay, color: STAR_COLOR });
        }
        if (used.size) announce(game, 'starfall', 'start', 'Starfall', n === 0 ? 'Dying stars fall on the swarm — the sky is on your side!' : 'Starfall!', STAR_COLOR, n === 0);
        used.clear();
      },
    };
  },
  update(game, dt, p) {
    for (let i = 0; i < p.pending.length; i++) {
      const m = p.pending[i];
      m.t -= dt;
      if (m.t > 0) continue;
      p.pending.splice(i, 1);
      i--;
      game.fx('explosion', { x: m.x, y: 0.2, z: m.z, radius: p.radius, color: STAR_COLOR });
      game.fx('shake', { amount: 0.18 });
      for (const e of game.enemiesInRadius(m.x, m.z, p.radius, { includeHidden: true })) game.damageEnemy(e, m.damage, 'true', null, { showNumber: true });
    }
    tickCycle(game, p, dt, p.hooks);
  },
};

/** enemy with the most neighbours within 1.2 tiles, favouring packs further along the road (sampled) */
function densest(game, used) {
  let best = null;
  let bestN = -1;
  const list = game.enemies;
  const step = Math.max(1, Math.floor(list.length / 40));
  for (let i = 0; i < list.length; i += step) {
    const e = list[i];
    if (!e.alive || e.untargetable || used.has(e)) continue;
    let n = 0;
    for (let j = 0; j < list.length; j++) {
      const o = list[j];
      if (!o.alive) continue;
      const dx = o.x - e.x;
      const dz = o.z - e.z;
      if (dx * dx + dz * dz < 1.44) n++;
    }
    const s = n + e.progress;
    if (s > bestN) {
      bestN = s;
      best = e;
    }
  }
  return best;
}

// ------------------------------------------------------------------ void surge
WorldEvents.voidSurge = {
  name: 'Void Surge',
  desc: 'The Void breathes: periodically every enemy surges forward faster — but takes extra damage while it does.',
  init(game, p) {
    p.first ??= 30;
    p.every ??= 40;
    p.jitter ??= 4;
    p.warn ??= 2;
    p.duration ??= 6;
    p.haste ??= 0.35;
    p.vulnerable ??= 0.25;
    p.acc = 0;
    p.hooks = {
      warn(n) {
        game.fx('weather', { type: 'voidSurge', active: false, warning: true, intensity: 0.4 });
        announce(game, 'voidSurge', 'warn', 'Void Surge', 'The Void stirs...', SURGE_COLOR, false);
      },
      start(n) {
        p.acc = 0;
        surge(game, p);
        game.fx('weather', { type: 'voidSurge', active: true, intensity: 1, duration: p.duration });
        game.fx('shake', { amount: 0.25 });
        announce(
          game,
          'voidSurge',
          'start',
          'Void Surge',
          n === 0 ? `The Void breathes! Enemies rush forward — but take +${Math.round(p.vulnerable * 100)}% damage. Strike now!` : 'Void Surge!',
          SURGE_COLOR,
          n === 0,
        );
      },
      tick(dt) {
        p.acc += dt;
        if (p.acc < 0.5) return;
        p.acc -= 0.5;
        surge(game, p);
      },
      end() {
        game.fx('weather', { type: 'voidSurge', active: false, intensity: 0 });
        game.emit('worldEvent', { id: 'voidSurge', phase: 'end' });
      },
    };
  },
  update(game, dt, p) {
    tickCycle(game, p, dt, p.hooks);
  },
};

function surge(game, p) {
  const left = Math.max(0.3, p._cyc ? Math.min(p._cyc.t, 0.7) : 0.7);
  for (const e of game.enemies) {
    if (!e.alive) continue;
    game.applyStatus(e, 'haste', { power: p.haste, duration: left });
    game.applyStatus(e, 'vulnerable', { amount: p.vulnerable, duration: left });
  }
}
