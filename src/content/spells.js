import { SpellDefs } from '../sim/registry.js';
import { chainHits, corePos, dragBack, spellSource, timedEffect, zv } from './heroKit.js';

/**
 * PLAYER SPELLS. See src/sim/SpellBook.js for the base definition format. Extra (optional) fields:
 *   short        one-line summary for compact UI (spell bar tooltip)
 *   describe(power) -> string[]   numbers at the given spell power (mods.spellPower)
 * Spells scale with `power` (mods.spellPower). Every damaging spell uses a per-game spell source
 * (source.kind === 'spell'). Visuals: fx kinds + zone visual kinds rendered by src/view/fx/heroFx.js
 * (meteor meteorImpact frostNova stormChain goldRush timeWarp overcharge healLight barricadeRise
 * miasma arcaneSigil sentinelDrop sentinelLand blackHoleOpen blackHoleCollapse).
 */

const n0 = (v) => Math.round(v);
const n1 = (v) => (Math.round(v * 10) / 10).toString();

// ------------------------------------------------------------------ 1. Meteor Strike
SpellDefs.meteor = {
  id: 'meteor',
  name: 'Meteor Strike',
  icon: '☄️',
  color: '#ff7a2e',
  desc: 'Call down a blazing meteor. After a short delay it crashes into the target area, dealing massive fire damage (flyers too) and leaving a molten crater that keeps burning.',
  short: 'Huge fire damage in an area + burning crater',
  cooldown: 40,
  initialCooldown: 0.4,
  targeting: 'point',
  radius: 1.6,
  cast(game, x, z, power) {
    const src = spellSource(game, SpellDefs.meteor);
    const delay = 0.9;
    const hit = { damage: 240 * power, type: 'fire', source: src, statuses: [{ id: 'burn', dps: 20 * power, duration: 4 }] };
    const burn = { dps: 15 * power, duration: 1.5 };
    game.fx('meteor', { x, z, radius: 1.6, delay, color: '#ff7a2e', marker: false }); // target drawn by the meteorTarget zone
    game.addZone({
      x,
      z,
      radius: 1.6,
      duration: delay,
      interval: 99,
      air: true,
      source: src,
      visual: zv('meteorTarget', '#ff7a2e'),
      onEnd(zone, g) {
        for (const e of g.enemiesInRadius(x, z, 1.6, { includeHidden: true, air: true })) g.hitEnemy(e, hit);
        g.fx('meteorImpact', { x, z, radius: 1.6, color: '#ff7a2e' });
        g.fx('shake', { amount: 0.6 });
        g.addZone({
          x,
          z,
          radius: 1.1,
          duration: 3.5,
          interval: 0.5,
          source: src,
          visual: zv('crater', '#ff5722'),
          onEnemy(e, zn, gg) {
            gg.applyStatus(e, 'burn', burn, src);
          },
        });
      },
    });
  },
  describe: (p) => [`${n0(240 * p)} fire damage (r 1.6)`, `Burn ${n0(20 * p)}/s for 4s`, `Crater burns for 3.5s`],
};

// ------------------------------------------------------------------ 2. Frost Nova
SpellDefs.frostNova = {
  id: 'frostNova',
  name: 'Frost Nova',
  icon: '🧊',
  color: '#8fe3ff',
  desc: 'A burst of absolute cold freezes every enemy in a wide area solid, then leaves them chilled and slowed.',
  short: 'Freeze everything in a wide area',
  cooldown: 45,
  initialCooldown: 0.4,
  targeting: 'point',
  radius: 2.4,
  cast(game, x, z, power) {
    const src = spellSource(game, SpellDefs.frostNova);
    const freeze = 2.6 * (0.6 + 0.4 * power);
    const hit = { damage: 30 * power, type: 'ice', source: src, statuses: [{ id: 'freeze', duration: freeze }, { id: 'slow', power: 0.4, duration: freeze + 2.5 }] };
    for (const e of game.enemiesInRadius(x, z, 2.4, { includeHidden: true, air: true })) game.hitEnemy(e, hit);
    game.fx('frostNova', { x, z, radius: 2.4, duration: freeze, color: '#8fe3ff' });
  },
  describe: (p) => [`Freeze ${n1(2.6 * (0.6 + 0.4 * p))}s (r 2.4), then slow 40%`, `${n0(30 * p)} ice damage`],
};

// ------------------------------------------------------------------ 3. Chain Storm
SpellDefs.chainStorm = {
  id: 'chainStorm',
  name: 'Chain Storm',
  icon: '⚡',
  color: '#ffe95c',
  desc: 'A colossal bolt strikes the enemy nearest the target point and arcs through up to 12 enemies, stunning each one briefly.',
  short: 'Lightning arcs through 12 enemies',
  cooldown: 32,
  initialCooldown: 0.4,
  targeting: 'point',
  radius: 2.4,
  unlock: { level: 'w1l2' },
  cast(game, x, z, power) {
    const first = game.findTarget(x, z, 2.4, { mode: 'close', includeHidden: true });
    if (!first) {
      game.emit('actionFailed', { action: 'spell', reason: 'No enemy in range' });
      return false;
    }
    const src = spellSource(game, SpellDefs.chainStorm);
    const hit = { damage: 110 * power, type: 'lightning', source: src, statuses: [{ id: 'stun', duration: 0.45 }] };
    const sky = { x: first.x + 1.2, y: 9, z: first.z - 1.5 };
    const points = chainHits(game, sky, first, hit, Math.round(11 + (power - 1) * 4), 2.4, 0.93);
    game.fx('stormChain', { points, color: '#ffe95c' });
    game.fx('shake', { amount: 0.35 });
  },
  describe: (p) => [`${n0(110 * p)} lightning damage, -7% per jump`, `Up to ${Math.round(12 + (p - 1) * 4)} enemies, stun 0.45s`],
};

// ------------------------------------------------------------------ 4. Gold Rush
const goldRushAmount = (game, power) => Math.min(400, Math.round((30 + 10 * Math.max(1, game.waves.number)) * power));
SpellDefs.goldRush = {
  id: 'goldRush',
  name: 'Gold Rush',
  icon: '💰',
  color: '#ffd54f',
  desc: 'Coins rain from the sky: gain instant gold that grows with the wave number, and for 12s every enemy killed drops +2 bonus gold.',
  short: 'Instant gold (scales with wave) + bonus bounty',
  cooldown: 80,
  initialCooldown: 0.6,
  targeting: 'none',
  radius: 0,
  unlock: { level: 'w1l4' },
  cast(game, x, z, power) {
    const amount = goldRushAmount(game, power);
    game.addGold(amount, 'spell');
    const c = corePos(game);
    game.fx('goldRush', { x: c.x, z: c.z, amount, duration: 12 });
    let kills = 0;
    const off = game.on('enemyKilled', ({ enemy }) => {
      if (enemy.leaked || kills >= 60) return;
      kills++;
      game.addGold(2, 'spell', enemy);
      game.fx('goldBurst', { x: enemy.x, z: enemy.z, amount: 2, small: true });
    });
    timedEffect(game, { duration: 12, onEnd: off });
  },
  describe: (p) => [`+${n0(40 * p)} gold at wave 1, +${n0(10 * p)} per wave (max 400)`, '+2 gold per kill for 12s'],
};

// ------------------------------------------------------------------ 5. Time Warp
SpellDefs.timeWarp = {
  id: 'timeWarp',
  name: 'Time Warp',
  icon: '⏳',
  color: '#7c9cff',
  desc: 'Bends time across the whole battlefield: every enemy — including ones that arrive later — moves 45% slower for 6 seconds. Bosses resist partially.',
  short: 'Slow ALL enemies by 45%',
  cooldown: 65,
  initialCooldown: 0.6,
  targeting: 'none',
  radius: 0,
  unlock: { stars: 20 },
  cast(game, x, z, power) {
    const src = spellSource(game, SpellDefs.timeWarp);
    const duration = 6 * power;
    const slow = { power: 0.45, duration: 0.4 };
    let t = 0;
    timedEffect(game, {
      duration,
      source: src,
      update(zone, dt, g) {
        t -= dt;
        if (t > 0) return;
        t = 0.2;
        for (const e of g.enemies) if (e.alive) g.applyStatus(e, 'slow', slow, src);
      },
    });
    const c = corePos(game);
    game.fx('timeWarp', { x: c.x, z: c.z, duration, color: '#7c9cff' });
  },
  describe: (p) => [`All enemies 45% slower for ${n1(6 * p)}s`],
};

// ------------------------------------------------------------------ 6. Aether Overcharge
SpellDefs.overcharge = {
  id: 'overcharge',
  name: 'Aether Overcharge',
  icon: '🔆',
  color: '#80deea',
  desc: 'Floods every tower with raw Aether: +50% attack speed and +10% damage for 8 seconds.',
  short: 'All towers +50% attack speed',
  cooldown: 70,
  initialCooldown: 0.6,
  targeting: 'none',
  radius: 0,
  unlock: { level: 'w3l1' },
  cast(game, x, z, power) {
    const duration = 8 * power;
    game.addGlobalBuff({ id: 'spell:overcharge', rate: 1.5, damage: 1.1, name: 'Aether Overcharge', icon: '🔆', color: '#80deea' }, duration);
    const c = corePos(game);
    game.fx('overcharge', { x: c.x, z: c.z, duration, color: '#80deea' });
  },
  describe: (p) => [`Towers +50% attack speed, +10% damage`, `Lasts ${n1(8 * p)}s`],
};

// ------------------------------------------------------------------ 7. Healing Light
SpellDefs.healingLight = {
  id: 'healingLight',
  name: 'Healing Light',
  icon: '💖',
  color: '#fff59d',
  desc: 'A pillar of holy light descends on the Aether Core: restores 3 lives (up to your starting lives) and blasts nearby enemies, hurling them back along the road.',
  short: '+3 lives, repel enemies near the Core',
  cooldown: 100,
  initialCooldown: 0.6,
  targeting: 'none',
  radius: 0,
  unlock: { level: 'w2l2' },
  cast(game, x, z, power) {
    const src = spellSource(game, SpellDefs.healingLight);
    const heal = Math.round(3 * power);
    const n = Math.max(0, Math.min(heal, game.maxLives - game.lives));
    if (n > 0) game.addLives(n);
    const radius = 3;
    const hit = { damage: 60 * power, type: 'true', source: src };
    const ends = [];
    for (const p of game.paths) {
      const e = p.end;
      if (!ends.some((o) => Math.hypot(o.x - e.x, o.z - e.z) < 0.5)) ends.push(e);
    }
    const pushed = [];
    for (const c of ends) {
      for (const e of game.enemiesInRadius(c.x, c.z, radius, { includeHidden: true })) {
        if (pushed.includes(e)) continue;
        game.hitEnemy(e, hit);
        if (e.alive && !e.flying) pushed.push(e);
      }
      game.fx('healLight', { x: c.x, z: c.z, radius, lives: n, color: '#fff59d' });
    }
    if (pushed.length) {
      timedEffect(game, {
        duration: 0.5,
        update(zone, dt, g) {
          for (const e of pushed) if (e.alive) dragBack(e, 4.5 * dt, g);
        },
      });
    }
  },
  describe: (p) => [`+${Math.round(3 * p)} lives (up to max)`, `${n0(60 * p)} true damage near the Core, knockback ~2 tiles`],
};

// ------------------------------------------------------------------ 8. Aether Barricade
SpellDefs.barricade = {
  id: 'barricade',
  name: 'Aether Barricade',
  icon: '🧱',
  color: '#4dd0e1',
  desc: 'Raises a wall of Aether crystal across the road. Ground enemies caught in it are rooted in place (85% slow), shredded and take damage. Lasts 6 seconds.',
  short: 'Root ground enemies at a choke point',
  cooldown: 45,
  initialCooldown: 0.4,
  targeting: 'point',
  radius: 1.1,
  unlock: { level: 'w2l1' },
  cast(game, x, z, power) {
    const src = spellSource(game, SpellDefs.barricade);
    const root = { power: 0.85, duration: 0.35 };
    const tick = { damage: 4 * power, type: 'physical', source: src, statuses: [{ id: 'shred', amount: 0.15, duration: 1 }] };
    game.fx('barricadeRise', { x, z, radius: 1.1, color: '#4dd0e1' });
    game.addZone({
      x,
      z,
      radius: 1.1,
      duration: 6 * power,
      interval: 0.25,
      immediate: true,
      source: src,
      visual: zv('barricade', '#4dd0e1'),
      onEnemy(e, zone, g) {
        g.applyStatus(e, 'slow', root, src);
        g.hitEnemy(e, tick);
      },
    });
  },
  describe: (p) => [`Root (85% slow) for ${n1(6 * p)}s (r 1.1, ground only)`, `${n0(16 * p)} dmg/s, armor shred 15%`],
};

// ------------------------------------------------------------------ 9. Miasma (poison cloud)
SpellDefs.poisonCloud = {
  id: 'poisonCloud',
  name: 'Miasma',
  icon: '☠️',
  color: '#8cff5a',
  desc: 'A choking cloud of toxin hangs over the area for 8s. Enemies inside — flyers included — stack poison and take +15% damage from everything.',
  short: 'Stacking poison + damage amp cloud',
  cooldown: 40,
  initialCooldown: 0.4,
  targeting: 'point',
  radius: 1.8,
  unlock: { level: 'w2l4' },
  cast(game, x, z, power) {
    const src = spellSource(game, SpellDefs.poisonCloud);
    const tick = { damage: 0, type: 'poison', source: src, statuses: [{ id: 'poison', dps: 6 * power, duration: 3, maxStacks: 8 }, { id: 'vulnerable', amount: 0.15, duration: 0.8 }] };
    game.fx('miasma', { x, z, radius: 1.8, color: '#8cff5a' });
    game.addZone({
      x,
      z,
      radius: 1.8,
      duration: 8,
      interval: 0.5,
      immediate: true,
      air: true,
      source: src,
      visual: zv('miasma', '#8cff5a'),
      onEnemy(e, zone, g) {
        g.hitEnemy(e, tick);
      },
    });
  },
  describe: (p) => [`Poison ${n0(6 * p)}/s per stack (up to 8 stacks)`, '+15% damage taken inside', 'Lasts 8s (r 1.8)'],
};

// ------------------------------------------------------------------ 10. Arcane Barrage
const ARCANE_VISUAL = { model: 'heroArcane', color: '#e040fb', size: 1, heroTrail: 'arcane' };
SpellDefs.arcaneBarrage = {
  id: 'arcaneBarrage',
  name: 'Arcane Barrage',
  icon: '✨',
  color: '#e040fb',
  desc: 'Opens a sigil in the sky that unleashes 18 homing arcane missiles at the strongest enemies around the target.',
  short: '18 homing missiles, focus the strongest',
  cooldown: 50,
  initialCooldown: 0.5,
  targeting: 'point',
  radius: 3.0,
  unlock: { stars: 35 },
  cast(game, x, z, power) {
    const targets = game.findTargets(x, z, 3.0, { mode: 'strong', includeHidden: true });
    if (!targets.length) {
      game.emit('actionFailed', { action: 'spell', reason: 'No enemy in range' });
      return false;
    }
    const src = spellSource(game, SpellDefs.arcaneBarrage);
    const count = Math.round(18 * power);
    const hit = { damage: 45 * power, type: 'arcane', source: src };
    game.fx('arcaneSigil', { x, z, y: 3.6, radius: 1.2, duration: 1.3, color: '#e040fb' });
    let i = 0;
    let t = 0.25;
    timedEffect(game, {
      duration: 1.4,
      update(zone, dt, g) {
        t -= dt;
        while (t <= 0 && i < count) {
          t += 1.0 / count;
          // round-robin over the strongest targets that are still alive
          let e = targets[i % targets.length];
          if (!e.alive) e = g.findTarget(x, z, 3.5, { mode: 'strong', includeHidden: true });
          const a = (i / count) * Math.PI * 2;
          g.spawnProjectile({
            type: 'missile',
            x: x + Math.cos(a) * 1.0,
            y: 3.6,
            z: z + Math.sin(a) * 1.0,
            target: e,
            tx: e ? e.x : x,
            ty: 0,
            tz: e ? e.z : z,
            speed: 9,
            ttl: 4,
            hit,
            visual: ARCANE_VISUAL,
            source: src,
            data: { launchAngle: a, turn: 7 },
          });
          i++;
        }
      },
    });
  },
  describe: (p) => [`${Math.round(18 * p)} missiles × ${n0(45 * p)} arcane damage`, 'Targets the strongest enemies first (r 3)'],
};

// ------------------------------------------------------------------ 11. Skyguard Sentinel
const SENTINEL_SHOT = { model: 'lance', color: '#80d8ff', size: 1 };
SpellDefs.sentinel = {
  id: 'sentinel',
  name: 'Skyguard Sentinel',
  icon: '🗼',
  color: '#80d8ff',
  desc: 'Drops an automated Aether ballista from the sky. The impact stuns enemies below; then it fires piercing bolts at ground and air targets for 15 seconds.',
  short: 'Temporary auto-turret (hits air)',
  cooldown: 60,
  initialCooldown: 0.5,
  targeting: 'point',
  radius: 3.0,
  unlock: { level: 'w4l2' },
  cast(game, x, z, power) {
    const src = spellSource(game, SpellDefs.sentinel);
    const shot = { damage: 22 * power, type: 'physical', armorPierce: 0.35, source: src };
    const land = { damage: 40 * power, type: 'physical', source: src, statuses: [{ id: 'stun', duration: 0.8 }] };
    game.fx('sentinelDrop', { x, z, delay: 0.6, color: '#80d8ff' });
    game.addZone({
      x,
      z,
      radius: 0.45,
      duration: 15.6,
      interval: 999,
      air: true,
      source: src,
      range: 3.0,
      aim: -Math.PI / 2,
      landed: false,
      cd: 0.2,
      firedAt: -1,
      visual: zv('sentinel', '#80d8ff', { drop: 0.6 }),
      update(zone, dt, g) {
        if (zone.age < 0.6) return;
        if (!zone.landed) {
          zone.landed = true;
          for (const e of g.enemiesInRadius(x, z, 1.0, { includeHidden: true })) g.hitEnemy(e, land);
          g.fx('sentinelLand', { x, z, radius: 1.0, color: '#80d8ff' });
          g.fx('shake', { amount: 0.3 });
        }
        zone.cd -= dt;
        const tgt = zone.target && zone.target.isTargetable(g.time) && (zone.target.x - x) ** 2 + (zone.target.z - z) ** 2 <= zone.range ** 2 ? zone.target : g.findTarget(x, z, zone.range, { mode: 'first' });
        zone.target = tgt;
        if (!tgt) return;
        const want = Math.atan2(tgt.z - z, tgt.x - x);
        let d = want - zone.aim;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        zone.aim += Math.sign(d) * Math.min(Math.abs(d), 10 * dt);
        if (zone.cd > 0 || Math.abs(d) > 0.4) return;
        zone.cd = 1 / 3;
        zone.firedAt = g.time;
        g.spawnProjectile({
          type: 'bullet',
          x: x + Math.cos(zone.aim) * 0.35,
          y: 0.85,
          z: z + Math.sin(zone.aim) * 0.35,
          target: tgt,
          speed: 20,
          hit: shot,
          visual: SENTINEL_SHOT,
          source: src,
        });
      },
    });
  },
  describe: (p) => [`Lasts 15s, 3 shots/s × ${n0(22 * p)} dmg (range 3)`, `Landing: ${n0(40 * p)} dmg + stun 0.8s`],
};

// ------------------------------------------------------------------ 12. Black Hole
SpellDefs.blackHole = {
  id: 'blackHole',
  name: 'Black Hole',
  icon: '🕳️',
  color: '#b388ff',
  desc: 'Tears open a singularity for 4.5s. Enemies inside are slowed and dragged into its heart, taking arcane damage — then it collapses in a devastating implosion.',
  short: 'Pull enemies together, then implode',
  cooldown: 75,
  initialCooldown: 0.6,
  targeting: 'point',
  radius: 2.2,
  unlock: { level: 'w5l1' },
  cast(game, x, z, power) {
    const src = spellSource(game, SpellDefs.blackHole);
    const tick = { damage: 5 * power, type: 'arcane', source: src, statuses: [{ id: 'slow', power: 0.6, duration: 0.3 }] };
    const collapse = { damage: 160 * power, type: 'arcane', source: src, statuses: [{ id: 'stun', duration: 1 }] };
    const centers = new Map(); // path -> closest dist to the hole
    const centerOf = (e) => {
      let c = centers.get(e.path);
      if (c == null) centers.set(e.path, (c = e.path.closestDist(x, z)));
      return c;
    };
    game.fx('blackHoleOpen', { x, z, radius: 2.2, color: '#b388ff' });
    game.addZone({
      x,
      z,
      radius: 2.2,
      duration: 4.5,
      interval: 0.2,
      air: true,
      source: src,
      visual: zv('blackHole', '#b388ff'),
      update(zone, dt, g) {
        // drag ground enemies that slipped past the centre back into it (shares the gravity budget)
        for (const e of g.enemies) {
          if (!e.alive || e.flying || (e.x - x) ** 2 + (e.z - z) ** 2 > 2.2 * 2.2) continue;
          const over = e.dist - centerOf(e);
          if (over > 0.05) dragBack(e, Math.min(over, 1.8 * dt), g);
          e.offset *= 1 - Math.min(1, dt * 2);
        }
      },
      onEnemy(e, zone, g) {
        g.hitEnemy(e, tick);
      },
      onEnd(zone, g) {
        for (const e of g.enemiesInRadius(x, z, 2.2, { includeHidden: true, air: true })) g.hitEnemy(e, collapse);
        g.fx('blackHoleCollapse', { x, z, radius: 2.2, color: '#b388ff' });
        g.fx('shake', { amount: 0.5 });
      },
    });
  },
  describe: (p) => ['Pulls enemies to the centre for 4.5s (r 2.2)', `${n0(25 * p)} dmg/s, then ${n0(160 * p)} damage implosion + stun`],
};

/** display order for spell pickers */
export const SPELL_ORDER = ['meteor', 'frostNova', 'chainStorm', 'goldRush', 'barricade', 'healingLight', 'poisonCloud', 'timeWarp', 'overcharge', 'arcaneBarrage', 'sentinel', 'blackHole'];

