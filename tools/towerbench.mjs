#!/usr/bin/env node
/**
 * Tower test bench (headless).
 *   node tools/towerbench.mjs            # smoke: every tower x tier/branch on w1l1 + DPS table
 *   node tools/towerbench.mjs --smoke    # only the smoke test (exit 1 on failure)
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
  const level = getLevel('w1l1');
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
