/**
 * World events of the Crystal Hollows (world 4). Registered into WorldEvents (src/sim/registry.js).
 * Headless & deterministic: randomness only through game.rng. Conventions: see ./eventKit.js.
 *
 *   darkness      { rangeMul=0.85, first=30, every=45, jitter=4, warn=2.5, duration=12, damage=1.35, rate=1.2, range=1.2 }
 *                 The caverns swallow the light: every tower's range x rangeMul for the whole level.
 *                 Periodic AETHER SURGES empower every tower standing on a power node (global buff filtered
 *                 on tower.onNode) — the surge's range bonus more than cancels the dark for node towers.
 *                 fx: weather {type:'darkness'} once, weather {type:'aetherSurge', active, duration}, nova per node.
 *   crystalBloom  { first=25, every=32, jitter=3, warn=1.5, count=3, shield=0.35, shatter=0.6, radius=1.4, flyers=false }
 *                 Living crystal encases the `count` toughest non-boss enemies in a shield (shield x max hp).
 *                 When such a shield breaks it SHATTERS: true damage = shatter x shield to every enemy nearby.
 *                 fx: telegraph on the chosen enemies (warning), shieldUp, flash, explosion, weather {type:'crystalBloom'}.
 *   shardGale     { first=28, every=36, jitter=4, warn=2, duration=7, haste=0.35, shred=0.3, vulnerable=0.15, dps=0 }
 *                 Winds howl through an open chasm: flyers are hurled forward (+haste) but crystal shards rake
 *                 them (armor -shred, +vulnerable damage taken, optional true dps). Double-edged.
 *                 fx: weather {type:'shardGale', active, intensity, duration}.
 * Every event emits the game event 'worldEvent' { id, phase:'warn'|'start'|'end', title, text, color }.
 */
import { WorldEvents } from '../../sim/registry.js';
import { announce, powerNodes, tickCycle } from './eventKit.js';
import { yOf } from '../enemies/util.js';

const SURGE_COLOR = '#ff9df5';
const BLOOM_COLOR = '#c9b3ff';
const GALE_COLOR = '#7fe8ff';

const onNode = (t) => t.onNode;

// ------------------------------------------------------------------ darkness + aether surge
WorldEvents.darkness = {
  name: 'Darkness',
  desc: 'The caverns swallow the light: every tower has reduced range. Aether Surges periodically empower towers built on power nodes.',
  init(game, p) {
    p.rangeMul ??= 0.85;
    p.first ??= 30;
    p.every ??= 45;
    p.jitter ??= 4;
    p.warn ??= 2.5;
    p.duration ??= 12;
    p.damage ??= 1.35;
    p.rate ??= 1.2;
    p.range ??= 1.2;
    p.shown = false;
    p.nodes = powerNodes(game);
    game.rangeMul *= p.rangeMul;
    const pct = Math.round((p.damage - 1) * 100);
    p.hooks = {
      warn(n) {
        game.fx('weather', { type: 'aetherSurge', active: false, warning: true, intensity: 0.4 });
        if (n > 0) announce(game, 'aetherSurge', 'warn', 'Aether Surge', 'The crystals hum...', SURGE_COLOR);
        else game.emit('worldEvent', { id: 'aetherSurge', phase: 'warn' });
      },
      start(n) {
        game.addGlobalBuff({ id: 'aetherSurge', damage: p.damage, rate: p.rate, range: p.range, filter: onNode }, p.duration);
        game.fx('weather', { type: 'aetherSurge', active: true, intensity: 1, duration: p.duration });
        for (const nd of p.nodes) game.fx('nova', { x: nd.x, z: nd.z, radius: 1.1, color: SURGE_COLOR });
        announce(
          game,
          'aetherSurge',
          'start',
          'Aether Surge',
          n === 0 ? `Towers on power nodes deal +${pct}% damage, fire faster and see further!` : 'Aether Surge!',
          SURGE_COLOR,
          n === 0,
        );
      },
      end() {
        game.fx('weather', { type: 'aetherSurge', active: false, intensity: 0 });
        game.emit('worldEvent', { id: 'aetherSurge', phase: 'end' });
      },
    };
  },
  update(game, dt, p) {
    if (!p.shown) {
      // the view subscribes after the Game is constructed: announce the ambient darkness on the first tick
      p.shown = true;
      game.fx('weather', { type: 'darkness', active: true, intensity: Math.min(1, (1 - p.rangeMul) * 4) });
    }
    tickCycle(game, p, dt, p.hooks);
  },
};

// ------------------------------------------------------------------ crystal bloom
WorldEvents.crystalBloom = {
  name: 'Crystal Bloom',
  desc: 'Living crystal encases the toughest enemies in shields. Break a bloom and it shatters, wounding everything nearby.',
  init(game, p) {
    p.first ??= 25;
    p.every ??= 32;
    p.jitter ??= 3;
    p.warn ??= 1.5;
    p.duration = 0.01;
    p.count ??= 3;
    p.shield ??= 0.35;
    p.shatter ??= 0.6;
    p.radius ??= 1.4;
    p.pick = [];
    p.marked = [];
    game.on('shieldBroken', ({ enemy }) => {
      const s = enemy.state.crystalBloom;
      if (!s) return;
      enemy.state.crystalBloom = 0;
      // the bloom only lent its capacity: give back the enemy's own maxShield so shield regen
      // (Bulwark) recharges to its normal value, not to the bloomed one
      if (enemy.state.bloomMaxRaise > 0) {
        enemy.maxShield = Math.max(0, enemy.maxShield - enemy.state.bloomMaxRaise);
        enemy.state.bloomMaxRaise = 0;
      }
      const dmg = s * p.shatter;
      game.fx('explosion', { x: enemy.x, y: enemy.y + 0.4, z: enemy.z, radius: p.radius, color: BLOOM_COLOR });
      for (const o of game.enemiesInRadius(enemy.x, enemy.z, p.radius, { includeHidden: true, exclude: enemy })) {
        game.damageEnemy(o, dmg, 'true', null, { noAbilities: true });
      }
    });
    p.hooks = {
      warn() {
        // mark the future hosts so the player sees what is coming
        choose(game, p);
        for (const e of p.marked) game.fx('telegraph', { x: e.x, z: e.z, radius: 0.8, duration: p.warn, color: BLOOM_COLOR, follow: e });
        game.emit('worldEvent', { id: 'crystalBloom', phase: 'warn' });
      },
      start(n) {
        let k = 0;
        for (const e of p.marked) {
          if (!e.alive || e.untargetable) continue;
          const amount = Math.round(e.maxHp * p.shield);
          e.shield += amount;
          const raise = Math.max(0, e.shield - e.maxShield);
          e.maxShield += raise;
          e.state.bloomMaxRaise = (e.state.bloomMaxRaise || 0) + raise;
          e.state.crystalBloom = (e.state.crystalBloom || 0) + amount;
          game.fx('shieldUp', { enemy: e, x: e.x, y: yOf(e), z: e.z, size: e.size, big: true, color: BLOOM_COLOR });
          game.fx('flash', { x: e.x, y: e.y + 0.5, z: e.z, color: BLOOM_COLOR, size: 1.2 });
          k++;
        }
        p.marked.length = 0;
        if (!k) return;
        game.fx('weather', { type: 'crystalBloom', active: true, intensity: 0.7, duration: 2.5 });
        announce(game, 'crystalBloom', 'start', 'Crystal Bloom', n === 0 ? 'Crystal encases the strongest enemies — shatter the blooms to wound the crowd!' : 'Crystal Bloom!', BLOOM_COLOR, n === 0);
      },
    };
  },
  update(game, dt, p) {
    tickCycle(game, p, dt, p.hooks);
  },
};

/** the `count` toughest eligible enemies -> p.marked (deterministic order) */
function choose(game, p) {
  const pick = p.pick;
  pick.length = 0;
  for (const e of game.enemies) {
    if (!e.alive || e.boss || e.untargetable || e.state.crystalBloom) continue;
    if (e.flying && !p.flyers) continue;
    pick.push(e);
  }
  pick.sort((a, b) => b.maxHp - a.maxHp || b.dist - a.dist);
  p.marked.length = 0;
  for (let i = 0; i < Math.min(p.count, pick.length); i++) p.marked.push(pick[i]);
  pick.length = 0;
}

// ------------------------------------------------------------------ shard gale
WorldEvents.shardGale = {
  name: 'Shard Gale',
  desc: 'Gales howl through the open chasm: flyers are hurled forward faster, but crystal shards strip their armor.',
  init(game, p) {
    p.first ??= 28;
    p.every ??= 36;
    p.jitter ??= 4;
    p.warn ??= 2;
    p.duration ??= 7;
    p.haste ??= 0.35;
    p.shred ??= 0.3;
    p.vulnerable ??= 0.15;
    p.dps ??= 0;
    p.acc = 0;
    p.hooks = {
      warn() {
        game.fx('weather', { type: 'shardGale', active: false, warning: true, intensity: 0.4 });
        game.emit('worldEvent', { id: 'shardGale', phase: 'warn' });
      },
      start(n) {
        p.acc = 0;
        applyGale(game, p);
        game.fx('weather', { type: 'shardGale', active: true, intensity: 1, duration: p.duration });
        announce(
          game,
          'shardGale',
          'start',
          'Shard Gale',
          n === 0 ? `Flyers ride the gale (+${Math.round(p.haste * 100)}% speed) — but the shards strip ${Math.round(p.shred * 100)}% of their armor!` : 'Shard Gale!',
          GALE_COLOR,
          n === 0,
        );
      },
      tick(dt) {
        // re-apply every half second so flyers that spawn mid-gale are caught too
        p.acc += dt;
        if (p.acc < 0.5) return;
        p.acc -= 0.5;
        applyGale(game, p);
      },
      end() {
        game.fx('weather', { type: 'shardGale', active: false, intensity: 0 });
        game.emit('worldEvent', { id: 'shardGale', phase: 'end' });
      },
    };
  },
  update(game, dt, p) {
    tickCycle(game, p, dt, p.hooks);
  },
};

function applyGale(game, p) {
  const left = Math.max(0.6, p._cyc ? p._cyc.t : p.duration);
  for (const e of game.enemies) {
    if (!e.alive || !e.flying) continue;
    game.applyStatus(e, 'haste', { power: p.haste, duration: Math.min(left, 0.7) });
    if (p.shred > 0) game.applyStatus(e, 'shred', { amount: p.shred, duration: 0.7 });
    if (p.vulnerable > 0) game.applyStatus(e, 'vulnerable', { amount: p.vulnerable, duration: 0.7 });
    if (p.dps > 0) game.damageEnemy(e, p.dps * 0.5, 'true', null, { dot: true });
  }
}
