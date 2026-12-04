#!/usr/bin/env node
/**
 * Data integrity checker. Validates towers, enemies, levels, worlds, heroes, spells, upgrades,
 * achievements and registry wiring. Exits 1 on errors.
 *   node tools/check.mjs
 */
import '../src/content/index.js';
import { TOWERS, TOWER_ORDER } from '../src/data/towers.js';
import { ENEMIES } from '../src/data/enemies.js';
import { LEVELS } from '../src/data/levels/index.js';
import { WORLDS } from '../src/data/worlds.js';
import { TowerBehaviors, EnemyAbilities, StatusTypes, ProjectileTypes, WorldEvents, HeroDefs, SpellDefs } from '../src/sim/registry.js';
import { normalizeWave } from '../src/sim/waves.js';
import { applyDifficulty, applyModSpec, computeMaxLives, defaultMods } from '../src/sim/mods.js';
import { Game } from '../src/sim/Game.js';
import { SIM_DT } from '../src/sim/constants.js';

const errors = [];
const warns = [];
const err = (m) => errors.push(m);
const warn = (m) => warns.push(m);

// ------------------------------------------------------------ towers
for (const [id, t] of Object.entries(TOWERS)) {
  if (t.id !== id) err(`tower ${id}: id mismatch`);
  if (!TowerBehaviors[t.behavior]) err(`tower ${id}: behavior "${t.behavior}" not registered`);
  if (!Array.isArray(t.tiers) || t.tiers.length !== 3) err(`tower ${id}: needs exactly 3 tiers`);
  for (const [i, tier] of (t.tiers || []).entries()) {
    if (!(tier.cost > 0)) err(`tower ${id} tier ${i}: bad cost`);
    if (!tier.stats) err(`tower ${id} tier ${i}: missing stats`);
    for (const s of tier.stats?.statuses || []) if (!StatusTypes[s.id]) err(`tower ${id} tier ${i}: unknown status ${s.id}`);
    if (tier.stats?.projectile && !ProjectileTypes[tier.stats.projectile]) err(`tower ${id}: unknown projectile ${tier.stats.projectile}`);
  }
  for (const k of ['a', 'b']) {
    const b = t.branches?.[k];
    if (!b) err(`tower ${id}: missing branch ${k}`);
    else {
      if (!(b.cost > 0) || !b.name || !b.desc) err(`tower ${id} branch ${k}: needs name/desc/cost`);
      for (const s of b.stats?.statuses || []) if (!StatusTypes[s.id]) err(`tower ${id} branch ${k}: unknown status ${s.id}`);
      if (b.stats?.projectile && !ProjectileTypes[b.stats.projectile]) err(`tower ${id} branch ${k}: unknown projectile ${b.stats.projectile}`);
    }
  }
  if (!TOWER_ORDER.includes(id)) warn(`tower ${id} not in TOWER_ORDER`);
}

// ------------------------------------------------------------ enemies
for (const [id, e] of Object.entries(ENEMIES)) {
  if (e.id !== id) err(`enemy ${id}: id mismatch`);
  for (const f of ['name', 'hp', 'speed', 'bounty']) if (e[f] == null) err(`enemy ${id}: missing ${f}`);
  for (const a of e.abilities || []) {
    const aid = typeof a === 'string' ? a : a.id;
    if (!EnemyAbilities[aid]) err(`enemy ${id}: ability "${aid}" not registered`);
    if (a.into && !ENEMIES[a.into]) err(`enemy ${id}: split into unknown "${a.into}"`);
    if (a.enemy && !ENEMIES[a.enemy]) err(`enemy ${id}: summons unknown "${a.enemy}"`);
  }
  for (const im of e.immune || []) if (!StatusTypes[im]) err(`enemy ${id}: immune to unknown status ${im}`);
}

// ------------------------------------------------------------ levels
const ids = new Set();
const MOD_KEYS = new Set(Object.keys(defaultMods()));
const challengeNames = new Map();
for (const l of LEVELS) {
  if (ids.has(l.id)) err(`level ${l.id}: duplicate id`);
  ids.add(l.id);
  if (!WORLDS[l.world]) err(`level ${l.id}: bad world ${l.world}`);
  const [w, h] = l.size || [];
  if (!(w > 4 && h > 4)) err(`level ${l.id}: bad size`);
  if (!l.paths?.length) err(`level ${l.id}: no paths`);
  for (const [pi, p] of (l.paths || []).entries()) {
    for (const [x, z] of p) if (x < -2 || z < -2 || x > w + 1 || z > h + 1) err(`level ${l.id} path ${pi}: waypoint ${x},${z} far out of bounds`);
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i];
      const [bx, bz] = p[i + 1];
      if (ax !== bx && az !== bz) warn(`level ${l.id} path ${pi}: diagonal segment ${ax},${az} -> ${bx},${bz}`);
    }
  }
  if (l.terrain) {
    if (l.terrain.length !== h) err(`level ${l.id}: terrain has ${l.terrain.length} rows, expected ${h}`);
    l.terrain.forEach((row, i) => row.length !== w && err(`level ${l.id}: terrain row ${i} length ${row.length} != ${w}`));
  }
  for (const t of l.towers || []) if (!TOWERS[t]) err(`level ${l.id}: unknown tower ${t}`);
  for (const ev of l.events || []) {
    const eid = typeof ev === 'string' ? ev : ev.id;
    if (!WorldEvents[eid]) err(`level ${l.id}: unknown world event ${eid}`);
  }
  if (l.endless) {
    for (const e of [...(l.enemyPool || []), ...(l.bossPool || [])]) if (!ENEMIES[e]) err(`level ${l.id}: pool has unknown enemy ${e}`);
  } else {
    if (!l.waves?.length) err(`level ${l.id}: no waves`);
    for (const [wi, wv] of (l.waves || []).entries()) {
      let nw;
      try {
        nw = normalizeWave(wv);
      } catch (e) {
        err(`level ${l.id} wave ${wi}: parse error ${e.message}`);
        continue;
      }
      if (!nw.groups.length) err(`level ${l.id} wave ${wi}: empty`);
      for (const g of nw.groups) {
        if (!ENEMIES[g.enemy]) err(`level ${l.id} wave ${wi + 1}: unknown enemy "${g.enemy}"`);
        if (!(g.count > 0) || !(g.interval >= 0) || Number.isNaN(g.delay)) err(`level ${l.id} wave ${wi + 1}: bad group ${JSON.stringify(g)}`);
        if (g.lane !== '*' && g.lane >= l.paths.length) err(`level ${l.id} wave ${wi + 1}: lane ${g.lane} but only ${l.paths.length} paths`);
      }
    }
  }
  for (const [what, spec] of [['modifiers', l.modifiers], ['challenge', l.challenge?.modifiers]])
    for (const k of Object.keys(spec || {})) if (!MOD_KEYS.has(k)) err(`level ${l.id}: ${what} uses unknown mod "${k}" (add it to defaultMods)`);
  if (l.challenge) {
    const c = l.challenge;
    if (!c.name || !c.desc || !c.modifiers) err(`level ${l.id}: challenge needs name, desc and modifiers`);
    if (challengeNames.has(c.name)) err(`level ${l.id}: challenge name "${c.name}" is also used by ${challengeNames.get(c.name)}`);
    challengeNames.set(c.name, l.id);
    // a challenge that promises a life count ("Only 5 lives", "A single life") must cap it: livesMul / lives
    // stack with difficulty and star upgrades, livesCap does not
    const m = /\b(?:only (\d+)|a single) li(?:fe|ves)\b/i.exec(c.desc || '');
    if (m) {
      const n = m[1] ? Number(m[1]) : 1;
      const mods = applyDifficulty(defaultMods(), 'casual');
      mods.lives += 6; // maxed Core Bulwark + Aegis star upgrades
      applyModSpec(applyModSpec(mods, l.modifiers), c.modifiers);
      const got = computeMaxLives(l, mods);
      if (got > n) err(`level ${l.id}: challenge "${c.name}" promises ${n} li${n === 1 ? 'fe' : 'ves'} but casual + star upgrades give ${got} (use livesCap)`);
    }
  }
  // quick smoke: construct a game and step it
  try {
    const game = new Game({ level: l, heroId: Object.keys(HeroDefs)[0], spells: Object.keys(SpellDefs).slice(0, 3) });
    let buildable = 0;
    for (let z = 0; z < game.grid.h; z++) for (let x = 0; x < game.grid.w; x++) if (game.grid.isBuildable(x, z)) buildable++;
    if (buildable < 12) err(`level ${l.id}: only ${buildable} buildable tiles`);
    game.callNextWave();
    for (let i = 0; i < 600; i++) game.update(SIM_DT);
  } catch (e) {
    err(`level ${l.id}: crashed during smoke run: ${e.stack}`);
  }
}

// ------------------------------------------------------------ heroes & spells
for (const [id, hd] of Object.entries(HeroDefs)) {
  if (hd.id !== id) err(`hero ${id}: id mismatch`);
  if (typeof hd.ability?.cast !== 'function') err(`hero ${id}: ability.cast missing`);
  for (const f of ['name', 'speed', 'damage', 'range', 'rate']) if (hd[f] == null) err(`hero ${id}: missing ${f}`);
}
for (const [id, sd] of Object.entries(SpellDefs)) {
  if (sd.id !== id) err(`spell ${id}: id mismatch`);
  if (typeof sd.cast !== 'function') err(`spell ${id}: cast missing`);
  if (!(sd.cooldown > 0)) err(`spell ${id}: bad cooldown`);
}

// ------------------------------------------------------------ meta (optional modules)
try {
  const { UPGRADES } = await import('../src/meta/upgrades.js');
  const uids = new Set();
  for (const u of UPGRADES) {
    if (uids.has(u.id)) err(`upgrade ${u.id}: duplicate`);
    uids.add(u.id);
    if (u.cost.length < u.maxRank) err(`upgrade ${u.id}: cost array shorter than maxRank`);
    if (typeof u.apply !== 'function') err(`upgrade ${u.id}: apply missing`);
    for (const r of u.requires || []) if (!UPGRADES.find((x) => x.id === r)) err(`upgrade ${u.id}: requires unknown ${r}`);
  }
} catch (e) {
  err('meta/upgrades.js failed to load: ' + e.message);
}
try {
  const { ACHIEVEMENTS } = await import('../src/meta/achievements.js');
  const aids = new Set();
  for (const a of ACHIEVEMENTS) {
    if (aids.has(a.id)) err(`achievement ${a.id}: duplicate`);
    aids.add(a.id);
    if (!a.name || !a.desc || !a.icon) err(`achievement ${a.id}: needs name/desc/icon`);
    if (!a.count && !a.result && !a.on) err(`achievement ${a.id}: no trigger (count/result/on)`);
  }
  const { Profile } = await import('../src/meta/Profile.js');
  const p = Profile.load({ storage: null });
  if (!(p.maxStars() > 0)) warn('profile: maxStars() is 0');
} catch (e) {
  err('meta/achievements.js or Profile.js failed: ' + e.message);
}

for (const w of warns) console.log('warn:', w);
for (const e of errors) console.log('ERROR:', e);
console.log(`\n${Object.keys(TOWERS).length} towers, ${Object.keys(ENEMIES).length} enemies, ${LEVELS.length} levels, ${Object.keys(HeroDefs).length} heroes, ${Object.keys(SpellDefs).length} spells`);
console.log(errors.length ? `${errors.length} error(s)` : 'OK');
process.exit(errors.length ? 1 : 0);
