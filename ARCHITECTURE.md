# Aether Bastion — Architecture & Contracts

A 3D low-poly tower defense game: **Vite 8 + three.js 0.187, vanilla ES modules, no other runtime dependency.**
Floating sky-islands across 5 worlds; the player defends the **Aether Core** against the Hollow swarm with
13 branching towers, a levelling hero, active spells and star-based meta progression.

This document is the contract between modules. It describes the code as merged (commit `58708c1` and later):
names, ids, payloads and file locations are taken from the source. When you change a contract, update this file.

```
npm run dev                  # vite dev server (http://localhost:5173)
npm run build                # production build into dist/ (must stay green)
node tools/check.mjs         # data integrity + registry wiring + smoke-run of every level (must print OK)
node tools/simulate.mjs w2   # headless balance bot (see §14 for every tool)
```

**Contents**
1. [Layering & folders](#1-layering--folders) ·
2. [Coordinates, time & constants](#2-coordinates-time--constants) ·
3. [The simulation: Game API](#3-the-simulation-game-api) ·
4. [Game events](#4-game-events) ·
5. [Registries](#5-registries) ·
6. [Data formats](#6-data-formats) ·
7. [Mods (modSpec)](#7-mods-modspec) ·
8. [Heroes & spells](#8-heroes--spells) ·
9. [Meta: profile, upgrades, achievements](#9-meta-profile-upgrades-achievements) ·
10. [App & UI](#10-app--ui) ·
11. [Audio](#11-audio) ·
12. [View (three.js)](#12-view-threejs) ·
13. [Settings & quality](#13-settings--quality) ·
14. [Tools](#14-tools) ·
15. [Conventions & recipes](#15-conventions--recipes) ·
16. [Known gaps](#16-known-gaps)

---

## 1. Layering & folders

```
src/main.js        creates the App, exposes window.__app (tools/tests drive the game through it)
src/App.js         shell: renderer, profile, audio, achievements, UI, main loop, level lifecycle, menu backdrop
src/core/          EventBus, seeded RNG, small math/format utils                      (no deps)
src/sim/           THE SIMULATION — pure logic, runs in Node. No DOM, no three.js, no window.
src/data/          plain data: towers, enemies, worlds, levels, daily/random generator. Imports core/sim helpers.
src/content/       behaviour plugins registered into src/sim/registry.js (towers, enemy abilities, heroes,
                   spells, world events). Imports sim + data only. Loaded by src/content/index.js.
src/meta/          Profile (save), star upgrades, achievements + tracker. Headless (Node-testable).
src/view/          three.js rendering. Reads sim state; NEVER mutates it (except Interaction calling the
                   public Game API in response to player input).
src/ui/            DOM UI (menus, HUD, modals, tooltips, toasts). Talks to App + the public Game API.
src/audio/         procedural WebAudio (SFX synth + generative music). Listens to app/game events.
tools/             Node / Playwright tooling (§14).
```

**Headless rule.** `src/core`, `src/sim`, `src/data`, `src/content` and `src/meta` must not touch the DOM,
`window` or three.js — `tools/*.mjs` import them in plain Node. (`src/meta/Profile.js` uses `localStorage`
defensively and works with `storage: null`.)

**Determinism rule.** All randomness in sim/content/data goes through a seeded `RNG` (`game.rng`, or a local
`new RNG(hashString(...))` in generators) — never `Math.random()`. View/UI/audio may use `Math.random()`.

**Dependency direction.** `core` ← `sim` ⇄ `data` ← `content`. Sim and data reference each other (Game, the bot and
`waveGen.js` read `TOWERS`/`ENEMIES`/`WORLDS`; `daily.js` and `endless.js` use `waveGen`/the registry) — data files hold no
logic beyond generators and authoring helpers. `content` imports sim + data (and other content helpers); `meta` reads
data/sim/registries. `view`, `ui` and `audio` read everything but are never imported by the headless layers.

### Folder map

| Folder | Files (main exports) |
|---|---|
| `src/core/` | `EventBus.js` (`EventBus`: `on/once/off/emit/clear`, `'*'` wildcard), `rng.js` (`RNG`, `hashString`), `util.js` (`clamp lerp smoothstep dist dist2 angleDiff turnToward formatNumber formatTime uid deepClone`), `diagnostics.js` (`Diagnostics`, rate-limited error log + event ring buffer) |
| `src/sim/` | `Game.js`, `Enemy.js`, `Tower.js` (`Tower`, `freshBuffs`, `modFor`), `Projectile.js` (`Projectile`, `targetPoint`, core projectile types), `Hero.js`, `SpellBook.js`, `waves.js` (`WaveManager`, `parseGroup`, `normalizeWave`, `summarizeWave`), `waveGen.js` (procedural waves), `Grid.js` (`Grid`, `buildGrid`), `Path.js`, `statuses.js` (core statuses, `DEBUFFS`), `towerHelpers.js` (core `projectile` behaviour + helpers), `mods.js`, `registry.js`, `constants.js`, `bot.js` (`AutoPlayer`) |
| `src/data/` | `towers.js` (`TOWERS`, `TOWER_ORDER`), `enemies.js` (`ENEMIES`, `ENEMY_ORDER`), `worlds.js` (`WORLDS`), `daily.js` (`generateDaily`, `generateRandomLevel`, `todayKey`, `MUTATORS`), `levels/` (`index.js`, `world1..5.js`, `endless.js`, `campaignKit.js`, `mapTools.js`) |
| `src/content/` | `index.js` (registration entry), `towers/` (`common shooter chain flame beam support economy rail vortex`), `enemies/` (`util defense support movement death bosses`), `heroes.js` (`HERO_ORDER`), `spells.js` (`SPELL_ORDER`), `heroKit.js`, `worldEvents/` (`eventCycle eventKit verdant dunes frost crystal void`) |
| `src/meta/` | `Profile.js`, `upgrades.js`, `achievementDefs.js`, `achievements.js` (`AchievementTracker`) |
| `src/view/` | `Renderer.js`, `shaderGuards.js` (`GLSL_SAFE_ATAN`, `GLSL_FINITE`: `finite4`, `sane4`, `HDR_CEIL`), `GameView.js`, `EntityViews.js`, `Interaction.js`, `CameraController.js`, `materials.js`, `models/` (towers, enemies, heroes, projectiles + kits), `map/` (`MapView terrain water sky scenery landmarks decor envMaterial batch viewFilter`), `fx/` (`Fx Particles FloatingText fxkit effects statusFx deathFx towerFx enemyFx heroFx worldFx`) |
| `src/ui/` | `UI.js`, `dom.js`, `fatal.js` (start-up error screen), `format.js`, `glossary.js`, `portraits.js`, `unlocks.js`, `components/` (`modal toasts tooltip widgets gfxNotice`), `hud/` (`Hud TopBar BuildBar TowerPanel HeroSpells BossBar Announcer Result`), `screens/` (§10), `styles/` (`base menus meta hud .css`), `fonts/` (Cinzel, Inter woff2) |
| `src/audio/` | `AudioEngine.js`, `GameAudio.js`, `dsp.js`, `instruments.js`, `sfx/` (`combat.js`, `game.js`, `index.js`), `music/` (`TrackPlayer theory parts tracks`) |

### Boot & registration

`src/content/index.js` is imported once (by `App.js` and every Node tool) and registers, in order:
`sim/statuses.js` (core statuses) → `sim/Projectile.js` (bullet/arc/missile) → `sim/towerHelpers.js`
(`projectile` behaviour) → `content/towers/index.js` → `content/enemies/index.js` → `content/heroes.js` →
`content/spells.js` → `content/worldEvents/index.js`. View modules register their own registries on import
(`src/view/fx/index.js`, model registries).

---

## 2. Coordinates, time & constants

- **Tile units.** Tile `(i, j)` spans `x∈[i,i+1], z∈[j,j+1]`, centre `(i+.5, j+.5)`; `y` = height (ground 0).
  three.js world units == tile units, same axes (row 0 is at the top of the screen with the default camera).
- **Angles.** Sim yaw = `Math.atan2(dz, dx)`. A model facing local +X uses `rotation.y = -yaw`.
- **Heights.** Flyers travel at `FLY_HEIGHT = 1.55`; projectiles aim at `GROUND_HIT_HEIGHT * max(0.6, size)` (0.35) for
  ground units. MapView: `GROUND_Y = 0`, `PATH_Y = -0.06`, `WATER_Y = -0.16`.
- **Time.** Fixed step `SIM_DT = 1/60`; App runs up to `MAX_STEPS_PER_FRAME = 16` steps per frame at speed 1×/2×/3×.
  Speeds are tiles/second, durations seconds.

`src/sim/constants.js`:

| Constant | Value / meaning |
|---|---|
| `DAMAGE_TYPES` | `physical fire ice lightning poison arcane true` (+ `DAMAGE_TYPE_INFO` name/color/icon) |
| `TARGET_MODES` | `first last strong weak close` (+ `TARGET_MODE_NAMES`) |
| `T` (tile types) | `VOID 0, GRASS 1 (buildable), PATH 2, BLOCKED 3, WATER 4, NODE 5 (buildable power node)` |
| `NODE_BONUS` | towers on a power node: `damage ×1.15, range ×1.1` |
| `DEFAULT_SELL_RATIO` | `0.7` |
| `DEFAULT_WAVE_DELAY` | `14` s countdown before the next wave auto-starts (`level.waveDelay` overrides) |
| `FIRST_WAVE_DELAY` | `null` — the first wave waits for the player |
| `EARLY_CALL_GOLD_PER_SEC` | `1.5` gold per second of countdown skipped |
| `DIFFICULTIES` | `casual {enemyHp .75, enemySpeed .95, startGold 1.2, lives 1.5, bounty 1.1}` · `normal` (all 1) · `veteran {enemyHp 1.18, enemySpeed 1.08, startGold .9, lives .5, bounty .9}` |

---

## 3. The simulation: Game API

`src/sim/Game.js`. Created by `App.startLevel()` or directly in tools:

```js
new Game({ level, mods?, heroId?, spells?: string[], seed?, mode? })
// mode: 'campaign' | 'endless' | 'daily' | 'random' (default: level.endless ? 'endless' : 'campaign')
// seed default: hashString(level.id); App passes hashString(level.id + ':' + Date.now())
```

**State:** `level mode seed rng mods time tick grid paths[] flyPaths[] enemies[] towers[] projectiles[] zones[]
hero spellbook waves worldEvents[] gold lives maxLives rangeMul globalBuffs[] availableTowers state result stats bus`.
`state`: `'ready'` → `'playing'` (first `callNextWave()`) → `'won' | 'lost'`. `stats`: `kills leaked bossKills goldEarned
goldSpent towersBuilt towersSold upgrades spellsCast damageDealt earlyCalls maxCombo killsByType{} killsByTower{}`.
`result` (on game over): `{ won, stars, lives, maxLives, wave, totalWaves, time, stats, mode, levelId }`.

`flyPaths`: `level.flyPaths` (rounded corners) or, by default, a straight line from start to end of each ground path.
`maxLives = max(1, round(level.lives(20) × livesMul + lives))`, `gold = round(level.startGold(250) × startGoldMul + startGold)`.

**Tick order** (`game.update(dt)`): waves (while playing) → world events `update` → enemies (statuses, abilities,
movement, leaks) → towers (buff reset → global buffs → support `applyBuffs` → `recompute` + `update`) → hero →
projectiles → zones → spellbook cooldowns (while playing) → compaction (every 2nd tick) → win/lose check.
Victory: every wave started & spawned and no enemy left (never in endless). Defeat: `lives <= 0`.
Stars: lives ≥ 90% → 3, ≥ 50% → 2, else 1 (`game.starsFor(lives)`).

### Player actions

```js
game.callNextWave()                 // ready->playing + wave 1, or call the next wave early (bonus gold) -> bool
game.canBuild(type, tx, tz)         // -> { ok, reason? }
game.build(type, tx, tz)            // -> Tower | null  (emits actionFailed on failure)
game.upgrade(tower, branch?)        // tier+1, or branch 'a'|'b' when tower.needsBranch -> bool
game.sell(tower)                    // -> refund (0 when mods.noSell)
game.setTargeting(tower, mode)      // 'first'|'last'|'strong'|'weak'|'close'
game.towerAt(tx, tz)  game.towerCost(type)
game.castSpell(slot, x, z)          // -> bool (SpellBook.cast)
game.moveHero(x, z)  game.heroAbility(x, z)
game.forceFinish(won)               // tests/debug
```

### Content API (used by behaviours, abilities, heroes, spells, world events)

```js
game.spawnEnemy(defId, { lane, wave, hpMul, dist, offset, parent, parentId, fromWave })
      // summons/splits/drops MUST pass wave: parent.wave so wave-clear bookkeeping stays correct
      // (wave: -1 = outside bookkeeping, e.g. riftStorm spawns). `parent` on another path type -> nearest dist.
game.damageEnemy(e, amount, type, source, flags)  // flags: { crit, dot, armorPierce, noAbilities, showNumber } -> dealt
game.hitEnemy(e, hitSpec, mul=1)    game.dealHit(hitSpec, x, z, target=null)   // -> total dealt
game.applyStatus(e, id, params, source)  -> bool    game.removeStatus(e, id)  // runs the status end hook
game.healEnemy(e, n)    game.killEnemy(e, source)
// statuses live in e.statuses (bag) + e.statusList (apply order); add/remove them ONLY via applyStatus/removeStatus
game.enemiesInRadius(x, z, r, { air=true, ground=true, includeHidden=false, minRange=0, exclude })
game.findTarget(x, z, range, { air, ground, mode, minRange })  game.findTargets(x, z, range, { ..., count, exclude })
game.predictEnemyPos(e, seconds, out?)   game.randomEnemy(filter?)
game.spawnProjectile(spec) -> Projectile          game.addZone(spec) -> zone
game.disableTower(tower, seconds)                  // EMP, frost, bombs, storm marks
game.addGlobalBuff({ damage, range, rate, crit, filter?(tower), id?, ...extra }, seconds) -> buff
game.addGold(n, reason='misc', from=null)   game.spendGold(n)   game.addLives(n)   // addLives caps at maxLives + 10
game.on(type, fn) -> off   game.emit(type, payload)   game.fx(kind, data)   // fx = visual-only event (§12)
```

**Damage pipeline** (`damageEnemy`): `mul = e.dmgTakenMul`; physical → armor `= armor + armorMod`, `armorPierce`
lowers positive armor but never below 0 (shred can push it negative), clamped to `[-0.5, 0.9]`, `mul *= 1 - armor`,
`brittle` (frozen) ×1.25; other non-`true` types → `mul *= 1 - clamp(resist[type], -1, 0.95)`. Then each ability's
`onDamage` may change the amount (return ≤ 0 to cancel), shields absorb first, `hitFlash`, `source.damageDealt`,
`enemyDamaged` (only for crits / `showNumber`), kill at hp ≤ 0.

**HitSpec**: `{ damage, type, splash?, splashFalloff?=0.5, crit?, critMul?=2, armorPierce?, statuses?: [{ id, chance?, ...params }],
bonus?: { flying, ground, boss, armored (armor ≥ 0.3), shielded (shield > 0) }, execute? (hp-fraction, non-boss), air?, ground?,
source?, onHit?(enemy, dealt, game) }`. Splash hits everything in radius **including unrevealed stealth units**
(falloff `1 - (1 - splashFalloff) × min(1, d/r)`; the direct target always takes full damage). Crit rolls use `game.rng`.

**Zones** (`addZone`): `{ x, z, radius, duration, interval=0.5, air=false, ground=true, immediate?, source?, visual: { kind, color, fx? },
onTick?(zone, inside, game), onEnemy?(e, zone, game), update?(zone, dt, game), onEnd?(zone, game) }` → adds `id kind:'zone' age tickTimer alive`.
`inside` includes hidden units. EntityViews draws every zone as a disc + rim in `visual.color`; FX modules add
richer visuals per `visual.kind` (§12.6).

**Global buffs** (`game.globalBuffs`): `{ damage?, range?, rate? (multipliers), crit? (additive), until, filter?(tower), id? }`;
a buff with an existing `id` replaces the old one. Extra fields used by content: `name icon color` (Overcharge),
`hero: true, hidden: true` (hero auras — UIs listing buffs should skip `hidden`). Ids in use: `blizzard aurora auroraNode
aetherSurge spell:overcharge hero:brann` (+ other hero auras via `heroTowerAura`).

### Runtime entities

| Class | Fields (read by view/UI) |
|---|---|
| `Enemy` (`src/sim/Enemy.js`) | `id kind:'enemy' def type maxHp hp maxShield shield baseSpeed armor resist{} flying stealth boss size bounty lifeCost lane path dist offset x y z angle statuses{} abilities[] state{} wave parentId alive leaked age hitFlash lastHitTime spawnTime`; per-tick modifiers reset every tick: `speedMul dmgTakenMul armorMod stunned brittle`; persistent: `untargetable` (burrowed/reviving — immune to everything), `revealedUntil`, `stunImmuneUntil`; getters `remaining progress hpFrac speed`; `isTargetable(time)` |
| `Tower` (`src/sim/Tower.js`) | `id kind:'tower' def type tx tz x z tier branch level(1..4) totalSpent targeting cooldown target aim kills damageDealt goldEarned onNode disabledUntil disabled builtAt state{} buffs stats displayName needsBranch`; `baseStats() recompute() upgradeCost(branch?) canUpgrade() sellValue()` (`floor(totalSpent × sellRatio)`) |
| `Projectile` (`src/sim/Projectile.js`) | `id kind type x y z vx vy vz target tx ty tz speed hit visual source pierce ttl(8) age alive data{}` |
| `Hero` (`src/sim/Hero.js`) | §8 |
| zone | see above |

`tower.stats` is recomputed every tick: tier stats (branch stats merged over tier 3) → `mods.towerDamage/Range/Rate`
(per id × `all`) × `tower.buffs` → `NODE_BONUS` on nodes → `game.rangeMul` (world effects). Scales `damage range rate dps`;
`crit += buffs.crit`; exposes `damageMul rangeMul rateMul`. `tower.buffs = { damage, range, rate, crit, sources, ...bestKeys }`
(`freshBuffs()` each tick; non-stacking keys `beaconDmg beaconRate beaconRange beaconCrit timeRate` via `applyBestBuff`).

### Statuses (`StatusTypes`, registry)

Stored in `enemy.statuses[id] = st` (`st.time` = remaining seconds). Crowd control is scaled by `1 - def.ccResist`
and blocked by `def.immune: [ids]` (`immune: ['stun']` also blocks `freeze`); stuns on enemies with `ccResist ≥ 0.5`
grant a 2.5 s stun-immunity window afterwards.

| id | params (defaults) | effect | defined in |
|---|---|---|---|
| `slow` | `power .3, duration 1.5` | `speedMul ×(1-power)`, capped 0.85, strongest wins | sim/statuses.js |
| `stun` | `duration .8` | `stunned` | sim/statuses.js |
| `freeze` | `duration .8` | stun + `brittle` (physical ×1.25) | sim/statuses.js |
| `burn` | `dps 5, duration 3` | fire DoT every .25 s, strongest dps wins; blocks `regen` | sim/statuses.js |
| `poison` | `dps 3, duration 4, maxStacks 5, stacks 1` | poison DoT every .5 s × stacks | sim/statuses.js |
| `shred` | `amount .15, duration 4` | `armorMod -= amount` | sim/statuses.js |
| `vulnerable` | `amount .15, duration 4` | `dmgTakenMul ×(1+amount)` | sim/statuses.js |
| `reveal` | `duration 2` | stealth targetable (`revealedUntil`) | sim/statuses.js |
| `haste` | `power .3, duration 3` | enemy buff: `speedMul ×(1+power)` | sim/statuses.js |
| `regen` | `hps 5, duration 3` | enemy buff: heal per second | sim/statuses.js |
| `inferno` | `damage 30, radius 1.1, duration 3, burn?` | marker: on death explodes (fire), ignites & re-marks survivors → chains | content/towers/common.js |
| `plague` | `radius 1.5, dps 5, maxStacks 5, poisonDuration, duration 4` | marker: on death spreads poison + plague | content/towers/common.js |
| `cloak` | `duration` | enemy counts as stealthed while active (not a debuff) | content/enemies/support.js |

`DEBUFFS = ['slow','stun','freeze','burn','poison','shred','vulnerable']` (UI / `cleanse`).

### Waves (`game.waves`, `src/sim/waves.js` `WaveManager`)

Fields: `endless defs[] total (Infinity in endless) index number(1-based) hasNext next spawners[] countdown waveDelay remaining(Map)`.
Methods: `get(i)` (endless waves are generated lazily & cached), `isSpawning(i)`, `allSpawned`, `earlyBonus()`,
`startNext(early)`, `addToWave(i)`, `removeFromWave(i)`. After a wave finishes **spawning** the countdown
(`waveDelay`) starts the next one automatically; calling early pays `round(countdown × 1.5 × mods.earlyCall)`.
A wave **clears** when all its enemies (including summons registered with its index) are dead or leaked:
`bonus = round(wave.bonus × mods.waveBonus) + floor(gold × mods.interest)` (reason `'wave'`), hero XP `8 + index`,
`onWaveEnd` behaviours, `waveCleared` event. Waves overlap freely.

### AutoPlayer (`src/sim/bot.js`)

`new AutoPlayer(game, { skill=0.8, mix?, thinkEvery=0.75, callEarly=true })`, `bot.update(dt)` each step. Builds on the
tiles covering most path, upgrades/branches, respects `mods.maxTowers`, builds an Arcane Beacon when stealth is on the field
(`wantsDetection()`: only while a beacon could be built but for gold — available, under the tower cap and the beacon limit —
so it never stalls at the cap), calls waves early, casts damage spells at clusters (Gold Rush during fights, Healing Light
once lives are lost, global spells on crowds/bosses), parks the hero where its attack covers the most road and fires its
ability at packs. Never sells or re-targets. Used by `tools/simulate.mjs`, the tests and the menu backdrop.

---

## 4. Game events

Emitted on `game.bus` (`game.on(type, fn)`); listeners in view/UI/audio/meta. `fx` events are §12.

| Event | Payload | Emitted by |
|---|---|---|
| `gameStart` | `{ game }` | first `callNextWave()` |
| `waveStart` | `{ index, wave, early, bonus }` | WaveManager (`wave` = normalized wave: `name message bonus hpMul boss groups`) |
| `waveCleared` | `{ index, wave, bonus }` | WaveManager |
| `enemySpawn` | `{ enemy }` | `spawnEnemy` |
| `bossSpawn` | `{ enemy }` | `spawnEnemy` (def.boss) |
| `bossPhase` | `{ enemy, phase, text }` | enemies/util `bossMessage` (boss intro, phase changes, enrage) |
| `enemyDamaged` | `{ enemy, amount, type, crit, source }` | `damageEnemy`, only when `flags.crit` or `flags.showNumber` |
| `enemyKilled` | `{ enemy, source, gold }` | `killEnemy` |
| `enemyLeaked` | `{ enemy }` | leak at path end (then `livesChanged`) |
| `statusApplied` | `{ enemy, id, status }` | `applyStatus` (new status only) |
| `shieldBroken` | `{ enemy }` | shield reaches 0 |
| `towerBuilt` | `{ tower, cost }` | `build` |
| `towerUpgraded` | `{ tower, cost }` | `upgrade` |
| `towerSold` | `{ tower, refund }` | `sell` |
| `towerTargeting` | `{ tower, mode }` | `setTargeting` |
| `towerFired` | `{ tower, target, shot?, count?, hits? }` | tower behaviours (`shot` salvo index, `count` targets, `hits` rail hits) |
| `towerDisabled` | `{ tower, seconds }` | `disableTower` |
| `globalBuff` | `{ buff, duration }` | `addGlobalBuff` |
| `projectileHit` | `{ projectile, x, y, z, target }` | bullet / arc / missile impact |
| `zoneSpawn` | `{ zone }` | `addZone` |
| `goldChanged` | `{ gold, delta, reason, from }` | `addGold` / `spendGold` / Siphoner theft (table below) |
| `livesChanged` | `{ lives, delta }` | leak, `addLives` |
| `spellCast` | `{ id, def, x, z }` | SpellBook (successful casts only) |
| `heroAttack` | `{ hero, target }` | Hero |
| `heroAbility` | `{ hero, x, z }` | Hero (successful casts only) |
| `heroLevelUp` | `{ hero, level }` | Hero |
| `heroMove` | `{ hero, x, z }` | `moveHero` |
| `worldEvent` | `{ id, phase: 'warn'\|'start'\|'end', title?, text?, color?, x?, z? }` | every world event (§5.5); `darkness` also emits `id: 'aetherSurge'` |
| `actionFailed` | `{ action, reason }` | see below |
| `victory` / `defeat` / `gameOver` | `result` | `_finish` (`victory`/`defeat` first, then `gameOver`) |
| `fx` | `{ kind, ...data }` | `game.fx(kind, data)` — visual only (§12.6) |

**`goldChanged.reason`**: `bounty` (kill; `from` = enemy), `spend` (build/upgrade, negative), `sell`, `wave`
(wave-clear bonus + interest), `early` (early call), `mine` (Aether Mine income; `from` = tower), `interest` (Treasury),
`prospector` (Prospector kill bonus), `hero` (Lyra's Hunter's Mark kill), `spell` (Gold Rush), `stolen` (Siphoner leak,
negative delta, emitted directly), `misc` (default).

**`actionFailed`**: `{action:'build', reason: 'Game over' | 'Tower not available' | 'Cannot build here' | 'Tower limit reached' |
'Limit: N <name>' | 'Not enough gold'}`, `{action:'upgrade', reason:'Not enough gold'}`, `{action:'sell', reason:'Selling disabled'}`,
`{action:'spell', reason:'No enemy in range'}` (Chain Storm, Arcane Barrage). The HUD toasts the reason; audio plays `error`.

---

## 5. Registries

`src/sim/registry.js` — plain objects filled by content modules on import. Signatures:

```js
TowerBehaviors[name] = { support?, init?(tower, game), applyBuffs?(tower, game), update(tower, dt, game),
                         onUpgrade?(tower, game), onSell?(tower, game), onWaveStart?(tower, game, i), onWaveEnd?(tower, game, i),
                         describe?(tower) -> string[] }        // init also runs after every upgrade
EnemyAbilities[id]   = { init?(e, ab, game), update?(e, dt, game, ab), onDamage?(e, amount, type, source, game, ab, flags) -> amount,
                         onDeath?(e, game, ab, killer), onLeak?(e, game, ab) }   // ab = per-enemy copy of { id, ...params }
StatusTypes[id]      = { stack(e, st, params, source, game), update?(e, st, dt, game), end?(e, st, game), onDeath?(e, st, game) }
ProjectileTypes[id]  = { init?(p, game), update(p, dt, game) }   // must eventually set p.alive = false
WorldEvents[id]      = { name?, desc?, init?(game, ev), update?(game, dt, ev), onWaveStart?(game, i, ev) }  // ev = per-game copy of { id, ...params }
HeroDefs[id], SpellDefs[id]                                     // §8
warnOnce(key, msg)                                              // one console.warn per key
```

Unknown tower behaviours fall back to `projectile` (`getBehavior`); unknown statuses/projectiles/events/enemies warn once.

### 5.1 TowerBehaviors

| Name | Towers | File | Notes |
|---|---|---|---|
| `projectile` | (fallback) | sim/towerHelpers.js | core shooter: `stats.projectile` at up to `multishot` targets |
| `ballista` | Ballista | content/towers/shooter.js | multishot volleys (Repeater), crits (Marksman) |
| `artillery` | Cannon, Mortar | shooter.js | `bomb` projectiles: cluster bomblets, napalm pools, quake |
| `frost` | Frost Spire | shooter.js | slowing shards; `aura` (Blizzard Obelisk) |
| `venom` | Venom Hive | shooter.js | poison; `plagueSpread` (Plague Pit) |
| `rocket` | Skyhammer Battery | shooter.js | ripple-fired `missile` salvos |
| `chain` | Tesla Coil | chain.js | chain lightning, fx `chain` |
| `flame` | Flame Brazier | flame.js | cone damage every .1 s, `inferno` marker, ground-fire zones |
| `beam` | Prism Lens | beam.js | ramping continuous beams (`state.beams`) |
| `support` | Arcane Beacon | support.js | `support: true`; non-stacking buffs, reveal, `vulnerable` |
| `economy` | Aether Mine | economy.js | income at wave start, interest at wave clear, Prospector kill bonus |
| `rail` | Railgun | rail.js | charge, hitscan line through every enemy, execute |
| `vortex` | Gravity Well | vortex.js | `support: true` (Time Distorter rate buff); gravity pull with budget |

Every content behaviour implements `describe(tower)`; it reads only `tower.def`, `tower.stats` (and `goldEarned`/`state`/
`totalSpent` when present), so UIs call it with a preview `{ def, stats: { ...tier3.stats, ...branch.stats } }`.

Helpers — `src/sim/towerHelpers.js`: `canHitAir canHitGround makeHit muzzlePos validTarget acquireTarget aimAt
projectileVisual fireAt getBehavior`. `src/content/towers/common.js`: `pct num deg describeStatuses describeHitMods
scaledStatuses muzzle hitY inRange2 canTarget targetScore bestTarget nearestEnemy applyBestBuff buffable schedule IMPACTS`.
`src/content/towers/vortex.js`: `GRAVITY_BUDGET = 5`, `BOSS_BUDGET = 2`, `gravityPull(e, amount, game)` (shared with spells).

### 5.2 EnemyAbilities (27)

Per-instance state lives on the ability copy `ab`; view-facing state on `e.state`. Cooldowns tick with
`e.state.abilityRate` (boss phases / enrage). Every attack on towers is telegraphed first.

| id | params | effect | file | used by |
|---|---|---|---|---|
| `shieldRegen` | `delay, rate` | shield recharges `rate`×maxShield/s after `delay` s unhit | defense.js | shieldbearer |
| `regen` | `rate, delay` | heals `rate`×maxHp/s after `delay` s unhit; fully blocked while burning | defense.js | troll, hydra_head, boss_thornback, boss_hydra |
| `phase` | `interval, duration` | periodically phases out, ignoring physical damage (`e.state.phased`) | defense.js | wraith |
| `adapt` | `amount` | gains resist (armor for physical) to the last damage type taken, others decay | defense.js | golem, boss_prism |
| `crystalShield` | `interval, amount` | boss raises a shield of `amount`×maxHp (short channel first) | defense.js | boss_prism |
| `reflect` | `cooldown, stun` | first direct tower hit every `cooldown` s is cancelled; that tower is stunned (DoTs never reflected) | defense.js | mirrorknight |
| `shell` | `threshold, duration, reduction` | > `threshold`×maxHp taken in ~1 s → stops, takes `reduction` less | defense.js | shellback |
| `revive` | `delay, hp` | first lethal blow ignored: collapses (untargetable) for `delay` s, rises with `hp`×maxHp | defense.js | ghoul |
| `healAura` | `radius, amount, interval` | heals allies (bosses 25%) | support.js | shaman |
| `warcry` | `interval, radius, power, duration` | telegraphed roar hastes allies | support.js | boss_thornback |
| `summon` | `enemy, count, interval, max?` | spawns behind itself (50% bounty, parent's wave) | support.js | broodmother, boss_thornback, boss_prism, boss_herald, boss_stormwing |
| `cloakAura` | `radius` | allies in radius get `cloak` (not bosses, not other bearers) | support.js | lantern |
| `cleanse` | `radius, interval` | removes debuffs from allies (incl. itself) | support.js | purifier |
| `burrow` | `interval, duration, speedMul, surfaceSummon?{enemy,count}` | digs under: untargetable, `e.state.burrowDepth` 0..1 | movement.js | burrower, boss_sandwyrm |
| `dash` | `interval, duration, power, windup?` | wind-up then charge (`e.state.dash` 0/1/2) | movement.js | charger, wyvern |
| `blink` | `interval, distance` | teleports forward along its path | movement.js | voidling, boss_herald |
| `frenzy` | `power` | speed ×(1 + (1-hpFrac)×power) | movement.js | clockwork |
| `enrage` | `threshold, speed, message?` | below threshold: faster, abilities recharge faster, red tint | movement.js | boss_herald, boss_stormwing |
| `split` | `into, count` | on death splits (children inherit hp scaling) | death.js | splitter |
| `empOnDeath` | `radius, duration` | on death disables nearby towers | death.js | saboteur |
| `stealGold` | `amount` | on leak steals gold (`goldChanged` reason `stolen`) | death.js | siphoner |
| `dropPods` | `enemy, count, every, death` | flyer drops ground units per `every` hp lost and on death | death.js | carrier |
| `freezeTowers` | `interval, radius, duration, windup?` | freezes the densest tower cluster after a frost-circle warning | bosses.js | boss_rime |
| `bombTowers` | `interval, radius, duration` | flyer bombs towers below it (landing ring first) | bosses.js | bombardier |
| `stormStrike` | `interval, count, radius, duration` | marks towers, then lightning disables them | bosses.js | boss_stormwing |
| `hydraHeads` | `head, at:[fractions], death` | severs crawling heads at hp thresholds and on death (`e.state.heads`) | bosses.js | boss_hydra |
| `phases` | `intro, list:[{ at, message, color?, speed?, rate?, shield?, heal?, summon?{enemy,count}, haste?{radius,power,duration} }]` | scripted boss phases: banner + `bossPhase` event | bosses.js | every boss |

Helpers (`src/content/enemies/util.js`): `MAX_ENEMIES = 420` (summon cap), `ensureInit tick canAct hpMulOf yOf
spawnChild(game, parent, id, {dist, offset, hpMul, bountyMul, lane}) spawnAround cleanseDebuffs bossMessage enemyText
towersInRadius pos3`. Abilities may run hooks before the first update, so every hook calls `ensureInit` first.

**`e.state` flags for models/UI/audio:** `burrowDepth phased dash blink roar breath storm channel enraged phase abilityRate
regenerating regenBlocked shieldCharging reviving shell reflectReady frenzy adaptType adaptLevel pods heads healT summonT
cleanseT bombT spawnedBy gravUsed crystalBloom`.

### 5.3 StatusTypes — see §3 (13 statuses).

### 5.4 ProjectileTypes

| id | file | behaviour |
|---|---|---|
| `bullet` | sim/Projectile.js | straight homing shot; hits target or last known point; `pierce` field reserved |
| `arc` | sim/Projectile.js | ballistic lob to a ground point, leads moving targets (`data.noLead`, `data.apex`); hit at landing |
| `missile` | sim/Projectile.js | homing with limited turn (`data.turn` 6, `data.launchAngle`), retargets within 4 tiles |
| `timer` | content/towers/common.js | invisible deferred action: `schedule(game, delay, fn(game, payload), payload)` (ticks even if the tower is sold) |
| `bomb` | content/towers/common.js | an `arc` that runs `IMPACTS[name](p, game)` on landing; `data.impacts = ['cluster'\|'napalm'\|'quake']` |

Projectile spec: `{ type, x, y, z, target?, tx?, ty?, tz?, speed, hit: HitSpec, visual: { model, color, size, fxTrail?, heroTrail? },
source?, pierce?, ttl?, data? }`.

### 5.5 WorldEvents (13)

All are deterministic (`game.rng`), only advance while the game is `playing` and never start a cycle on an empty
battlefield, keep their state on the per-game `ev` copy, honour `game.mods.eventRate`
(> 1 = more often), emit `worldEvent` for every phase and announce their **first** occurrence with fx `bossMessage`
(`{ name, text, color, phase: 0, worldEvent: id }`, no position → no shake), later ones with fx `text`.
Worlds 1–3 use the `interval` cycle (`eventCycle.js`), worlds 4–5 use `every` (`eventKit.js`) — check the param names.

| id | world | params (defaults) | effect / visuals | levels |
|---|---|---|---|---|
| `gale` | Verdant | `first 22, interval 30, jitter 4, warn 2, duration 4.5, strength .45` | flyers blown back (bosses resist); weather `gale {dirX, dirZ}` | w1l4 w1l6 w1e |
| `thornbloom` | Verdant | `first 18, interval 24, jitter 4, duration 7, radius 1.15, slow .45, dps 10` | slowing thorn zone ahead of the swarm (zone kind `thorns`), fx `nova` | w1l5 w1l6 w1e |
| `sandstorm` | Dunes | `first 24, interval 38, jitter 5, warn 3, duration 8, rangeMul .75` | tower & hero range × rangeMul (`game.rangeMul`); weather `sandstorm` | w2l2 w2l3 w2l5 w2l6 w2e |
| `dustdevil` | Dunes | `first 30, interval 34, jitter 5, warn 1.5, duration 7, speed 2.2, radius .95, carry 1.6` | whirlwind runs back up a road throwing ground enemies back (zone kind `dustdevil`); weather `dustdevil {x, z, zone}` | w2l4 w2l5 w2l6 w2e |
| `blizzard` | Frost | `first 26, interval 40, jitter 5, warn 3, duration 9, slow .25, towerRate .85` | enemies slowed, towers slower (buff `blizzard`); weather `blizzard` | w3l1–w3l6 w3e |
| `aurora` | Frost | `first 40, interval 48, jitter 6, duration 10, damage 1.1, nodeDamage 1.3, nodeRange 1.12` | damage buffs (`aurora`, `auroraNode`); weather `aurora` | w3l5 w3l6 w3e |
| `avalanche` | Frost | `first 34, interval 42, jitter 6, warn 2.2, radius 1.5, damage 110, stun 1.6` | telegraphed strike on the densest pack (zone kind `warning`); fx `explosion nova shake` | w3l4 w3l6 w3e |
| `darkness` | Crystal | `rangeMul .85, first 30, every 45, jitter 4, warn 2.5, duration 12, damage 1.35, rate 1.2, range 1.2` | permanent range ×rangeMul; periodic Aether Surge buff (`aetherSurge`, filter `tower.onNode`); weather `darkness`, `aetherSurge` | w4l1 w4l2 w4l3 w4l5 w4l6 w4e |
| `crystalBloom` | Crystal | `first 25, every 32, jitter 3, warn 1.5, count 3, shield .35, shatter .6, radius 1.4, flyers false` | shields the toughest non-bosses; a broken bloom shatters for true damage (`e.state.crystalBloom`); fx `telegraph shieldUp flash explosion`, weather `crystalBloom` | w4l3 w4l5 w4l6 w4e |
| `shardGale` | Crystal | `first 28, every 36, jitter 4, warn 2, duration 7, haste .35, shred .3, vulnerable .15, dps 0` | flyers hastened but shredded/vulnerable; weather `shardGale` | w4l4 |
| `riftStorm` | Void | `first 22, every 34, jitter 4, warn 2.5, duration 9, rifts 1, jump 5, from .3, to .6, maxTeleports 8, spawn 'voidling', spawnCount 2, spawnEvery 3, hpMul 1` | rift mouth flings ground enemies forward; Voidlings crawl out (`wave: -1`); fx `portal {kind:'mouth'\|'exit'} telegraph blink summon`, weather `riftStorm` | w5l1 w5l3 w5l5 w5l6 w5e |
| `starfall` | Void | `first 18, every 26, jitter 3, count 3, damage 60, perWave .12, radius 1.1, delay 1.2` | meteors strike the densest packs (true damage, grows per wave); fx `meteor explosion shake` | w5l2 w5l5 w5l6 w5e |
| `voidSurge` | Void | `first 30, every 40, jitter 4, warn 2, duration 6, haste .35, vulnerable .25` | all enemies hastened but take extra damage; weather `voidSurge`, `shake` | w5l4 w5l6 w5e |

Helpers: `eventCycle.js` — `cycleEvent(config(ev), hooks(game, ev))`, `runCycle announce eventRate battleActive pointOnLane
densestEnemy num`; `eventKit.js` — `announce eventRate inCombat tickCycle powerNodes`.

---

## 6. Data formats

### 6.1 Towers (`src/data/towers.js`)

```js
{ id, name, role, desc, icon, color, behavior, damageType, targets: { ground, air }, hotkey,
  muzzleHeight, muzzleForward, turnRate?, limit?, defaultTargeting?, visual?: { projectile: visual },
  tiers: [{ cost, name, stats }, x3],          // each tier's stats is a COMPLETE block
  branches: { a: { name, desc, cost, stats, visual? }, b: {...} } }   // branch stats merged over tier 3
```

Progression: build tier 1 → tier 2 → tier 3 → choose branch `a`|`b` (level 4). `TOWER_ORDER` is the build-bar order.
Costs scale with `mods.towerCost` (per id × `all`).

| # | id | Name | behavior | dmg | hits | key | Branch A | Branch B |
|---|---|---|---|---|---|---|---|---|
| 1 | `ballista` | Ballista | `ballista` | physical | ground+air | `1` | Repeater | Marksman |
| 2 | `cannon` | Cannon | `artillery` | physical | ground | `2` | Cluster Bombard | Shrapnel Howitzer |
| 3 | `frost` | Frost Spire | `frost` | ice | ground+air | `3` | Glacial Prison | Blizzard Obelisk |
| 4 | `tesla` | Tesla Coil | `chain` | lightning | ground+air | `4` | Storm Conductor | Overcharger |
| 5 | `flame` | Flame Brazier | `flame` | fire | ground | `5` | Inferno Core | Dragon's Maw |
| 6 | `mortar` | Mortar | `artillery` | physical | ground | `6` | Napalm Mortar | Earthshaker |
| 7 | `prism` | Prism Lens | `beam` | arcane | ground+air | `7` | Refractor | Solar Lance |
| 8 | `venom` | Venom Hive | `venom` | poison | ground+air | `8` | Plague Pit | Acid Sprayer |
| 9 | `mine` | Aether Mine | `economy` | — | none (`limit: 4`) | `9` | Treasury | Prospector |
| 10 | `beacon` | Arcane Beacon | `support` | — | buffs / reveal | `0` | War Banner | Seer's Eye |
| 11 | `railgun` | Railgun | `rail` | physical | ground+air (`defaultTargeting: 'strong'`) | `-` | Annihilator | Gauss Array |
| 12 | `vortex` | Gravity Well | `vortex` | arcane | ground | `=` | Singularity | Time Distorter |
| 13 | `missile` | Skyhammer Battery | `rocket` | fire | ground+air | `B` | Swarm Pod | Doomsday Silo |

**Common stats** (core helpers / `makeHit`): `damage range rate splash splashFalloff crit critMul armorPierce statuses bonus
execute minRange multishot pierce projectile ('bullet'|'arc'|'missile'|'bomb'|custom) projectileSpeed damageType (override)
air ground (override def.targets) visual (projectile look for this tier) muzzleHeight muzzleForward turnRate`.
DoT statuses (burn/poison dps) scale with the tower's damage multiplier (`scaledStatuses`).

| Behaviour | Extra stats |
|---|---|
| shooter family | `salvo` (multishot fills every shot, ripple-fired `salvoDelay` s apart), `barrels barrelSpread`, `cluster clusterDamage clusterRadius`, `napalm` (dps) `napalmDuration napalmRadius`, `quake`, `aura` + `dps` (no projectile: hits all in range every 1/rate s), `plagueSpread` (radius), `apex`, `missileTurn` |
| `chain` | `chains chainRange chainFalloff chainStatuses boltColor boltWidth` (`statuses` hit the first target only) |
| `flame` | `dps cone` (half-angle, rad) `burnExplode burnRadius groundFire groundFireRadius groundFireDuration groundFireInterval flameColor` |
| `beam` | `dps rampMax rampTime beams` |
| `support` | `buffDamage buffRate buffRange buffCrit reveal vulnerable` |
| `economy` | `income` (wave start, × `mods.mineIncome`), `interest interestCap` (default 50, wave clear), `killBonus` (+ `range`) |
| `rail` | `charge` (.45) `width` (.32) `pierceFalloff` (1) `railColor railWidth` (+ `execute`). `pierceLine: true` is a data marker only. |
| `vortex` | `pull timeField buffRate pullColor` |

**Projectile visuals**: `{ model, color, size, fxTrail? }` — models `orb arrow lance shell clusterShell spikeShell bomblet mortarShell
canister shard glob acid missile minimissile warhead none` (+ hero models `heroArrow heroFireball heroVoidBolt heroArcane`);
`fxTrail: 'smoke'|'fire'|'fuse'|'streak'|'toxic'|'frost'` (towerFx), `heroTrail: 'leaf'|'void'|'arcane'` (heroFx). Visual colour is
also the impact colour. Resolution: `stats.visual` > `branch.visual` > `def.visual.projectile`.

**Tower `state` read by view/UI**: beam `state.beams[{ target, t, ramp, power }]`, `state.beamTime`; flame `state.flameTime`;
rail `state.charging`, `state.charge` (0..1); vortex `state.pulseTime`, `state.lastPulled`; frost aura `state.auraTime`,
`state.auraCount`; mine `state.lastPayout`, `state.lastAmount`, `tower.goldEarned`; support `state.buffed`, `state.revealed`.

### 6.2 Enemies (`src/data/enemies.js`)

```js
{ id, name, world, threat, desc, counter, hp, speed, armor, resist?: { type: frac }, shield?, bounty, lifeCost?=1, size, color,
  flying?, stealth?, boss?, immune?: [statusIds], ccResist?, xp?, summonOnly?, icon?, abilities?: [id | { id, ...params }] }
```

`speed` tiles/s · `armor` 0..0.9 physical reduction · `resist` −1..0.95 · `world` = world where it is introduced (codex order,
pools) · `threat` = wave-generator budget weight (Scuttler ≈ 1.3) · `counter` = codex/intro hint · `summonOnly` never appears in
waves or pools · `xp` hero XP (default `maxHp / 12`) · `icon` overrides the UI icon map. `ENEMY_ORDER = Object.keys(ENEMIES)`.

**Roster (44):** 36 regular + 1 summon-only (`hydra_head`) + 7 bosses.

| World | Enemies (bosses in bold) |
|---|---|
| 0 Verdant | scuttler, runner, brute, swarmling, wisp✈, shieldbearer, shaman, ghoul, **boss_thornback** |
| 1 Dunes | splitter, splitling, phantom👻, ironclad, spellward, burrower, harpy✈, lantern, shellback, **boss_sandwyrm** |
| 2 Frost | broodmother, troll, charger, frostborn, gargoyle✈, carrier✈, purifier, **boss_rime** |
| 3 Crystal | juggernaut, wraith, saboteur, golem, shardling, mirrorknight, wyvern✈, clockwork, **boss_prism**, **boss_stormwing**✈ |
| 4 Void | voidling, siphoner, voidmoth✈👻, bombardier✈, hydra_head (summon only), **boss_herald**, **boss_hydra** |

✈ flying, 👻 stealth. Immunities: frostborn & boss_rime `[slow, freeze]`, juggernaut `[stun, freeze]`.

### 6.3 Worlds (`src/data/worlds.js`)

```js
{ id, index, name, subtitle, desc, icon, theme, enemyPool: [ids], bossPool: [ids] }
```

| index | id | name | music | weather | bossPool |
|---|---|---|---|---|---|
| 0 | `verdant` | Verdant Vale | `verdant` | `pollen` | boss_thornback |
| 1 | `dunes` | Sunscorch Dunes | `dunes` | `dust` | boss_sandwyrm |
| 2 | `frost` | Frostpeak Reach | `frost` | `snow` | boss_rime |
| 3 | `crystal` | Crystal Hollows | `crystal` | `motes` | boss_prism |
| 4 | `void` | The Shattered Void | `void` | `void` | boss_herald |

**Theme fields.** Core palette (UI + minimap + view): `skyTop skyBottom fog fogDensity grass grass2 path path2 cliff cliffDark
rock water foliage foliage2 trunk accent sun sunIntensity ambient ambientIntensity decor:[DecorBuilders names] weather music`.
Presentation (src/view/map/*): `style` (`verdant|dunes|frost|crystal|void`), `exposure`, `bloom: [strength, threshold, radius]`,
`light: { sunDir, ground, rim, rimIntensity, rimDir, glowLights? }`, `sky: { zenith horizon abyss horizonY sunDir sunColor sunSize
sunGlow stars starColor aurora aurora1 aurora2 moon:{dir,size,color} nebula nebula1 nebula2 cloudSea cloudColor }`,
`clouds: { color, shade, opacity, count } | null`, `scenery`, `pathStyle` (`cobble|sand|snow|crystal|void`), `ground`, `under`,
`fall` (`water|sand|ice|light|void`), `strata: [colors]`, `stone`, `grout`, `pathGlow`, `fringe`, `waterDeep`, `waterGlow?`, `foam`,
`portal`, `core`, `motes: [a, b]`. The header of `worlds.js` documents every field.

### 6.4 Levels (`src/data/levels/`)

```js
{ id: 'w1l3', world: 0, index: 2, name, desc,
  size: [w, h],
  terrain?: ['rows...'],         // . grass  # path  ~ water  ^ rock  T tree  x decor  * power node  ' '/_ void
  paths: [[[x, z], ...], ...],   // tile-index waypoints (axis-aligned; Bresenham for diagonals), one per lane;
                                 // endpoints may be off-grid (walk in from the island edge); all lanes end at the Core
  flyPaths?: [[[x, z], ...]],    // flyer routes per lane (default: straight start -> end)
  nodes?, water?, blocked?: [[x, z]], decor?: 0.05,   // random decoration density (never next to the road)
  startGold, lives, waveDelay?, towers: [ids],         // towers offered; default: every tower (minus mods.bannedTowers)
  heroStart?: [x, z],            // default: free tile near 45% of path 0
  waves: [wave, ...],            // §6.5 (not for endless)
  events?: ['sandstorm' | { id, ...params }],          // §5.5
  modifiers?: modSpec,           // always applied (none in the current campaign)
  challenge?: { name, desc, modifiers: modSpec },      // Heroic mode: unlocked at 3 stars, +1 star when cleared
  tips?: [strings],              // HUD tutorial cards, shown once each
  // endless only:
  endless: true, index: 99, enemyPool, bossPool, latePool?, latePoolWave?=20, endlessDifficulty?, unlockBonus?,
  // generated only:
  hidden: true, generated: true, seed }
```

Registry (`levels/index.js`): `LEVELS`, `LEVELS_BY_ID`, `getLevel(id)`, `levelsOfWorld(w)` (campaign, sorted, not hidden),
`endlessLevels()`. Unlocks (Profile): a world opens when every level of the previous world has ≥ 1 star; a level opens when
the previous level of its world has ≥ 1 star; an endless map opens when the first three levels of its world are cleared.

**Authoring helpers**
- `campaignKit.js` — `campaign(world, levels)` fills `world/index`, applies the optional knob `hpRamp: [first, last, curve=1]`
  (multiplies each wave's `hpMul` by `first + (last-first)·t^curve`; stripped from the output) and maps missing enemy ids to a
  fallback cousin. Used by worlds 1–3.
- `mapTools.js` — author maps as ASCII with the road drawn in (worlds 4–5):
  `parseMap(rows, {name})` → `{ size, terrain, paths }` (lane tiles `a b c d`, shared `+`, Core `@`, entries `A B C D`; throws on
  ambiguity), `mapLevel(rows, def)` (accepts the knob `hpScale`: number or `ramp(from, to)`), `cutCorners(wp)` (flyer route),
  `scaleWaves(k | fn(i, n), waves)` (non-boss groups only), `ramp(from, to)`.

**Campaign** — 30 levels (`w1l1…w5l6`), 10–25 waves, 1–4 lanes, every level has a Heroic `challenge`; 5 endless maps
(`w1e…w5e`). Tower unlock schedule (`level.towers`): w1l1 ballista+cannon · w1l2 +frost · w1l3 +tesla · w1l4 +mine · w1l5 +beacon ·
w2l1 +flame · w2l2 +venom · w2l4 +mortar · w3l1 +prism · w3l2 +missile · w3l3 +railgun · w3l5 +vortex (all 13 from w3l5).

| World | Levels (waves) | Finale |
|---|---|---|
| 1 Verdant Vale | Greenwood Crossing (10), Willowmere (12), Bramblewood Switchbacks (13), Thornroot Mill (14), Twin Falls (15), Thornback's Hollow (16) | Thornback Behemoth |
| 2 Sunscorch Dunes | Sunscorch Gate (14), Shatterglass Flats (15), Mirage Oasis (15), Tomb of the Sun Kings (16), Lantern Bazaar (17), Maw of the Dune Wyrm (18) | Dune Wyrm |
| 3 Frostpeak Reach | Frostfall Pass (15), Gargoyle Spires (16), Broodmother Glacier (16), Skyreach Bridges (17), Aurora Shelf (18), Throne of Rime (20) | Rime Colossus |
| 4 Crystal Hollows | Glimmering Descent (14), Shatterglass Crossing (16), Mirrormere (17), Wyvern Roost (18), The Deep Forge (20), Heart of the Prism (22) | Prismatic Titan |
| 5 The Shattered Void | Edge of Everything (16), Moth Nebula (17), Broken Causeway (18), Abyssal Maw (20), Throne of Shards (22), Heart of the Void (25) | The Void Herald |
| Endless | Evergreen Serpentine, Sea of Glass Sand, The Eternal Winter, The Infinite Geode, Where Stars Die | boss every 10 waves |

Endless maps: `events` is a getter that keeps only registered event ids; defaults `towers` = all 13, `waveDelay 12`, `decor .03`.

### 6.5 Wave format, DSL & generator

A wave is an array of groups, or `{ g | groups: [...], bonus?, name?, message?, hpMul?, boss? }` (`boss` defaults to "any group
enemy id contains `boss`"). A group is `{ enemy, count, interval, delay, lane, hpMul }` or a DSL string:

```
"<count> <enemyId> [/interval] [+delay] [@lane | @*] [*hpMul]"      e.g. '12 scuttler /0.8', '4 brute /2 +6 @1 *1.3'
  /0.8  seconds between spawns (default 1)      +6  delay after wave start (default 0)
  @1    lane index (default 0); @* alternates lanes per spawn      *1.3  hp multiplier   (x12 also sets the count)
```

Enemy hp = `def.hp × group.hpMul × wave.hpMul × mods.enemyHp` (rounded). `summarizeWave(wave)` → `[{ enemy, count }]` (previews).

**Procedural waves** (`src/sim/waveGen.js`) — endless, daily and random maps:
- `generateWave(i, level, game)` — endless wave `i` (0-based), deterministic per `(level.id, i, game.seed)`.
- `generateWaveSet({ seed, count=20, pool, latePool?, latePoolWave?, bossPool, finalBoss?, lanes=1, difficulty=1, hpScale=1,
  bossEvery=10, unlockBonus=0, towers? | antiAir? })` — finite list ending in a boss wave.
- `composeWave(n, ctx, rng)` (n 1-based) → `{ g, name, message, bonus, hpMul, theme, elite, boss }`.
- Also exported: `threatOf(def) cleanPool(ids) waveBudget(n, d) waveHpMul(n) bossHpFor(n, d) hasAntiAir(towerIds) levelPools(level)
  WAVE_THEMES WAVE_ELITES`.
- Themes: `mixed` Vanguard, `swarm` Swarm, `air` Sky Raid, `rush` Blitz, `armored` Armored Column, `stealth` Shadow Ambush,
  `siege` Siege. Elites (from wave 8): `champions horde frenzy twin treasure`. Boss wave every `bossEvery` (two bosses from wave 40),
  a champion on every x5 wave from 15. Flyers from wave 3, stealth from 5, stealthy flyers from 8; no flyers or flying bosses
  without anti-air towers; support enemies capped per group.

### 6.6 Daily challenge & random maps (`src/data/daily.js`)

- `generateRandomLevel(seed, { world?, lanes?: 1-3, size?: [w,h] | 'small'|'medium'|'large', difficulty?, waves?=20, id?, name? })`
  → full level (`id: 'random-<world>-<seed>'`, `hidden`, `generated`, `seed`, `enemyPool`, `bossPool`, 20 waves ending with the
  world's boss, the world's signature events when registered).
- `generateDaily(dateKey = todayKey())` → `{ level (id 'daily-YYYY-MM-DD'), mutators: [{ id, name, desc, icon }], extraMods: modSpec }`
  with 2–3 of the 18 `MUTATORS` (distinct `tag`s, total `heat` ≤ 1.5). `todayKey(date?)` is the UTC date.
- `MUTATORS`: `{ id, heat, tag, icon, name, desc, mods? | pick(rng)?, waves?: { bossEvery }, needsEvents? }` —
  `glass goldRush fog ironclad austerity frenzy interest noRefunds glassCore eliteFew arcaneStorm heroesJourney inflation longShots
  bossRush motherLode cataclysm hasteDay`.
- Generated levels are not in `LEVELS`: start them with `app.startLevel(level.id, { level, mode: 'daily', dailyKey, extraMods })`
  or `{ level, mode: 'random', seed }`. Random results are recorded into lifetime stats (`randomPlays randomWins`, games/wins)
  but never create level or star records.

---

## 7. Mods (modSpec)

`game.mods` is the single place where difficulty, star upgrades, level modifiers, Heroic challenges and daily mutators
change the sim. `Profile.buildMods(level, { difficulty, heroic, extra })` builds it in this order:
`defaultMods()` → `applyDifficulty` → every bought upgrade's `apply(mods, rank)` → `level.modifiers` → `challenge.modifiers`
(when heroic) → `extra` (daily mutators / `opts.extraMods`).

`applyModSpec(mods, spec)` combine rules: keys in **ASSIGN** (`noSell sellRatio maxTowers`) are assigned; arrays concat; objects
multiply per key; numbers in **ADDITIVE** (`startGold lives interest heroStartLevel`) add; other numbers multiply (missing → 1).
(`maxTowers` is in both sets — assignment wins. The daily mutator merge uses `min` for it.) Keys in **CAP** (`livesCap`)
keep the lowest value: `livesCap: 5` means "only 5 lives" whatever the difficulty and star upgrades; starting lives =
`computeMaxLives(level, mods)` = `max(1, min(livesCap, round(level.lives * livesMul + lives)))`. Every key used in a
level/challenge/mutator spec must exist in `defaultMods()` (tools/check.mjs enforces it).

| Key | Default | Rule | Read by |
|---|---|---|---|
| `difficulty` | `'normal'` | set by `applyDifficulty` | info |
| `startGold` / `startGoldMul` | `0` / `1` | add / mul | Game (starting gold) |
| `lives` / `livesMul` | `0` / `1` | add / mul | Game (max lives) |
| `bounty` | `1` | mul | Enemy bounty, Prospector bonus |
| `interest` | `0` | add | wave clear: `+floor(gold × interest)` |
| `waveBonus` | `1` | mul | wave-clear bonus |
| `earlyCall` | `1` | mul | early-call gold |
| `sellRatio` | `0.7` | assign | `tower.sellValue()` |
| `enemyHp` / `enemySpeed` | `1` / `1` | mul | Enemy |
| `towerDamage` / `towerRange` / `towerRate` / `towerCost` | `{ all: 1 }` | per-key mul (`all` × id) | Tower.recompute, costs |
| `spellCooldown` / `spellPower` | `1` / `1` | mul | SpellBook, hero ability cooldown / spell strength |
| `heroXp` / `heroDamage` | `1` / `1` | mul | Hero |
| `heroStartLevel` | `0` | add | Hero starts at level `1 + floor(n)` |
| `mineIncome` | `1` | mul | Aether Mine income |
| `bannedTowers` | `[]` | concat | `game.availableTowers` |
| `maxTowers` | `Infinity` | assign | `canBuild` |
| `noSell` | `false` | assign | `sell` |
| `eventRate` | `1` | mul | world events recur more often |
| `livesCap` | `Infinity` | cap (min) | `computeMaxLives` — hard cap for "Only N lives" challenges |

Heroic challenges in the campaign use: `bannedTowers maxTowers enemyHp livesMul enemySpeed startGoldMul startGold lives bounty
noSell towerCost towerDamage towerRange spellCooldown eventRate`.

---

## 8. Heroes & spells

### Heroes (`HeroDefs`, `src/content/heroes.js`; base class `src/sim/Hero.js`)

```js
{ id, name, title, role, desc, lore, color, icon, model,              // model = HeroModels key (same as id)
  speed, damage, range, rate, damageType, air, ground, muzzleHeight, splash?, crit?, critMul?, statuses?, flying?,
  attack: 'projectile' | 'instant' | 'melee' | fn(hero, target, game),   projectile?: { type, speed, visual },
  growth: { damage=.12, range=.02, rate=.03, speed?, splash?, ability=.1 },   // per level, linear
  maxLevel: 10, attackWhileMoving?, hovers?,
  passive?: { name, icon, desc, init?(game, hero), update?(game, hero, dt) },
  ability: { name, icon, desc, cooldown, targeting: 'point' | 'self' | 'none', radius, cast(game, hero, x, z) -> false to cancel },
  perks: [{ level, desc }], describe(hero | { def, level }) -> string[], unlock?: condition }
```

Runtime `Hero`: `x z y moveX moveZ moving facing aim level xp xpToNext (30·level^1.45) cooldown abilityCooldown abilityReady
stunnedUntil stunned target kills damageDealt state{} stats{ damage range rate speed splash abilityPower } alive`; methods
`moveTo gainXp castAbility recompute makeHit attack`. XP: kill `def.xp ?? maxHp/12` (full if the hero killed it, 50% within
3 tiles, 15% otherwise), wave clear `8 + index`. The first ability is ready after 30% of its cooldown.
Hero `state` read by views: `charge` (Kael), `mark markUntil` (Lyra), `cursed[]` (Vex), `dive` (Seraphine), `post engaging ordered`
(Brann guard post), `shots`, `auraBuff`.

| id | Name | Role | Ability (targeting, cd) | Passive | Unlock |
|---|---|---|---|---|---|
| `kael` | Kael — the Stormcaller | lightning mage · chain hits | Tempest (point, 24 s) | Static Charge | free |
| `brann` | Brann — Stoneheart, the Bulwark | melee guardian · cleave & control | Earthshatter (self, 20 s) | Rallying Bulwark (tower aura) | clear `w1l3` |
| `lyra` | Lyra — Swiftwind, the Skyhunter | ranger · rapid crits, anti-air | Arrow Volley (point, 16 s) | Hunter's Mark | 15 stars |
| `seraphine` | Seraphine — the Ashen Phoenix | flying pyromancer · burn & mobility | Phoenix Dive (point, 22 s) | Ember Wake | clear `w2l3` |
| `ysolde` | Ysolde — Frostweaver, the Winter Witch | frost witch · slows & freezes | Blizzard (point, 24 s) | Winter's Breath | 40 stars |
| `vex` | Vex — the Voidwright | void engineer · curses & mines | Void Mines (point, 20 s) | Implosion Curse | clear `w4l1` |

`HERO_ORDER = ['kael','brann','lyra','seraphine','ysolde','vex']`. Unlock conditions: `undefined | { level } | { stars } |
{ achievement } | { world } | { all: [...] } | { any: [...] }` (`profile.isUnlocked`).

### Spells (`SpellDefs`, `src/content/spells.js`; `src/sim/SpellBook.js`)

```js
{ id, name, icon, color, desc, short, cooldown, initialCooldown?=0.5 (fraction at level start),
  targeting: 'point' | 'none', radius?, cast(game, x, z, power) -> false to cancel (no cooldown), describe(power) -> string[], unlock? }
```

`game.spellbook.slots[i] = { id, def, cooldown, casts }`; `maxCooldown(slot)`, `ready(i)`, `cast(i, x, z)`. Cooldowns scale with
`mods.spellCooldown`, strength with `mods.spellPower`. Cooldowns only run while `state === 'playing'` (Game.update), so in `ready`
every spell waits at its initial cooldown: `cast` then emits `actionFailed { action: 'spell', reason: 'Spells charge once the
battle starts' }` and the HUD shows paused buttons (`.spell-btn.waiting`). The hero ability cooldown runs from level start. Up to `MAX_EQUIPPED_SPELLS = 3` are equipped (hotkeys Z/X/C).
Spells deal damage through `spellSource(game, def)` (`{ kind: 'spell', type: id, id: 'spell:'+id, name, damageDealt, kills }`).
Pulls (Black Hole, Healing Light knock-back) share the Gravity Well budget.

| id | Name | targeting | cd (s) | Summary | Unlock |
|---|---|---|---|---|---|
| `meteor` | Meteor Strike | point | 40 | huge fire damage + burning crater | free |
| `frostNova` | Frost Nova | point | 45 | freeze everything in a wide area | free |
| `chainStorm` | Chain Storm | point | 32 | lightning arcs through 12 enemies | `w1l2` |
| `goldRush` | Gold Rush | none | 80 | instant gold (scales with wave) + bonus bounty | `w1l4` |
| `barricade` | Aether Barricade | point | 45 | roots ground enemies at a choke | `w2l1` |
| `healingLight` | Healing Light | none | 100 | +3 lives, repels enemies near the Core | `w2l2` |
| `poisonCloud` | Miasma | point | 40 | stacking poison + damage amp cloud | `w2l4` |
| `timeWarp` | Time Warp | none | 65 | slow all enemies by 45% | 20 stars |
| `overcharge` | Aether Overcharge | none | 70 | all towers +50% attack speed | `w3l1` |
| `arcaneBarrage` | Arcane Barrage | point | 50 | 18 homing missiles | 35 stars |
| `sentinel` | Skyguard Sentinel | point | 60 | temporary auto-turret (hits air) | `w4l2` |
| `blackHole` | Black Hole | point | 75 | pull enemies together, then implode | `w5l1` |

`SPELL_ORDER` lists them in this order. `targeting: 'none'` spells (and `self`/`none` hero abilities) are cast immediately by the HUD.

**Helpers** (`src/content/heroKit.js`): `zv(kind, color, extra?, dim?)` (zone visual: dimmed `color` for the generic disc, bright
`fx` for heroFx), `dimHex hitY pos3 rr randomInDisc pick spellSource heroTowerAura(game, hero, spec, radius) towersInRadius
roadPoints corePos dragBack timedEffect chainHits guardInit guardUpdate clampToMap TAU`.

---

## 9. Meta: profile, upgrades, achievements

### Profile (`src/meta/Profile.js`)

`Profile.load({ storage? })` (default `localStorage`; `storage: null` for Node) → `profile.loadStatus` (`fresh | loaded |
recovered | reset`), `loadError`. localStorage keys: `aether-bastion-save-v1` (main), `aether-bastion-save-backup` (last clean
load), `aether-bastion-save-corrupt` (copy of a corrupted save). Exports: `SAVE_VERSION = 2`, `MAX_EQUIPPED_SPELLS = 3`,
`DEFAULT_SETTINGS`, `validateSave(data, { allowNewer })`, `migrateSave(data)` (runs `MIGRATIONS[v]` up to `SAVE_VERSION`;
v1→v2 renames upgrade ids, drops stray daily/random level records), `sanitizeSave(raw)` (clamps every field; unknown upgrades
dropped, unknown settings/sections kept). A save from a newer version loads without wiping.

Save data: `{ version, created, levels{ id: { stars, heroic, best:{lives,time}|null, plays, wins, firstWin? } }, endless{ id: bestWave },
endlessStats{ id: { runs, bestKills, bestTime } }, daily{ 'YYYY-MM-DD': { wave, won, plays, stars, lives, time } }, upgrades{ id: rank },
achievements{ id: timestamp }, stats{...}, seen{ enemies, towers, tips }, heroes{ selected }, spells{ equipped }, settings }`.

| Area | API |
|---|---|
| storage | `save() onChange(fn) -> off reset() export() -> base64 import(str)` (base64 or raw JSON; throws `'Invalid save: …'` and leaves the profile untouched) |
| settings | `settings` (getter), `setSetting(key, value)` (§13) |
| stars | `stars(id) levelRecord(id) levelBest(id) isHeroicCleared(id) isHeroicUnlocked(id) campaignStars() heroicStars() achievementStars() totalStars() maxStars() spentStars() availableStars()` |
| progress | `isWorldUnlocked(w) isLevelUnlocked(id) nextLevel() worldProgress(w) campaignProgress() isUnlocked(cond)` |
| loadout | `isHeroUnlocked unlockedHeroes selectedHeroId selectHero(id) isSpellUnlocked unlockedSpells equippedSpells equipSpells(ids) unlockedTowerIds({playable})` |
| records | `endlessBest(id) dailyRecord(key) dailyWins()` |
| upgrades | `upgradeRank(id) upgradeNextCost(id) canBuyUpgrade(id) buyUpgrade(id) refundUpgrade(id) resetUpgrades()` |
| games | `buildMods(level, { difficulty, heroic, extra })`, `recordResult(result, ctx)` → `{ newStars, firstClear, heroicCleared, prevStars, newBest, prevEndlessBest, newEndlessBest }`, `recordAbandoned(game, ctx)`, `recordRunDetails(details)` |
| seen | `markSeen(kind, id)` (enemies on first spawn, tips `'<levelId>:<i>'`, `welcome`), `hasSeen(kind, id)` |

Stars: 3 per campaign level + 1 per Heroic clear + achievement rewards (max **141** = 90 + 30 + 21). `recordResult` records
campaign stars only for campaign levels; daily results go to `data.daily`, endless to `data.endless`, random maps only to
lifetime stats (`randomPlays`, `randomWins`); App calls it for every mode.
Lifetime `stats`: `kills bossKills goldEarned goldSpent towersBuilt towersSold upgrades wins losses abandoned games playTime realPlayTime
spellsCast heroAbilities leaked damageDealt earlyCalls mineGold flawless heroicWins veteranWins winStreak bestWinStreak randomPlays
randomWins endlessRuns killsByType{} killsByTower{} towersBuiltByType{} branches{'tower:a|b'} spellsById{} heroes{ id: { plays, wins, kills, bestLevel } }`.

### Star upgrades (`src/meta/upgrades.js`)

```js
{ id, name, desc, icon, category, maxRank, cost: [stars per rank], requires?: [ids], tower?, towers?, capstone?,
  effect(rank) -> string, apply(mods, rank) }
```

38 upgrades, full tree **198 stars** (more than the 141 obtainable — players choose). Exports: `UPGRADES UPGRADES_BY_ID
UPGRADE_CATEGORIES RENAMED_UPGRADES getUpgrade rankCost costToRank totalTreeCost upgradeEffect`.

| Category | Upgrades (capstones marked ★) |
|---|---|
| `economy` (8) | startGold (War Chest), bountyHunter, spoilsOfWar, daringCommander, salvageCrews, aetherDividends, masonsGuild, royalTreasury★ |
| `defense` (7) | coreBulwark, honedArsenal, eagleEye, clockworkGears, hinderingGlyphs, witheringWard, aegis★ |
| `towers` (16) | `spec_<towerId>` for all 13 towers (3 ranks each), siegeDoctrine, elementalDoctrine, aetherDoctrine |
| `spells` (3) | arcaneFocus, spellweaving, leylineAttunement★ |
| `hero` (4) | battleDrills, heroicMight, seasonedVeteran, legendsMantle★ |

Upgrades touch only mods (`towerDamage/Range/Rate/Cost` maps, `startGold lives bounty interest waveBonus earlyCall sellRatio enemyHp
enemySpeed spellCooldown spellPower heroXp heroDamage heroStartLevel mineIncome`). Every stat line tops out around +28–30%.

### Achievements (`src/meta/achievementDefs.js`, tracker in `src/meta/achievements.js`)

```js
{ id, name, desc, icon, category, hidden?, reward?: { stars },
  count?(t) -> number, target?: number | () => number,          // lifetime / collection counters
  on?: { <gameEvent>: (t, payload) -> bool },                   // in-battle triggers
  result?(t, result, ctx) -> bool }                              // end of battle
```

63 achievements (4 hidden, 21 reward stars) in `ACHIEVEMENT_CATEGORIES`: `campaign`(15) `combat`(13) `towers`(16) `heroes`(5)
`economy`(2) `progress`(3) `modes`(5) `secrets`(4). Generated ids: `worldStars_<worldId>`, `slay_<bossId>`, `towerKills_<towerId>`
(11 attacking towers), `towerGold_mine`. `on` keys in use: `waveStart enemyKilled towerUpgraded towerBuilt waveCleared heroLevelUp
spellCast goldChanged towerSold`. `t` (tracker lens): `t.profile t.run t.game t.stat(key) t.mapStat(map, id) t.mapCount(map, filter?)
t.endlessBest()`. Predicates are wrapped in try/catch; a counter whose target is 0 can never unlock.

**`AchievementTracker`** (`app.achievements`): `unlock(id) isUnlocked(id) getProgress(id) -> { cur, max } | null progress(id) ->
{ value, target } | null list() -> [{ def, unlocked, at, progress }] summary() -> { unlocked, total, rewardStars, earnedStars }
unlockedThisRun checkCounters() dispose()`. Listens to app bus `levelStarted gameResult levelExited pauseChanged gfxContext` + profile
changes (the real-time play clock stops while the battle is paused or held by a lost graphics context);
emits app bus `achievement { def }`. Quitting/restarting a battle records it as abandoned (kills/gold/time count; endless keeps
the waves cleared).

---

## 10. App & UI

### App (`src/App.js`, `window.__app`)

```js
app.startLevel(levelId, { difficulty?, heroic?, mode?: 'campaign'|'endless'|'daily'|'random', heroId?, spells?, extraMods?,
                          seed?, dailyKey?, level? (inline def for generated levels) }) -> Game
app.restartLevel()  app.exitLevel()  app.setSpeed(1|2|3)  app.setPaused(bool)  app.togglePause()
app.setSetting(key, value, { reason? })   // quality: reason 'setting' (default, the player's choice) | 'self-check' | 'context-loss'
app.startBackdrop(levelId?)  app.stopBackdrop()
app.game  app.view  app.profile  app.audio  app.ui  app.achievements  app.bus  app.renderer  app.levelOpts  app.lastResult
app.speed  app.paused  app.held (paused, or held while the graphics context is lost)  app.settings  app.backdrop  app.fps
app.viewSettings()       // settings as the views see them: quality = the quality the renderer actually runs
app.notify(text, kind?, ms?)   // toast now, or once the UI exists (start-up notices)
app.diag                 // Diagnostics (src/core/diagnostics.js): recent errors + graphics events
app.qualityOverride      // ?quality=low|medium|high for this session (null when absent); cleared by an explicit choice
```

**Frame resilience.** The loop runs sim, view, backdrop, UI and render in separate `try` blocks (GameView also guards each of
camera / map / entities / interaction / fx, and Fx each handler): a throwing stage is logged through `app.diag.error()` (first
occurrence, then at most once per 10 s with a repeat count) and the other stages keep running. A stage that throws ~every frame
surfaces once as a toast (plain words; the stage name stays in the log and in Settings > Graphics info). Uncaught `error` /
`unhandledrejection` are recorded silently. `src/main.js` catches a failing `new App()` (e.g. `GraphicsUnavailableError`) and
shows `src/ui/fatal.js` (WebGL 2 tips, Reload) instead of a black page.

**Graphics events** (from `Renderer` `onEvent`, all recorded in `app.diag.events`):
- `qualityCapped` (sent once `renderer.quality` holds the capped value) → toast when it lowers what runs, views follow the
  effective quality (`startLevel` / `startBackdrop` also sync a view whose own `setScene` raised the cap), `qualityChanged`.
- `selfCheckFailed` → quality one step below what runs + toast. Normally `setSetting('quality', lower, { reason: 'self-check' })`
  (saved). During a `?quality=` session only the session steps down: `qualityOverride` and the URL parameter
  (`history.replaceState`) follow, the saved setting stays the player's.
- `selfCheckDisabled` (the self-check could not read its probe three times in a row and turned itself off, §12.1) → recorded
  only: no toast, the quality stays.
- `contextLost` → `gfxContext { state: 'lost' }` (top notice), `{ state: 'stuck' }` after 5 s without a restore (Reload / Reload
  on Low). While `renderer.contextLost` the loop skips the battle and backdrop sims (nothing can be drawn, so nothing may
  happen); `paused` is not touched, so Space, the pause menu and a level started meanwhile behave as usual and simply wait.
  `app.held` (paused or context lost) is what stands still: the game's audio loops (flame / beam) stop with it, the music is
  ducked (`gfx`) until `restored`, and the achievements' real-time play clock does not count it.
- `contextRestored` → every live view re-runs its shader warm-up (`GameView.rewarm()`; three dropped all programs), then
  `gfxContext { state: 'restored' }`. The second loss within 3 minutes steps quality down (reason `context-loss`); an explicit
  quality choice in between resets that count.

The menu backdrop is an attract-mode Game played by the AutoPlayer (casual, +600 gold, +1000 lives, no hero) with
`interaction.enabled = false` and `cameraController.enabled = false` (so `fx.quiet` is true).

**App bus events** (`app.bus`): `levelStarted { game, view, opts }` · `levelExited { game }` · `gameResult { result, progress, ctx, game }`
(ctx = `{ heroic, difficulty, mode, dailyKey }`) · `pauseChanged { paused }` · `speedChanged { speed }` · `settingsChanged { key, value }` ·
`screen { name, params }` (UI) · `achievement { def }` (tracker) · `gfxContext { state: 'lost'|'stuck'|'restored' }` ·
`qualityChanged { requested, quality, reason }` (effective renderer quality changed; reason `setting`, `self-check`, `context-loss`
or a cap reason) · Interaction: `selectionChanged { selected }`,
`modeChanged { mode, buildType, spellSlot }`, `hoverChanged { tx, tz, x, z, inside }`, `toast { text, kind }`.

### UI (`src/ui/UI.js`, `app.ui`)

```js
ui.go(name, params?, { replace? })   ui.back()   ui.play(levelId, startOpts, returnTo = { name, params })
ui.quitLevel()   ui.toast(text, kind = 'info' | 'error' | 'warn' | 'gold' | 'success', ms = 2200)   ui.sfx(name, opts)
ui.closeModals()   ui.update(dt)   ui.hud   ui.modals   ui.layers { screen, hud, overlay, top }   ui.tooltip   ui.returnTo
```

| Screen (`ui.go`) | params | File |
|---|---|---|
| `title` | — | screens/title.js (Continue / Campaign, Endless, Daily, Random Map, tiles; Enter = continue) |
| `campaign` | `{ world }` | screens/campaign.js (world tabs ↑/↓/PgUp/PgDn, level nodes, level dialog `openLevelModal(ui, level)`) |
| `endless` | — | screens/endless.js |
| `heroes` | `{ id }` | screens/heroes.js |
| `spells` | — | screens/spells.js (equip up to 3) |
| `upgrades` | — | screens/upgrades.js |
| `codex` | `{ tab: 'towers'\|'enemies'\|'glossary', id }` | screens/codex.js |
| `achievements` | — | screens/achievements.js |
| `records` | — | screens/records.js |
| `settings` | — | screens/settings.js (`settingsPanel(ui, { inGame })` is reused by the pause menu; its owner calls `panel.dispose()` when it drops it, which unsubscribes it from `qualityChanged`; Graphics info modal from `screens/graphicsInfo.js`) |
| `credits` | — | screens/credits.js |

Screens are `(ui, params) => { el, destroy?, onKey?(e) -> handled, update?(dt), onBack?() }` registered in `screens/index.js` (`SCREENS`).
Modals: `openModal(ui, { title, icon, cls, body, actions: [{ label, cls, icon, onClick(m) -> false keeps open }], dismissable, onClose })`,
`confirmModal(ui, { title, text, yes, no, danger, icon, onYes })`; daily/random dialogs in `screens/daily.js` (`openDailyModal`,
`openRandomModal`, `dailyApi()` feature-detects the generators).

**HUD** (`ui.hud`, `src/ui/hud/Hud.js`, exists during a level): `openPauseMenu() closePauseMenu(resume) openSettings() callWave()
castSpell(i) heroAbility() selectHero() cycleSpeed() restart() exitToMenu() onKey(e) update(dt) destroy()`. Widgets: `TopBar`
(gold, lives/Core bar, wave X/Y, next-wave preview, call-wave ring, speed, pause), `BuildBar`, `TowerPanel` (selection panel, upgrade,
branches, targeting, two-click sell), `HeroSpells`, `BossBar` (phase ticks, pulses on `bossPhase`), `Announcer` (wave/boss banners,
enemy intro cards, tips), `Result` (`showResult(hud, { result, progress, ctx })`). Optional `settings.autoStartWaves` calls each
wave as soon as its countdown begins (never the first).

**Other UI modules:** `dom.js` (`h('div.cls#id', props, ...children) svg clear setText toggleClass setVar setStyle mount numText alive`),
`format.js` (`num pct isPassiveTower usesTargeting estimateDps towerKeyStats describeTower defStats statDeltas fmtDuration levelLabel`),
`glossary.js` (`ENEMY_ICONS enemyIcon ABILITY_INFO abilityInfo STATUS_INFO DAMAGE_DESC UPGRADE_CATEGORIES DIFFICULTY_INFO TARGET_ICONS
GENERAL_TIPS enemyName titleCase`), `portraits.js` (`portrait('enemy'|'tower'|'hero', id, { size, fallback, tier, branch, silhouette })`,
`prewarm(list)` — 3D snapshots from a temporary offscreen renderer), `unlocks.js` (`snapshotUnlocks diffUnlocks unlockText`),
`components/widgets.js` (`stars bar badge segmented toggle slider kbd pill radial`), `components/tooltip.js` (`Tooltip`, `tipCard`).
Styles: `styles/base.css menus.css meta.css hud.css`; fonts in `ui/fonts` (Cinzel & Inter, SIL OFL, bundled offline).

### Controls (HUD `onKey`, CameraController, Interaction)

| Input | Action |
|---|---|
| `1`–`9`, `0`, `-`, `=`, `B` | select a tower to build (`def.hotkey`; physical-key fallback for non-QWERTY layouts) |
| Left click | build / select tower or hero / move the selected hero / cast the armed spell or ability |
| Shift + click | keep building the same tower |
| Right click | cancel mode / deselect |
| `Z` `X` `C` | cast spell 1 / 2 / 3 (`none`-targeted spells cast instantly) |
| `R` | hero ability (`self`/`none` cast instantly) · `H` select hero (again: focus camera) |
| `U` | upgrade selected tower (at tier 3 choose a specialization in the panel) |
| `T` | cycle targeting (`first last strong weak close`) |
| `Delete` / `Backspace` | sell selected tower (the panel button needs two clicks) |
| `N` | start / call next wave early |
| `Space` | pause / resume · `F` cycle speed 1×/2×/3× · `M` mute |
| `Esc` | cancel mode → deselect → pause menu; back in menus; closes modals |
| `Enter` | title: continue · level dialog: play · result screen: primary action |
| `W A S D` / arrows | pan camera · `Q` `E` rotate · wheel / pinch zoom · right-drag / two-finger drag pan · middle-drag / Alt+drag rotate · left-drag pans too |

### UI sounds

The UI calls `app.audio.play(name)` with `click hover open error warning upgrade sell achievement victory defeat star` (+ `{ pitch }`).

---

## 11. Audio

`src/audio/AudioEngine.js` (`app.audio`) — procedural WebAudio, no asset files; everything no-ops before `unlock()` or without
WebAudio.

```js
audio.unlock()                       // auto-hooked on the first pointerdown / keydown / touchend
audio.play(name, opts?) -> bool      // opts: { volume, pitch, pan, delay, x, y, z (world pos -> pan + attenuation), ...sound-specific }
audio.playMusic(id | null)           // 'menu' | 'verdant' | 'dunes' | 'frost' | 'crystal' | 'void'
audio.setIntensity(0 | 1 | 2)        // calm / wave / boss music layers (driven automatically in levels)
audio.setDuck(key, on)               // duck music while any key is on (used: 'pause', 'result', 'gfx'; 'menu' is free for overlays)
audio.setVolumes({ master, music, sfx, muted }?)   audio.applySettings()
audio.soundNames()  audio.trackIds()  audio.stats()  audio.renderOffline(name, opts)  audio.renderTrackOffline(id, opts)
```

App-bus wiring: `levelStarted` → new `GameAudio(engine, game)` + world music; `levelExited` → menu music; `settingsChanged` →
volumes; `pauseChanged` → duck `pause`; `gfxContext` → duck `gfx` until `{ state: 'restored' }`; `gameResult` → duck `result`.
`GameAudio.tick` gets `app.held`, so its loops stop while the battle is paused or held by a lost context. The `achievement` jingle is not on the bus: UI.js plays it
when each queued achievement popup appears (`onShowAchievement`), so a battle's achievements wait for the result screen.
`GameAudio` (`src/audio/GameAudio.js`) maps game events (`towerFired projectileHit enemyKilled enemyLeaked enemySpawn bossSpawn
statusApplied shieldBroken towerBuilt towerUpgraded towerSold towerDisabled globalBuff goldChanged waveStart waveCleared spellCast
heroAttack heroAbility heroLevelUp actionFailed victory defeat fx`) to sounds (fx kinds via `FX_SOUNDS`, spells via
`spellSoundFor(id, def)`), drives music intensity from bosses, polls cues (rail charge, countdown ticks, flame/beam loops) and runs
a per-world ambience bed.

**Sound registry** (`src/audio/sfx/index.js`: `SOUNDS`, `SOUND_NAMES`) — **124 sounds**; def `{ fn(voice, opts), vol, gap, max, prio,
vary, rev, ui?, duck?, duckTime?, amb? }`:

| Group | Names |
|---|---|
| combat (`sfx/combat.js`, 39) | `ballista cannon frost frostAura tesla flame mortar prism venom missile railCharge railgun vortex beaconPulse hitThunk hitIce hitPoison hitFire hitArcane hitShock boomSmall boom boomLarge iceShatter acidSplash fireBurst quake plague goldBurst popTiny pop crunch crunchBig flyerDown shatter voidPop bossDeath bossRoar hydraRoar` |
| flow & economy | `build upgrade branch sell coin coinSmall gold stolen waveStart waveEarly waveCleared victory defeat leak lowLives newEnemy tick tickFinal achievement levelUp warning` |
| abilities & events | `bombDrop meteorFall thunder nova emp towerDisabled freezeBlast freeze shieldBreak shieldUp summon heal burrow warcry revive split dash enrage reflect blink phase drop cleanse adapt buff portal` |
| spells & hero | `spell spellFire spellIce spellStorm spellArcane spellHoly spellNature spellVoid spellGold spellEarth heroAttack heroZap heroFire heroArcane heroIce heroAbility` |
| UI | `click hover open close error buy confirm cancel select toggle tab star unlock whoosh notify place pause` |
| ambience | `ambBird ambGust ambCreak ambChime ambRumble` |

**Music** (`src/audio/music/tracks.js`: `TRACKS`, `TRACK_IDS`; played by `TrackPlayer`): `menu` "Aether Dawn" (72 bpm),
`verdant` "Verdant Vale" (100), `dunes` "Sunscorch Dunes" (96), `frost` "Frostpeak Reach" (84), `crystal` "Crystal Hollows" (108),
`void` "The Shattered Void" (66). Each level track has intensity layers 0/1/2 (2 = boss, with a boss progression).
A world picks its track with `theme.music`.

---

## 12. View (three.js)

### 12.1 Renderer (`src/view/Renderer.js`)

One `WebGLRenderer` (ACES tone mapping, sRGB, PCF shadows) + post chain (medium / high): RenderPass (HDR, RGBA16F, 4× MSAA on
high) → UnrealBloom → HealthProbePass (check frames only) → SafeOutputPass (tone mapping + sRGB) → Grade (contrast, saturation,
split-tone, vignette, screen flash, damage pulse, aberration, dither) → FXAA (medium). Low renders straight to the canvas.
`render()` pins the ping-pong order every frame (the scene always lands in `renderTarget2`, the MSAA + depth target).

API: `new Renderer(canvas, { quality, onEvent })` (throws `GraphicsUnavailableError` when no WebGL 2 context can be created)
`setQuality(q) setScene(scene, camera) setBloom(strength, threshold, radius)` (threshold + `bloomBias` 0.17; kept across quality
changes) `setExposure(v) setGrade({ contrast, saturation, vignette, shadowTint, highTint }) flash(color, amount) pulse(color, amount)
aberrate(amount) resize() render() graphicsInfo() setFirewall(on) dispose()`, fields `renderer canvas width height quality`
(effective) `requestedQuality qualityCap capReason caps firewall contextLost stats selfCheck`. Exports `ScreenFx { flash, pulse,
aberrate }` (forwards to the live renderer, FX layer), `QUALITY_ORDER`, `lowerQuality(q)`, `GraphicsUnavailableError`.
`onEvent(type, detail)` types: `qualityCapped { quality, reason }` · `selfCheckFailed { quality, reasons, hdr, ldr }` ·
`selfCheckDisabled { reason, failures, quality }` · `contextLost { count }` · `contextRestored { count }` (App reacts, §10).

**Shader rule: never `pow`, `log`, `sqrt`, `inversesqrt` or `normalize` a value that can go negative or zero, and never
`atan(0, 0)`.** GLSL leaves these undefined, and drivers disagree: SwiftShader and most GL drivers return `|x|^y` for
`pow(-x, y)`, while ANGLE on Direct3D (fxc, the default on Windows) compiles `pow` as `exp2(log2(x) * y)` and returns NaN.
"Can't go negative" is not enough for a varying: **MSAA evaluates varyings at the pixel centre even when it lies outside the
triangle (edge pixels), so a 0..1 varying extrapolates to slightly below 0 or above 1.** This was the High-only black screen:
`pow(1.0 - d, 1.8)` in the fx ribbon and `pow(1.0 - vUv.y, 1.6)` in the landmark light shafts produced NaN edge pixels, bloom
smeared them over whole mips and the Grade pass turned the frame black. Clamp the base (`pow(max(x, 0.0), y)`), use
`safeAtan(y, x)` and the guards in `src/view/shaderGuards.js` (`GLSL_SAFE_ATAN`, `GLSL_FINITE`: `finite4`, `sane4`, `HDR_CEIL`), and divide by
`max(length(v), eps)` instead of normalizing a possibly-zero vector.

**NaN / Inf firewall** (`renderer.firewall`, on by default). A single non-finite HDR texel must not be able to spread:
- the bloom bright-pass (`SAFE_HIGH_PASS_FS`, replaces UnrealBloom's `materialHighPassFilter` shader) reads through `sane4()`,
  drops negative colour and limits what one texel may feed into the bloom (firefly limits): at most `BLOOM_LUM_CEIL` (8)
  luminance, and at most the larger of `BLOOM_PEAK` (2) × the luminance of its second-brightest direct neighbour (a line such
  as an fx ribbon has two bright neighbours, an isolated texel or pair does not) and a floor of `BLOOM_FLOOR` (3) that fades
  out as the texel's own luminance goes from 6 to 12 (`BLOOM_FADE`). The floor keeps plausible scene values blooming whatever
  their neighbours (measured peaks ≤ ~5.2), while garbage reads far above it (one `HDR_CEIL` pixel is a quarter of a
  bright-pass texel: 16). The neighbour taps are one bright-pass texel apart, i.e. 2 scene pixels on High and 4 on Medium
  (quarter-resolution bright target), where thin emissives (rings, the Aether Core, portals, trims, glints) look isolated:
  the neighbour test alone kept only ~81-85 % of the visible glow on Medium (~50 % on the core and portals) and ~97.7 % on
  High; with the floor the glow matches no limits on both tiers (13 deterministic shots per tier, worst 32-px tile 96.5 %).
  Measure with `tools/bloom-check.mjs` (bright-pass energy with vs without the limits, `NO_BLOOM_LIMITS` define), not with
  the mean canvas luminance, which the sky dominates. Only the bloom input changes, never the picture itself;
- `SafeOutputPass` (GLSL 3 `RawShaderMaterial`) reads the scene with `texelFetch` (one texel per pixel, so filtering can't blend a
  NaN neighbour in) through `finite4()` before tone mapping;
- Grade sanitizes every sample it takes (the aberration taps included) and its output.
`finite4(v)` tests the exponent bits (`floatBitsToUint(v) & 0x7f800000u == 0x7f800000u`) and selects 0 with a boolean `mix`, a
pure select that compilers can't fold away the way they may fold `isnan()` or `x != x` under fast-math. A bad pixel becomes
black instead of the whole frame. The bright-pass and output reads use `sane4(v)` = `finite4(v)` clamped to ±`HDR_CEIL` (64):
the garbage next to a NaN is not always non-finite (SwiftShader's MSAA resolve turns NaN samples into finite ~3·10⁴ values that
bloom smears into a white-out), and real scene values peak far lower (measured: ≤ ~5.2 in battles with spells and bosses; ACES is
flat above ~16). `HDR_CEIL` bounds one texel; the bright-pass limits bound a sparse field of them (0.5 % of the sky at +6·10⁴,
High 1080p, mean canvas luminance with the ceiling alone / with the limits / clean: title backdrop 222 / 172 / 166, a dark
world-5 battle 236 / 31 / 21). CPU side:
`setBloom/setExposure/setGrade/flash/pulse/aberrate` ignore non-finite input (every exposure write goes through `setExposure`, and
`render()` resets a non-finite or non-positive `toneMappingExposure`: the tone mapper runs after the firewall), `render()` repairs
non-finite Grade uniforms (`_sanitizeGrade`), the flash/pulse/aberration decays treat NaN as 0, and `uTime` wraps every hour.

**Self-check** (`renderer.selfCheck`, post chain only). Every 1.5 s (after a 2.5 s grace period following a scene, quality or
context change) `HealthProbePass` summarises the HDR scene target and a second probe the tone-mapped `renderTarget1` into 16×9
RGBA8 targets (16 `texelFetch` taps per cell: non-finite share, dark share, mean luminance) that are read back with
`readRenderTargetPixelsAsync` (no pipeline stall). A check fails when ≥ 2 % of the HDR taps are non-finite or ≥ 97 % of the scene or
output taps are black/non-finite (dark: HDR luminance × exposure < 0.004, output < 0.012 ≈ 3/255) while the mean tap luminance
(`l / (1 + l)`) of that target is under `blackLum` (0.001; a frame black everywhere reads ~0). Three failed checks in a
row emit `selfCheckFailed`; App steps quality down one level with a toast (§10). Legitimately dark content (World 4 darkness
events, night skies) stays below the 97 % bar (World 4 void views looking straight down reach ~94 %) and well above
`blackLum`. Results are in `selfCheck.last` (with the quality they were measured at) and
Settings > Graphics info.
A probe that could not be read measures the instrument, not the picture, so it is never a failed check and never lowers the
quality (`_readFailure`): a rejected readback (three's fence wait returned `WAIT_FAILED`), an empty one (no framebuffer), one
still pending after 10 s and 60 drawn frames (a fence that never signals: `stallMs` / `stallFrames`; the late result is
ignored), and a probe that was not drawn (a cell's alpha is not 255, or every channel of every cell is 0: `PROBE_FS` always
writes alpha 1, the buffers are zeroed before each read, and a drawn cell always counts dark or non-finite taps or has a
luminance). These count in `selfCheck.probeFailures` (`lastReadFailure { t, quality, why }`) and leave the failed-check run
(`consecutive`) as it was; a probe that was read resets `readFailures`. After `readFailLimit` (3) in a row the self-check turns
itself off for the session (`enabled = false`, `disabledReason`) and emits `selfCheckDisabled { reason, failures, quality }`,
which App only records: no toast, no quality change. Turning off also bounds the readbacks three cannot cancel (a stalled fence
keeps polling, a failed one leaks its buffer).

**Capabilities** (`renderer.caps`, `_detectCaps`): vendor/renderer (unmasked when allowed), `MAX_SAMPLES`, `EXT_color_buffer_float`
/ `_half_float`, the sample counts the driver supports for RGBA16F. No float colour buffer caps quality at Low (`qualityCapped`,
reason `no-float-color-buffer`); MSAA uses the largest supported count ≤ 4 (0 when none). After building the post chain,
`_verifyTargets()` initialises the scene, post and bloom targets and checks `checkFramebufferStatus`; an incomplete framebuffer caps
quality one level lower (reason `framebuffer-incomplete`) and rebuilds. `setQuality(q)` stores `requestedQuality` and runs
`min(q, qualityCap)`. `qualityCapped { quality, requested, cap, reason }` is emitted at the end of the outermost `setQuality()`,
once `quality` holds the capped value (a cap found while building the post chain re-enters `setQuality`).

**Context loss.** `webglcontextlost` sets `contextLost` (render() skips), disposes the post chain (deleting objects of a lost
context is a silent no-op; after the restore they would be foreign objects of the new context, one `INVALID_OPERATION` warning
each) and emits `contextLost`; `webglcontextrestored` re-detects caps, builds a new post chain, refreshes shadows, re-links the
scene's programs (`renderer.compile`) and emits `contextRestored` (App then re-runs each view's warm-up, §10). three re-creates GPU
resources lazily from the CPU-side objects. The hero portrait renderer (`src/ui/portraits.js`) has its own canvas and context and
never touches the main one.

**Pixel ratio.** `min(devicePixelRatio, quality dpr cap)`, re-read on every `resize()` and on a `matchMedia('(resolution: …dppx)')`
change (moving the window to another monitor or zooming the browser fires no resize on some platforms).

### 12.2 GameView (`src/view/GameView.js`)

Created per level by App: `new GameView({ game, renderer, appBus, fxLayer, settings })`. Exposes `scene camera sun hemi map views fx
interaction cameraController world`, `update(dt, realDt)`, `toScreen(x, y, z, out?) -> {x, y} | null`, `rewarm()` (re-runs the shader warm-up after a context restore), `dispose()`. Calls
`map.applyEnvironment(this)` (biome fog, lights, exposure, bloom) after setting defaults.

**CameraController**: orbit RTS camera; `enabled goalYaw goalPitch goalDistance consumedClick focus(x, z, distance?) addShake(amount)
update(dt) dispose()`. **Interaction**: modes `'none' | 'build' (buildType) | 'spell' (spellSlot) | 'heroAbility'`; `setMode(mode, arg)
cancel() select(entity) click(x, z, keepMode) update(dt, t) dispose()`, fields `mode buildType spellSlot selected hover enabled`; emits
the app-bus events of §10; shows the grid in build mode (`map.setGridVisible`).

### 12.3 MapView (`src/view/map/MapView.js`)

`new MapView(game, world)` builds the floating island: bevelled tiles, strata and underside, sunken road with biome surface and
bridges, water and falls, decor batches, spawn rifts, the Aether Core, power nodes, sky dome, clouds and distant scenery.
Public: `group theme world tiles core portals gridLines nodes pathTiles info`, `applyEnvironment(view) setGridVisible(v) pulseCore()
setCoreHealth(frac 0..1) update(dt, t) dispose()` (the Core also re-syncs itself on `livesChanged`). For weather FX: `env { scene, sun,
hemi, rim, renderer, base: { fogColor, fogDensity, sunIntensity, hemiIntensity, rimIntensity, exposure } }`, `skyUniforms`, `spouts
[{ x, y, z, dx, dz, kind }]`, `portalSpots [{ x, z, dx, dz }]`, `portals[]` (`userData.flare()`), `coreSpot`, `glowLights`.
Modules: `terrain.js` (`analyzeTerrain buildTiles buildStrata buildEdgesAndUnderside buildPathSurface buildGroundDetail`), `water.js`
(`buildWater waterUniforms`), `sky.js` (`buildSky buildClouds`), `scenery.js` (`buildScenery`), `landmarks.js` (`makePortal makeCore
makeNodes`), `envMaterial.js` (`envMaterial envUniforms { uTime, uWind, uGlowBoost } resetEnvUniforms ensureEnvAttributes`), `batch.js`
(`GeoBatch trs`), `viewFilter.js` (`makeBoardOcclusionTest`).

**DecorBuilders** (`src/view/map/decor.js`): `DecorBuilders[name] = (theme, rng) => BufferGeometry` with vertex attributes `color`
(required), `glow` (emissive), `bob` (floating), optional `geo.userData.sway`; sized for a 1×1 tile, base at y = 0. 32 builders:
`tree oak birch pine bush flowers rock stump log mushroom cactus palm ruin pillar bones dune urn obelisk iceSpike snowman frozenPond
snowDrift deadTree iceBlock crystal crystalCluster geode stalagmite glowshroom voidShard floatingRubble runeStone`. Helpers: `paint(geo,
color, glow | { glow, bob }) compose at warp jitterColor buildDecor`. Terrain `T`/tree hints are aliased per biome (Dunes palm/cactus,
Frost pine, Crystal crystalCluster, Void voidShard...).

### 12.4 Entity views & model contracts

`EntityViews` (`src/view/EntityViews.js`) syncs entities by id every frame: enemies and projectiles are **pooled** per type / visual
key; regular enemies (not bosses, not stealth types) are drawn by `EnemyInstancer` (`src/view/EnemyInstancer.js`: the model is a
detached proxy posed as usual, each part copied into one InstancedMesh per type × part × material variant, whose sort sphere is
refreshed every frame; a stealth-hidden enemy draws its proxy); towers are rebuilt when `tier + branch` changes; zones get a generic disc + rim; the hero gets a selection ring; instanced
health bars (with shield fill). `enemyModel(id)`, `towerModel(id)`.

| Registry | Signature | Contract (`userData` hooks) |
|---|---|---|
| `TowerModels[towerId]` (`models/towerModels.js`, builders in `models/towers/*.js`) | `(tier, branch, def) => Object3D` | `turret` (rotation.y = -aim), `barrel` (recoil on −X), `muzzle` (Object3D at the barrel tip), `update(dt, tower, time)`, `onFire(tower)`, `disabledFx(disabled)`. ~0.85 tiles wide, base at y = 0, forward = local +X. |
| `EnemyModels[enemyId]` (`models/enemyModels.js`, per-world files `models/enemies/{vale,dunes,frost,crystal,void}.js`) | `(def) => Object3D` | faces +X, feet at y = 0, `update(dt, enemy, time)`, `height` (health-bar top), `setHidden(bool)` (stealth look), `reset(enemy)` (pooled reuse). Build geometry once per type (`shared()`), no per-instance state outside `reset`. |
| `HeroModels[def.model]` (`models/heroModels.js`, `models/heroes/*.js`) | `(def) => Object3D` | faces +X, ~0.9 tall, `update(dt, hero, time)` (accepts a partial `{ level, moving }` preview), `onAttack(hero)`; level parts at 5 and 10. |
| `ProjectileModels[visual.model]` (`models/projectileModels.js`, `models/heroes/projectiles.js`) | `(visual) => Object3D` | points along +X (oriented to velocity), pooled per `model|color|size`, spinning parts in a child group, `update(dt, p, time)`. |

Unknown ids fall back to generic models (`genericTower`, `genericEnemy`, `genericHero`, `orb`).

**Kits.** `materials.js`: `mat(color, opts) basic(color, opts) glow(color, intensity) shade shared(geo) clearMaterialCache()
disposeObject(obj, { materials })` (cached materials — never dispose individually). Tower kit (`models/towers/kit.js`): `Kit` (merges
static parts per group+material, cached per tower/tier/branch; `k.group() k.add() k.mesh() k.marker() k.instanced() k.finish()`), `geo G M setInst lvlOf pedestal
flasher`. Enemy kit (`models/enemies/kit.js`): `UNIT Builder build cached sh mix VC VCmetal VCglass GLOW ETHER AURA ghostOf mesh group
rig Look finish clamp damp` (merged vertex-coloured bodies, 3–7 draw calls per enemy). Hero kit (`models/heroes/kit.js`, re-exports the
enemy kit) adds `pivot glowMat auraMat tracker track swing levelParts finishHero walkLegs`; `heroes/humanoid.js` (`humanoid locomote`).
Style: flat-shaded low-poly, emissive accents (only emissive > ~1.0 blooms), glow parts never cast shadows.

### 12.5 FX system (`src/view/fx/`)

`Fx` (`fx/Fx.js`, `view.fx`) routes `game.fx(kind, data)` → `FxHandlers[kind](fx, data)` and plain game events →
`GameEventFx[type](fx, payload)`; per-frame modules are `FxModules` entries `{ name, init?(fx), update?(fx, dt), dispose?(fx) }` with
per-level state on `fx.state[name]`. Unknown kinds are ignored, so emitting is always safe. Modules load in `fx/index.js` order:
`Fx → effects (+ fxkit, statusFx, deathFx) → towerFx → enemyFx → heroFx → worldFx`; a later assignment to the same key wins.

Fx API: `fx.sparks` / `fx.smoke` (`Particles.emit({ x, y, z, count, color, color2?, size, life, speed, spread, spreadY, up, upBias, dir?,
cone, gravity, drag, grow, shape: 'soft'|'star'|'ring'|'chunk'|'plus'|'smoke'|'ember', spin, sphere, bright, fadeIn })`), `fx.text.spawn(x, y, z,
text, { color, size, life, rise, cls: ''|'dmg'|'crit'|'gold'|'combo'|'status'|'info'|'big', icon, html, glow, drift, stack })`,
`fx.addTransient(obj, life, update?(obj, t01, dt), { dispose, onEnd })`, `fx.spawn(kind, life, update?, opts)` (pooled `groundAdd
groundNorm bill fireball dome bubble rays ribbon`), `fx.after(seconds, fn)`, `fx.shake(amount)`, `fx.flashScreen(color, amount)`,
`fx.slowMo(seconds, scale)`, `fx.light(x, y, z, color, intensity, distance, life)` (high quality only), `fx.decals.add(x, z, radius, color,
kind 0 scorch|1 splat|2 patch, life, alpha)`, `fx.budget(cost)`, `fx.quality`, `fx.quiet` (menu backdrop: no words/banners),
`fx.settings`, `fx.game scene camera views map cam`. Exported helpers: `ring(fx, x, z, radius, color, life, y)`, `beam(fx, a, b, color,
width, life)`, `bolt(fx, points, color, life, jag)`, `yOf(e)`, `additiveMat(color, opacity)`; `effects.js` exports `explosion fireball flare
shockwave groundGlow crackle skyBolt muzzleFlash`; `deathFx.js` `enemyDeath bossDeath`; `statusFx.js` `applyVariant(model, key)`
(`flash flash2 frozen chill burn poison`); `fxkit.js` `rgb fxGeo KINDS MeshPool Ribbon jagged DecalLayer LightPool`.

**GameEventFx:** `effects.js` — `projectileHit enemyDamaged goldChanged towerBuilt towerUpgraded towerSold enemyLeaked bossSpawn
waveStart enemySpawn victory defeat` (+ fallbacks `heroLevelUp towerFired`); `deathFx.js` — `enemyKilled` (deaths, boss death
sequence, kill combos); `towerFx.js` — `towerFired` (per-tower muzzle effects); `heroFx.js` — `heroLevelUp heroAbility heroAttack spellCast`.

**FxModules:** `statusFx` (hit flash & status visuals), `towerBeams towerTrails towerAuras` (towerFx), `enemyFx` (EMP sparks,
regen/enrage motes, shield-break shatter), `heroZones heroAuras heroTrails spellGlobal` (heroFx), `worldWeather` (worldFx: biome
ambient particles, falls mist, rift sparks, core motes, weather events).

### 12.6 FX kinds

All kinds emitted by sim/content, their payload and the module that renders them (69 handlers; `beam` is available but unused).

| Kind | Payload | Emitted by | Handled in |
|---|---|---|---|
| `explosion` | `x y z radius color` | towers/common, bosses, heroes, crystal/frost/void events | effects |
| `nova` | `x z radius color` | world events | effects |
| `lightning` | `x z radius color` | stormStrike | effects |
| `shake` | `amount` | bosses, heroes, spells, events | effects |
| `text` | `x y z text color size` | enemies/util, economy, events | effects |
| `flash` | `x y z color size` | crystalBloom | effects |
| `beam` | `from to color width duration` | — | effects |
| `chain` | `points[] color width tower` | Tesla | effects + towerFx (wrapped) |
| `meteor` | `x z radius delay color` | Meteor spell, starfall | heroFx (overrides effects) |
| `heroStrike` | `hero x y z color style radius` | Hero (`instant`/`melee`), heroes | heroFx (overrides effects) |
| `portal` | `x z color radius duration kind` | riftStorm | worldFx (overrides effects) |
| `weather` | `type active intensity warning? duration? dirX? dirZ? x? z? zone?` | world events | worldFx — types `sandstorm blizzard gale bloom crystalBloom aurora darkness surge aetherSurge riftStorm voidSurge shardGale dustdevil` + generic fallback |
| `cone` | `x y z angle spread range color tower` | Flame | towerFx |
| `rail` | `from to color width hits tower` | Railgun | towerFx |
| `pull` | `x z radius color tower count` | Gravity Well | towerFx |
| `goldBurst` | `x z amount small? tower` | Mine, Prospector, Gold Rush | towerFx |
| `plague` | `x y z radius count` | plague status | towerFx |
| `quake` | `x z radius color` | Earthshaker impact | towerFx |
| `infernoBlast` | `x z radius` | inferno status | towerFx |
| `heal` | `x z radius color amount` | healAura | enemyFx (overrides effects) |
| `summon` | `x z color radius count enemy` | summon, bosses, riftStorm | enemyFx (overrides effects) |
| `blink` | `enemy from to color size` | blink, riftStorm | enemyFx (overrides effects) |
| `burrow` | `x z up size boss` | burrow | enemyFx |
| `freezeTowers` | `x z radius warn? delay? from duration towers enemy` | freezeTowers | enemyFx |
| `emp` | `x z radius duration towers quiet? color?` | empOnDeath, bombTowers | enemyFx |
| `shieldUp` | `enemy x y z color size big` | shields, crystalBloom | enemyFx |
| `warcry` | `x z radius color boss enemy` | warcry, phases | enemyFx |
| `bossMessage` | `enemy? x? z? name text color phase boss? worldEvent?` | bosses, world events (first occurrence) | enemyFx (DOM banner in `#fx-layer`, `.boss-banner`) |
| `bossPhase` | `enemy x z phase color size` | phases | enemyFx |
| `split` `stealGold` `adapt` `enrage` `dash` `phase` `reflect` `cleanse` `revive` `drop` `shell` `hydraHead` | see `src/content/enemies/*` (`revive.stage: 'fall'\|'rise'`, `phase.on`, `reflect.from/to`) | enemy abilities | enemyFx |
| `bomb` | `x y z tx tz radius delay` | bombTowers | enemyFx |
| `stormMark` | `x z radius delay color` | stormStrike | enemyFx |
| `telegraph` | `x z radius color duration follow` | crystalShield channel, crystalBloom, riftStorm | enemyFx |
| `heroChain` `tempest` `stormBolt` `earthshatter` `huntMark` `phoenixDive` `frostBurst` `implode` `voidBurst` `voidCurse` `mineDrop` | hero-specific (see `src/content/heroes.js`) | heroes | heroFx |
| `meteorImpact` `frostNova` `stormChain` `goldRush` `timeWarp` `overcharge` `healLight` `barricadeRise` `miasma` `arcaneSigil` `sentinelDrop` `sentinelLand` `blackHoleOpen` `blackHoleCollapse` | spell-specific (see `src/content/spells.js`) | spells | heroFx |

**Zone `visual.kind`s:** `napalm` (Napalm Mortar pools, Dragon's Maw ground fire — fire particles by towerFx), `tempest rubble volley
emberWake firestorm blizzard voidMine meteorTarget crater barricade miasma sentinel blackHole` (heroFx `heroZones`), `dustdevil`
(followed by worldFx), `thorns` and `warning` (generic disc only), `none` (radius-0 logic timers from `timedEffect`).
Every zone also gets EntityViews' generic disc + rim in `visual.color` (hero/spell zones pass a dimmed colour via `zv()`).

---

## 13. Settings & quality

`profile.settings` (`DEFAULT_SETTINGS`), changed through `app.setSetting(key, value)` (persists, emits `settingsChanged`, updates the
renderer and `view.fx.settings`):

| Key | Default | Effect |
|---|---|---|
| `masterVolume` `musicVolume` `sfxVolume` | `.8` `.5` `.8` | AudioEngine volumes |
| `muted` | `false` | mute all (Settings toggle, `M` in battle; survives volume slider changes) |
| `quality` | `'high'` | renderer tier + FX density (below) |
| `damageNumbers` | `true` | floating damage numbers & combo texts |
| `floatingGold` | `true` | floating bounty gold |
| `screenShake` | `true` | camera shake |
| `autoStartWaves` | `false` | HUD auto-calls each wave when its countdown starts |
| `difficulty` | `'normal'` | default difficulty for new battles |
| `tutorial` | `true` | level tip cards |
| `screenFlash` | `true` | Settings "Screen flashes": `false` disables full-screen flashes, damage pulses, sky lightning and chromatic kicks |
| `fxLights` | `true` | Settings "Light flashes": `false` disables the pooled point-light flashes from explosions (high quality) |

| Quality | Renderer | FX |
|---|---|---|
| `low` | no post-processing, no shadows, DPR 1 | particle density 0.45, ambient weather 0.4, no FX lights |
| `medium` | half-res bloom, grade, FXAA, shadow map every 2nd frame, DPR ≤ 1.25 | density 0.75, weather 0.7, no FX lights |
| `high` | full bloom, grade, 4× MSAA target, shadows, DPR ≤ 1.5 | density 1, weather 1, 2 pooled point lights |

**Requested vs effective quality.** The saved setting is what the player asked for; `renderer.quality` is what runs and can be
lower: a session override (`?quality=low|medium|high` in the URL, `app.qualityOverride`, never saved; picking a quality in Settings
saves the choice and removes the parameter from the address bar, so a reload keeps it), a capability cap (`renderer.qualityCap`,
e.g. no float colour buffers → Low) or a failed framebuffer check. Views and FX density follow the effective quality
(`app.viewSettings()`). The self-check and repeated context losses lower the *saved* setting (one step, with a toast), so the next
launch starts where it works; during a `?quality=` session they lower only the session (and rewrite the parameter), never the
saved setting. Settings shows the reason under the Quality buttons (both when a `?quality=` link asks for more than the device
can run: "From the link: High, for this visit only. This device can't run the glow effects, so Low is used."), and the buttons
and hint follow every `qualityChanged` (automatic step-downs and caps included).

**Graphics info** (Settings > Graphics info, `src/ui/screens/graphicsInfo.js`): GPU vendor/renderer, WebGL version, requested /
effective quality and cap reason, pixel ratio, canvas and drawing-buffer size, MSAA samples, float-buffer support, firewall,
context-loss / self-check counters with the last check (and the quality it ran at: on Low or while the context is lost the check
is off and an earlier problem is shown as history), the probe read failures (the last one, and why the self-check turned itself
off, shown as "off (it couldn't read its results on this device)"), and the recent `app.diag` errors and events. The summary uses player words
(capitalised qualities, "black picture" / "corrupted picture"); the report keeps the raw values. "Copy" uses the Clipboard API,
then `execCommand('copy')`, then selects the text for manual copying with a hint for the input type (long-press on touch, ⌘C on
Apple keyboards, Ctrl+C otherwise). `graphicsReport(app)` builds the plain-text report.

---

## 14. Tools

All tools run from the repo root. Node tools import the headless layers directly; browser tools need Playwright with Chromium
resolvable from Node (not a project dependency) and start their own Vite server.

| Tool | Usage | What it does / exit code |
|---|---|---|
| `tools/check.mjs` | `node tools/check.mjs` (`npm run check`) | validates towers, enemies (abilities, splits, summons, immunities), levels (paths, terrain, waves, lanes, events, pools), heroes, spells, upgrades, achievements, `Profile.load({storage:null})`; smoke-runs every level 10 s with a hero and 3 spells. Prints counts + `OK`; exit 1 on errors |
| `tools/simulate.mjs` | `node tools/simulate.mjs <levelId[,levelId] \| w1..w5 \| all \| endless \| daily \| random \| random1..5> [--runs 3] [--skill 0.8] [--difficulty casual\|normal\|veteran] [--heroic] [--loadout progress\|fixed] [--hero progress\|auto\|none\|<id>] [--spells progress\|a,b,c] [--stars none\|low\|mid\|high\|r<x>\|<n>] [--hp 1] [--jobs N] [--maxTime 2400] [--waves 30] [--seed 0] [--endless] [--verbose] [--json file]` (`npm run sim`) | headless AutoPlayer balance runs in worker threads (run r: seed `1000 + (r + seed)·7919`). Default loadout `progress`: the heroes (cycled per run) and 3 best spells unlocked by that level; `--stars` buys star upgrades with the stars a player would have earned by then; `--heroic` plays each level's challenge (warns on levels without one); `wN --endless` plays world N's endless map, endless runs stop after `--waves`; `--hp` scales enemy health. Prints win/stars/lives/wave per level. Unknown, repeated or incomplete options and unknown levels/difficulties/heroes/spells/star budgets exit 1. Exports `modsFor buyUpgrades progressAt heroesAt spellsAt playOne` |
| `tools/enemies-test.mjs` | `node tools/enemies-test.mjs [--verbose]` | one check per ability, summon/split wave bookkeeping, integration level with every enemy & boss that must reach `won`; exit 1 on failure |
| `tools/towerbench.mjs` | `node tools/towerbench.mjs [--smoke \| --dps [towerId]]` | every tower × tier/branch on w1l1's map with every tower available (no exceptions, effect > 0, `describe()` returns string[]), 17 mechanics checks, DPS-per-gold table (single/crowd/armor/air/stream); exit 1 on failure |
| `tools/heroes-test.mjs` | `node tools/heroes-test.mjs [--verbose]` | every hero (attacks, passive, ability, levelling, describe) and spell on a running wave + stress run; prints `OK`, exit 1 on failure |
| `tools/test-meta.mjs` | `node tools/test-meta.mjs [--verbose]` | Profile load/migrate/validate/import/export/results, upgrade data & caps, achievements end-to-end with real AutoPlayer games (localStorage mock); exit 1 on failure |
| `tools/audio-test.mjs` | `node tools/audio-test.mjs [--port 5230] [--quick] [--verbose] [--only sfx,music,realtime,level]` | browser: unlock, renders every SFX and track offline (silence/clipping), realtime playback, a 3× level with a boss; prints `AUDIO OK`, exit 1 on failure/page errors |
| `tools/shot.mjs` | `node tools/shot.mjs [--port 5173] [--out screenshots/shot.png] [--wait 2500] [--eval "<js>" \| --evalFile f.js] [--then "<js>" --wait2 2000 --out2 screenshots/b.png] [--size 1400x850] [--mobile]` | headless Chromium (SwiftShader WebGL, ~15 fps): runs `--eval` with `app = window.__app`, screenshots, reports fps; exit 1 with `=== PAGE ERRORS ===` on console errors, 2 on driver errors |
| `tools/bloom-check.mjs` | `node tools/bloom-check.mjs [--port 5173] [--size 1280x720] [--dpr 1.5] [--seconds 25]` | browser: the bloom firefly limits (§12.1) on Medium and High, attract-mode w1l3 and w5l3 frames. Bright-pass energy with / without the limits on the same frame must stay ≥ 0.97 (real glow kept), and with 0.5 % of the scene pixels set to +60000 before the bloom the limits must remove ≥ 95 % of the energy the garbage adds; prints `BLOOM OK`, exit 1 on a failed check or page errors |

Example: `node tools/shot.mjs --port 5441 --out screenshots/w3.png --wait 4000 --eval "app.ui.play('w3l2', {}); app.game.gold = 5000; app.game.callNextWave(); app.setSpeed(3)"`.
`screenshots/` is git-ignored.

---

## 15. Conventions & recipes

- No new npm dependencies (three is the only runtime dependency). Keep `npm run build`, `node tools/check.mjs` and the test tools
  green and the browser console error-free (`tools/shot.mjs` exits 1 on console errors).
- Performance budget: 200+ enemies and 60 towers at 60 fps on a mid laptop. Pool and instance; no per-frame allocations in hot
  loops (reuse scratch objects; content helpers are written allocation-free).
- Every tower/branch, enemy, hero, spell, upgrade and achievement needs a readable `desc` — Codex, tooltips and intro cards show them.
- Content never reads the view; the view never mutates the sim; all randomness in sim/content/data is seeded.

**Add a tower:** data in `towers.js` (+ `TOWER_ORDER`, unique `hotkey`) → behaviour in `src/content/towers/` (register in
`towers/index.js`, implement `describe`) → model in `src/view/models/towers/` + `TowerModels` → optional fx in `towerFx.js` and sound
in `GameAudio` (`FIRE` maps) → add it to levels' `towers` → `node tools/towerbench.mjs`, `node tools/check.mjs`.

**Add an enemy:** data in `enemies.js` (`world threat desc counter`) → abilities in `src/content/enemies/*.js` (+ `ABILITY_INFO` in
`src/ui/glossary.js`, icon in `ENEMY_ICONS`) → model in `src/view/models/enemies/<world>.js` → waves / pools →
`node tools/enemies-test.mjs`.

**Add a level:** append to `worldN.js` (`campaign()` or `mapLevel()`), set `towers`, `waves`, `challenge`, `tips`, `events` →
`node tools/check.mjs` → `node tools/simulate.mjs <id> --runs 6` (try `--skill 0.6` and `--difficulty veteran` too).

**Add a world event:** register in `src/content/worldEvents/<world>.js` with `cycleEvent` or `tickCycle`, emit `worldEvent` + the
first-time `bossMessage` via `announce`, restore any global state (`rangeMul`) exactly, use `fx weather { type }` for visuals
(worldFx falls back to a generic storm for unknown types).

**Add a hero / spell:** `HeroDefs`/`SpellDefs` in `src/content/heroes.js`/`spells.js` (+ `HERO_ORDER`/`SPELL_ORDER`), model in
`src/view/models/heroes/` + `HeroModels`, visuals in `heroFx.js` → `node tools/heroes-test.mjs`.

**Add an fx kind:** emit `game.fx('kind', { ... })` from content, add `FxHandlers.kind` in your fx module, optionally a sound in
`FX_SOUNDS` (`src/audio/GameAudio.js`), and list it in §12.6.

---

## 16. Known gaps

Facts about the merged code that contributors should know (not necessarily bugs):

- `App.startLevel` reads `profile.data.heroes.selected` / `spells.equipped` directly when `heroId`/`spells` are not passed (the UI
  always passes them); `profile.selectedHeroId()` / `equippedSpells()` validate unlocks.
- Only GameAudio consumes the `worldEvent` game event (warn / start sounds); banners come from fx `bossMessage`.
- `stats.maxCombo` is never written by the sim (kill combos are a view effect in `deathFx.js`); the railgun's `pierceLine: true`
  stat is a data marker; `Projectile.pierce` is stored but not consumed by `bullet`.
- Zones of kind `thorns` and `warning` only get the generic disc + rim.
- The AutoPlayer only parks the hero (no micro), never sells or re-targets and plays poorly with bans, so bot results on such
  Heroic challenges understate what a human can do.
- Graphics robustness: the self-check only runs with post-processing (medium / high); Low draws straight to the canvas and
  has nothing to fall back to. On a device whose async readback fails or never completes it turns itself off after three
  probes (no quality change), so such a device has no automatic black-screen fallback. It catches a frame that is (almost) entirely black or non-finite, not partial corruption
  (a single NaN-black object, wrong colours) and not a white-out (the firewall's `HDR_CEIL` clamp and bright-pass limits are
  what prevent one; a dense field of large finite garbage can still brighten the bloom, and so can isolated finite garbage
  of ~12-48 per scene pixel, which reads like a plausible peak and gets the bright-pass floor; no source of either is known). The firewall turns NaN pixels black, so a shader that still produces NaN shows
  as black specks instead of a black screen. Headless Chromium uses SwiftShader, which returns `|x|^y` for a negative
  `pow` base; the Direct3D behaviour is only reproduced by the shader-source emulation in the verification scripts, so new
  shaders must follow the §12.1 rule by inspection. Context loss is tested with `WEBGL_lose_context`, not a real driver
  reset. The capability caps are not re-raised when a restored context reports better capabilities.
