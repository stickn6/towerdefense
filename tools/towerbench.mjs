#!/usr/bin/env node
/**
 * Tower test bench (headless).
 *   node tools/towerbench.mjs            # smoke (every tower x tier/branch on w1l1) + mechanics checks + DPS table
 *   node tools/towerbench.mjs --smoke    # smoke + mechanics checks only (exit 1 on failure)
 *   node tools/towerbench.mjs --dps [towerId]   # only the DPS / value table
 *
 * DPS scenarios (test level, straight road, tower 1-2 tiles from the road, no buffs):
 *   single : one stationary ground dummy            crowd : 8 stationary dummies in a ~1.2 tile cluster
 *   armor  : one stationary dummy with 45% armor
 *   air    : one stationary flying dummy            stream: 40 walkers (hp 160, speed 1.0, every 0.5s): % of HP destroyed
 * "value" columns = dps per 100 gold of total investment.
 */
import '../src/content/index.js';
import { Game } from '../src/sim/Game.js';
import { TOWERS, TOWER_ORDER } from '../src/data/towers.js';
import { ENEMIES } from '../src/data/enemies.js';
import { getLevel } from '../src/data/levels/index.js';
import { SIM_DT } from '../src/sim/constants.js';
import { TowerBehaviors } from '../src/sim/registry.js';

const args = process.argv.slice(2);
const only = args.find((a) => !a.startsWith('--'));
const doSmoke = !args.includes('--dps');
const doDps = !args.includes('--smoke');

ENEMIES.__dummy = { id: '__dummy', name: 'Dummy', hp: 1e9, speed: 0, armor: 0, bounty: 0, size: 1, color: '#fff' };
ENEMIES.__dummyAir = { id: '__dummyAir', name: 'Dummy', hp: 1e9, speed: 0, armor: 0, bounty: 0, size: 1, color: '#fff', flying: true };
ENEMIES.__armored = { id: '__armored', name: 'Dummy', hp: 1e9, speed: 0, armor: 0.45, bounty: 0, size: 1, color: '#fff' };
ENEMIES.__w = { id: '__w', name: 'W', hp: 60, speed: 0.8, armor: 0, bounty: 2, size: 0.8, color: '#fff' };
ENEMIES.__tank = { id: '__tank', name: 'T', hp: 5000, speed: 0.6, armor: 0, bounty: 2, size: 0.8, color: '#fff' };
ENEMIES.__ghost = { id: '__ghost', name: 'G', hp: 5000, speed: 0.4, armor: 0, bounty: 2, size: 0.8, color: '#fff', stealth: true };
ENEMIES.__air = { id: '__air', name: 'A', hp: 5000, speed: 0.3, armor: 0, bounty: 2, size: 0.8, color: '#fff', flying: true };
ENEMIES.__walker = { id: '__walker', name: 'Walker', hp: 160, speed: 1.0, armor: 0, bounty: 0, size: 0.9, color: '#fff' };

const CONFIGS = [
  [1, null],
  [2, null],
  [3, null],
  [3, 'a'],
  [3, 'b'],
];
const label = (tier, br) => (br ? br.toUpperCase() : 'T' + tier);

function upgradeTo(game, t, tier, br) {
  while (t.tier < tier) if (!game.upgrade(t)) throw new Error('upgrade failed');
  if (br && !game.upgrade(t, br)) throw new Error('branch failed');
}

let failures = 0;

// ------------------------------------------------------------------ smoke test
if (doSmoke) {
  // w1l1's map and waves, with every tower available (the campaign level itself only unlocks the first few)
  const level = { ...getLevel('w1l1'), towers: TOWER_ORDER };
  for (const id of TOWER_ORDER) {
    if (only && only !== id) continue;
    for (const [tier, br] of CONFIGS) {
      const tag = `${id}:${label(tier, br)}`;
      try {
        const game = new Game({ level, seed: 42 });
        game.gold = 1e6;
        // a tile near the middle of the path
        let spot = null;
        for (const [x, z] of [[8, 5], [6, 4], [9, 6], [10, 5], [7, 6], [12, 5]]) if (game.grid.isBuildable(x, z)) { spot = [x, z]; break; }
        const t = game.build(id, spot[0], spot[1]);
        if (!t) throw new Error('build failed');
        upgradeTo(game, t, tier, br);
        const helper = game.build('ballista', 4, 4) || game.build('ballista', 6, 6);
        game.callNextWave();
        const B = TowerBehaviors[t.def.behavior];
        for (let i = 0; i < 60 * 70; i++) {
          game.update(SIM_DT);
          if (i % 60 === 0 && game.waves.countdown != null) game.callNextWave();
          if (i % 600 === 0) B.describe?.(t);
        }
        const lines = B.describe ? B.describe(t) : [];
        if (!Array.isArray(lines) || lines.some((l) => typeof l !== 'string')) throw new Error('describe() must return string[]');
        const beh = t.def.behavior;
        const ok = beh === 'economy' ? t.goldEarned > 0 : beh === 'support' ? helper && helper.damageDealt > 0 : t.damageDealt > 0;
        if (!ok) throw new Error(`no effect (damage ${t.damageDealt}, gold ${t.goldEarned})`);
        if (only) console.log(tag, 'ok', Math.round(t.damageDealt), lines);
      } catch (e) {
        failures++;
        console.log('FAIL', tag, e.stack || e.message);
      }
    }
  }
  console.log(failures ? `smoke: ${failures} failure(s)` : 'smoke: all towers OK');
}

// ------------------------------------------------------------------ mechanics checks
if (doSmoke) {
  const mlevel = { id: 'mech', world: 0, index: 0, name: 'M', decor: 0, size: [20, 9], paths: [[[-1, 4], [20, 4]]], startGold: 1e7, lives: 1e6, towers: TOWER_ORDER, waves: [['1 scuttler'], ['1 scuttler'], ['1 scuttler']] };
  const mk = (towers) => {
    const g = new Game({ level: mlevel, seed: 5 });
    g.gold = 1e7;
    const t = [];
    for (const [id, x, z, tier, br] of towers) {
      const tw = g.build(id, x, z);
      while (tw.tier < tier) g.upgrade(tw);
      if (br) g.upgrade(tw, br);
      t.push(tw);
    }
    g.state = 'playing';
    const fx = {};
    g.on('fx', (d) => (fx[d.kind] = (fx[d.kind] || 0) + 1));
    return { g, t, fx };
  };
  const run = (g, secs, spawn) => {
    for (let i = 0; i < secs * 60; i++) {
      if (spawn) spawn(i);
      g.update(SIM_DT);
    }
  };
  let mf = 0;
  const ok = (cond, msg) => {
    if (!cond) mf++;
    console.log(cond ? '  ok  ' : '  FAIL', msg);
  };
  console.log('mechanics:');
  {
    const { g, fx } = mk([['flame', 8, 3, 3, 'a']]);
    run(g, 20, (i) => i % 20 === 0 && i < 600 && g.spawnEnemy('__w', {}));
    ok(fx.infernoBlast > 3, `Inferno Core chain explosions: ${fx.infernoBlast}`);
  }
  {
    const { g, fx } = mk([['flame', 8, 3, 3, 'b']]);
    let zones = 0;
    g.on('zoneSpawn', () => zones++);
    run(g, 15, (i) => i % 30 === 0 && g.spawnEnemy('__tank', {}));
    ok(zones > 3 && fx.cone > 10, `Dragon's Maw burning ground: ${zones} zones, ${fx.cone} cone fx`);
  }
  {
    const { g, fx } = mk([['venom', 8, 3, 3, 'a']]);
    run(g, 25, (i) => i % 15 === 0 && i < 600 && g.spawnEnemy('__w', {}));
    ok(fx.plague > 2, `Plague Pit spreads: ${fx.plague}`);
  }
  {
    const { g, fx } = mk([['cannon', 6, 3, 3, 'a'], ['mortar', 12, 1, 3, 'a'], ['mortar', 14, 7, 3, 'b']]);
    let bomblets = 0;
    let zones = 0;
    g.on('zoneSpawn', () => zones++);
    const orig = g.spawnProjectile.bind(g);
    g.spawnProjectile = (sp) => {
      if (sp.visual?.model === 'bomblet') bomblets++;
      return orig(sp);
    };
    run(g, 35, (i) => i % 40 === 0 && g.spawnEnemy('__tank', {}));
    ok(bomblets > 10, `Cluster Bombard bomblets: ${bomblets}`);
    ok(zones > 1, `Napalm Mortar pools: ${zones}`);
    ok(fx.quake > 1, `Earthshaker shockwaves: ${fx.quake}`);
  }
  {
    const { g, fx } = mk([['tesla', 8, 3, 3, 'b']]);
    let stuns = 0;
    g.on('statusApplied', (e) => e.id === 'stun' && stuns++);
    run(g, 25, (i) => i % 40 === 0 && g.spawnEnemy('__tank', {}));
    ok(stuns > 2 && fx.chain > 3, `Overcharger stuns ${stuns}, chain fx ${fx.chain}`);
  }
  {
    const { g, fx } = mk([['railgun', 1, 3, 3, null]]);
    let maxHits = 0;
    g.on('towerFired', (p) => (maxHits = Math.max(maxHits, p.hits || 0)));
    run(g, 20, (i) => i % 20 === 0 && i < 400 && g.spawnEnemy('__tank', {}));
    ok(maxHits >= 3 && fx.rail > 2, `Railgun pierce: up to ${maxHits} enemies per slug`);
  }
  {
    const { g, fx } = mk([['vortex', 8, 3, 3, 'a']]);
    const e = g.spawnEnemy('__tank', { dist: 7 });
    let back = 0;
    let last = e.dist;
    for (let i = 0; i < 60 * 8; i++) {
      g.update(SIM_DT);
      if (e.dist < last - 0.5) back++;
      last = e.dist;
    }
    ok(back >= 1 && fx.pull >= 2 && (e.state.gravUsed || 0) <= 5 + 1e-6, `Singularity pulls: ${back}, total dragged ${(e.state.gravUsed || 0).toFixed(1)} (budget 5)`);
  }
  {
    const { g, t } = mk([['vortex', 8, 3, 3, 'b'], ['ballista', 9, 3, 1, null]]);
    g.spawnEnemy('__tank', { dist: 9 });
    run(g, 1);
    ok(t[1].buffs.rate > 1.19, `Time Distorter attack-speed buff: x${t[1].buffs.rate.toFixed(2)}`);
  }
  {
    const { g, t } = mk([['beacon', 8, 3, 3, 'b'], ['beacon', 10, 3, 3, 'a'], ['ballista', 9, 3, 1, null]]);
    const ghost = g.spawnEnemy('__ghost', { dist: 9 });
    run(g, 1);
    const b = t[2].buffs;
    ok(Math.abs(b.damage - 1.4) < 1e-6 && b.range > 1.19 && b.crit > 0.09, `beacons: strongest-of buffs (dmg x${b.damage.toFixed(2)}, range x${b.range.toFixed(2)})`);
    ok(ghost.isTargetable(g.time) && !!ghost.statuses.vulnerable && t[2].damageDealt > 0, "beacon reveals stealth; Seer's Eye applies vulnerable");
  }
  {
    const { g, t } = mk([['mine', 3, 1, 1, null], ['mine', 5, 1, 3, 'a'], ['mine', 8, 3, 3, 'b'], ['cannon', 9, 5, 3, 'b']]);
    g.state = 'ready';
    g.gold = 1000;
    g.callNextWave();
    ok(t[0].goldEarned === 25 && t[1].goldEarned === 80, `mine income at wave start: ${t[0].goldEarned}, ${t[1].goldEarned}`);
    run(g, 30, (i) => i < 300 && i % 30 === 0 && g.spawnEnemy('__w', { wave: 0 }));
    ok(t[1].goldEarned > 80 && t[2].goldEarned > 70, `Treasury interest +${t[1].goldEarned - 80}, Prospector kill bonus +${t[2].goldEarned - 70}`);
  }
  {
    const { g } = mk([['missile', 8, 3, 3, 'a']]);
    let launches = 0;
    g.on('towerFired', () => launches++);
    g.spawnEnemy('__tank', { dist: 9 });
    run(g, 2.2);
    ok(launches >= 8, `Swarm Pod salvo on a lone target: ${launches} missiles`);
  }
  {
    const { g, t } = mk([['prism', 8, 3, 3, 'a']]);
    for (let k = 0; k < 4; k++) g.spawnEnemy('__tank', { dist: 8 + k * 0.4 });
    run(g, 3);
    const active = t[0].state.beams.filter((b) => b.target).length;
    ok(active === 3 && t[0].state.beams[0].ramp > 0.9, `Refractor: ${active} beams, ramp ${t[0].state.beams[0].ramp.toFixed(2)}`);
  }
  {
    const { g } = mk([['frost', 8, 3, 3, 'b']]);
    const a = g.spawnEnemy('__air', {});
    a.dist = 9;
    a.updatePosition();
    run(g, 2);
    ok(a.hp < a.maxHp && !!a.statuses.slow, 'Blizzard Obelisk damages & slows flyers');
  }
  failures += mf;
  console.log(mf ? `mechanics: ${mf} failure(s)` : 'mechanics: all OK');
}

// ------------------------------------------------------------------ DPS table
function testLevel(towers) {
  return { id: 'bench', world: 0, index: 0, name: 'Bench', size: [24, 14], paths: [[[-1, 7], [24, 7]]], startGold: 1e7, lives: 1e6, towers, waves: [['1 scuttler']] };
}

function scenario(id, tier, br, kind) {
  const def = TOWERS[id];
  const st = { ...def.tiers[2].stats, ...(br ? def.branches[br].stats : def.tiers[tier - 1].stats) };
  const game = new Game({ level: testLevel([id]), seed: 7 });
  game.gold = 1e7;
  const range = st.range || 2;
  const D = Math.max((st.minRange || 0) + 0.7, Math.min(2, range * 0.55));
  const k = Math.max(1, Math.round(D));
  const t = game.build(id, 11, 7 - k);
  upgradeTo(game, t, tier, br);
  game.state = 'playing';
  const path = game.paths[0];
  const at = 12; // path starts at x = -0.5 (tile -1 centre) -> x = 11.5
  const spawn = (type, dx, off) => {
    const e = game.spawnEnemy(type, { dist: at + dx, offset: off });
    return e;
  };
  let secs = 30;
  if (kind === 'single') spawn('__dummy', 0, 0);
  else if (kind === 'armored') spawn('__armored', 0, 0);
  else if (kind === 'air') {
    const e = game.spawnEnemy('__dummyAir', { dist: 0 });
    e.dist = at;
    e.updatePosition();
  } else if (kind === 'crowd') {
    for (let i = 0; i < 8; i++) spawn('__dummy', -0.6 + (i / 7) * 1.2, ((i % 3) - 1) * 0.2);
  }
  let hpTotal = 0;
  let spawned = 0;
  for (let i = 0; i < 60 * (kind === 'stream' ? 45 : secs); i++) {
    if (kind === 'stream' && spawned < 40 && i % 30 === 0) {
      const e = game.spawnEnemy('__walker', { dist: 0 });
      hpTotal += e.maxHp;
      spawned++;
    }
    game.update(SIM_DT);
  }
  void path;
  if (kind === 'stream') return (100 * Math.min(hpTotal, t.damageDealt)) / hpTotal;
  return t.damageDealt / secs;
}

if (doDps) {
  const pad = (s, n) => String(s).padEnd(n);
  const padL = (s, n) => String(s).padStart(n);
  console.log('\n' + pad('tower', 22) + padL('cost', 6) + padL('single', 9) + padL('crowd', 9) + padL('armor', 8) + padL('air', 8) + padL('stream%', 9) + padL('v.single', 10) + padL('v.crowd', 9));
  for (const id of TOWER_ORDER) {
    if (only && only !== id) continue;
    const def = TOWERS[id];
    if (def.behavior === 'economy' || def.behavior === 'support') continue;
    for (const [tier, br] of CONFIGS) {
      let cost = 0;
      for (let i = 0; i < tier; i++) cost += def.tiers[i].cost;
      if (br) cost += def.branches[br].cost;
      const name = br ? def.branches[br].name : def.tiers[tier - 1].name;
      const single = scenario(id, tier, br, 'single');
      const crowd = scenario(id, tier, br, 'crowd');
      const armored = scenario(id, tier, br, 'armored');
      const air = def.targets.air ? scenario(id, tier, br, 'air') : 0;
      const stream = scenario(id, tier, br, 'stream');
      console.log(
        pad(`${label(tier, br)} ${name}`, 22) + padL(cost, 6) + padL(single.toFixed(0), 9) + padL(crowd.toFixed(0), 9) + padL(armored.toFixed(0), 8) + padL(air.toFixed(0), 8) + padL(stream.toFixed(0), 9) +
          padL(((single / cost) * 100).toFixed(1), 10) + padL(((crowd / cost) * 100).toFixed(1), 9),
      );
    }
  }
}
process.exit(failures ? 1 : 0);
