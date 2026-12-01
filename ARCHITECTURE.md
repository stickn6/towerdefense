# Aether Bastion — Architecture & Contracts

A 3D low-poly tower defense game: **Vite + three.js, vanilla ES modules, no other runtime deps.**
Floating sky-islands across 5 worlds; the player defends the **Aether Core** against the Hollow swarm
with 13 upgradeable/branching towers, a leveling hero, active spells, and star-based meta progression.

```
npm run dev            # vite dev server
npm run build          # production build (must stay green)
node tools/check.mjs   # data integrity + registry wiring + smoke-run every level (must print OK)
node tools/simulate.mjs <levelId|w1..w5|all|endless> [--runs 3 --skill 0.8 --verbose]   # headless balance bot
node tools/shot.mjs --port 5199 --out screenshots/x.png --eval "<js using window.__app>" [--then "<js>" --out2 ...]
                       # headless Chromium (SwiftShader WebGL) screenshot + console-error report (exit 1 on errors)
```

## 1. Layering (the most important rule)

```
src/core/      EventBus, RNG, utils                         (no deps)
src/sim/       THE SIMULATION — pure logic. No DOM, no three.js, no window. Runs in Node.
src/data/      Plain data: towers, enemies, worlds, levels, daily. Imports only sim/core helpers.
src/content/   Behaviour plugins (tower behaviours, enemy abilities, heroes, spells, world events).
               Imports sim + data only. Registered via side-effect imports in src/content/index.js.
src/view/      three.js rendering. Reads sim state; NEVER mutates sim state (except via public Game API calls
               made by Interaction in response to player input).
src/ui/        DOM UI (menus, HUD). Talks to App + Game public API.
src/audio/     WebAudio procedural sound. Listens to events.
src/meta/      Profile (save), star upgrades, achievements.
src/App.js     Shell: renderer, loop, level lifecycle, menu backdrop.
tools/         Node/Playwright tooling.
```

`src/sim`, `src/data`, `src/content` **must stay headless** (tools/check.mjs and tools/simulate.mjs import them in Node).
Use `game.rng` (seeded) for all randomness in sim/content — never `Math.random()` there. View/UI/audio may use Math.random.

## 2. Coordinates & time

- Sim works in **tile units**: tile `(i, j)` spans `x∈[i,i+1], z∈[j,j+1]`, centre `(i+.5, j+.5)`. `y` = height (ground 0).
  Three.js world units == tile units, same axes (row 0 at the top of the screen with the default camera).
- Flying enemies travel at `FLY_HEIGHT` (1.55). Ground hit height ≈ 0.35.
- Angles: sim yaw = `Math.atan2(dz, dx)`. three.js `rotation.y = -yaw` for a model facing local +X.
- Fixed timestep `SIM_DT = 1/60`. App runs N sim steps per frame (`speed` 1x/2x/3x). Speeds are tiles/sec, durations seconds.

## 3. Game (src/sim/Game.js) — public API

State: `enemies[] towers[] projectiles[] zones[] hero spellbook waves grid paths[] flyPaths[] gold lives maxLives state('ready'|'playing'|'won'|'lost') time mods stats level mode rangeMul availableTowers result`.

```js
game.callNextWave()                      // start (state ready->playing) or call next wave early (bonus gold)
game.canBuild(type, tx, tz) -> {ok, reason}   game.build(type, tx, tz) -> Tower|null
game.upgrade(tower, branch?)  game.sell(tower)  game.setTargeting(tower, mode)  game.towerAt(tx,tz)  game.towerCost(type)
game.castSpell(slot, x, z)  game.moveHero(x, z)  game.heroAbility(x, z)
// for content code:
game.spawnEnemy(defId, {lane, wave, hpMul, dist, parent})   // pass wave: parent.wave for summons/splits!
game.damageEnemy(e, amount, type, source, flags)            // armor/resist/abilities/shield applied
game.hitEnemy(e, hitSpec, mul)  game.dealHit(hitSpec, x, z, target)   // HitSpec below
game.applyStatus(e, id, params, source)   game.removeStatus(e, id)   game.healEnemy(e, n)   game.killEnemy(e, source)
game.enemiesInRadius(x, z, r, {air, ground, includeHidden, minRange, exclude})
game.findTarget(x, z, range, {air, ground, mode, minRange})  game.findTargets(..., {count, exclude})
game.predictEnemyPos(e, seconds)  game.randomEnemy(filter)
game.spawnProjectile(spec)  game.addZone(spec)  game.disableTower(tower, seconds)
game.addGlobalBuff({damage, range, rate, crit, filter?, id?}, seconds)   // timed buff on all towers (spells/events)
game.addGold(n, reason, from)  game.addLives(n)
game.emit(type, payload)  game.on(type, fn) -> off      game.fx(kind, data)  // visual-only event
```

**HitSpec** `{ damage, type, splash?, splashFalloff?, crit?, critMul?, armorPierce?, statuses?: [{id, chance?, ...params}], bonus?: {flying, ground, boss, armored, shielded}, execute?, air?, ground?, source?, onHit?(enemy, dealt, game) }`
Damage types: `physical fire ice lightning poison arcane true`. Physical is reduced by `armor` (0..0.9, minus shred/armorPierce); others by `resist[type]` (-1..0.95).

**Statuses** (src/sim/statuses.js, registry `StatusTypes`): `slow{power,duration} stun{duration} freeze{duration} burn{dps,duration} poison{dps,duration,maxStacks} shred{amount,duration} vulnerable{amount,duration} reveal{duration} haste{power,duration} regen{hps,duration}`.
Enemy per-tick modifiers reset every tick: `speedMul dmgTakenMul armorMod stunned brittle`. Persistent: `untargetable` (burrowed — immune to everything), `revealedUntil`, `stealth`, `shield/maxShield`.

**Zones**: `game.addZone({x, z, radius, duration, interval, air, ground, source, visual:{kind, color}, onTick(zone, inside, game), onEnemy(e, zone, game), update(zone, dt, game), onEnd})` — napalm, frost fields, spell areas. Rendered generically (disc + ring in visual.color).

**Events** (`game.on`): `gameStart waveStart{index,wave,early,bonus} waveCleared{index,bonus} enemySpawn{enemy} enemyKilled{enemy,source,gold} enemyLeaked{enemy} enemyDamaged{enemy,amount,type,crit} (crit/showNumber only) bossSpawn{enemy} statusApplied{enemy,id} shieldBroken{enemy} towerBuilt{tower,cost} towerUpgraded{tower} towerSold{tower,refund} towerFired{tower,target} towerTargeting towerDisabled{tower,seconds} globalBuff{buff,duration} projectileHit{projectile,x,y,z,target} zoneSpawn{zone} goldChanged{gold,delta,reason,from} livesChanged{lives,delta} spellCast{id,def,x,z} heroAttack heroAbility{hero,x,z} heroLevelUp{hero,level} heroMove actionFailed{action,reason} victory/defeat/gameOver{result} fx{kind,...}`.

## 4. Registries (src/sim/registry.js)

| Registry | Key | Implemented in |
|---|---|---|
| `TowerBehaviors` | `def.behavior` | src/content/towers/*.js (core `projectile` in src/sim/towerHelpers.js) |
| `EnemyAbilities` | ability id | src/content/enemies/*.js |
| `StatusTypes` | status id | src/sim/statuses.js (+ new ones in content) |
| `ProjectileTypes` | `bullet arc missile` + custom | src/sim/Projectile.js (+ content) |
| `WorldEvents` | `level.events[].id` | src/content/worldEvents/*.js (one file per world) |
| `HeroDefs` / `SpellDefs` | id | src/content/heroes.js / spells.js |

Signatures are documented at the top of registry.js. Tower helpers: `acquireTarget aimAt makeHit fireAt muzzlePos validTarget canHitAir canHitGround projectileVisual` (src/sim/towerHelpers.js).

## 5. Data formats

### Tower (src/data/towers.js)
```js
{ id, name, role, desc, icon(emoji), color, behavior, damageType, targets:{ground, air}, muzzleHeight, hotkey,
  defaultTargeting?, limit?, visual?:{projectile:{model,color,size,trail}},
  tiers:[{cost, name, stats:{...}} x3],             // full stat block per tier
  branches:{ a:{name, desc, cost, stats, visual?}, b:{...} } }   // merged over tier-3 stats
```
Progression: build tier1 → tier2 → tier3 → choose branch a|b (level 4). `tower.stats` is recomputed every tick
(mods → node bonus → buffs). Common stats: `damage range rate dps splash splashFalloff minRange crit critMul armorPierce
statuses multishot projectile projectileSpeed pierce bonus execute`; behaviours may define their own (chains, cone, pull, income...).
Support behaviours set `other.buffs.{damage, range, rate, crit}` (multipliers, crit additive) in `applyBuffs()`.

### Enemy (src/data/enemies.js)
```js
{ id, name, desc, world, hp, speed, armor, resist:{type:frac}, shield?, bounty, lifeCost?, size, color,
  flying?, stealth?, boss?, immune?:[statusIds], ccResist?, xp?, threat?, abilities?:[id | {id, ...params}] }
```

### Level (src/data/levels/worldN.js)
```js
{ id:'w1l3', world:0, index:2, name, desc, size:[w,h],
  paths:[ [[x,z],...] , ... ],     // tile-index waypoints, axis-aligned segments; endpoints may be 1 tile off-grid
  flyPaths?:[...],                 // default: straight line start->end of each path
  terrain?:[ 'rows...' ],          // optional ASCII: . grass  ~ water  ^ rock  T tree  x decor  * power node  ' ' void
  nodes?, water?, blocked?, decor?: 0.05,
  startGold, lives, towers:[ids available], waveDelay?, heroStart?:[x,z],
  waves:[ ['12 scuttler /0.8', '4 brute /2 +6 @1'], {g:[...], bonus, name, message, hpMul} ],
  events?:[ 'sandstorm' | {id, ...params} ], modifiers?: modSpec,
  challenge?:{ name, desc, modifiers: modSpec },   // "Heroic" mode, +1 star
  tips?:[strings], endless?, enemyPool?, bossPool?, hidden? }
```
Wave group DSL: `"<count> <enemyId> [/interval] [+delay] [@lane|@*] [*hpMul]"`.

### modSpec (src/sim/mods.js)
Plain object applied to `game.mods`: numbers multiply (`enemyHp: 1.2`), additive keys add (`startGold, lives, interest, maxTowers`),
maps multiply per key (`towerDamage: {all: 0.9, cannon: 1.2}`), arrays concat (`bannedTowers`), `noSell/sellRatio` assign,
caps keep the lowest value (`livesCap: 5`: "Only 5 lives" whatever the difficulty and star upgrades; starting lives =
`computeMaxLives(level, mods)`). Every key must exist in `defaultMods()` (tools/check.mjs).

### Hero (src/content/heroes.js) / Spell (src/content/spells.js)
See doc comments in src/sim/Hero.js and src/sim/SpellBook.js. `unlock?: {level}|{stars}|{achievement}` checked via `profile.isUnlocked()`.

### World (src/data/worlds.js)
`{ id, index, name, subtitle, desc, icon, theme:{skyTop skyBottom fog fogDensity grass grass2 path path2 cliff cliffDark rock water foliage foliage2 trunk accent sun sunIntensity ambient ambientIntensity decor:[names] weather music}, enemyPool, bossPool }`

## 6. View contracts

- **Models** (pure functions returning Object3D; see headers): `TowerModels[id](tier, branch, def)`,
  `EnemyModels[id](def)`, `ProjectileModels[visual.model](visual)`, `HeroModels[def.model](def)`, `DecorBuilders[name](theme, rng)`.
  Use `mat()/glow()/basic()` from src/view/materials.js (cached). Cache geometries per type (`shared()`); enemy &
  projectile models are POOLED and reused. Low-poly flat-shaded style, emissive accents (bloom picks up emissive > ~0.8).
- **EntityViews** syncs entities by id each frame; calls `model.userData.update(dt, entity, time)`; turrets via
  `userData.turret` (rotation.y = -aim), recoil via `userData.barrel`, `userData.onFire(tower)`.
- **FX**: `game.fx(kind, data)` → `FxHandlers[kind](fx, data)`; plain game events → `GameEventFx[type](fx, payload)`.
  Per-frame effects (weather, status visuals): push `{name, init(fx), update(fx, dt), dispose(fx)}` into `FxModules`
  (keep per-level state on `fx.state[name]`).
  Register in your owned module under src/view/fx/ (imported by src/view/fx/index.js). Helpers: `fx.sparks.emit()`,
  `fx.smoke.emit()`, `fx.text.spawn()`, `fx.addTransient(obj, life, update)`, `fx.shake()`, exports `ring beam bolt yOf additiveMat`.
  **FX kinds in use** (handlers should exist for each): `explosion{x,y,z,radius,color}` `nova{x,z,radius,color}`
  `beam{from,to,color,width,duration}` `chain{points:[{x,y,z}],color}` `lightning{x,z,radius,color}` `shake{amount}`
  `text{x,y,z,text,color,size}` `meteor{x,z,radius,delay,color}` `heroStrike{x,y,z,color}` `cone{x,y,z,angle,spread,range,color}`
  `flash{x,y,z,color,size}` `heal{x,z,radius}` `summon{x,z,color}` `blink{from,to,color}` `burrow{x,z,up:boolean}`
  `freezeTowers{x,z,radius}` `emp{x,z,radius}` `shieldUp{enemy}` `warcry{x,z,radius}` `pull{x,z,radius}`
  `rail{from,to,color}` `weather{type,active,intensity}` `portal{x,z,color}` `goldBurst{x,z,amount}`.
  Unknown kinds are ignored silently, so emitting is always safe.
- **Interaction** (src/view/Interaction.js): `setMode('build', towerId) | setMode('spell', slot) | setMode('heroAbility') | cancel() | select(entity) | click(x,z)`;
  emits on app.bus: `selectionChanged modeChanged hoverChanged toast`.
- **GameView** exposes `scene camera map views fx interaction cameraController toScreen(x,y,z)`.

## 7. App / UI / Meta

- `app.startLevel(levelId, {difficulty, heroic, mode, heroId, spells, extraMods, seed, dailyKey, level})`, `app.restartLevel()`,
  `app.exitLevel()`, `app.setSpeed(n)`, `app.setPaused(b)`, `app.togglePause()`, `app.setSetting(k, v)`, `app.startBackdrop()`.
  `app.game`, `app.view`, `app.profile`, `app.audio`, `app.ui`, `app.achievements`, `app.bus`, `app.levelOpts`, `app.lastResult`.
- App bus events: `levelStarted{game,view,opts} levelExited gameResult{result,progress,ctx} pauseChanged speedChanged settingsChanged achievement{def}` + Interaction events.
- `Profile` (src/meta/Profile.js): settings, stars, unlocks (`isWorldUnlocked isLevelUnlocked isUnlocked nextLevel`),
  upgrades (`UPGRADES` in src/meta/upgrades.js; `buyUpgrade canBuyUpgrade availableStars`), `buildMods(level, opts)`,
  `recordResult(result, ctx)`, `markSeen(kind,id)/hasSeen`, endless bests, daily records, stats, export/import.
- Daily challenge: `generateDaily(dateKey)` in src/data/daily.js → `{level, mutators, extraMods}`; start with
  `app.startLevel(level.id, {level, mode:'daily', dailyKey, extraMods})`.
- UI uses plain DOM (`h()` in src/ui/dom.js), styles in src/ui/*.css. `window.__app` is exposed for tools/tests.

## 8. Conventions

- No new npm dependencies without strong reason (three is the only runtime dep).
- Keep `npm run build`, `node tools/check.mjs` green and the browser console error-free.
- Performance budget: 200+ enemies and 60 towers on screen at 60fps on a mid laptop. Pool/instance; avoid per-frame allocations in hot loops.
- Every enemy/tower/hero/spell must have a readable `desc` — the Codex and tooltips show them.
