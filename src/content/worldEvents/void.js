/**
 * World events of the Shattered Void (world 5). Registered into WorldEvents (src/sim/registry.js).
 * Headless & deterministic: randomness only through game.rng.
 *
 *   riftStorm  rifts tear open along the road: enemies walking into a rift mouth are flung further down
 *              the road and Voidlings crawl out of the exit.
 *   starfall   dying stars rain on the swarm (helps the player): meteors strike the densest packs.
 *   voidSurge  the Void breathes: every enemy is hastened, but its flesh thins (+damage taken).
 *
 * Spawned enemies use wave: -1 (outside wave bookkeeping) — victory still waits for them to die/leak.
 * Visual hooks: fx 'weather' {type, active, intensity, duration}, fx 'portal' {x, z, color, radius, duration},
 * fx 'blink', fx 'meteor', fx 'explosion', fx 'text'. Game event 'worldEvent' {id, name, desc, active, duration}.
 */
import { WorldEvents } from '../../sim/registry.js';
import { ENEMIES } from '../../data/enemies.js';

const RIFT_COLOR = '#b14dff';
const STAR_COLOR = '#ffe9a8';
const SURGE_COLOR = '#ff4fd8';

function banner(game, text, color, size = 22) {
  const g = game.grid;
  game.fx('text', { x: g.w / 2, y: 2.2, z: g.h / 2, text, color, size });
}

/** a fighting wave is on the field */
function inCombat(game) {
  return game.state === 'playing' && (game.enemies.length > 0 || game.waves.isSpawning());
}

// ------------------------------------------------------------------ rift storm
/**
 * params: { first = 22, every = 34, warn = 2.5, duration = 9, jump = 5, from = 0.3, to = 0.6,
 *           maxTeleports = 8, spawn = 'voidling', spawnCount = 2, spawnEvery = 3, rifts = 1 }
 * Each rift: a mouth at `from`..`to` of a random lane's road and an exit `jump` tiles further.
 * Bosses are never teleported. Spawned enemies scale with the current wave.
 */
WorldEvents.riftStorm = {
  name: 'Rift Storm',
  desc: 'Rifts tear open along the road: enemies entering a rift are flung forward and Voidlings crawl out of the exit.',
  init(game, p) {
    p.every ??= 34;
    p.warn ??= 2.5;
    p.duration ??= 9;
    p.jump ??= 5;
    p.from ??= 0.3;
    p.to ??= 0.6;
    p.maxTeleports ??= 8;
    p.spawn ??= 'voidling';
    p.spawnCount ??= 2;
    p.spawnEvery ??= 3;
    p.rifts ??= 1;
    p.t = p.first ?? 22;
    p.open = [];
    p.serial = 0;
    p._from = { x: 0, y: 0, z: 0 };
    p._to = { x: 0, y: 0, z: 0 };
  },
  update(game, dt, p) {
    for (let i = 0; i < p.open.length; i++) {
      const r = p.open[i];
      if (updateRift(game, r, dt, p)) {
        p.open.splice(i, 1);
        i--;
        if (!p.open.length) game.fx('weather', { type: 'riftStorm', active: false, intensity: 0 });
      }
    }
    if (!inCombat(game)) return;
    p.t -= dt;
    if (p.t > 0) return;
    p.t = p.every;
    for (let k = 0; k < p.rifts; k++) openRift(game, p);
  },
};

function openRift(game, p) {
  const lane = Math.floor(game.rng.next() * game.paths.length);
  const path = game.paths[lane];
  const mouth = path.length * (p.from + game.rng.next() * (p.to - p.from));
  const exit = Math.min(path.length - 3, mouth + p.jump);
  if (exit <= mouth + 1) return;
  const a = path.pointAt(mouth);
  const b = path.pointAt(exit);
  const r = {
    id: ++p.serial,
    lane,
    path,
    mouth,
    exit,
    ax: a.x,
    az: a.z,
    bx: b.x,
    bz: b.z,
    t: 0,
    teleports: 0,
    spawnLeft: p.spawnCount,
    spawnT: 0.8, // seconds after the rift is fully open
  };
  p.open.push(r);
  const life = p.warn + p.duration;
  game.fx('portal', { x: r.ax, z: r.az, color: RIFT_COLOR, radius: 0.7, duration: life, kind: 'mouth' });
  game.fx('portal', { x: r.bx, z: r.bz, color: RIFT_COLOR, radius: 0.7, duration: life, kind: 'exit' });
  game.fx('weather', { type: 'riftStorm', active: true, intensity: Math.min(1, 0.5 + p.open.length * 0.25), duration: life });
  if (p.open.length === 1) banner(game, 'A rift tears open!', RIFT_COLOR);
  game.emit('worldEvent', { id: 'riftStorm', name: 'Rift Storm', desc: 'Enemies entering the rift are flung forward!', active: true, duration: life });
}

/** returns true when the rift has closed */
function updateRift(game, r, dt, p) {
  r.t += dt;
  if (r.t < p.warn) return false;
  if (r.t >= p.warn + p.duration) return true;
  if (game.state !== 'playing') return false;
  // fling ground walkers that step into the mouth
  if (r.teleports < p.maxTeleports) {
    const lo = r.mouth - 0.15;
    const hi = r.mouth + 0.35;
    for (const e of game.enemies) {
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
      const e = game.spawnEnemy(p.spawn, { lane: r.lane, wave: -1, dist: r.exit, hpMul: (p.hpMul ?? 1) * (1 + wave * 0.06) });
      if (e) game.fx('summon', { x: e.x, z: e.z, color: RIFT_COLOR, radius: 0.6, count: 1, enemy: e });
    }
  }
  return false;
}

// ------------------------------------------------------------------ starfall
/**
 * params: { first = 18, every = 26, count = 3, damage = 60, perWave = 0.12, radius = 1.1, delay = 1.2 }
 * Meteors aim at the densest enemy packs (predicted position after `delay`). True damage, ground and air.
 */
WorldEvents.starfall = {
  name: 'Starfall',
  desc: 'Dying stars rain down on the swarm: meteors periodically strike the densest packs of enemies.',
  init(game, p) {
    p.every ??= 26;
    p.count ??= 3;
    p.damage ??= 60;
    p.perWave ??= 0.12;
    p.radius ??= 1.1;
    p.delay ??= 1.2;
    p.t = p.first ?? 18;
    p.pending = [];
    p._pos = { x: 0, z: 0 };
  },
  update(game, dt, p) {
    for (let i = 0; i < p.pending.length; i++) {
      const m = p.pending[i];
      m.t -= dt;
      if (m.t > 0) continue;
      p.pending.splice(i, 1);
      i--;
      game.fx('explosion', { x: m.x, y: 0.2, z: m.z, radius: p.radius, color: STAR_COLOR });
      for (const e of game.enemiesInRadius(m.x, m.z, p.radius, { includeHidden: true })) game.damageEnemy(e, m.damage, 'true', null, { showNumber: true });
    }
    if (!inCombat(game) || game.enemies.length === 0) return;
    p.t -= dt;
    if (p.t > 0) return;
    p.t = p.every;
    const wave = Math.max(0, game.waves.index);
    const damage = p.damage * (1 + wave * p.perWave);
    const used = new Set();
    for (let k = 0; k < p.count; k++) {
      const target = densest(game, used);
      if (!target) break;
      used.add(target);
      const pos = game.predictEnemyPos(target, p.delay, p._pos);
      p.pending.push({ x: pos.x, z: pos.z, t: p.delay, damage });
      game.fx('meteor', { x: pos.x, z: pos.z, radius: p.radius, delay: p.delay, color: STAR_COLOR });
    }
    if (used.size) banner(game, 'Starfall!', STAR_COLOR, 20);
  },
};

/** enemy with the most neighbours within 1.2 tiles (sampled to stay cheap) */
function densest(game, used) {
  let best = null;
  let bestN = -1;
  const list = game.enemies;
  const step = Math.max(1, Math.floor(list.length / 40));
  for (let i = 0; i < list.length; i += step) {
    const e = list[i];
    if (!e.alive || e.untargetable || used.has(e)) continue;
    let n = 0;
    for (const o of list) {
      if (!o.alive) continue;
      const dx = o.x - e.x;
      const dz = o.z - e.z;
      if (dx * dx + dz * dz < 1.44) n++;
    }
    // prefer packs that are further along the road
    const s = n + e.progress;
    if (s > bestN) {
      bestN = s;
      best = e;
    }
  }
  return best;
}

// ------------------------------------------------------------------ void surge
/**
 * params: { first = 30, every = 40, warn = 2, duration = 6, haste = 0.35, vulnerable = 0.25 }
 * After a short warning every enemy on the field is hastened (+haste speed) but also takes +vulnerable
 * damage for `duration` seconds — burst it down while it rushes in.
 */
WorldEvents.voidSurge = {
  name: 'Void Surge',
  desc: 'The Void breathes: periodically all enemies surge forward faster — but take extra damage while they do.',
  init(game, p) {
    p.every ??= 40;
    p.warn ??= 2;
    p.duration ??= 6;
    p.haste ??= 0.35;
    p.vulnerable ??= 0.25;
    p.t = p.first ?? 30;
    p.phase = 0; // 0 idle, 1 warning, 2 surging
    p.pt = 0;
  },
  update(game, dt, p) {
    if (p.phase === 1) {
      p.pt -= dt;
      if (p.pt <= 0) {
        p.phase = 2;
        p.pt = p.duration;
        for (const e of game.enemies) {
          if (!e.alive) continue;
          game.applyStatus(e, 'haste', { power: p.haste, duration: p.duration });
          game.applyStatus(e, 'vulnerable', { amount: p.vulnerable, duration: p.duration });
        }
        game.fx('weather', { type: 'voidSurge', active: true, intensity: 1, duration: p.duration });
        game.fx('shake', { amount: 0.25 });
        game.emit('worldEvent', { id: 'voidSurge', name: 'Void Surge', desc: `Enemies are hastened but take +${Math.round(p.vulnerable * 100)}% damage!`, active: true, duration: p.duration });
      }
      return;
    }
    if (p.phase === 2) {
      p.pt -= dt;
      if (p.pt <= 0) {
        p.phase = 0;
        game.fx('weather', { type: 'voidSurge', active: false, intensity: 0 });
        game.emit('worldEvent', { id: 'voidSurge', name: 'Void Surge', active: false });
      }
      return;
    }
    if (!inCombat(game) || game.enemies.length === 0) return;
    p.t -= dt;
    if (p.t > 0) return;
    p.t = p.every;
    p.phase = 1;
    p.pt = p.warn;
    banner(game, 'The Void stirs...', SURGE_COLOR);
  },
};
