#!/usr/bin/env node
/**
 * Headless enemy/ability test-suite (enemies pass).
 *   node tools/enemies-test.mjs            # unit checks for every ability + full integration run
 *   node tools/enemies-test.mjs --verbose
 * Verifies: every enemy spawns and updates without exceptions, each ability actually fires,
 * summons/splits keep wave bookkeeping intact (a test level with every enemy & boss reaches 'won').
 */
import '../src/content/index.js';
import { Game } from '../src/sim/Game.js';
import { ENEMIES } from '../src/data/enemies.js';
import { EnemyAbilities } from '../src/sim/registry.js';
import { SIM_DT } from '../src/sim/constants.js';

const verbose = process.argv.includes('--verbose');
const results = [];
let failures = 0;

const LEVEL = {
  id: 'enemy_test',
  world: 0,
  index: 0,
  name: 'Enemy Test Range',
  size: [26, 12],
  paths: [
    [
      [-1, 2],
      [8, 2],
      [8, 8],
      [16, 8],
      [16, 3],
      [24, 3],
      [24, 9],
      [26, 9],
    ],
  ],
  decor: 0,
  startGold: 0,
  lives: 9999,
  towers: ['ballista', 'cannon', 'frost', 'mortar', 'venom', 'missile', 'tesla', 'flame'],
  waves: [['1 scuttler']],
};

function newGame(level = LEVEL, seed = 1) {
  const g = new Game({ level, seed });
  g.gold = 1e7;
  g.fxLog = {};
  g.evLog = {};
  g.on('fx', (d) => (g.fxLog[d.kind] = (g.fxLog[d.kind] || 0) + 1));
  for (const ev of ['bossPhase', 'towerDisabled', 'waveCleared', 'enemyLeaked', 'enemyKilled', 'goldChanged'])
    g.on(ev, () => (g.evLog[ev] = (g.evLog[ev] || 0) + 1));
  g.state = 'playing';
  return g;
}

function run(g, seconds, each = null) {
  const n = Math.round(seconds / SIM_DT);
  for (let i = 0; i < n; i++) {
    g.update(SIM_DT);
    if (each) each(g, i);
    if (g.state === 'won' || g.state === 'lost') break;
  }
}

function test(name, fn) {
  try {
    const msg = fn();
    results.push({ name, ok: true, msg });
    if (verbose) console.log(`  ok   ${name}${msg ? ' — ' + msg : ''}`);
  } catch (err) {
    failures++;
    results.push({ name, ok: false, msg: err.message });
    console.log(`  FAIL ${name}: ${err.stack}`);
  }
}

function assert(c, msg) {
  if (!c) throw new Error(msg);
}

const spawn = (g, id, o = {}) => {
  const e = g.spawnEnemy(id, { wave: -1, ...o });
  return e;
};

// -------------------------------------------------------------- registry coverage
test('every referenced ability is registered', () => {
  for (const def of Object.values(ENEMIES))
    for (const a of def.abilities || []) {
      const id = typeof a === 'string' ? a : a.id;
      assert(EnemyAbilities[id], `${def.id}: ${id} missing`);
    }
  for (const def of Object.values(ENEMIES)) {
    assert(def.threat > 0, `${def.id}: no threat`);
    assert(def.desc && def.desc.length > 10, `${def.id}: no desc`);
    assert(def.world >= 0 && def.world <= 4, `${def.id}: bad world`);
  }
});

// -------------------------------------------------------------- each enemy alone
test('every enemy spawns & updates 25s with towers around (no exceptions)', () => {
  for (const id of Object.keys(ENEMIES)) {
    const g = newGame();
    for (const [x, z] of [[7, 3], [9, 5], [15, 6], [17, 6], [15, 4]]) g.build('ballista', x, z);
    g.build('cannon', 9, 3);
    g.build('missile', 7, 7);
    const e = spawn(g, id, { dist: 3 });
    assert(e, id + ' did not spawn');
    run(g, 25, (gg) => {
      for (const o of gg.enemies) o.revealedUntil = gg.time + 1;
    });
  }
});

// -------------------------------------------------------------- per ability
test('shieldRegen recharges after 4s without hits', () => {
  const g = newGame();
  const e = spawn(g, 'shieldbearer', { dist: 5 });
  e.baseSpeed = 0;
  run(g, 0.05);
  g.damageEnemy(e, e.shield + 5, 'true');
  assert(e.shield === 0, 'shield not broken');
  run(g, 3);
  assert(e.shield === 0, 'regen too early');
  run(g, 4);
  assert(e.shield > 0 && g.fxLog.shieldUp, `shield ${e.shield}`);
  return `shield ${e.shield.toFixed(0)}/${e.maxShield}`;
});

test('healAura heals wounded allies', () => {
  const g = newGame();
  const m = spawn(g, 'shaman', { dist: 5 });
  const s = spawn(g, 'brute', { dist: 5.5 });
  m.baseSpeed = s.baseSpeed = 0;
  g.damageEnemy(s, 70, 'true');
  const hp0 = s.hp;
  run(g, 4);
  assert(s.hp > hp0 && g.fxLog.heal, 'no heal');
  return `${hp0} -> ${s.hp.toFixed(0)}`;
});

test('split spawns children in the same wave', () => {
  const g = newGame();
  g.waves.remaining.set(0, 1);
  const e = spawn(g, 'splitter', { dist: 5, wave: 0, fromWave: true });
  g.damageEnemy(e, 9999, 'true');
  const kids = g.enemies.filter((o) => o.alive && o.type === 'splitling');
  assert(kids.length === 2, 'kids ' + kids.length);
  assert(kids.every((k) => k.wave === 0), 'wave mismatch');
  assert(g.waves.remaining.get(0) === 2, 'bookkeeping ' + g.waves.remaining.get(0));
  for (const k of kids) g.damageEnemy(k, 9999, 'true');
  assert(!g.waves.remaining.has(0) && g.evLog.waveCleared === 1, 'wave not cleared');
});

test('burrow: untargetable underground, resurfaces', () => {
  const g = newGame();
  const e = spawn(g, 'burrower', { dist: 2 });
  let under = 0;
  let maxDepth = 0;
  run(g, 9, () => {
    if (e.untargetable) under++;
    maxDepth = Math.max(maxDepth, e.state.burrowDepth || 0);
    if (e.untargetable) assert(g.damageEnemy(e, 50, 'true') === 0, 'damaged while burrowed');
  });
  assert(under > 60 && maxDepth === 1 && g.fxLog.burrow >= 2, `under ${under} depth ${maxDepth}`);
  assert(!e.untargetable || e.state.burrowDepth > 0, 'stuck');
  return `${(under * SIM_DT).toFixed(1)}s underground`;
});

test('sandwyrm surfaces with skitters', () => {
  const g = newGame();
  g.waves.remaining.set(0, 1);
  const e = spawn(g, 'boss_sandwyrm', { dist: 2, wave: 0, fromWave: true });
  run(g, 12);
  const n = g.enemies.filter((o) => o.type === 'runner').length;
  assert(n > 0 && g.fxLog.bossMessage, 'no runners');
  return `${n} runners`;
});

test('summon spawns minions in the same wave (and respects max)', () => {
  const g = newGame();
  g.waves.remaining.set(3, 1);
  const e = spawn(g, 'broodmother', { dist: 4, wave: 3, fromWave: true });
  e.baseSpeed = 0;
  run(g, 60, (gg) => {
    for (const o of gg.enemies) if (o !== e) o.baseSpeed = 0;
  });
  const kids = g.enemies.filter((o) => o.alive && o.type === 'swarmling');
  assert(kids.length > 0 && kids.length <= 10, 'kids ' + kids.length);
  assert(kids.every((k) => k.wave === 3) && g.waves.remaining.get(3) === kids.length + 1, 'bookkeeping');
  return `${kids.length} gnatlings`;
});

test('regen heals, burning blocks it', () => {
  const g = newGame();
  const e = spawn(g, 'troll', { dist: 4 });
  e.baseSpeed = 0;
  g.damageEnemy(e, 100, 'true');
  const hp0 = e.hp;
  run(g, 3);
  assert(e.hp > hp0, 'no regen');
  const hp1 = e.hp;
  g.applyStatus(e, 'burn', { dps: 1, duration: 3 });
  run(g, 2.5);
  assert(e.hp < hp1, 'regen while burning');
  return `regen ${hp0} -> ${hp1.toFixed(0)}, burning -> ${e.hp.toFixed(0)}`;
});

test('dash: windup then charge', () => {
  const g = newGame();
  const e = spawn(g, 'charger', { dist: 2 });
  let fast = 0;
  let wind = 0;
  run(g, 8, () => {
    if (e.state.dash === 2) fast = Math.max(fast, e.speed);
    if (e.state.dash === 1) wind++;
  });
  assert(fast > e.baseSpeed * 2 && wind > 0 && g.fxLog.dash, 'no dash');
  return `peak ${fast.toFixed(2)} t/s`;
});

test('phase: immune to physical while phased', () => {
  const g = newGame();
  const e = spawn(g, 'wraith', { dist: 3 });
  e.baseSpeed = 0;
  let tested = false;
  run(g, 8, () => {
    if (e.state.phased && !tested) {
      tested = true;
      assert(g.damageEnemy(e, 30, 'physical') === 0, 'took physical');
      assert(g.damageEnemy(e, 10, 'fire') > 0, 'no fire damage');
    }
  });
  assert(tested && g.fxLog.phase, 'never phased');
});

test('empOnDeath disables nearby towers', () => {
  const g = newGame();
  const t = g.build('ballista', 7, 3);
  const e = spawn(g, 'saboteur', { dist: 8.5 });
  assert(Math.hypot(e.x - t.x, e.z - t.z) < 1.8, 'test setup ' + Math.hypot(e.x - t.x, e.z - t.z));
  g.damageEnemy(e, 999, 'true');
  assert(t.disabled && g.fxLog.emp, 'tower not disabled');
});

test('adapt gains resistance to the last type and decays others', () => {
  const g = newGame();
  const e = spawn(g, 'golem', { dist: 3 });
  e.baseSpeed = 0;
  e.hp = e.maxHp = 1e6;
  for (let i = 0; i < 60; i++) {
    g.damageEnemy(e, 5, 'fire');
    run(g, 0.05);
  }
  const fire = e.resist.fire;
  assert(fire > 0.4, 'fire resist ' + fire);
  for (let i = 0; i < 80; i++) {
    g.damageEnemy(e, 5, 'physical');
    run(g, 0.05);
  }
  assert(e.resist.fire < fire && e.armor > 0.4, `fire ${e.resist.fire} armor ${e.armor}`);
  return `fire ${fire.toFixed(2)} -> ${e.resist.fire.toFixed(2)}, armor ${e.armor.toFixed(2)}`;
});

test('blink teleports forward', () => {
  const g = newGame();
  const e = spawn(g, 'voidling', { dist: 2 });
  e.baseSpeed = 0;
  run(g, 5);
  assert(e.dist >= 3.5 && g.fxLog.blink, 'dist ' + e.dist);
});

test('stealGold on leak', () => {
  const g = newGame();
  g.gold = 100;
  const e = spawn(g, 'siphoner', { dist: g.paths[0].length - 0.3 });
  run(g, 1);
  assert(!e.alive && e.leaked && g.gold === 75 && g.fxLog.stealGold, 'gold ' + g.gold);
});

test('warcry hastes allies; thornback phases announce', () => {
  const g = newGame();
  const b = spawn(g, 'boss_thornback', { dist: 4 });
  const s = spawn(g, 'brute', { dist: 4.5 });
  s.baseSpeed = b.baseSpeed = 0;
  let hasted = false;
  run(g, 12, () => {
    if (s.statuses.haste) hasted = true;
  });
  assert(hasted && g.fxLog.warcry, 'no haste');
  g.damageEnemy(b, b.maxHp * 0.5, 'true');
  run(g, 0.1);
  assert(b.state.phase === 1 && g.evLog.bossPhase >= 2 && g.fxLog.bossMessage >= 2, 'phase ' + b.state.phase);
});

test('freezeTowers telegraphs then disables towers', () => {
  const g = newGame();
  const towers = [g.build('ballista', 9, 5), g.build('ballista', 9, 6), g.build('cannon', 10, 7)];
  const e = spawn(g, 'boss_rime', { dist: 13 });
  e.baseSpeed = 0;
  let warnAt = -1;
  let hitAt = -1;
  g.on('fx', (d) => {
    if (d.kind === 'freezeTowers' && d.warn && warnAt < 0) warnAt = g.time;
    if (d.kind === 'freezeTowers' && !d.warn && hitAt < 0) hitAt = g.time;
  });
  run(g, 8);
  assert(warnAt >= 0 && hitAt > warnAt + 1, `warn ${warnAt} hit ${hitAt}`);
  assert(g.evLog.towerDisabled >= 2, 'disabled ' + g.evLog.towerDisabled);
  return `warning ${(hitAt - warnAt).toFixed(1)}s before impact, ${g.evLog.towerDisabled} towers frozen`;
});

test('crystalShield raises a shield', () => {
  const g = newGame();
  const e = spawn(g, 'boss_prism', { dist: 3 });
  e.baseSpeed = 0;
  run(g, 9);
  assert(e.shield > 0 && g.fxLog.shieldUp, 'shield ' + e.shield);
  const shards = g.enemies.filter((o) => o.type === 'shardling').length;
  return `shield ${e.shield}, ${shards} shardlings`;
});

test('enrage below threshold', () => {
  const g = newGame();
  const e = spawn(g, 'boss_herald', { dist: 3 });
  run(g, 0.5);
  g.damageEnemy(e, e.maxHp * 0.7, 'true');
  run(g, 0.2);
  assert(e.state.enraged && e.speedMul > 1.3 && g.fxLog.enrage, 'not enraged');
});

test('cloakAura hides allies, drops when bearer dies', () => {
  const g = newGame();
  const l = spawn(g, 'lantern', { dist: 4 });
  const s = spawn(g, 'brute', { dist: 4.6 });
  l.baseSpeed = s.baseSpeed = 0;
  run(g, 0.5);
  assert(s.stealth && !s.isTargetable(g.time) && !l.stealth, 'ally not cloaked');
  g.damageEnemy(l, 999, 'true');
  run(g, 0.7);
  assert(!s.stealth, 'cloak stuck');
});

test('revive: collapses then rises at 50%', () => {
  const g = newGame();
  const e = spawn(g, 'ghoul', { dist: 3 });
  g.damageEnemy(e, 999, 'true');
  assert(e.alive && e.untargetable && e.state.reviving, 'did not collapse');
  run(g, 2);
  assert(e.alive && !e.untargetable && Math.abs(e.hp - e.maxHp * 0.5) < 1, 'hp ' + e.hp);
  g.damageEnemy(e, 999, 'true');
  assert(!e.alive, 'revived twice');
});

test('reflect stuns the attacking tower', () => {
  const g = newGame();
  const t = g.build('ballista', 7, 3);
  const e = spawn(g, 'mirrorknight', { dist: 6 });
  e.baseSpeed = 0;
  run(g, 3);
  assert(g.fxLog.reflect && g.evLog.towerDisabled, 'no reflect');
  assert(e.hp < e.maxHp, 'no damage after reflect window');
  return `hp ${e.hp.toFixed(0)}/${e.maxHp}`;
});

test('cleanse removes debuffs', () => {
  const g = newGame();
  const m = spawn(g, 'purifier', { dist: 4 });
  const s = spawn(g, 'brute', { dist: 4.5 });
  m.baseSpeed = s.baseSpeed = 0;
  g.applyStatus(s, 'slow', { power: 0.5, duration: 20 });
  g.applyStatus(s, 'poison', { dps: 1, duration: 20 });
  run(g, 4.5);
  assert(!s.statuses.slow && !s.statuses.poison && g.fxLog.cleanse, 'not cleansed');
});

test('frenzy speeds up as hp drops', () => {
  const g = newGame();
  const e = spawn(g, 'clockwork', { dist: 3 });
  run(g, 0.1);
  const s0 = e.speed;
  g.damageEnemy(e, e.maxHp * 0.6, 'true');
  run(g, 0.1);
  assert(e.speed > s0 * 1.7, `${s0} -> ${e.speed}`);
  return `${s0.toFixed(2)} -> ${e.speed.toFixed(2)}`;
});

test('dropPods drops ground units (same wave) on damage and death', () => {
  const g = newGame();
  g.waves.remaining.set(1, 1);
  const e = spawn(g, 'carrier', { dist: 6, wave: 1, fromWave: true });
  run(g, 0.1);
  g.damageEnemy(e, e.maxHp * 0.3, 'true');
  run(g, 0.1);
  let n = g.enemies.filter((o) => o.type === 'scuttler').length;
  assert(n === 2, 'drops ' + n);
  g.damageEnemy(e, 1e5, 'true');
  n = g.enemies.filter((o) => o.alive && o.type === 'scuttler').length;
  assert(n === 5 && g.waves.remaining.get(1) === 5, 'death drops ' + n);
  assert(g.enemies.every((o) => !o.flying || !o.alive), 'drops are flying?');
});

test('bombTowers knocks out towers it passes', () => {
  const g = newGame();
  g.build('ballista', 12, 5);
  g.build('ballista', 4, 3);
  spawn(g, 'bombardier', { dist: 0 });
  run(g, 20);
  assert(g.fxLog.bomb && g.evLog.towerDisabled, 'no bombs');
  return `${g.fxLog.bomb} bombs`;
});

test('shell reduces damage after a heavy blow', () => {
  const g = newGame();
  const e = spawn(g, 'shellback', { dist: 3 });
  g.damageEnemy(e, e.maxHp * 0.15, 'true');
  assert(e.state.shell === 1, 'did not hide');
  const hp = e.hp;
  g.damageEnemy(e, 50, 'true');
  assert(Math.abs(hp - e.hp - 10) < 0.01, 'reduction ' + (hp - e.hp));
  run(g, 3);
  assert(e.state.shell === 0, 'stuck in shell');
});

test('stormStrike marks then disables towers', () => {
  const g = newGame();
  g.build('ballista', 7, 3);
  g.build('cannon', 9, 5);
  const e = spawn(g, 'boss_stormwing', { dist: 6 });
  e.baseSpeed = 0;
  run(g, 8);
  assert(g.fxLog.stormMark && g.evLog.towerDisabled, 'no strike');
});

test('hydraHeads sever at thresholds and on death', () => {
  const g = newGame();
  g.waves.remaining.set(2, 1);
  const e = spawn(g, 'boss_hydra', { dist: 4, wave: 2, fromWave: true });
  run(g, 0.1);
  g.damageEnemy(e, e.maxHp * 0.3, 'true');
  run(g, 0.1);
  assert(g.enemies.filter((o) => o.type === 'hydra_head').length === 1, 'no head');
  g.damageEnemy(e, 1e6, 'true');
  const heads = g.enemies.filter((o) => o.alive && o.type === 'hydra_head');
  assert(heads.length === 3 && heads.every((h) => h.wave === 2), 'heads ' + heads.length);
});

// -------------------------------------------------------------- integration
test('integration: every enemy & boss in waves -> game reaches won', () => {
  const ids = Object.keys(ENEMIES).filter((id) => !ENEMIES[id].boss);
  const bosses = Object.keys(ENEMIES).filter((id) => ENEMIES[id].boss);
  const waves = [];
  for (let i = 0; i < ids.length; i += 6) waves.push(ids.slice(i, i + 6).map((id, k) => `3 ${id} /0.8 +${k * 1.5}`));
  for (const b of bosses) waves.push({ g: [`1 ${b} +1`, '6 scuttler /0.5 +3'], name: 'Boss' });
  const level = { ...LEVEL, id: 'enemy_test_int', waves, waveDelay: 6 };
  const g = newGame(level, 7);
  g.state = 'ready';
  const spots = [];
  for (let z = 0; z < 12; z++) for (let x = 0; x < 26; x++) if (g.grid.isBuildable(x, z) && g.grid.pathDist[g.grid.idx(x, z)] === 1) spots.push([x, z]);
  const kinds = ['ballista', 'cannon', 'frost', 'venom', 'missile', 'mortar'];
  spots.forEach(([x, z], i) => {
    const t = g.build(kinds[i % kinds.length], x, z);
    if (t) {
      g.upgrade(t);
      g.upgrade(t);
      g.upgrade(t, i % 2 ? 'a' : 'b');
    }
  });
  g.mods.towerDamage.all = 3;
  g.callNextWave();
  let maxEnemies = 0;
  let statusDesync = null;
  let statusesSeen = 0;
  run(g, 1500, (gg) => {
    for (const o of gg.enemies) {
      o.revealedUntil = gg.time + 1;
      // the statuses bag and the ordered statusList the sim iterates must hold the same objects
      const ids = Object.keys(o.statuses);
      statusesSeen += ids.length;
      if (!statusDesync && (ids.length !== o.statusList.length || o.statusList.some((st) => o.statuses[st.id] !== st)))
        statusDesync = `${o.type} t=${gg.time.toFixed(1)}: bag [${ids}] list [${o.statusList.map((st) => st.id)}]`;
    }
    maxEnemies = Math.max(maxEnemies, gg.enemies.length);
  });
  assert(!statusDesync, `statuses bag and statusList out of sync: ${statusDesync}`);
  assert(statusesSeen > 0, 'no status effects were applied during the integration run');
  assert(g.state === 'won', `state ${g.state} wave ${g.waves.number}/${g.waves.total} left ${g.enemies.length} remaining ${[...g.waves.remaining.entries()]}`);
  assert(g.evLog.waveCleared === waves.length, `waves cleared ${g.evLog.waveCleared}/${waves.length}`);
  return `${g.towers.length} towers, ${waves.length} waves, ${g.stats.kills} kills, ${g.stats.leaked} leaked, peak ${maxEnemies} enemies, t=${g.time.toFixed(0)}s, fx: ${Object.keys(g.fxLog).sort().join(' ')}`;
});

const ok = results.filter((r) => r.ok).length;
console.log(`\n${ok}/${results.length} enemy tests passed`);
if (!verbose) for (const r of results) if (r.ok && r.msg) console.log(`  ${r.name}: ${r.msg}`);
process.exit(failures ? 1 : 0);
