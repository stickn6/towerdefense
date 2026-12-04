#!/usr/bin/env node
/**
 * Headless hero & spell test: every hero fights a crowd (auto attacks, passive, ability) and every
 * spell is cast on a running wave. Fails (exit 1) on exceptions or when an effect does not happen.
 *   node tools/heroes-test.mjs [--verbose]
 */
import '../src/content/index.js';
import { Game } from '../src/sim/Game.js';
import { HeroDefs, SpellDefs } from '../src/sim/registry.js';
import { LEVELS } from '../src/data/levels/index.js';
import { SIM_DT } from '../src/sim/constants.js';
import { HERO_ORDER } from '../src/content/heroes.js';
import { SPELL_ORDER } from '../src/content/spells.js';

const verbose = process.argv.includes('--verbose');
const errors = [];
const fail = (m) => errors.push(m);
const log = (...a) => verbose && console.log(...a);
const level = LEVELS.find((l) => !l.endless);

function makeGame(heroId, spells = []) {
  const game = new Game({ level, heroId, spells, seed: 4242 });
  game.gold = 99999;
  const fx = {};
  game.on('fx', (d) => (fx[d.kind] = (fx[d.kind] || 0) + 1));
  const ev = {};
  for (const t of ['heroAttack', 'heroAbility', 'heroLevelUp', 'spellCast', 'enemyKilled', 'actionFailed', 'globalBuff']) game.on(t, () => (ev[t] = (ev[t] || 0) + 1));
  game.callNextWave();
  return { game, fx, ev };
}

function step(game, seconds) {
  const n = Math.round(seconds / SIM_DT);
  for (let i = 0; i < n; i++) game.update(SIM_DT);
}

/** spawn a pack of enemies around a path distance */
function pack(game, near, ids = ['brute', 'scuttler', 'scuttler', 'shieldbearer', 'runner', 'wisp', 'scuttler', 'brute']) {
  const p = game.paths[0];
  const d0 = p.closestDist(near.x, near.z);
  const out = [];
  ids.forEach((id, i) => {
    const e = game.spawnEnemy(id, { lane: 0, dist: Math.max(0.2, d0 - 1.2 + i * 0.3), hpMul: 3 });
    if (e) out.push(e);
  });
  return out;
}

function spot(game) {
  const p = game.paths[0];
  return p.pointAt(p.length * 0.45);
}

const totalDamage = (game) => game.stats.damageDealt;

// ------------------------------------------------------------------ heroes
const heroIds = HERO_ORDER.filter((id) => HeroDefs[id]);
for (const id of Object.keys(HeroDefs)) if (!heroIds.includes(id)) fail(`hero ${id} missing from HERO_ORDER`);
for (const id of heroIds) {
  try {
    const def = HeroDefs[id];
    for (const f of ['title', 'desc', 'icon', 'color', 'model', 'lore', 'role']) if (!def[f]) fail(`hero ${id}: missing ${f}`);
    if (!def.passive?.name || !def.passive?.desc) fail(`hero ${id}: passive needs name/desc`);
    if (!def.ability?.name || !def.ability?.desc || !(def.ability.cooldown > 0) || !def.ability.radius) fail(`hero ${id}: ability incomplete`);
    if (id !== 'kael' && !def.unlock) fail(`hero ${id}: no unlock condition`);
    const { game, fx, ev } = makeGame(id);
    const h = game.hero;
    const c = spot(game);
    h.x = c.x + 0.6;
    h.z = c.z + 0.6;
    h.moveTo(h.x, h.z);
    // a tower next to the hero (Brann's aura)
    let tower = null;
    for (let dz = -2; dz <= 2 && !tower; dz++) for (let dx = -2; dx <= 2 && !tower; dx++) tower = game.build('ballista', Math.floor(h.x) + dx, Math.floor(h.z) + dz);
    pack(game, c);
    step(game, 4);
    const dmg0 = h.damageDealt;
    if (!(ev.heroAttack > 0)) fail(`hero ${id}: never attacked`);
    if (!(dmg0 > 0)) fail(`hero ${id}: dealt no damage in 4s`);
    // ability
    h.abilityCooldown = 0;
    pack(game, c);
    step(game, 0.5);
    const target = game.enemies.find((e) => e.alive && !e.flying) || c;
    const before = h.damageDealt;
    const ok = game.heroAbility(target.x, target.z);
    if (!ok) fail(`hero ${id}: ability cast failed`);
    step(game, 3);
    if (!(h.damageDealt > before)) fail(`hero ${id}: ability + attacks dealt no damage`);
    if (!(h.abilityCooldown > 0)) fail(`hero ${id}: ability not on cooldown after cast`);
    // passives
    if (id === 'kael' && !Object.keys(fx).includes('heroChain')) fail('kael: no chain fx');
    if (id === 'brann' && tower) {
      const near = (tower.x - h.x) ** 2 + (tower.z - h.z) ** 2 < 2.2 ** 2;
      if (near && !(tower.buffs.damage > 1.05)) fail(`brann: aura did not buff an adjacent tower (${tower.buffs.damage})`);
    }
    if (id === 'lyra' && !(fx.huntMark > 0)) fail("lyra: Hunter's Mark never applied");
    if (id === 'ysolde' && !game.enemies.some((e) => e.alive && e.statuses.slow)) fail('ysolde: no slowed enemies');
    if (id === 'vex') {
      pack(game, c, ['scuttler', 'scuttler', 'scuttler', 'scuttler', 'scuttler', 'scuttler']);
      step(game, 8);
      if (!(fx.implode > 0)) fail('vex: no implosion happened');
      if (!(fx.voidBurst > 0)) fail('vex: no void mine detonated');
    }
    if (id === 'seraphine') {
      const z0 = game.zones.filter((z) => z.visual?.kind === 'emberWake').length;
      game.moveHero(h.x - 3, h.z);
      step(game, 1);
      const z1 = game.zones.filter((z) => z.visual?.kind === 'emberWake').length;
      if (!(z1 > z0)) fail('seraphine: Ember Wake left no fire');
      if (!(fx.phoenixDive > 0)) fail('seraphine: no dive fx');
    }
    // levelling + describe
    h.gainXp(1e6);
    if (h.level !== h.maxLevel) fail(`hero ${id}: did not reach max level`);
    const lines = def.describe?.(h) || [];
    if (!lines.length || lines.some((l) => typeof l !== 'string' || /NaN|undefined/.test(l))) fail(`hero ${id}: bad describe() ${JSON.stringify(lines)}`);
    pack(game, c);
    h.abilityCooldown = 0;
    game.heroAbility(c.x, c.z);
    step(game, 6);
    log(
      `${id.padEnd(10)} lvl ${h.level} dmg ${h.damageDealt.toFixed(0)} kills ${h.kills} attacks ${ev.heroAttack} fx ${Object.entries(fx)
        .map(([k, v]) => k + ':' + v)
        .join(' ')}`,
    );
    void totalDamage;
  } catch (e) {
    fail(`hero ${id}: exception ${e.stack}`);
  }
}

// ------------------------------------------------------------------ spells
const spellIds = SPELL_ORDER.filter((id) => SpellDefs[id]);
for (const id of Object.keys(SpellDefs)) if (!spellIds.includes(id)) fail(`spell ${id} missing from SPELL_ORDER`);
for (const id of spellIds) {
  try {
    const def = SpellDefs[id];
    for (const f of ['name', 'icon', 'color', 'desc', 'targeting']) if (!def[f]) fail(`spell ${id}: missing ${f}`);
    if (def.targeting === 'point' && !(def.radius > 0)) fail(`spell ${id}: point spell needs radius`);
    if (!['meteor', 'frostNova'].includes(id) && !def.unlock) fail(`spell ${id}: no unlock condition`);
    const desc = def.describe?.(1) || [];
    if (!desc.length || desc.some((l) => /NaN|undefined/.test(l))) fail(`spell ${id}: bad describe()`);
    const { game, fx, ev } = makeGame(null, [id]);
    const c = spot(game);
    // a few towers for the buff spells
    for (let i = 0; i < 6; i++) game.build('ballista', Math.floor(c.x) + 2, Math.floor(c.z) - 3 + i);
    const enemies = pack(game, c);
    step(game, 0.5);
    game.lives = Math.max(1, game.lives - 5);
    const s0 = { gold: game.gold, lives: game.lives, dmg: totalDamage(game), dists: enemies.map((e) => e.dist) };
    game.spellbook.slots[0].cooldown = 0;
    const tgt = enemies.find((e) => e.alive && !e.flying) || c;
    const ok = game.castSpell(0, tgt.x, tgt.z);
    if (!ok) fail(`spell ${id}: cast failed`);
    if (!(game.spellbook.slots[0].cooldown > 0)) fail(`spell ${id}: no cooldown after cast`);
    let slowed = 0;
    let buffed = 0;
    for (let i = 0; i < 60 * 5; i++) {
      game.update(SIM_DT);
      if (i === 30) {
        slowed = game.enemies.filter((e) => e.alive && e.statuses.slow).length;
        buffed = game.towers.filter((t) => t.buffs.rate > 1.2).length;
      }
    }
    const effects = {
      damage: totalDamage(game) - s0.dmg,
      gold: game.gold - s0.gold,
      lives: game.lives - s0.lives,
      slowed,
      buffed,
      kills: ev.enemyKilled || 0,
    };
    const expect = {
      meteor: () => effects.damage > 0 && fx.meteorImpact,
      frostNova: () => effects.damage > 0 && fx.frostNova,
      chainStorm: () => effects.damage > 0 && fx.stormChain,
      goldRush: () => effects.gold > 0 && fx.goldRush,
      timeWarp: () => slowed > 0 && fx.timeWarp,
      overcharge: () => buffed > 0 && fx.overcharge,
      healingLight: () => effects.lives > 0 && fx.healLight,
      barricade: () => effects.damage > 0 && slowed > 0,
      poisonCloud: () => effects.damage > 0 && fx.miasma,
      arcaneBarrage: () => effects.damage > 0 && fx.arcaneSigil,
      sentinel: () => effects.damage > 0 && fx.sentinelLand,
      blackHole: () => effects.damage > 0 && fx.blackHoleCollapse,
    };
    if (expect[id] && !expect[id]()) fail(`spell ${id}: no visible effect ${JSON.stringify(effects)} fx ${JSON.stringify(fx)}`);
    log(`${id.padEnd(14)} ${JSON.stringify(effects)} fx ${Object.keys(fx).join(',')}`);
  } catch (e) {
    fail(`spell ${id}: exception ${e.stack}`);
  }
}

// ------------------------------------------------------------------ everything at once on a full level
try {
  const game = new Game({ level, heroId: 'vex', spells: spellIds, seed: 99 });
  game.gold = 5000;
  game.callNextWave();
  for (let i = 0; i < 60 * 90; i++) {
    game.update(SIM_DT);
    if (i % 60 === 0) {
      for (let s = 0; s < game.spellbook.slots.length; s++) {
        const e = game.randomEnemy();
        if (e) game.castSpell(s, e.x, e.z);
      }
      const e = game.randomEnemy();
      if (e) game.heroAbility(e.x, e.z);
      if (i % 600 === 0 && game.waves.hasNext) game.callNextWave();
    }
  }
  log(`stress: state ${game.state} wave ${game.waves.number} kills ${game.stats.kills} spells ${game.stats.spellsCast} zones ${game.zones.length}`);
} catch (e) {
  fail(`stress run: exception ${e.stack}`);
}

for (const e of errors) console.log('ERROR:', e);
console.log(`${heroIds.length} heroes, ${spellIds.length} spells tested — ${errors.length ? errors.length + ' error(s)' : 'OK'}`);
process.exit(errors.length ? 1 : 0);
