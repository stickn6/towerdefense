/**
 * TOWER ROSTER. See ARCHITECTURE.md "Tower definition".
 * Level progression: tiers[0] (build) -> tiers[1] -> tiers[2] -> branches.a | branches.b
 * Each tier's `stats` is a COMPLETE stat block for that tier; branch stats are merged over tier 3.
 * `behavior` names a TowerBehaviors entry (src/content/towers/*). Unknown behaviours fall back to 'projectile'.
 *
 * Behaviour-specific stats (see the module headers in src/content/towers/ for details):
 *   shooter family ('ballista' 'artillery' 'frost' 'venom' 'rocket'): salvo, salvoDelay, cluster, clusterDamage,
 *     clusterRadius, napalm, napalmDuration, napalmRadius, quake, aura (+dps), plagueSpread, turnRate,
 *     barrels, barrelSpread, apex, visual (projectile look per tier)
 *   'chain': chains, chainRange, chainFalloff, chainStatuses, boltColor
 *   'flame': dps, cone (half-angle, radians), burnExplode, burnRadius, groundFire, groundFireRadius/Duration/Interval
 *   'beam': dps, rampMax, rampTime, beams
 *   'support': buffDamage, buffRate, buffRange, buffCrit, reveal, vulnerable
 *   'economy': income (paid at each wave start), interest + interestCap (at each wave clear), killBonus
 *   'rail': charge, width, pierceFalloff, railColor, railWidth
 *   'vortex': pull, timeField, buffRate, pullColor
 * Common optional: muzzleHeight / muzzleForward per tier (projectile & beam origin), turnRate.
 * Damage-over-time statuses (burn/poison dps) and branch damage stats scale with the tower's damage buffs.
 */

const V = (model, color, size = 1, extra = null) => (extra ? { model, color, size, ...extra } : { model, color, size });

export const TOWERS = {
  ballista: {
    id: 'ballista',
    name: 'Ballista',
    role: 'Fast single-target. Hits air.',
    desc: 'A sturdy bolt-thrower. Reliable, cheap and able to shoot down flyers.',
    icon: '🏹',
    color: '#c8a165',
    behavior: 'ballista',
    damageType: 'physical',
    targets: { ground: true, air: true },
    muzzleHeight: 0.67,
    muzzleForward: 0.40,
    hotkey: '1',
    visual: { projectile: V('arrow', '#f0e0b0') },
    tiers: [
      { cost: 70, name: 'Ballista', stats: { muzzleHeight: 0.67, muzzleForward: 0.40, damage: 9, range: 3.2, rate: 1.4, projectileSpeed: 16, visual: V('arrow', '#f0e0b0', 1) } },
      { cost: 65, name: 'Heavy Ballista', stats: { muzzleHeight: 0.71, muzzleForward: 0.42, damage: 15, range: 3.4, rate: 1.5, projectileSpeed: 17, visual: V('arrow', '#ffe0a0', 1.15) } },
      { cost: 110, name: 'Siege Ballista', stats: { muzzleHeight: 0.76, muzzleForward: 0.45, damage: 24, range: 3.7, rate: 1.6, projectileSpeed: 18, visual: V('arrow', '#ffd27a', 1.3) } },
    ],
    branches: {
      a: {
        name: 'Repeater',
        desc: 'A rotating magazine volleys bolts at three targets at once.',
        cost: 230,
        stats: { muzzleHeight: 0.80, muzzleForward: 0.47, damage: 26, range: 3.8, rate: 2.2, multishot: 3, projectileSpeed: 20, barrelSpread: 0.12, visual: V('arrow', '#ffd54f', 1.1) },
      },
      b: {
        name: 'Marksman',
        desc: 'Extreme range. 30% chance to crit for x3 and its bolts pierce 40% armor.',
        cost: 250,
        stats: { muzzleHeight: 0.80, muzzleForward: 0.57, damage: 62, range: 5.0, rate: 1.1, crit: 0.3, critMul: 3, armorPierce: 0.4, projectileSpeed: 28, visual: V('lance', '#b3f0ff', 1.15, { fxTrail: 'streak' }) },
      },
    },
  },

  cannon: {
    id: 'cannon',
    name: 'Cannon',
    role: 'Splash damage. Ground only.',
    desc: 'Lobs explosive shells that damage everything in the blast.',
    icon: '💣',
    color: '#6b6f7a',
    behavior: 'artillery',
    damageType: 'physical',
    targets: { ground: true, air: false },
    muzzleHeight: 0.65,
    muzzleForward: 0.50,
    hotkey: '2',
    visual: { projectile: V('shell', '#ffb74d') },
    tiers: [
      { cost: 100, name: 'Cannon', stats: { muzzleHeight: 0.65, muzzleForward: 0.50, damage: 20, range: 2.8, rate: 0.6, splash: 1.0, projectile: 'arc', projectileSpeed: 7, turnRate: 8, visual: V('shell', '#ffb74d', 1, { fxTrail: 'fuse' }) } },
      { cost: 90, name: 'Heavy Cannon', stats: { muzzleHeight: 0.70, muzzleForward: 0.57, damage: 34, range: 3.0, rate: 0.62, splash: 1.1, projectile: 'arc', projectileSpeed: 7, turnRate: 8, visual: V('shell', '#ffb74d', 1.15, { fxTrail: 'fuse' }) } },
      { cost: 150, name: 'Bombard', stats: { muzzleHeight: 0.76, muzzleForward: 0.65, damage: 55, range: 3.2, rate: 0.65, splash: 1.25, projectile: 'arc', projectileSpeed: 7.5, turnRate: 8, visual: V('shell', '#ffa040', 1.3, { fxTrail: 'fuse' }) } },
    ],
    branches: {
      a: {
        name: 'Cluster Bombard',
        desc: 'Shells burst into 7 bomblets that pepper the area around the impact.',
        cost: 280,
        stats: { muzzleHeight: 0.81, muzzleForward: 0.70, damage: 60, range: 3.4, rate: 0.65, splash: 1.3, projectile: 'arc', projectileSpeed: 7.5, cluster: 7, clusterDamage: 34, clusterRadius: 1.15, visual: V('clusterShell', '#ffab40', 1.35, { fxTrail: 'fuse' }) },
      },
      b: {
        name: 'Shrapnel Howitzer',
        desc: 'Long-barreled howitzer. Shrapnel shreds the armor (-30%) of everything hit.',
        cost: 260,
        stats: { muzzleHeight: 0.84, muzzleForward: 0.87, damage: 76, range: 3.8, rate: 0.6, splash: 1.35, projectile: 'arc', projectileSpeed: 8, statuses: [{ id: 'shred', amount: 0.3, duration: 5 }], visual: V('spikeShell', '#ffd180', 1.35, { fxTrail: 'fuse' }) },
      },
    },
  },

  frost: {
    id: 'frost',
    name: 'Frost Spire',
    role: 'Slows enemies. Hits air.',
    desc: 'Fires shards of rime that chill and slow everything they touch.',
    icon: '❄️',
    color: '#8fe3ff',
    behavior: 'frost',
    damageType: 'ice',
    targets: { ground: true, air: true },
    muzzleHeight: 0.94,
    muzzleForward: 0.00,
    hotkey: '3',
    visual: { projectile: V('shard', '#aef0ff') },
    tiers: [
      { cost: 90, name: 'Frost Spire', stats: { muzzleHeight: 0.94, muzzleForward: 0.00, damage: 4, range: 2.8, rate: 1.0, splash: 0.6, statuses: [{ id: 'slow', power: 0.3, duration: 1.6 }], visual: V('shard', '#aef0ff', 1, { fxTrail: 'frost' }) } },
      { cost: 80, name: 'Rime Spire', stats: { muzzleHeight: 1.03, muzzleForward: 0.00, damage: 7, range: 3.0, rate: 1.05, splash: 0.7, statuses: [{ id: 'slow', power: 0.38, duration: 1.8 }], visual: V('shard', '#b8f3ff', 1.15, { fxTrail: 'frost' }) } },
      { cost: 120, name: 'Glacier Spire', stats: { muzzleHeight: 1.13, muzzleForward: 0.00, damage: 11, range: 3.2, rate: 1.1, splash: 0.8, statuses: [{ id: 'slow', power: 0.45, duration: 2 }], visual: V('shard', '#c8f7ff', 1.3, { fxTrail: 'frost' }) } },
    ],
    branches: {
      a: {
        name: 'Glacial Prison',
        desc: '15% chance to freeze enemies solid for 1.5s. Frozen enemies take +25% physical damage.',
        cost: 240,
        stats: { muzzleHeight: 1.22, muzzleForward: 0.00, damage: 18, range: 3.4, rate: 1.1, splash: 0.9, statuses: [{ id: 'slow', power: 0.5, duration: 2 }, { id: 'freeze', duration: 1.5, chance: 0.15 }], visual: V('shard', '#e6fbff', 1.5, { fxTrail: 'frost' }) },
      },
      b: {
        name: 'Blizzard Obelisk',
        desc: 'A permanent blizzard slows and damages every enemy in range, flyers included.',
        cost: 260,
        stats: { muzzleHeight: 1.38, muzzleForward: 0.00, damage: 0, dps: 15, range: 2.8, rate: 2, aura: true, statuses: [{ id: 'slow', power: 0.55, duration: 0.7 }] },
      },
    },
  },

  tesla: {
    id: 'tesla',
    name: 'Tesla Coil',
    role: 'Chain lightning. Hits air.',
    desc: 'Lightning arcs between up to 3 nearby enemies.',
    icon: '⚡',
    color: '#ffe95c',
    behavior: 'chain',
    damageType: 'lightning',
    targets: { ground: true, air: true },
    muzzleHeight: 0.86,
    muzzleForward: 0.00,
    hotkey: '4',
    tiers: [
      { cost: 140, name: 'Tesla Coil', stats: { muzzleHeight: 0.86, muzzleForward: 0.00, damage: 16, range: 2.6, rate: 0.9, chains: 3, chainRange: 1.6, chainFalloff: 0.8 } },
      { cost: 120, name: 'Dynamo Coil', stats: { muzzleHeight: 0.99, muzzleForward: 0.00, damage: 26, range: 2.8, rate: 0.95, chains: 4, chainRange: 1.7, chainFalloff: 0.8, muzzleHeight: 1.25 } },
      { cost: 180, name: 'Storm Coil', stats: { muzzleHeight: 1.12, muzzleForward: 0.00, damage: 40, range: 3.0, rate: 1.0, chains: 5, chainRange: 1.8, chainFalloff: 0.82, muzzleHeight: 1.38 } },
    ],
    branches: {
      a: {
        name: 'Storm Conductor',
        desc: 'Three linked coils: arcs leap between up to 9 enemies with no damage falloff.',
        cost: 320,
        stats: { muzzleHeight: 1.06, muzzleForward: 0.00, damage: 46, range: 3.2, rate: 1.05, chains: 9, chainRange: 2.0, chainFalloff: 1.0, boltColor: '#9fe8ff' },
      },
      b: {
        name: 'Overcharger',
        desc: 'Massive bolts that stun the first target for 0.8s.',
        cost: 300,
        stats: { muzzleHeight: 1.14, muzzleForward: 0.00, damage: 130, range: 3.2, rate: 0.72, chains: 4, chainRange: 1.8, chainFalloff: 0.7, boltColor: '#fff176', boltWidth: 2, statuses: [{ id: 'stun', duration: 0.8 }] },
      },
    },
  },

  flame: {
    id: 'flame',
    name: 'Flame Brazier',
    role: 'Short-range fire stream. Burns.',
    desc: 'Sprays a cone of fire that sets enemies ablaze.',
    icon: '🔥',
    color: '#ff7a2e',
    behavior: 'flame',
    damageType: 'fire',
    targets: { ground: true, air: false },
    muzzleHeight: 0.54,
    muzzleForward: 0.44,
    hotkey: '5',
    tiers: [
      { cost: 120, name: 'Flame Brazier', stats: { muzzleHeight: 0.54, muzzleForward: 0.44, dps: 15, range: 2.1, cone: 0.5, rate: 1, statuses: [{ id: 'burn', dps: 5, duration: 2.5 }] } },
      { cost: 110, name: 'Fire Pit', stats: { muzzleHeight: 0.57, muzzleForward: 0.46, dps: 25, range: 2.2, cone: 0.52, rate: 1, statuses: [{ id: 'burn', dps: 8, duration: 2.5 }] } },
      { cost: 160, name: 'Blaze Furnace', stats: { muzzleHeight: 0.61, muzzleForward: 0.48, dps: 38, range: 2.4, cone: 0.55, rate: 1, statuses: [{ id: 'burn', dps: 12, duration: 3 }] } },
    ],
    branches: {
      a: {
        name: 'Inferno Core',
        desc: 'Burning enemies that die explode for 45 fire damage, igniting others nearby — chain reactions!',
        cost: 290,
        stats: { muzzleHeight: 0.75, muzzleForward: 0.51, dps: 52, range: 2.5, cone: 0.6, rate: 1, statuses: [{ id: 'burn', dps: 18, duration: 3.5 }], burnExplode: 45, burnRadius: 1.2 },
      },
      b: {
        name: "Dragon's Maw",
        desc: 'Long, wide dragon breath that scorches the ground it touches.',
        cost: 300,
        stats: { muzzleHeight: 0.83, muzzleForward: 0.47, dps: 46, range: 3.3, cone: 0.78, rate: 1, statuses: [{ id: 'burn', dps: 15, duration: 3 }], groundFire: 16, groundFireRadius: 0.6, groundFireDuration: 3 },
      },
    },
  },

  mortar: {
    id: 'mortar',
    name: 'Mortar',
    role: 'Huge range artillery. Big splash. Ground only.',
    desc: 'Long-range siege mortar. Cannot hit enemies too close to it.',
    icon: '🎯',
    color: '#8d6e63',
    behavior: 'artillery',
    damageType: 'physical',
    targets: { ground: true, air: false },
    muzzleHeight: 0.74,
    muzzleForward: 0.23,
    turnRate: 5,
    hotkey: '6',
    visual: { projectile: V('mortarShell', '#ff9e40', 1.2) },
    tiers: [
      { cost: 160, name: 'Mortar', stats: { muzzleHeight: 0.74, muzzleForward: 0.23, damage: 45, range: 5.5, minRange: 1.5, rate: 0.35, splash: 1.5, projectile: 'arc', projectileSpeed: 5, visual: V('mortarShell', '#ff9e40', 1.15, { fxTrail: 'smoke' }) } },
      { cost: 140, name: 'Siege Mortar', stats: { muzzleHeight: 0.81, muzzleForward: 0.26, damage: 75, range: 6.0, minRange: 1.5, rate: 0.36, splash: 1.6, projectile: 'arc', projectileSpeed: 5.2, visual: V('mortarShell', '#ff9e40', 1.3, { fxTrail: 'smoke' }) } },
      { cost: 210, name: 'Great Mortar', stats: { muzzleHeight: 0.88, muzzleForward: 0.29, damage: 115, range: 6.5, minRange: 1.5, rate: 0.38, splash: 1.75, projectile: 'arc', projectileSpeed: 5.5, visual: V('mortarShell', '#ff8f2e', 1.45, { fxTrail: 'smoke' }) } },
    ],
    branches: {
      a: {
        name: 'Napalm Mortar',
        desc: 'Incendiary shells leave a pool of burning napalm (30 burn dps for 4s).',
        cost: 330,
        stats: { muzzleHeight: 0.96, muzzleForward: 0.32, damage: 120, range: 6.8, minRange: 1.5, rate: 0.38, splash: 1.8, projectile: 'arc', projectileSpeed: 5.5, napalm: 30, napalmDuration: 4, napalmRadius: 1.25, visual: V('canister', '#ff6d00', 1.4, { fxTrail: 'fire' }) },
      },
      b: {
        name: 'Earthshaker',
        desc: 'Colossal shells whose shockwave stuns everything caught in the blast.',
        cost: 340,
        stats: { muzzleHeight: 0.98, muzzleForward: 0.34, damage: 165, range: 7.0, minRange: 1.5, rate: 0.36, splash: 1.9, projectile: 'arc', projectileSpeed: 5.5, quake: true, statuses: [{ id: 'stun', duration: 1.0 }], visual: V('mortarShell', '#ffcc80', 1.9, { fxTrail: 'smoke' }) },
      },
    },
  },

  prism: {
    id: 'prism',
    name: 'Prism Lens',
    role: 'Beam that ramps up on one target. Hits air.',
    desc: 'Focuses sunlight into a beam whose damage grows the longer it stays on a target.',
    icon: '🔆',
    color: '#c77dff',
    behavior: 'beam',
    damageType: 'arcane',
    targets: { ground: true, air: true },
    muzzleHeight: 0.95,
    muzzleForward: 0.00,
    hotkey: '7',
    tiers: [
      { cost: 180, name: 'Prism Lens', stats: { muzzleHeight: 0.95, muzzleForward: 0.00, dps: 17, range: 2.8, rate: 1, rampMax: 3, rampTime: 3 } },
      { cost: 150, name: 'Focused Prism', stats: { muzzleHeight: 1.03, muzzleForward: 0.00, dps: 27, range: 3.0, rate: 1, rampMax: 3.5, rampTime: 3, muzzleHeight: 1.18 } },
      { cost: 220, name: 'Sunforge Prism', stats: { muzzleHeight: 1.11, muzzleForward: 0.00, dps: 40, range: 3.2, rate: 1, rampMax: 4, rampTime: 3, muzzleHeight: 1.3 } },
    ],
    branches: {
      a: { name: 'Refractor', desc: 'Splits its light into three beams that lock onto different enemies.', cost: 340, stats: { muzzleHeight: 1.20, muzzleForward: 0.00, dps: 46, range: 3.3, rate: 1, rampMax: 3, rampTime: 2.5, beams: 3, muzzleHeight: 1.32 } },
      b: { name: 'Solar Lance', desc: 'A single searing beam that ramps up to x6 damage — the bane of bosses.', cost: 360, stats: { muzzleHeight: 1.20, muzzleForward: 0.00, dps: 56, range: 3.6, rate: 1, rampMax: 6, rampTime: 3.5, muzzleHeight: 1.42 } },
    },
  },

  venom: {
    id: 'venom',
    name: 'Venom Hive',
    role: 'Stacking poison. Hits air.',
    desc: 'Spits globs of venom. Poison stacks up to 5 times.',
    icon: '🧪',
    color: '#8cff5a',
    behavior: 'venom',
    damageType: 'poison',
    targets: { ground: true, air: true },
    muzzleHeight: 0.63,
    muzzleForward: 0.28,
    hotkey: '8',
    visual: { projectile: V('glob', '#8cff5a') },
    tiers: [
      { cost: 110, name: 'Venom Hive', stats: { muzzleHeight: 0.63, muzzleForward: 0.28, damage: 3, range: 2.9, rate: 1.1, projectile: 'bullet', projectileSpeed: 9, statuses: [{ id: 'poison', dps: 4, duration: 4, maxStacks: 5 }], visual: V('glob', '#8cff5a', 1, { fxTrail: 'toxic' }) } },
      { cost: 100, name: 'Toxic Hive', stats: { muzzleHeight: 0.65, muzzleForward: 0.28, damage: 5, range: 3.0, rate: 1.15, projectileSpeed: 9.5, statuses: [{ id: 'poison', dps: 6.5, duration: 4, maxStacks: 5 }], visual: V('glob', '#8cff5a', 1.15, { fxTrail: 'toxic' }) } },
      { cost: 140, name: 'Plague Hive', stats: { muzzleHeight: 0.68, muzzleForward: 0.28, damage: 8, range: 3.2, rate: 1.2, projectileSpeed: 10, statuses: [{ id: 'poison', dps: 10, duration: 4.5, maxStacks: 6 }], visual: V('glob', '#9cff6a', 1.3, { fxTrail: 'toxic' }) } },
    ],
    branches: {
      a: {
        name: 'Plague Pit',
        desc: 'Poisoned enemies that die burst and spread their poison to everything nearby.',
        cost: 260,
        stats: { muzzleHeight: 0.84, muzzleForward: 0.28, damage: 10, range: 3.3, rate: 1.25, projectileSpeed: 10, statuses: [{ id: 'poison', dps: 14, duration: 5, maxStacks: 7 }], plagueSpread: 1.8, visual: V('glob', '#b2ff59', 1.4, { fxTrail: 'toxic' }) },
      },
      b: {
        name: 'Acid Sprayer',
        desc: 'Corrosive acid splashes: melts armor (-35%) and makes enemies take +15% damage.',
        cost: 270,
        stats: { muzzleHeight: 0.66, muzzleForward: 0.37, damage: 12, range: 3.3, rate: 1.3, splash: 0.7, projectileSpeed: 11, statuses: [{ id: 'poison', dps: 11, duration: 4, maxStacks: 6 }, { id: 'shred', amount: 0.35, duration: 4 }, { id: 'vulnerable', amount: 0.15, duration: 4 }], visual: V('acid', '#e6ff3d', 1.3, { fxTrail: 'toxic' }) },
      },
    },
  },

  mine: {
    id: 'mine',
    name: 'Aether Mine',
    role: 'Economy. Generates gold.',
    desc: 'Extracts aether crystals: earns gold at the start of every wave. Does not attack.',
    icon: '💰',
    color: '#ffd54f',
    behavior: 'economy',
    damageType: 'physical',
    targets: { ground: false, air: false },
    muzzleHeight: 0.6,
    hotkey: '9',
    limit: 4,
    tiers: [
      { cost: 150, name: 'Aether Mine', stats: { income: 25, range: 0 } },
      { cost: 150, name: 'Deep Mine', stats: { income: 45, range: 0 } },
      { cost: 200, name: 'Crystal Quarry', stats: { income: 70, range: 0 } },
    ],
    branches: {
      a: { name: 'Treasury', desc: 'Vaults pay 4% interest on banked gold after every cleared wave (max 50).', cost: 300, stats: { income: 80, interest: 0.04, interestCap: 50, range: 0 } },
      b: { name: 'Prospector', desc: 'Enemies killed within range drop +3 gold.', cost: 280, stats: { income: 70, range: 3.0, killBonus: 3 } },
    },
  },

  beacon: {
    id: 'beacon',
    name: 'Arcane Beacon',
    role: 'Support. Buffs nearby towers, reveals stealth.',
    desc: 'Empowers towers in range and reveals invisible enemies. Beacons do not stack.',
    icon: '🔮',
    color: '#7c4dff',
    behavior: 'support',
    damageType: 'arcane',
    targets: { ground: true, air: true },
    muzzleHeight: 1.00,
    muzzleForward: 0.00,
    hotkey: '0',
    tiers: [
      { cost: 130, name: 'Arcane Beacon', stats: { muzzleHeight: 1.00, muzzleForward: 0.00, range: 2.2, buffDamage: 0.12, buffRate: 0.05, reveal: true } },
      { cost: 120, name: 'Mystic Beacon', stats: { muzzleHeight: 1.10, muzzleForward: 0.00, range: 2.4, buffDamage: 0.18, buffRate: 0.08, reveal: true } },
      { cost: 170, name: 'Astral Beacon', stats: { muzzleHeight: 1.20, muzzleForward: 0.00, range: 2.6, buffDamage: 0.25, buffRate: 0.1, reveal: true } },
    ],
    branches: {
      a: { name: 'War Banner', desc: 'Towers in range deal +40% damage and fire 15% faster.', cost: 300, stats: { muzzleHeight: 1.29, muzzleForward: 0.00, range: 2.8, buffDamage: 0.4, buffRate: 0.15, reveal: true } },
      b: { name: "Seer's Eye", desc: '+20% range and +10% crit to towers; enemies in range take +15% damage.', cost: 300, stats: { muzzleHeight: 1.29, muzzleForward: 0.15, range: 3.2, buffDamage: 0.2, buffRate: 0.08, buffRange: 0.2, buffCrit: 0.1, reveal: true, vulnerable: 0.15 } },
    },
  },

  railgun: {
    id: 'railgun',
    name: 'Railgun',
    role: 'Extreme range sniper. Pierces a line. Hits air.',
    desc: 'Charges a magnetic slug that pierces everything in a line.',
    icon: '🔫',
    color: '#4dd0e1',
    behavior: 'rail',
    damageType: 'physical',
    targets: { ground: true, air: true },
    muzzleHeight: 0.48,
    muzzleForward: 0.57,
    hotkey: '-',
    defaultTargeting: 'strong',
    tiers: [
      { cost: 220, name: 'Railgun', stats: { muzzleHeight: 0.48, muzzleForward: 0.57, damage: 120, range: 6.5, rate: 0.3, armorPierce: 0.5, charge: 0.45, pierceLine: true } },
      { cost: 190, name: 'Coilgun', stats: { muzzleHeight: 0.52, muzzleForward: 0.68, damage: 200, range: 7.0, rate: 0.32, armorPierce: 0.6, charge: 0.45, pierceLine: true, muzzleHeight: 0.76 } },
      { cost: 260, name: 'Mass Driver', stats: { muzzleHeight: 0.56, muzzleForward: 0.80, damage: 320, range: 7.5, rate: 0.34, armorPierce: 0.7, charge: 0.5, pierceLine: true, muzzleHeight: 0.82 } },
    ],
    branches: {
      a: { name: 'Annihilator', desc: 'Devastating slugs. Instantly destroys non-boss enemies below 20% health.', cost: 400, stats: { muzzleHeight: 0.60, muzzleForward: 0.99, damage: 540, range: 8.0, rate: 0.34, armorPierce: 0.8, charge: 0.6, pierceLine: true, execute: 0.2, railColor: '#ff5252', railWidth: 1.8 } },
      b: { name: 'Gauss Array', desc: 'A rotating triple barrel that fires three times as fast with lighter slugs.', cost: 380, stats: { muzzleHeight: 0.60, muzzleForward: 0.78, damage: 195, range: 7.5, rate: 1.0, armorPierce: 0.7, charge: 0.18, pierceLine: true, railColor: '#80ffea', railWidth: 0.8 } },
    },
  },

  vortex: {
    id: 'vortex',
    name: 'Gravity Well',
    role: 'Pulls enemies back & slows. Ground only.',
    desc: 'Emits gravity pulses that drag enemies backwards along the path.',
    icon: '🌀',
    color: '#5c6bc0',
    behavior: 'vortex',
    damageType: 'arcane',
    targets: { ground: true, air: false },
    muzzleHeight: 0.73,
    muzzleForward: 0.00,
    hotkey: '=',
    tiers: [
      { cost: 200, name: 'Gravity Well', stats: { muzzleHeight: 0.73, muzzleForward: 0.00, damage: 10, range: 2.2, rate: 0.25, pull: 1.2, statuses: [{ id: 'slow', power: 0.3, duration: 1.5 }] } },
      { cost: 170, name: 'Graviton Well', stats: { muzzleHeight: 0.79, muzzleForward: 0.00, damage: 18, range: 2.4, rate: 0.27, pull: 1.6, statuses: [{ id: 'slow', power: 0.35, duration: 1.8 }] } },
      { cost: 230, name: 'Event Horizon', stats: { muzzleHeight: 0.84, muzzleForward: 0.00, damage: 30, range: 2.6, rate: 0.3, pull: 2.0, statuses: [{ id: 'slow', power: 0.4, duration: 2 }] } },
    ],
    branches: {
      a: { name: 'Singularity', desc: 'A captive black hole: pulls enemies far back and crushes them for heavy damage.', cost: 360, stats: { muzzleHeight: 0.90, muzzleForward: 0.00, damage: 75, range: 2.8, rate: 0.3, pull: 3.0, pullColor: '#b388ff', statuses: [{ id: 'slow', power: 0.4, duration: 2 }] } },
      b: { name: 'Time Distorter', desc: 'Enemies in range (flyers too) are slowed by 60%; towers in range attack 20% faster.', cost: 340, stats: { muzzleHeight: 0.90, muzzleForward: 0.00, damage: 25, range: 2.8, rate: 0.3, pull: 1.5, timeField: 0.6, buffRate: 0.2, statuses: [{ id: 'slow', power: 0.45, duration: 2 }] } },
    },
  },

  missile: {
    id: 'missile',
    name: 'Skyhammer Battery',
    role: 'Homing missiles. x2 damage vs air.',
    desc: 'Ripple-fires homing rockets. Devastating against flyers.',
    icon: '🚀',
    color: '#ef5350',
    behavior: 'rocket',
    damageType: 'fire',
    targets: { ground: true, air: true },
    muzzleHeight: 0.57,
    muzzleForward: 0.26,
    hotkey: 'b',
    visual: { projectile: V('missile', '#ff7043', 1, { fxTrail: 'smoke' }) },
    tiers: [
      { cost: 170, name: 'Rocket Battery', stats: { muzzleHeight: 0.57, muzzleForward: 0.26, damage: 15, range: 3.6, rate: 0.55, projectile: 'missile', projectileSpeed: 9, splash: 0.6, multishot: 2, salvo: true, barrels: 2, barrelSpread: 0.18, bonus: { flying: 2 }, visual: V('missile', '#ff7043', 1, { fxTrail: 'smoke' }) } },
      { cost: 150, name: 'Missile Battery', stats: { muzzleHeight: 0.62, muzzleForward: 0.30, damage: 22, range: 3.9, rate: 0.6, projectile: 'missile', projectileSpeed: 9.5, splash: 0.65, multishot: 2, salvo: true, barrels: 2, barrelSpread: 0.22, bonus: { flying: 2 }, visual: V('missile', '#ff7043', 1.1, { fxTrail: 'smoke' }) } },
      { cost: 220, name: 'Skyhammer Battery', stats: { muzzleHeight: 0.73, muzzleForward: 0.32, damage: 25, range: 4.2, rate: 0.62, projectile: 'missile', projectileSpeed: 10, splash: 0.7, multishot: 3, salvo: true, barrels: 3, barrelSpread: 0.2, bonus: { flying: 2 }, visual: V('missile', '#ff5722', 1.15, { fxTrail: 'smoke' }) } },
    ],
    branches: {
      a: { name: 'Swarm Pod', desc: 'Unleashes a swarm of 8 mini-missiles per salvo.', cost: 330, stats: { muzzleHeight: 0.76, muzzleForward: 0.28, damage: 22, range: 4.4, rate: 0.58, projectile: 'missile', projectileSpeed: 11, splash: 0.6, multishot: 8, salvo: true, salvoDelay: 0.05, barrels: 4, barrelSpread: 0.13, missileTurn: 8, bonus: { flying: 2 }, visual: V('minimissile', '#ff8a65', 1, { fxTrail: 'smoke' }) } },
      b: { name: 'Doomsday Silo', desc: 'One enormous warhead with a huge blast radius.', cost: 360, stats: { muzzleHeight: 0.91, muzzleForward: 0.41, damage: 340, range: 5.0, rate: 0.28, projectile: 'missile', projectileSpeed: 8, splash: 2.0, multishot: 1, missileTurn: 4, bonus: { flying: 2 }, visual: V('warhead', '#ff3d00', 1, { fxTrail: 'fire' }) } },
    },
  },
};

/** order shown in the build bar */
export const TOWER_ORDER = ['ballista', 'cannon', 'frost', 'tesla', 'flame', 'mortar', 'prism', 'venom', 'mine', 'beacon', 'railgun', 'vortex', 'missile'];
