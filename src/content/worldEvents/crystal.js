/**
 * World events of the Crystal Hollows (world 4). Registered into WorldEvents (src/sim/registry.js).
 * Headless & deterministic: randomness only through game.rng.
 *
 *   darkness      caverns swallow the light (tower range x0.85) — periodic AETHER SURGES empower every
 *                 tower standing on a power node.
 *   crystalBloom  living crystal encases the toughest enemies in shields; a broken bloom SHATTERS and
 *                 shreds the enemies around it.
 *
 * Visual hooks (all optional for the view): fx 'weather' {type, active, intensity, duration},
 * fx 'nova', fx 'text', fx 'shieldUp', fx 'explosion'. Game event 'worldEvent' {id, name, desc, active, duration}
 * lets the HUD show a banner.
 */
import { WorldEvents } from '../../sim/registry.js';
import { T } from '../../sim/constants.js';

const SURGE_COLOR = '#ff9df5';
const BLOOM_COLOR = '#c9b3ff';

function powerNodes(game) {
  const out = [];
  const g = game.grid;
  for (let z = 0; z < g.h; z++) for (let x = 0; x < g.w; x++) if (g.get(x, z) === T.NODE) out.push({ x: x + 0.5, z: z + 0.5 });
  return out;
}

function banner(game, text, color, size = 22) {
  const g = game.grid;
  game.fx('text', { x: g.w / 2, y: 2.2, z: g.h / 2, text, color, size });
}

// ------------------------------------------------------------------ darkness + aether surge
/**
 * params: { rangeMul = 0.85, first = 30, every = 45, duration = 12, damage = 1.35, rate = 1.2, range = 1.2 }
 * The surge only counts down while a wave is on the field, and a surge's range bonus more than cancels
 * the darkness for node towers — so building on nodes is the way to fight the dark.
 */
WorldEvents.darkness = {
  name: 'Darkness',
  desc: 'The caverns swallow the light: all towers have -15% range. Aether Surges periodically empower towers on power nodes.',
  init(game, p) {
    p.rangeMul ??= 0.85;
    p.every ??= 45;
    p.duration ??= 12;
    p.damage ??= 1.35;
    p.rate ??= 1.2;
    p.range ??= 1.2;
    p.t = p.first ?? 30;
    p.active = 0;
    p.shown = false;
    p.nodes = powerNodes(game);
    game.rangeMul *= p.rangeMul;
  },
  update(game, dt, p) {
    if (!p.shown) {
      p.shown = true;
      game.fx('weather', { type: 'darkness', active: true, intensity: Math.min(1, (1 - p.rangeMul) * 4) });
    }
    if (game.state !== 'playing') return;
    if (p.active > 0) {
      p.active -= dt;
      if (p.active <= 0) {
        game.fx('weather', { type: 'aetherSurge', active: false, intensity: 0 });
        game.emit('worldEvent', { id: 'aetherSurge', name: 'Aether Surge', active: false });
      }
      return;
    }
    // only count down while there is something to fight
    if (game.enemies.length === 0 && !game.waves.isSpawning()) return;
    p.t -= dt;
    if (p.t > 0) return;
    p.t = p.every;
    p.active = p.duration;
    game.addGlobalBuff({ id: 'aetherSurge', damage: p.damage, rate: p.rate, range: p.range, filter: onNode }, p.duration);
    game.fx('weather', { type: 'aetherSurge', active: true, intensity: 1, duration: p.duration });
    for (const n of p.nodes) game.fx('nova', { x: n.x, z: n.z, radius: 1.1, color: SURGE_COLOR });
    banner(game, 'Aether Surge!', SURGE_COLOR);
    game.emit('worldEvent', {
      id: 'aetherSurge',
      name: 'Aether Surge',
      desc: `Towers on power nodes deal +${Math.round((p.damage - 1) * 100)}% damage and fire faster.`,
      active: true,
      duration: p.duration,
    });
  },
};

function onNode(t) {
  return t.onNode;
}

// ------------------------------------------------------------------ crystal bloom
/**
 * params: { first = 25, every = 32, count = 3, shield = 0.35, shatter = 0.6, radius = 1.4, flyers = false }
 * Every `every` seconds of combat the `count` toughest non-boss enemies are encased in crystal
 * (shield = `shield` x max hp). When such a shield breaks it shatters: true damage = `shatter` x the
 * shield's size to every other enemy within `radius`.
 */
WorldEvents.crystalBloom = {
  name: 'Crystal Bloom',
  desc: 'Living crystal encases the toughest enemies in shields. Break a bloom and it shatters, wounding everything nearby.',
  init(game, p) {
    p.every ??= 32;
    p.count ??= 3;
    p.shield ??= 0.35;
    p.shatter ??= 0.6;
    p.radius ??= 1.4;
    p.t = p.first ?? 25;
    p.pick = [];
    game.on('shieldBroken', ({ enemy }) => {
      const s = enemy.state.crystalBloom;
      if (!s) return;
      enemy.state.crystalBloom = 0;
      const dmg = s * p.shatter;
      game.fx('explosion', { x: enemy.x, y: enemy.y + 0.4, z: enemy.z, radius: p.radius, color: BLOOM_COLOR });
      for (const o of game.enemiesInRadius(enemy.x, enemy.z, p.radius, { includeHidden: true, exclude: enemy })) {
        game.damageEnemy(o, dmg, 'true', null, { noAbilities: true });
      }
    });
  },
  update(game, dt, p) {
    if (game.state !== 'playing' || game.enemies.length === 0) return;
    p.t -= dt;
    if (p.t > 0) return;
    p.t = p.every;
    const pick = p.pick;
    pick.length = 0;
    for (const e of game.enemies) {
      if (!e.alive || e.boss || e.untargetable || e.state.crystalBloom) continue;
      if (e.flying && !p.flyers) continue;
      pick.push(e);
    }
    if (!pick.length) return;
    // toughest first; ties broken deterministically by distance travelled
    pick.sort((a, b) => b.maxHp - a.maxHp || b.dist - a.dist);
    const n = Math.min(p.count, pick.length);
    for (let i = 0; i < n; i++) {
      const e = pick[i];
      const amount = Math.round(e.maxHp * p.shield);
      e.shield += amount;
      e.maxShield = Math.max(e.maxShield, e.shield);
      e.state.crystalBloom = amount;
      game.fx('shieldUp', { enemy: e, color: BLOOM_COLOR });
      game.fx('flash', { x: e.x, y: e.y + 0.5, z: e.z, color: BLOOM_COLOR, size: 1.2 });
    }
    pick.length = 0;
    game.fx('weather', { type: 'crystalBloom', active: true, intensity: 0.7, duration: 2.5 });
    banner(game, 'Crystal Bloom!', BLOOM_COLOR, 20);
    game.emit('worldEvent', { id: 'crystalBloom', name: 'Crystal Bloom', desc: 'Crystal shields form on the strongest enemies — shatter them!', active: true, duration: 2.5 });
  },
};
