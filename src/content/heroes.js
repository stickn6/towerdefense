import { HeroDefs } from '../sim/registry.js';
import { chainHits, clampToMap, guardInit, guardUpdate, heroTowerAura, hitY, pick, randomInDisc, roadPoints, zv } from './heroKit.js';

/**
 * HEROES. See src/sim/Hero.js for the base definition format. Extra fields used here (all optional,
 * read by the UI / codex):
 *   role            short playstyle tag ("Lightning mage · chain hits")
 *   lore            flavour paragraph
 *   perks           [{ level, desc }]  milestone bonuses unlocked while levelling inside a level
 *   describe(hero)  -> string[]        live stat lines for the hero panel; works with a running Hero or a
 *                                      preview object { def, level } (menus)
 *   hovers          true for floating heroes (Seraphine): model floats, shots leave from higher up
 * Every hero attacks with def.attack(hero, target, game) (custom hit logic) and emits fx kinds
 * rendered by src/view/fx/heroFx.js (heroChain heroStrike tempest stormBolt earthshatter huntMark
 * phoenixDive frostBurst implode voidBurst voidCurse mineDrop explosion).
 *
 * Hero state used by views (hero.state): charge (Kael), mark/markUntil (Lyra), cursed[] (Vex),
 * dive (Seraphine), shots (Ysolde/Vex), auraBuff (Brann).
 */

const lvl = (hero) => (hero.level ?? 1) - 1;
/** ability power / splash that also work on a preview object ({ def, level }) without stats */
const apOf = (hero) => hero.stats?.abilityPower ?? 1 + (hero.def?.growth?.ability ?? 0.1) * lvl(hero);
const splashOf = (hero) => hero.stats?.splash ?? (hero.def?.splash || 0) * (1 + (hero.def?.growth?.splash ?? 0) * lvl(hero));
const pctS = (v) => `${Math.round(v * 100)}%`;
const r1 = (v) => (Math.round(v * 10) / 10).toString();

// =====================================================================================
// KAEL — the Stormcaller: lightning mage, chain hits, every 4th bolt overloads
// =====================================================================================
const KAEL_COLOR = '#ffe95c';
const kaelJumps = (hero) => 2 + (hero.level >= 4 ? 1 : 0) + (hero.level >= 8 ? 1 : 0);

HeroDefs.kael = {
  id: 'kael',
  name: 'Kael',
  title: 'the Stormcaller',
  role: 'Lightning mage · chain hits',
  desc: 'Hurls chain lightning that arcs between enemies. Every 4th bolt overloads, jumping further and stunning. Great against packs and flyers.',
  lore: 'Last apprentice of the Skyforge, Kael bound a thunderhead into his staff the night the Hollow first breached the outer isles. The storm still answers him — loudly.',
  color: KAEL_COLOR,
  icon: '⚡',
  model: 'kael',
  speed: 2.4,
  damage: 12,
  range: 2.7,
  rate: 0.95,
  damageType: 'lightning',
  air: true,
  ground: true,
  muzzleHeight: 0.95,
  growth: { damage: 0.13, range: 0.02, rate: 0.03, ability: 0.12 },
  maxLevel: 10,
  attack(hero, target, game) {
    const st = hero.state;
    st.charge = ((st.charge || 0) + 1) % 4;
    const overload = st.charge === 0;
    const hit = st.hit || (st.hit = { damage: 0, type: 'lightning', source: hero, air: true, ground: true, statuses: null });
    hit.damage = hero.stats.damage * (overload ? 1.6 : 1);
    hit.statuses = overload ? OVERLOAD_STUN : null;
    const from = { x: hero.x + Math.cos(hero.aim) * 0.25, y: hero.y + 0.95, z: hero.z + Math.sin(hero.aim) * 0.25 };
    const points = chainHits(game, from, target, hit, kaelJumps(hero) + (overload ? 3 : 0), overload ? 2.1 : 1.6, overload ? 0.8 : 0.62);
    game.fx('heroChain', { points, color: overload ? '#ffffff' : KAEL_COLOR, color2: KAEL_COLOR, big: overload, hero });
  },
  passive: {
    name: 'Static Charge',
    icon: '🔋',
    desc: 'Every 4th bolt is an Overload: +60% damage, 3 extra jumps with longer reach, and a short stun on everything it hits.',
  },
  ability: {
    name: 'Tempest',
    icon: '🌩️',
    desc: 'Summons a thunderhead over the area: a thunderclap stuns everything below, then lightning strikes enemies inside again and again.',
    cooldown: 24,
    targeting: 'point',
    radius: 2.0,
    cast(game, hero, x, z) {
      const ap = hero.stats.abilityPower;
      const strikes = 6 + Math.floor(hero.level / 3);
      const clap = { damage: 30 * ap, type: 'lightning', source: hero, statuses: [{ id: 'stun', duration: 0.9 }] };
      for (const e of game.enemiesInRadius(x, z, 2.0, { includeHidden: true })) game.hitEnemy(e, clap);
      game.fx('tempest', { x, z, radius: 2.0, duration: 2.1, color: KAEL_COLOR });
      game.fx('shake', { amount: 0.35 });
      const bolt = { damage: 50 * ap, type: 'lightning', splash: 0.55, splashFalloff: 0.6, source: hero, statuses: [{ id: 'stun', duration: 0.5 }] };
      const tmp = { x: 0, z: 0 };
      game.addZone({
        x,
        z,
        radius: 2.0,
        duration: 2.1,
        interval: 2.0 / strikes,
        air: true,
        ground: true,
        source: hero,
        visual: zv('tempest', KAEL_COLOR),
        onTick(zone, inside, g) {
          const e = pick(g, inside);
          let px, pz;
          if (e) {
            g.dealHit(bolt, e.x, e.z, e);
            px = e.x;
            pz = e.z;
          } else {
            randomInDisc(g, x, z, 1.8, tmp);
            px = tmp.x;
            pz = tmp.z;
          }
          g.fx('stormBolt', { x: px, y: e ? hitY(e) : 0.05, z: pz, color: KAEL_COLOR, cx: x, cz: z });
        },
      });
    },
  },
  perks: [
    { level: 4, desc: 'Bolts chain to 1 more enemy' },
    { level: 6, desc: 'Tempest calls 2 extra strikes' },
    { level: 8, desc: 'Bolts chain to 1 more enemy' },
  ],
  describe(hero) {
    const j = kaelJumps(hero);
    return [`Chain lightning: hits ${j + 1} enemies (-38% per jump)`, `Overload every 4th bolt: ${j + 4} enemies, stun 0.5s`, `Tempest: ${6 + Math.floor(hero.level / 3)} strikes of ${Math.round(50 * apOf(hero))} dmg`];
  },
};
const OVERLOAD_STUN = [{ id: 'stun', duration: 0.5 }];

// =====================================================================================
// BRANN — Stoneheart, the Bulwark: melee golem knight, cleaving slows, tower damage aura
// =====================================================================================
const BRANN_COLOR = '#ffb74d';
const brannAura = (hero) => 0.12 + 0.012 * lvl(hero);
const brannAuraR = (hero) => 2.2 + 0.03 * lvl(hero);
const BRANN_LEASH = 2.5;

HeroDefs.brann = {
  id: 'brann',
  name: 'Brann',
  title: 'Stoneheart, the Bulwark',
  role: 'Melee guardian · cleave & control',
  desc: 'A living fortress of rune-carved stone. He guards his post and charges any ground enemy that comes close; his hammer cleaves through crowds and slows them, and towers fight harder at his side. Cannot hit flyers.',
  lore: 'Brann was quarried from the foundation stone of the first Bastion. When the islands broke loose, he simply walked across the sky to keep guarding it.',
  color: BRANN_COLOR,
  icon: '🛡️',
  model: 'brann',
  speed: 1.9,
  damage: 24,
  range: 1.05,
  rate: 0.75,
  splash: 0.75,
  damageType: 'physical',
  air: false,
  ground: true,
  growth: { damage: 0.12, range: 0.01, rate: 0.02, splash: 0.03, ability: 0.12 },
  maxLevel: 10,
  attack(hero, target, game) {
    const st = hero.state;
    const hit =
      st.hit ||
      (st.hit = { damage: 0, type: 'physical', splash: 0, splashFalloff: 0.7, armorPierce: 0.15, air: false, ground: true, source: hero, statuses: [{ id: 'slow', power: 0.3, duration: 1.2 }] });
    hit.damage = hero.stats.damage;
    hit.splash = hero.stats.splash;
    hit.statuses[0].power = 0.3 + 0.01 * lvl(hero);
    // the hammer lands a little in front of Brann, toward the target
    const dx = target.x - hero.x;
    const dz = target.z - hero.z;
    const d = Math.hypot(dx, dz) || 1;
    const reach = Math.min(d, 0.75);
    const x = hero.x + (dx / d) * reach;
    const z = hero.z + (dz / d) * reach;
    game.dealHit(hit, x, z, target);
    game.fx('heroStrike', { x, y: 0.15, z, color: BRANN_COLOR, style: 'smash', radius: hit.splash, hero });
  },
  passive: {
    name: 'Rallying Bulwark',
    icon: '🏰',
    desc: 'Towers within 2.2 tiles of Brann deal +12% damage (+1.2% per level). Brann holds his post and intercepts ground enemies within 2.5 tiles of it.',
    init(game, hero) {
      guardInit(game, hero);
    },
    update(game, hero) {
      guardUpdate(game, hero, BRANN_LEASH);
      heroTowerAura(game, hero, { id: 'hero:brann', damage: 1 + brannAura(hero), name: 'Rallying Bulwark', icon: '🏰' }, brannAuraR(hero));
    },
  },
  ability: {
    name: 'Earthshatter',
    icon: '🪨',
    desc: 'Brann slams the ground: enemies around him are crushed and stunned, and the broken earth slows everything that crosses it.',
    cooldown: 20,
    targeting: 'self',
    radius: 2.0,
    cast(game, hero, x, z) {
      const ap = hero.stats.abilityPower;
      const hit = { damage: 60 * ap, type: 'physical', armorPierce: 0.3, source: hero, statuses: [{ id: 'stun', duration: 1.4 }] };
      for (const e of game.enemiesInRadius(x, z, 2.0, { includeHidden: true, air: false })) game.hitEnemy(e, hit);
      game.fx('earthshatter', { x, z, radius: 2.0, color: BRANN_COLOR });
      game.fx('shake', { amount: 0.55 });
      const slow = { power: 0.45, duration: 0.5 };
      game.addZone({
        x,
        z,
        radius: 1.7,
        duration: 5,
        interval: 0.25,
        source: hero,
        visual: zv('rubble', '#bcaaa4'),
        onEnemy(e, zone, g) {
          g.applyStatus(e, 'slow', slow, hero);
        },
      });
    },
  },
  perks: [
    { level: 3, desc: 'Hammer blows slow harder' },
    { level: 5, desc: 'Wider cleave and aura' },
    { level: 10, desc: 'Aura reaches +23% tower damage' },
  ],
  describe(hero) {
    return [
      `Cleave: ${r1(splashOf(hero))} tile splash, slows ${pctS(0.3 + 0.01 * lvl(hero))}`,
      `Aura: towers within ${r1(brannAuraR(hero))} tiles +${pctS(brannAura(hero))} damage`,
      `Earthshatter: ${Math.round(60 * apOf(hero))} dmg, stun 1.4s`,
    ];
  },
};

// =====================================================================================
// LYRA — Swiftwind, the Skyhunter: rapid crit arrows, deadly vs flyers, Hunter's Mark
// =====================================================================================
const LYRA_COLOR = '#69f0ae';
const lyraCrit = (hero) => 0.15 + 0.01 * lvl(hero);
const lyraMark = (hero) => 0.2 + 0.01 * lvl(hero);
const lyraMarkGold = (hero) => 3 + Math.floor(hero.level / 3);
const ARROW_VISUAL = { model: 'heroArrow', color: LYRA_COLOR, size: 1, heroTrail: 'leaf' };
const VOLLEY_VISUAL = { model: 'heroArrow', color: '#b9f6ca', size: 1.25, heroTrail: 'leaf' };

HeroDefs.lyra = {
  id: 'lyra',
  name: 'Lyra',
  title: 'Swiftwind, the Skyhunter',
  role: 'Ranger · rapid crits, anti-air',
  desc: 'An elven ranger with a blindingly fast bow. Her arrows often crit and deal +60% damage to flyers. She marks the toughest foe in range so everything hits it harder.',
  lore: 'Lyra hunted wyverns between the floating isles long before the swarm came. She has never missed a shot she cared about.',
  color: LYRA_COLOR,
  icon: '🏹',
  model: 'lyra',
  speed: 2.8,
  damage: 9,
  range: 3.4,
  rate: 2.0,
  damageType: 'physical',
  air: true,
  ground: true,
  muzzleHeight: 0.7,
  growth: { damage: 0.11, range: 0.02, rate: 0.03, ability: 0.1 },
  maxLevel: 10,
  attack(hero, target, game) {
    game.spawnProjectile({
      type: 'bullet',
      x: hero.x + Math.cos(hero.aim) * 0.2,
      y: hero.y + 0.62,
      z: hero.z + Math.sin(hero.aim) * 0.2,
      target,
      speed: 19,
      hit: { damage: hero.stats.damage, type: 'physical', crit: lyraCrit(hero), critMul: 2.2, bonus: { flying: 1.6 }, armorPierce: 0.1, source: hero },
      visual: ARROW_VISUAL,
      source: hero,
    });
  },
  passive: {
    name: "Hunter's Mark",
    icon: '🎯',
    desc: 'Every 7s Lyra marks the toughest enemy in range: it takes +20% damage from all sources for 5s (+1% per level). A marked enemy that dies drops bonus gold.',
    update(game, hero, dt) {
      const st = hero.state;
      st.markT = (st.markT ?? 2) - dt;
      const m = st.mark;
      if (m && (!m.alive || game.time > st.markUntil)) {
        if (!m.alive && !m.leaked && m.hp <= 0) {
          const gold = lyraMarkGold(hero);
          game.addGold(gold, 'hero', m);
          game.fx('huntMark', { x: m.x, y: hitY(m), z: m.z, killed: true, gold, color: LYRA_COLOR });
        }
        st.mark = null;
      }
      if (st.mark || st.markT > 0 || hero.stunned) return;
      const e = game.findTarget(hero.x, hero.z, hero.stats.range * 1.1, { mode: 'strong' });
      if (!e) {
        st.markT = 0.5;
        return;
      }
      st.markT = 7;
      st.mark = e;
      st.markUntil = game.time + 5;
      game.applyStatus(e, 'vulnerable', { amount: lyraMark(hero), duration: 5 }, hero);
      game.fx('huntMark', { x: e.x, y: hitY(e), z: e.z, enemy: e, color: LYRA_COLOR });
    },
  },
  ability: {
    name: 'Arrow Volley',
    icon: '🌧️',
    desc: 'Looses a storm of arrows into the sky that rains down on every enemy in the area — flyers included.',
    cooldown: 16,
    targeting: 'point',
    radius: 1.9,
    cast(game, hero, x, z) {
      const ap = hero.stats.abilityPower;
      const arrows = 14 + hero.level;
      const hit = { damage: 22 * ap, type: 'physical', crit: lyraCrit(hero), critMul: 2.2, bonus: { flying: 1.3 }, source: hero };
      const tmp = { x: 0, z: 0 };
      game.addZone({
        x,
        z,
        radius: 1.9,
        duration: 1.35,
        interval: 1.2 / arrows,
        air: true,
        ground: true,
        source: hero,
        visual: zv('volley', LYRA_COLOR),
        onTick(zone, inside, g) {
          if (zone.age < 0.15) return;
          const e = pick(g, inside);
          randomInDisc(g, e ? e.x : x, e ? e.z : z, e ? 0.5 : 1.7, tmp);
          g.spawnProjectile({
            type: 'bullet',
            x: tmp.x - 1.2,
            y: 6,
            z: tmp.z - 0.6,
            target: e,
            tx: tmp.x,
            ty: 0,
            tz: tmp.z,
            speed: 17,
            hit,
            visual: VOLLEY_VISUAL,
            source: hero,
          });
        },
      });
    },
  },
  perks: [
    { level: 3, desc: "Hunter's Mark drops 4 gold" },
    { level: 6, desc: 'Mark drops 5 gold, volley +3 arrows' },
    { level: 9, desc: 'Mark drops 6 gold' },
  ],
  describe(hero) {
    return [
      `Crit ${pctS(lyraCrit(hero))} for x2.2 damage · +60% vs flyers`,
      `Mark: +${pctS(lyraMark(hero))} damage taken, +${lyraMarkGold(hero)} gold on kill`,
      `Volley: ${14 + hero.level} arrows of ${Math.round(22 * apOf(hero))} dmg`,
    ];
  },
};

// =====================================================================================
// SERAPHINE — the Ashen Phoenix: hovering pyromancer, fire trail, Phoenix Dive
// =====================================================================================
const SERA_COLOR = '#ff7a2e';
const FIREBALL_VISUAL = { model: 'heroFireball', color: SERA_COLOR, size: 1, fxTrail: 'fire' };
const seraBurn = (hero) => 3 + 0.4 * lvl(hero);
const wakeBurn = (hero) => 8 + 1.2 * lvl(hero);

HeroDefs.seraphine = {
  id: 'seraphine',
  name: 'Seraphine',
  title: 'the Ashen Phoenix',
  role: 'Flying pyromancer · burn & mobility',
  desc: 'A phoenix-rider who hurls bursting fireballs and keeps attacking while she flies. Wherever she flies she leaves a trail of burning embers. Reposition her often!',
  lore: 'Seraphine has burned to ash three times defending the Dunes. Each time the Aether Core rekindled her — a little brighter, a little angrier.',
  color: SERA_COLOR,
  icon: '🔥',
  model: 'seraphine',
  hovers: true,
  speed: 3.3,
  damage: 13,
  range: 2.6,
  rate: 0.9,
  splash: 0.5,
  damageType: 'fire',
  air: true,
  ground: true,
  attackWhileMoving: true,
  muzzleHeight: 1.1,
  growth: { damage: 0.13, range: 0.02, rate: 0.03, splash: 0.02, speed: 0.01, ability: 0.12 },
  maxLevel: 10,
  attack(hero, target, game) {
    const st = hero.state;
    const hit =
      st.hit || (st.hit = { damage: 0, type: 'fire', splash: 0, splashFalloff: 0.5, source: hero, statuses: [{ id: 'burn', dps: 3, duration: 2 }] });
    hit.damage = hero.stats.damage;
    hit.splash = hero.stats.splash;
    hit.statuses[0].dps = seraBurn(hero);
    game.spawnProjectile({
      type: 'bullet',
      x: hero.x + Math.cos(hero.aim) * 0.3,
      y: hero.y + 1.05,
      z: hero.z + Math.sin(hero.aim) * 0.3,
      target,
      speed: 11,
      hit,
      visual: FIREBALL_VISUAL,
      source: hero,
    });
  },
  passive: {
    name: 'Ember Wake',
    icon: '🪶',
    desc: 'While flying she leaves burning embers on the ground (8 burn/s, +1.2 per level). While hovering in place, embers drift down and ignite enemies within 1 tile.',
    init(game, hero) {
      hero.state.lastX = hero.x;
      hero.state.lastZ = hero.z;
      hero.state.trail = 0;
      hero.state.emberT = 1;
    },
    update(game, hero, dt) {
      const st = hero.state;
      if (st.dive) diveUpdate(game, hero, dt);
      const moved = Math.hypot(hero.x - st.lastX, hero.z - st.lastZ);
      st.lastX = hero.x;
      st.lastZ = hero.z;
      if (moved > 0 && moved < 1) {
        st.trail += moved;
        if (st.trail >= 0.45) {
          st.trail = 0;
          const burn = { dps: wakeBurn(hero), duration: 2 };
          game.addZone({
            x: hero.x,
            z: hero.z,
            radius: 0.42,
            duration: 2.6,
            interval: 0.4,
            source: hero,
            visual: zv('emberWake', SERA_COLOR, null, 0.18),
            onEnemy(e, zone, g) {
              g.applyStatus(e, 'burn', burn, hero);
            },
          });
        }
      }
      st.emberT -= dt;
      if (st.emberT <= 0 && !hero.moving) {
        st.emberT = 1;
        const burn = st.emberBurn || (st.emberBurn = { dps: 0, duration: 2 });
        burn.dps = 2 + 0.3 * lvl(hero);
        for (const e of game.enemiesInRadius(hero.x, hero.z, 1.0, { includeHidden: true })) game.applyStatus(e, 'burn', burn, hero);
      }
    },
  },
  ability: {
    name: 'Phoenix Dive',
    icon: '☄️',
    desc: 'Seraphine dives to the target in a blazing streak and explodes on impact, leaving a firestorm that burns everything inside.',
    cooldown: 22,
    targeting: 'point',
    radius: 1.6,
    cast(game, hero, x, z) {
      const to = clampToMap(game, x, z);
      hero.state.dive = { fx: hero.x, fz: hero.z, tx: to.x, tz: to.z, t: 0, dur: 0.32 };
      hero.moving = false;
      hero.moveX = to.x;
      hero.moveZ = to.z;
      game.fx('phoenixDive', { from: { x: hero.x, y: hero.y + 0.9, z: hero.z }, to: { x: to.x, y: 0.1, z: to.z }, duration: 0.32, radius: 1.6, color: SERA_COLOR, hero });
    },
  },
  perks: [
    { level: 4, desc: 'Larger fireball bursts' },
    { level: 7, desc: 'Ember Wake burns for 15/s' },
    { level: 10, desc: 'Phoenix Dive deals double the base damage' },
  ],
  describe(hero) {
    return [`Fireballs burst for ${r1(splashOf(hero))} tiles, burn ${r1(seraBurn(hero))}/s`, `Ember Wake: ${r1(wakeBurn(hero))} burn/s`, `Phoenix Dive: ${Math.round(diveDamage(hero))} dmg + firestorm`];
  },
};

const diveDamage = (hero) => 90 * apOf(hero) * (hero.level >= 10 ? 1.5 : 1);

function diveUpdate(game, hero, dt) {
  const d = hero.state.dive;
  d.t += dt;
  const k = Math.min(1, d.t / d.dur);
  const e = k * k; // accelerate into the dive
  hero.x = d.fx + (d.tx - d.fx) * e;
  hero.z = d.fz + (d.tz - d.fz) * e;
  hero.moving = false;
  hero.facing = Math.atan2(d.tz - d.fz, d.tx - d.fx);
  if (k < 1) return;
  hero.state.dive = null;
  hero.state.lastX = hero.x;
  hero.state.lastZ = hero.z;
  // a move order given mid-dive resumes once she lands
  if (Math.hypot(hero.moveX - hero.x, hero.moveZ - hero.z) > 0.05) hero.moving = true;
  const x = d.tx;
  const z = d.tz;
  const ap = hero.stats.abilityPower;
  const blast = { damage: diveDamage(hero), type: 'fire', source: hero, statuses: [{ id: 'burn', dps: 12 * ap, duration: 4 }] };
  for (const en of game.enemiesInRadius(x, z, 1.6, { includeHidden: true })) game.hitEnemy(en, blast);
  game.fx('explosion', { x, y: 0.2, z, radius: 1.6, color: SERA_COLOR });
  game.fx('shake', { amount: 0.4 });
  const burn = { dps: 18 * ap, duration: 1.5 };
  game.addZone({
    x,
    z,
    radius: 1.3,
    duration: 4,
    interval: 0.5,
    air: true,
    source: hero,
    visual: zv('firestorm', SERA_COLOR),
    onEnemy(en, zone, g) {
      g.applyStatus(en, 'burn', burn, hero);
    },
  });
}

// =====================================================================================
// YSOLDE — Frostweaver, the Winter Witch: slowing shards, chill aura, Blizzard
// =====================================================================================
const YSOLDE_COLOR = '#8fe3ff';
const SHARD_VISUAL = { model: 'shard', color: '#b3ecff', size: 1.1, fxTrail: 'frost' };
const chillPow = (hero) => 0.18 + 0.01 * lvl(hero);
const chillR = (hero) => 1.8 + 0.03 * lvl(hero);
const blizzardDur = (hero) => 5 + 0.3 * lvl(hero);

HeroDefs.ysolde = {
  id: 'ysolde',
  name: 'Ysolde',
  title: 'Frostweaver, the Winter Witch',
  role: 'Frost witch · slows & freezes',
  desc: 'Her ice shards slow their targets and every 5th shard freezes solid. A freezing aura chills every enemy that walks near her.',
  lore: 'Ysolde wove the eternal winter of Frostpeak to seal away something old. The Hollow woke it anyway, so now she weaves for the Bastion.',
  color: YSOLDE_COLOR,
  icon: '❄️',
  model: 'ysolde',
  speed: 2.2,
  damage: 12,
  range: 2.8,
  rate: 1.1,
  damageType: 'ice',
  air: true,
  ground: true,
  muzzleHeight: 0.85,
  growth: { damage: 0.13, range: 0.02, rate: 0.03, ability: 0.1 },
  maxLevel: 10,
  attack(hero, target, game) {
    const st = hero.state;
    st.shots = ((st.shots || 0) + 1) % 5;
    const freeze = st.shots === 0;
    const statuses = [{ id: 'slow', power: 0.35, duration: 1.6 }];
    if (freeze) statuses.push({ id: 'freeze', duration: 0.7 + 0.03 * lvl(hero) });
    game.spawnProjectile({
      type: 'bullet',
      x: hero.x + Math.cos(hero.aim) * 0.25,
      y: hero.y + 0.85,
      z: hero.z + Math.sin(hero.aim) * 0.25,
      target,
      speed: 13,
      hit: { damage: hero.stats.damage, type: 'ice', source: hero, statuses, onHit: freeze ? frostbite : null },
      visual: freeze ? BIG_SHARD_VISUAL : SHARD_VISUAL,
      source: hero,
    });
  },
  passive: {
    name: "Winter's Breath",
    icon: '🌬️',
    desc: 'Enemies within 1.8 tiles of Ysolde are chilled: 18% slower (+1% per level). Flyers too.',
    update(game, hero, dt) {
      const st = hero.state;
      st.chillT = (st.chillT ?? 0) - dt;
      if (st.chillT > 0) return;
      st.chillT = 0.25;
      const slow = st.chill || (st.chill = { power: 0, duration: 0.4 });
      slow.power = chillPow(hero);
      for (const e of game.enemiesInRadius(hero.x, hero.z, chillR(hero), { includeHidden: true })) game.applyStatus(e, 'slow', slow, hero);
    },
  },
  ability: {
    name: 'Blizzard',
    icon: '🌨️',
    desc: 'Conjures a howling blizzard: everything inside is frozen for 1.5s, then slowed by 55% and shredded by freezing winds.',
    cooldown: 24,
    targeting: 'point',
    radius: 2.1,
    cast(game, hero, x, z) {
      const ap = hero.stats.abilityPower;
      const burst = { damage: 25 * ap, type: 'ice', source: hero, statuses: [{ id: 'freeze', duration: 1.5 }] };
      for (const e of game.enemiesInRadius(x, z, 2.1, { includeHidden: true })) game.hitEnemy(e, burst);
      game.fx('frostBurst', { x, z, radius: 2.1, color: YSOLDE_COLOR });
      const tick = { damage: 5 * ap, type: 'ice', source: hero, statuses: [{ id: 'slow', power: 0.55, duration: 0.6 }] };
      game.addZone({
        x,
        z,
        radius: 2.1,
        duration: blizzardDur(hero),
        interval: 0.5,
        air: true,
        source: hero,
        visual: zv('blizzard', YSOLDE_COLOR),
        onEnemy(e, zone, g) {
          g.hitEnemy(e, tick);
        },
      });
    },
  },
  perks: [
    { level: 3, desc: 'Longer freezes' },
    { level: 5, desc: 'Wider chill aura' },
    { level: 8, desc: 'Blizzard lasts 7s+' },
  ],
  describe(hero) {
    return [
      `Shards slow 35% · every 5th freezes ${r1(0.7 + 0.03 * lvl(hero))}s`,
      `Chill aura: ${pctS(chillPow(hero))} slow within ${r1(chillR(hero))} tiles`,
      `Blizzard: ${r1(blizzardDur(hero))}s, ${Math.round(10 * apOf(hero))} ice dmg/s`,
    ];
  },
};
const BIG_SHARD_VISUAL = { model: 'shard', color: '#ffffff', size: 1.6, fxTrail: 'frost' };
function frostbite(e, dealt, game) {
  game.fx('frostBurst', { x: e.x, z: e.z, y: hitY(e), radius: 0.5, small: true, color: YSOLDE_COLOR });
}

// =====================================================================================
// VEX — the Voidwright: void engineer, Implosion Curse, Void Mines
// =====================================================================================
const VEX_COLOR = '#c77dff';
const VOID_VISUAL = { model: 'heroVoidBolt', color: VEX_COLOR, size: 1, heroTrail: 'void' };
const CURSED_VISUAL = { model: 'heroVoidBolt', color: '#ff80ff', size: 1.35, heroTrail: 'void' };
const mineCount = (hero) => 4 + (hero.level >= 4 ? 1 : 0) + (hero.level >= 7 ? 1 : 0) + (hero.level >= 10 ? 1 : 0);
const implodeCap = (hero) => 40 + 20 * lvl(hero);

HeroDefs.vex = {
  id: 'vex',
  name: 'Vex',
  title: 'the Voidwright',
  role: 'Void engineer · curses & mines',
  desc: 'A renegade engineer who weaponised the Void itself. Every 3rd bolt curses its target: cursed enemies implode when they die, damaging everything nearby. Seeds the road with void mines.',
  lore: 'Vex studied the Hollow longer than anyone and came back with half a soul and a toolbox full of tiny black holes. The Bastion pretends not to notice.',
  color: VEX_COLOR,
  icon: '🔮',
  model: 'vex',
  speed: 2.3,
  damage: 16,
  range: 2.8,
  rate: 0.85,
  damageType: 'arcane',
  air: true,
  ground: true,
  muzzleHeight: 0.8,
  growth: { damage: 0.13, range: 0.02, rate: 0.03, ability: 0.12 },
  maxLevel: 10,
  attack(hero, target, game) {
    const st = hero.state;
    st.shots = ((st.shots || 0) + 1) % 3;
    const curse = st.shots === 0;
    game.spawnProjectile({
      type: 'bullet',
      x: hero.x + Math.cos(hero.aim) * 0.3,
      y: hero.y + 0.78,
      z: hero.z + Math.sin(hero.aim) * 0.3,
      target,
      speed: 10,
      hit: { damage: hero.stats.damage, type: 'arcane', source: hero, onHit: curse ? curseHit : null },
      visual: curse ? CURSED_VISUAL : VOID_VISUAL,
      source: hero,
    });
  },
  passive: {
    name: 'Implosion Curse',
    icon: '💀',
    desc: 'Every 3rd bolt curses its target for 6s. A cursed enemy that dies implodes, dealing 30% of its max HP as arcane damage to enemies within 1.3 tiles (cap grows with level). Implosions can chain!',
    init(game, hero) {
      hero.state.cursed = [];
    },
    update(game, hero) {
      const list = hero.state.cursed;
      for (let i = list.length - 1; i >= 0; i--) {
        const c = list[i];
        const e = c.e;
        if (e.alive && game.time < c.until) continue;
        list.splice(i, 1);
        if (e.alive || e.leaked || e.hp > 0) continue;
        const dmg = Math.min(e.maxHp * 0.3, implodeCap(hero));
        const hit = { damage: dmg, type: 'arcane', source: hero, statuses: [{ id: 'slow', power: 0.4, duration: 1 }] };
        for (const o of game.enemiesInRadius(e.x, e.z, 1.3, { includeHidden: true })) game.hitEnemy(o, hit);
        game.fx('implode', { x: e.x, y: hitY(e), z: e.z, radius: 1.3, color: VEX_COLOR });
      }
    },
  },
  ability: {
    name: 'Void Mines',
    icon: '💣',
    desc: 'Seeds the road with void mines. When an enemy steps on one it implodes: heavy arcane damage around it, and survivors take +15% damage for 3s.',
    cooldown: 20,
    targeting: 'point',
    radius: 1.6,
    cast(game, hero, x, z) {
      const ap = hero.stats.abilityPower;
      const n = mineCount(hero);
      const pts = roadPoints(game, x, z, 1.6, n, Math.min(0.75, 3.2 / n + 0.1));
      const blast = { damage: 75 * ap, type: 'arcane', splash: 1.1, splashFalloff: 0.55, source: hero, statuses: [{ id: 'vulnerable', amount: 0.15, duration: 3 }] };
      pts.forEach((p, i) => {
        const delay = 0.15 + i * 0.07;
        game.fx('mineDrop', { from: { x: hero.x, y: hero.y + 0.8, z: hero.z }, to: { x: p.x, y: 0.12, z: p.z }, delay, color: VEX_COLOR });
        game.addZone({
          x: p.x,
          z: p.z,
          radius: 0.5,
          duration: 25,
          interval: 0.1,
          source: hero,
          armAt: delay + 0.35,
          visual: zv('voidMine', VEX_COLOR, { delay }),
          onTick(zone, inside, g) {
            if (zone.age < zone.armAt || !inside.length) return;
            zone.alive = false;
            g.dealHit(blast, zone.x, zone.z, null);
            g.fx('voidBurst', { x: zone.x, z: zone.z, radius: 1.1, color: VEX_COLOR });
          },
        });
      });
    },
  },
  perks: [
    { level: 4, desc: '+1 void mine' },
    { level: 7, desc: '+1 void mine' },
    { level: 10, desc: '+1 void mine' },
  ],
  describe(hero) {
    return [`Curse every 3rd bolt · implosion up to ${implodeCap(hero)} dmg`, `Void Mines: ${mineCount(hero)} mines of ${Math.round(75 * apOf(hero))} dmg`];
  },
};

function curseHit(e, dealt, game) {
  const hero = game.hero;
  if (!hero || !hero.state.cursed) return;
  const list = hero.state.cursed;
  const until = game.time + 6;
  for (const c of list)
    if (c.e === e) {
      c.until = until;
      return;
    }
  if (list.length >= 12) list.shift();
  list.push({ e, until });
  game.fx('voidCurse', { enemy: e, x: e.x, y: hitY(e), z: e.z, color: VEX_COLOR });
}

/** display order for hero pickers */
export const HERO_ORDER = ['kael', 'brann', 'lyra', 'seraphine', 'ysolde', 'vex'];

// unlock conditions (first hero is free)
HeroDefs.brann.unlock = { level: 'w1l3' };
HeroDefs.lyra.unlock = { stars: 15 };
HeroDefs.seraphine.unlock = { level: 'w2l3' };
HeroDefs.ysolde.unlock = { stars: 40 };
HeroDefs.vex.unlock = { level: 'w4l1' };
