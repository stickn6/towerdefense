# Aether Bastion

**A 3D low-poly tower defense on floating sky-islands.** The Hollow swarm is marching on the last Aether Core.
Raise towers along winding island roads, specialize them, send your hero into the fray, call down spells — and hold
the line across five shattered worlds.

Built with **three.js + Vite** in plain JavaScript (no framework, no other runtime dependency). There are no art or audio
asset files: the low-poly models, procedural islands and skies, particle effects, synthesized sound effects and generative
music are all made in code. It runs in the browser on desktop, tablet and phone, and needs no network once loaded.

---

## Features

### 13 towers · 26 specializations · 65 forms
Every tower has three tiers and then splits into one of **two specializations**, each with its own mechanic and
its own 3D model (5 looks per tower):

| Tower | Role | Specializations |
|---|---|---|
| 🏹 Ballista | fast single target, hits air | Repeater (volleys at 3 targets) · Marksman (extreme range, crits, armor pierce) |
| 💣 Cannon | splash, ground only | Cluster Bombard (7 bomblets) · Shrapnel Howitzer (armor shred) |
| ❄️ Frost Spire | slows, hits air | Glacial Prison (freezes) · Blizzard Obelisk (permanent slowing blizzard) |
| ⚡ Tesla Coil | chain lightning, hits air | Storm Conductor (arcs through 9 enemies) · Overcharger (stunning bolts) |
| 🔥 Flame Brazier | short-range fire stream | Inferno Core (chain-reaction explosions) · Dragon's Maw (scorched ground) |
| 🎯 Mortar | huge-range artillery | Napalm Mortar (burning pools) · Earthshaker (stunning shockwaves) |
| 🔆 Prism Lens | ramping beam, hits air | Refractor (three beams) · Solar Lance (ramps to ×6 — bane of bosses) |
| 🧪 Venom Hive | stacking poison, hits air | Plague Pit (contagious poison) · Acid Sprayer (melts armor) |
| 💰 Aether Mine | economy | Treasury (interest) · Prospector (kill bounty) |
| 🔮 Arcane Beacon | support, reveals stealth | War Banner (damage & fire rate) · Seer's Eye (range, crit, vulnerability) |
| 🔫 Railgun | line-piercing sniper, hits air | Annihilator (executes) · Gauss Array (triple barrel) |
| 🌀 Gravity Well | pulls enemies back, slows | Singularity (captive black hole) · Time Distorter (slow field + faster towers) |
| 🚀 Skyhammer Battery | homing missiles, ×2 vs air | Swarm Pod (8 mini-missiles per salvo) · Doomsday Silo (one enormous warhead) |

Ground-only and anti-air towers, five targeting modes, power nodes that boost the towers built on them,
non-stacking buff auras, economy towers and hitscan rails — every enemy type has a counter.

### 44 enemies, 7 bosses
- **36 regular enemies** spread over five worlds, plus the Hydra's severed heads — flyers, stealth units, shields,
  armor, burrowers, splitters, healers, cloakers, gold thieves, tower-disabling saboteurs and bombers, mirror knights
  that reflect hits, shell-withdrawing tanks, revenants that rise again, and more (**27 enemy abilities**).
- **7 multi-phase bosses**: Thornback Behemoth, Dune Wyrm, Rime Colossus, Prismatic Titan, Stormwing Roc,
  Abyssal Hydra and The Void Herald — each with scripted phases, telegraphed attacks on your towers and a cinematic death.
- A Codex bestiary that fills in as you meet each enemy, with resistances, abilities and counter tips.

### Campaign, Endless, Daily & Random maps
- **30 hand-built campaign levels** in **5 worlds** — Verdant Vale, Sunscorch Dunes, Frostpeak Reach, Crystal Hollows and
  The Shattered Void — with 10 to 25 waves, one to four lanes, crossings, bridges over the void and a boss finale per world.
- **Heroic mode** for every level, unlocked with 3 stars: a hand-tuned challenge (banned towers, tower limits, tougher or faster
  enemies, no selling, stormier world events...) worth a bonus star.
- **3 difficulties**: Casual, Normal, Veteran. Up to 3 stars per level.
- **5 endless maps** with procedural themed waves (Swarm, Sky Raid, Armored Column, Shadow Ambush...), elite modifiers,
  champions and a boss every 10 waves.
- **Daily Challenge**: the same generated island for every player each (UTC) day, with 2–3 of **18 mutators**.
- **Random Map**: a seeded island generator — pick a biome and a seed and play a brand-new battlefield.
- **13 world events** that change the battle: gales, thorn blooms, sandstorms, dust devils, blizzards, auroras, avalanches,
  darkness with Aether Surges, crystal blooms, shard gales, rift storms, starfall and void surges.

### Heroes, spells & progression
- **6 heroes** — Kael the Stormcaller, Brann Stoneheart, Lyra Swiftwind, Seraphine the Ashen Phoenix, Ysolde Frostweaver and
  Vex the Voidwright — each with a unique attack, passive and active ability, levelling to 10 within a battle with perks along the way.
- **12 spells** (equip 3): Meteor Strike, Frost Nova, Chain Storm, Gold Rush, Aether Barricade, Healing Light, Miasma,
  Time Warp, Aether Overcharge, Arcane Barrage, Skyguard Sentinel and Black Hole.
- **38 star upgrades** in 5 categories (Economy, Defense, Towers, Spells, Hero) — a 198-star tree when only 141 stars exist,
  so every build is a choice.
- **63 achievements** in 8 categories, including 4 secret ones and 21 bonus stars.
- Lifetime records, campaign table, endless bests and daily history; save export/import codes.

### Presentation
- Procedural floating islands per biome: bevelled tiles, layered cliffs, sunken roads, waterfalls and sandfalls, bridges,
  32 decoration types, distant scenery, sky domes with sun, stars, auroras and cloud seas.
- Particle effects, decals and screen effects for every tower, enemy ability, hero, spell and weather event; bloom, colour
  grading and FXAA with **3 quality levels**.
- **124 synthesized sound effects** and **6 generative music tracks** whose layers intensify with waves and bosses — all WebAudio,
  no sample files.
- A complete DOM UI: animated menus over a live 3D backdrop, rich tooltips, 3D portraits, wave previews, boss bars,
  tutorial tips, keyboard shortcuts and touch support (tap, long-press tooltips, pinch zoom).

---

## Getting started

Requires **Node.js 20.19+ or 22.12+** (Vite 8) and a WebGL-capable browser.

```bash
npm install
npm run dev        # dev server at http://localhost:5173 (also reachable on your LAN)
npm run build      # production build into dist/ (relative paths: host it from any folder)
npm run preview    # serve the production build locally
```

### Developer tools

| Command | Purpose |
|---|---|
| `node tools/check.mjs` (`npm run check`) | validate all data and registries, smoke-run every level — prints `OK` |
| `node tools/simulate.mjs <levelId\|w1..w5\|all\|endless\|daily\|random> [--runs N --skill 0..1 --difficulty casual\|normal\|veteran --heroic --hero progress\|auto\|none\|id --spells progress\|a,b,c --stars none\|low\|mid\|high\|r<x> --verbose]` (`npm run sim`) | headless balance simulation with the auto-player bot (all options in the file header; unknown options exit 1) |
| `node tools/enemies-test.mjs` | enemy & ability test suite |
| `node tools/towerbench.mjs [--smoke \| --dps [towerId]]` | tower smoke tests, mechanics checks and DPS-per-gold table |
| `node tools/heroes-test.mjs` | hero & spell tests |
| `node tools/test-meta.mjs` | profile, upgrades and achievements tests |
| `node tools/audio-test.mjs --quick` | audio test in headless Chromium |
| `node tools/shot.mjs --out screenshots/x.png --eval "app.startLevel('w1l1')"` | headless screenshot + console-error check |
| `node tools/bloom-check.mjs` | bloom regression check in headless Chromium (glow kept, garbage stopped) |

The three browser tools need [Playwright](https://playwright.dev) with Chromium available to Node (it is not a project
dependency). In the browser console, `window.__app` exposes the running app. See [ARCHITECTURE.md](ARCHITECTURE.md) §14 for every option.

### Troubleshooting

- **Black or frozen picture.** Open **Settings > Graphics** and pick **Medium** or **Low**, or start once with
  `?quality=low` in the address bar (for example `http://localhost:5173/?quality=low`). The URL override applies to that
  session only and doesn't change your saved setting (picking a quality in Settings replaces it and saves it). The game also
  checks its own output: if the picture stops rendering correctly it lowers the quality one step by itself and tells you.
- **"WebGL 2 is not available".** Turn on hardware acceleration in the browser settings, update the graphics driver or the
  browser, or try another browser. Remote desktops and some virtual machines don't expose WebGL 2.
- **"Graphics device reset".** The GPU driver restarted (driver update, sleep, too many tabs using the GPU). The battle waits
  and continues when the device is back. If it doesn't come back, use **Reload** or **Reload on Low quality**. Two resets
  within a few minutes lower the quality one step.
- **Reporting a graphics problem.** **Settings > Graphics info** shows the GPU, the quality that is actually running (and why
  it may be lower than the one you picked), and recent errors. Its **Copy** button puts the full report on the clipboard.

---

## Controls

| Input | Action |
|---|---|
| `1`–`9`, `0`, `-`, `=`, `B` | pick a tower to build |
| Left click | build · select a tower or the hero · move the selected hero · aim a spell |
| Shift + click | keep building the same tower |
| Right click / `Esc` | cancel · deselect · (`Esc` again) pause menu |
| `Z` `X` `C` | cast spell 1 / 2 / 3 |
| `R` | hero ability · `H` select hero (press again to focus the camera) |
| `U` | upgrade the selected tower · `T` cycle targeting · `Delete` sell |
| `N` | start / call the next wave early (bonus gold) |
| `Space` | pause · `F` game speed 1×/2×/3× · `M` mute |
| `W A S D` / arrows | pan the camera · `Q` `E` rotate · mouse wheel zoom · right-drag pan · middle-drag rotate |
| `Enter` | continue from the title screen, start a level, confirm results |

On touch screens: tap to build and select, drag to pan, pinch to zoom, two-finger drag to pan, long-press for tooltips.

---

## Project structure

```
index.html            page shell + boot splash
src/main.js           entry point (creates the App, exposes window.__app)
src/App.js            renderer, profile, audio, UI, main loop, level lifecycle, menu backdrop
src/core/             event bus, seeded RNG, utilities
src/sim/              headless deterministic simulation (Game, enemies, towers, waves, wave generator, bot)
src/data/             towers, enemies, worlds, 35 levels, daily/random map generator
src/content/          tower behaviours, enemy abilities, heroes, spells, world events (plugin registries)
src/meta/             save profile, star upgrades, achievements
src/view/             three.js: renderer & post-processing, islands, models, effects, camera, input
src/ui/               DOM menus, HUD, codex, styles and bundled fonts
src/audio/            procedural sound effects and generative music
tools/                validation, tests, balance simulator, headless browser tools
```

The simulation runs without a browser, so validation, tests and balance runs are plain Node scripts; only the audio test, the
screenshot tool and the bloom check drive a headless browser. [ARCHITECTURE.md](ARCHITECTURE.md) documents
the layering rules, the Game API, every registry, event, data format and fx kind, and how to add content.

---

## Credits

- Built by a team of Claude agents directed by a lead architect.
- Rendering: [three.js](https://threejs.org) · tooling: [Vite](https://vite.dev).
- Fonts: **Cinzel** (© The Cinzel Project Authors) and **Inter** (© The Inter Project Authors), both under the
  [SIL Open Font License 1.1](https://openfontlicense.org) — bundled in `src/ui/fonts/`.
- All models, effects, sounds and music are procedurally generated in code.
