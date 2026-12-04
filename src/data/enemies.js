/**
 * ENEMY ROSTER. See ARCHITECTURE.md "Enemy definition".
 * speed: tiles / second.  armor: physical damage reduction 0..0.9.  resist: { fire: 0.5, ... } (-1..0.95)
 * abilities: names (or { id, ...params }) of EnemyAbilities implemented in src/content/enemies/*.
 * world: index of the world where the enemy is introduced (codex ordering / endless pools).
 * threat: relative difficulty used by the endless wave generator (a Scuttler is ~1.3).
 * counter: short hint shown in the codex ("what beats this enemy").
 * summonOnly: never picked by generators on its own (spawned by another enemy).
 *
 * Ability cheat-sheet (all implemented in src/content/enemies/*):
 *   shieldRegen{delay,rate}  healAura{radius,amount,interval}  split{into,count}  burrow{interval,duration,speedMul,surfaceSummon?}
 *   summon{enemy,count,interval,max?}  regen{rate,delay}  dash{interval,duration,power,windup?}  phase{interval,duration}
 *   empOnDeath{radius,duration}  adapt{amount}  blink{interval,distance}  stealGold{amount}  warcry{interval,radius,power,duration}
 *   freezeTowers{interval,radius,duration,windup?}  crystalShield{interval,amount}  enrage{threshold,speed,message?}
 *   cloakAura{radius}  revive{delay,hp}  reflect{cooldown,stun}  cleanse{radius,interval}  frenzy{power}
 *   dropPods{enemy,count,every,death}  bombTowers{interval,radius,duration}  shell{threshold,duration,reduction}
 *   stormStrike{interval,count,radius,duration}  hydraHeads{head,at:[..],death}  phases{intro, list:[{at,message,...}]}
 */
export const ENEMIES = {
  // ------------------------------------------------------------------ common
  scuttler: {
    id: 'scuttler', name: 'Scuttler', world: 0, threat: 1.3,
    desc: 'A skittering husk-beetle. Weak alone, dangerous in numbers.',
    counter: 'Anything. Splash damage clears packs.',
    hp: 32, speed: 1.1, armor: 0, bounty: 4, size: 0.75, color: '#7a9a3a',
  },
  runner: {
    id: 'runner', name: 'Skitter', world: 0, threat: 1.15,
    desc: 'A fast, fragile lizard that sprints past slow defenses.',
    counter: 'Slows and quick-firing Ballistae.',
    hp: 20, speed: 2.0, armor: 0, bounty: 3, size: 0.65, color: '#d4a55a',
  },
  brute: {
    id: 'brute', name: 'Bramble Brute', world: 0, threat: 6.2,
    desc: 'A hulking brute with bark-like hide. Resists physical damage, but its dry bark burns easily.',
    counter: 'Fire and magic. Physical hits glance off its bark.',
    hp: 140, speed: 0.75, armor: 0.3, bounty: 12, size: 1.25, color: '#6d4c41', lifeCost: 2,
    resist: { fire: -0.2 },
  },
  swarmling: {
    id: 'swarmling', name: 'Gnatling', world: 0, threat: 0.5,
    desc: 'Tiny buzzing pests that come in huge swarms.',
    counter: 'Splash, chain lightning and flames.',
    hp: 11, speed: 1.45, armor: 0, bounty: 1, size: 0.45, color: '#c0ca33',
  },
  wisp: {
    id: 'wisp', name: 'Wisp', world: 0, flying: true, threat: 1.6,
    desc: 'A drifting spirit. Flies over the path — only anti-air towers can hit it.',
    counter: 'Anti-air: Ballista, Frost Spire, Tesla, Skyhammer.',
    hp: 28, speed: 1.25, armor: 0, bounty: 5, size: 0.7, color: '#80deea',
  },
  shieldbearer: {
    id: 'shieldbearer', name: 'Bulwark', world: 0, threat: 6,
    desc: 'Carries a magical shield that absorbs damage until broken. The shield recharges if left alone for 4 seconds.',
    counter: 'Sustained fire — keep hitting it so the shield never recharges.',
    hp: 70, shield: 70, speed: 0.85, armor: 0.1, bounty: 9, size: 1.0, color: '#90a4ae',
    abilities: [{ id: 'shieldRegen', delay: 4, rate: 0.1 }],
  },
  shaman: {
    id: 'shaman', name: 'Mender', world: 0, threat: 3.6,
    desc: 'Every 3 seconds it heals nearby allies for 12% of their health.',
    counter: 'Focus it first: long range towers or the "Strongest" target mode.',
    hp: 60, speed: 0.9, armor: 0, bounty: 10, size: 0.9, color: '#66bb6a',
    resist: { arcane: 0.2 },
    abilities: [{ id: 'healAura', radius: 2.2, amount: 0.12, interval: 3 }],
  },
  ghoul: {
    id: 'ghoul', name: 'Grave Ghoul', world: 0, threat: 3.2,
    desc: 'A restless corpse. The first time it is slain it collapses, then rises again with half its health.',
    counter: 'Kill it twice — fire is extra effective on dead flesh.',
    hp: 55, speed: 1.0, armor: 0, bounty: 7, size: 0.9, color: '#8fae8b',
    resist: { poison: 0.4, fire: -0.25 },
    abilities: [{ id: 'revive', delay: 1.6, hp: 0.5 }],
  },
  splitter: {
    id: 'splitter', name: 'Blobber', world: 1, threat: 5.2,
    desc: 'A wobbling ooze that splits into two Bloblings when destroyed.',
    counter: 'Splash damage handles both the Blobber and its spawn.',
    hp: 85, speed: 0.85, armor: 0, bounty: 6, size: 1.05, color: '#ab47bc',
    resist: { poison: 0.5 },
    abilities: [{ id: 'split', into: 'splitling', count: 2 }],
  },
  splitling: {
    id: 'splitling', name: 'Blobling', world: 1, threat: 1.1,
    desc: 'A small ooze shed by a Blobber.',
    counter: 'Splash damage.',
    hp: 26, speed: 1.25, armor: 0, bounty: 2, size: 0.55, color: '#ce93d8',
    resist: { poison: 0.5 },
  },
  phantom: {
    id: 'phantom', name: 'Shade', world: 1, stealth: true, threat: 3.2,
    desc: 'Invisible unless revealed by an Arcane Beacon or area damage.',
    counter: 'Arcane Beacon to reveal it, or splash damage that hits it blind.',
    hp: 50, speed: 1.3, armor: 0, bounty: 8, size: 0.85, color: '#5e35b1',
    resist: { arcane: 0.3 },
  },
  ironclad: {
    id: 'ironclad', name: 'Ironhide', world: 1, threat: 8.5,
    desc: 'Encased in thick plates. Very resistant to physical damage, weak to lightning.',
    counter: 'Tesla Coils, armor shred and armor-piercing Railguns.',
    hp: 170, speed: 0.65, armor: 0.6, bounty: 14, size: 1.15, color: '#78909c', lifeCost: 2,
    resist: { lightning: -0.4 },
  },
  spellward: {
    id: 'spellward', name: 'Runeward', world: 1, threat: 5.6,
    desc: 'Etched with runes that dampen magic. Resists fire, ice, lightning and arcane.',
    counter: 'Plain physical damage: Ballistae, Cannons, Mortars.',
    hp: 110, speed: 0.9, armor: 0, bounty: 11, size: 1.0, color: '#26a69a',
    resist: { fire: 0.55, ice: 0.55, lightning: 0.55, arcane: 0.55, poison: 0.3 },
  },
  burrower: {
    id: 'burrower', name: 'Tunneler', world: 1, threat: 5.2,
    desc: 'Every few seconds it burrows underground, where it cannot be hit, and tunnels forward faster.',
    counter: 'Slows keep it in range while it is above ground.',
    hp: 90, speed: 1.0, armor: 0.15, bounty: 9, size: 0.95, color: '#a1887f',
    abilities: [{ id: 'burrow', interval: 5, duration: 2, speedMul: 1.4 }],
  },
  harpy: {
    id: 'harpy', name: 'Harpy', world: 1, flying: true, threat: 1.8,
    desc: 'Fast, shrieking flyers that come in flocks.',
    counter: 'Chain lightning and missiles shred flocks.',
    hp: 26, speed: 1.9, armor: 0, bounty: 4, size: 0.7, color: '#f48fb1',
  },
  lantern: {
    id: 'lantern', name: 'Lantern Bearer', world: 1, threat: 4.6,
    desc: 'Its eerie lantern shrouds nearby allies in shadow, making them invisible. The bearer itself glows brightly.',
    counter: 'Kill the bearer first — its allies reappear the moment the light dies.',
    hp: 75, speed: 0.9, armor: 0.1, bounty: 10, size: 0.9, color: '#5d4a7a',
    abilities: [{ id: 'cloakAura', radius: 1.8 }],
  },
  shellback: {
    id: 'shellback', name: 'Dune Shellback', world: 1, threat: 7.5,
    desc: 'A sand tortoise. When struck by a heavy blow it withdraws into its shell, taking 80% less damage for a few seconds.',
    counter: 'Many small hits and damage over time — big single shots make it hide.',
    hp: 160, speed: 0.6, armor: 0.25, bounty: 13, size: 1.15, color: '#c9a063', lifeCost: 2,
    abilities: [{ id: 'shell', threshold: 0.12, duration: 2.5, reduction: 0.8 }],
  },
  broodmother: {
    id: 'broodmother', name: 'Broodmother', world: 2, threat: 14,
    desc: 'Spawns swarms of Gnatlings as she marches.',
    counter: 'Burst her down fast; splash for the brood.',
    hp: 260, speed: 0.6, armor: 0.15, bounty: 20, size: 1.4, color: '#8d6e63', lifeCost: 3,
    abilities: [{ id: 'summon', enemy: 'swarmling', count: 3, interval: 5 }],
  },
  troll: {
    id: 'troll', name: 'Mossback Troll', world: 2, threat: 9,
    desc: 'Regenerates rapidly when not taking damage. Burn it down fast — fire stops regeneration.',
    counter: 'Fire: burning trolls cannot regenerate.',
    hp: 190, speed: 0.8, armor: 0.1, bounty: 15, size: 1.3, color: '#558b2f', lifeCost: 2,
    resist: { fire: -0.15 },
    abilities: [{ id: 'regen', rate: 0.05, delay: 1.5 }],
  },
  charger: {
    id: 'charger', name: 'Rampager', world: 2, threat: 6,
    desc: 'Paws the ground, then charges forward in bursts of terrifying speed.',
    counter: 'Stuns and slows break the charge.',
    hp: 110, speed: 0.9, armor: 0.2, bounty: 10, size: 1.05, color: '#d84315',
    abilities: [{ id: 'dash', interval: 4, duration: 1.0, power: 1.8 }],
  },
  frostborn: {
    id: 'frostborn', name: 'Frostborn', world: 2, threat: 6.5,
    desc: 'Born of the glacier. Immune to slows and freezing, resists ice — but melts under fire.',
    counter: 'Fire.',
    hp: 120, speed: 1.0, armor: 0.2, bounty: 11, size: 1.05, color: '#b3e5fc',
    resist: { ice: 0.8, fire: -0.3 }, immune: ['slow', 'freeze'],
  },
  gargoyle: {
    id: 'gargoyle', name: 'Gargoyle', world: 2, flying: true, threat: 8.5,
    desc: 'A stone-skinned flyer. Armored and tough.',
    counter: 'Skyhammer missiles (fire, x2 vs air) and Tesla Coils.',
    hp: 120, speed: 0.95, armor: 0.45, bounty: 12, size: 1.0, color: '#757575',
  },
  carrier: {
    id: 'carrier', name: 'Sky Carrier', world: 2, flying: true, threat: 12,
    desc: 'A bloated sky-beast hauling a brood of Scuttlers. Drops two every time it loses a quarter of its health — and three more when it bursts.',
    counter: 'Anti-air, with ground defenses behind to catch the drops.',
    hp: 220, speed: 0.6, armor: 0.1, bounty: 16, size: 1.35, color: '#9c7a5b', lifeCost: 2,
    abilities: [{ id: 'dropPods', enemy: 'scuttler', count: 2, every: 0.25, death: 3 }],
  },
  purifier: {
    id: 'purifier', name: 'Censer Monk', world: 2, threat: 5,
    desc: 'Swings a smoking censer. Every 4 seconds it purges slows, burns, poisons and other ailments from nearby allies.',
    counter: 'Raw damage. Kill it before relying on slows and poison.',
    hp: 95, speed: 0.85, armor: 0.1, bounty: 11, size: 0.95, color: '#e0d6c0',
    resist: { poison: 0.3, arcane: 0.2 },
    abilities: [{ id: 'cleanse', radius: 2.1, interval: 4 }],
  },
  juggernaut: {
    id: 'juggernaut', name: 'Juggernaut', world: 3, threat: 32,
    desc: 'An unstoppable siege beast. Cannot be stunned or frozen. Costs 4 lives if it gets through.',
    counter: 'Armor piercing (Railgun), armor shred and magic damage.',
    hp: 750, speed: 0.45, armor: 0.45, bounty: 45, size: 1.8, color: '#4e342e', lifeCost: 4,
    immune: ['stun', 'freeze'], ccResist: 0.4,
  },
  wraith: {
    id: 'wraith', name: 'Wraith', world: 3, threat: 5,
    desc: 'Periodically phases out of reality, becoming immune to physical damage.',
    counter: 'Magic damage: fire, lightning, arcane.',
    hp: 95, speed: 1.15, armor: 0, bounty: 10, size: 0.95, color: '#b39ddb',
    abilities: [{ id: 'phase', interval: 5, duration: 1.8 }],
  },
  saboteur: {
    id: 'saboteur', name: 'Sparkjack', world: 3, threat: 4.5,
    desc: 'A crackling gremlin. When destroyed it releases an EMP that disables nearby towers for 3s.',
    counter: 'Kill it at range — Mortars and Railguns far from your other towers.',
    hp: 70, speed: 1.35, armor: 0, bounty: 9, size: 0.8, color: '#ffca28',
    resist: { lightning: 0.7 },
    abilities: [{ id: 'empOnDeath', radius: 1.8, duration: 3 }],
  },
  golem: {
    id: 'golem', name: 'Prism Golem', world: 3, threat: 12,
    desc: 'Adapts: gains resistance to whichever damage type hit it last.',
    counter: 'Mix damage types so it can never adapt.',
    hp: 240, speed: 0.7, armor: 0.2, bounty: 18, size: 1.35, color: '#ba68c8', lifeCost: 2,
    abilities: [{ id: 'adapt', amount: 0.5 }],
  },
  shardling: {
    id: 'shardling', name: 'Shardling', world: 3, threat: 2.4,
    desc: 'A sliver of living crystal.',
    counter: 'Splash and lightning.',
    hp: 40, speed: 1.4, armor: 0.3, bounty: 3, size: 0.55, color: '#e1bee7',
  },
  mirrorknight: {
    id: 'mirrorknight', name: 'Mirror Knight', world: 3, threat: 8,
    desc: 'Its mirrored shield reflects the first hit every 4 seconds back at the attacker, stunning that tower for 1.5s.',
    counter: 'Many towers or damage over time — burns and poison are never reflected.',
    hp: 150, speed: 0.8, armor: 0.35, bounty: 14, size: 1.05, color: '#b0bec5', lifeCost: 2,
    resist: { arcane: 0.25 },
    abilities: [{ id: 'reflect', cooldown: 4, stun: 1.5 }],
  },
  wyvern: {
    id: 'wyvern', name: 'Wyvern', world: 3, flying: true, threat: 10,
    desc: 'An armored drake. Every few seconds it folds its wings and dives forward at great speed.',
    counter: 'Skyhammer missiles and armor-piercing Railguns.',
    hp: 150, speed: 1.35, armor: 0.35, bounty: 14, size: 1.15, color: '#2e7d6b', lifeCost: 2,
    resist: { fire: 0.3 },
    abilities: [{ id: 'dash', interval: 6, duration: 0.8, power: 1.3, windup: 0.35 }],
  },
  clockwork: {
    id: 'clockwork', name: 'Clockwork Golem', world: 3, threat: 14,
    desc: 'A wind-up iron golem. Its mainspring unwinds as it is damaged — the weaker it gets, the faster it runs (up to 2.5x).',
    counter: 'Lightning shorts its gears. Finish it far from the core.',
    hp: 300, speed: 0.5, armor: 0.4, bounty: 20, size: 1.3, color: '#8d7b68', lifeCost: 2,
    resist: { lightning: -0.35, poison: 0.6 },
    abilities: [{ id: 'frenzy', power: 1.5 }],
  },
  voidling: {
    id: 'voidling', name: 'Voidling', world: 4, threat: 4.5,
    desc: 'Blinks forward through the void every few seconds.',
    counter: 'Long-range towers placed early along the path.',
    hp: 80, speed: 1.0, armor: 0.1, bounty: 9, size: 0.85, color: '#311b92',
    resist: { arcane: 0.4 },
    abilities: [{ id: 'blink', interval: 4, distance: 1.6 }],
  },
  siphoner: {
    id: 'siphoner', name: 'Siphoner', world: 4, threat: 5,
    desc: 'If it reaches your core it steals 25 gold as well as a life.',
    counter: 'Fast single-target damage and slows.',
    hp: 85, speed: 1.6, armor: 0, bounty: 10, size: 0.8, color: '#00bfa5',
    abilities: [{ id: 'stealGold', amount: 25 }],
  },
  voidmoth: {
    id: 'voidmoth', name: 'Void Moth', world: 4, flying: true, stealth: true, threat: 5.2,
    desc: 'An invisible flyer from beyond. Requires detection and anti-air.',
    counter: 'Arcane Beacon + anti-air towers.',
    hp: 70, speed: 1.3, armor: 0, bounty: 9, size: 0.85, color: '#7e57c2',
  },
  bombardier: {
    id: 'bombardier', name: 'Gob Bombardier', world: 4, flying: true, threat: 7,
    desc: 'A goblin in a rickety balloon. Drops bombs on towers it passes over, knocking them out for 2 seconds.',
    counter: 'Shoot it down before it reaches your tower clusters.',
    hp: 110, speed: 0.95, armor: 0.1, bounty: 13, size: 1.0, color: '#c0392b',
    abilities: [{ id: 'bombTowers', interval: 3.5, radius: 0.9, duration: 2 }],
  },

  // ------------------------------------------------------------------ summon-only
  hydra_head: {
    id: 'hydra_head', name: 'Hydra Head', world: 4, threat: 45, summonOnly: true,
    desc: 'A severed head of the Abyssal Hydra that grew its own body. Regenerates unless burned.',
    counter: 'Fire stops its regeneration.',
    hp: 1400, speed: 0.75, armor: 0.2, bounty: 40, size: 1.45, color: '#1d6b5e', lifeCost: 3, ccResist: 0.3,
    abilities: [{ id: 'regen', rate: 0.015, delay: 2 }],
  },

  // ------------------------------------------------------------------ bosses
  boss_thornback: {
    id: 'boss_thornback', name: 'Thornback Behemoth', world: 0, boss: true, threat: 120, xp: 160,
    desc: 'An ancient beast of the Vale. Regenerates, summons Scuttlers and its roar hastens allies. Grows furious when wounded.',
    counter: 'Fire stops its regeneration. Splash for the Scuttlers.',
    hp: 2600, speed: 0.42, armor: 0.3, bounty: 250, size: 2.4, color: '#33691e', lifeCost: 10, ccResist: 0.5,
    resist: { fire: -0.1 },
    abilities: [
      { id: 'regen', rate: 0.006, delay: 0 },
      { id: 'summon', enemy: 'scuttler', count: 4, interval: 8 },
      { id: 'warcry', interval: 10, radius: 3, power: 0.4, duration: 3 },
      {
        id: 'phases',
        intro: 'The Thornback Behemoth awakens!',
        list: [
          { at: 0.6, message: 'The Behemoth bellows in fury!', speed: 1.15, rate: 1.3, haste: { radius: 4, power: 0.5, duration: 4 } },
          { at: 0.25, message: 'Thorns erupt from its hide!', summon: { enemy: 'scuttler', count: 6 }, shield: 0.08, rate: 1.2 },
        ],
      },
    ],
  },
  boss_sandwyrm: {
    id: 'boss_sandwyrm', name: 'Dune Wyrm', world: 1, boss: true, threat: 180, xp: 200,
    desc: 'Burrows through the sand, surfacing to unleash Skitters. Thrashes faster as it weakens.',
    counter: 'Slows and high burst while it is above ground.',
    hp: 4200, speed: 0.5, armor: 0.35, bounty: 320, size: 2.4, color: '#c8a165', lifeCost: 10, ccResist: 0.5,
    abilities: [
      { id: 'burrow', interval: 7, duration: 3, speedMul: 1.6, surfaceSummon: { enemy: 'runner', count: 4 } },
      {
        id: 'phases',
        intro: 'The sands tremble... the Dune Wyrm rises!',
        list: [
          { at: 0.5, message: 'The Wyrm thrashes beneath the dunes!', rate: 1.4, summon: { enemy: 'runner', count: 6 } },
          { at: 0.2, message: 'The Dune Wyrm frenzies!', speed: 1.25, rate: 1.3, summon: { enemy: 'burrower', count: 2 } },
        ],
      },
    ],
  },
  boss_rime: {
    id: 'boss_rime', name: 'Rime Colossus', world: 2, boss: true, threat: 260, xp: 260,
    desc: 'Its frozen breath encases nearby towers in ice, disabling them. Watch for the frost circle — then it strikes.',
    counter: 'Fire. Spread towers out so one breath cannot freeze them all.',
    hp: 6500, speed: 0.4, armor: 0.4, bounty: 400, size: 2.6, color: '#81d4fa', lifeCost: 12, ccResist: 0.6,
    resist: { ice: 0.9, fire: -0.25 }, immune: ['slow', 'freeze'],
    abilities: [
      { id: 'freezeTowers', interval: 9, radius: 1.6, duration: 3.5 },
      {
        id: 'phases',
        intro: 'The Rime Colossus marches from the glacier!',
        list: [
          { at: 0.6, message: 'Glacial Armor forms!', shield: 0.12, summon: { enemy: 'frostborn', count: 2 } },
          { at: 0.3, message: 'A blizzard howls around the Colossus!', rate: 1.6, speed: 1.1, summon: { enemy: 'frostborn', count: 2 } },
        ],
      },
    ],
  },
  boss_prism: {
    id: 'boss_prism', name: 'Prismatic Titan', world: 3, boss: true, threat: 360, xp: 320,
    desc: 'Adapts to damage types, raises crystal shields and sheds Shardlings. Fractures when wounded.',
    counter: 'Many different damage types; splash for the Shardlings.',
    hp: 9000, speed: 0.38, armor: 0.3, bounty: 500, size: 2.6, color: '#ce93d8', lifeCost: 15, ccResist: 0.6,
    abilities: [
      { id: 'adapt', amount: 0.45 },
      { id: 'crystalShield', interval: 12, amount: 0.15 },
      { id: 'summon', enemy: 'shardling', count: 3, interval: 6 },
      {
        id: 'phases',
        intro: 'The Prismatic Titan refracts into being!',
        list: [
          { at: 0.66, message: 'The Titan fractures — Shardlings spill out!', summon: { enemy: 'shardling', count: 6 }, shield: 0.1 },
          { at: 0.33, message: 'Prismatic Overload!', rate: 1.5, speed: 1.2 },
        ],
      },
    ],
  },
  boss_herald: {
    id: 'boss_herald', name: 'The Void Herald', world: 4, boss: true, threat: 560, xp: 420,
    desc: 'Master of the Shattered Void. Blinks through space, summons Shades and grows stronger as it weakens.',
    counter: 'Arcane Beacons for the Shades and long-range burst for the Herald.',
    hp: 14000, speed: 0.4, armor: 0.3, bounty: 800, size: 2.8, color: '#4a148c', lifeCost: 20, ccResist: 0.65,
    resist: { arcane: 0.4 },
    abilities: [
      { id: 'blink', interval: 6, distance: 2.5 },
      { id: 'summon', enemy: 'phantom', count: 3, interval: 7 },
      { id: 'enrage', threshold: 0.4, speed: 1.5, message: 'The Herald unleashes the Void!' },
      {
        id: 'phases',
        intro: 'The Void Herald has come to claim the Core!',
        list: [{ at: 0.7, message: 'Reality tears open!', summon: { enemy: 'voidling', count: 4 }, rate: 1.25 }],
      },
    ],
  },
  // endless bosses
  boss_hydra: {
    id: 'boss_hydra', name: 'Abyssal Hydra', world: 4, boss: true, threat: 520, xp: 400,
    desc: 'A five-headed horror. Every quarter of its health lost severs a head that crawls on by itself, and two more burst free when it dies.',
    counter: 'Fire stops all regeneration. Keep damage spread along the path for the heads.',
    hp: 12000, speed: 0.42, armor: 0.25, bounty: 700, size: 2.7, color: '#1d6b5e', lifeCost: 20, ccResist: 0.6,
    resist: { poison: 0.5, fire: -0.15 },
    abilities: [
      { id: 'regen', rate: 0.004, delay: 2 },
      { id: 'hydraHeads', head: 'hydra_head', at: [0.75, 0.5, 0.25], death: 2 },
      {
        id: 'phases',
        intro: 'The Abyssal Hydra rises from the deep!',
        list: [{ at: 0.5, message: 'The Hydra hisses with all its heads!', rate: 1.2, speed: 1.1 }],
      },
    ],
  },
  boss_stormwing: {
    id: 'boss_stormwing', name: 'Stormwing Roc', world: 3, boss: true, flying: true, threat: 380, xp: 320,
    desc: 'A colossal thunderbird. Marks towers with storm sigils, then strikes them with lightning, disabling them. Only anti-air can reach it.',
    counter: 'Plenty of anti-air. Lightning barely tickles it.',
    hp: 7000, speed: 0.5, armor: 0.2, bounty: 520, size: 2.6, color: '#3d5a80', lifeCost: 15, ccResist: 0.6,
    resist: { lightning: 0.8 },
    abilities: [
      { id: 'stormStrike', interval: 7, count: 2, radius: 0.8, duration: 3 },
      { id: 'summon', enemy: 'harpy', count: 3, interval: 8 },
      { id: 'enrage', threshold: 0.3, speed: 1.4, message: 'The Roc screams — the storm breaks loose!' },
      {
        id: 'phases',
        intro: 'Thunder rolls... the Stormwing Roc descends!',
        list: [{ at: 0.6, message: 'The sky darkens!', summon: { enemy: 'wyvern', count: 2 }, rate: 1.25 }],
      },
    ],
  },
};

export const ENEMY_ORDER = Object.keys(ENEMIES);
