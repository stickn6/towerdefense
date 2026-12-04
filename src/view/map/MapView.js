import * as THREE from 'three';
import { RNG, hashString } from '../../core/rng.js';
import { T } from '../../sim/constants.js';
import { buildDecor } from './decor.js';
import { envMaterial, envUniforms, resetEnvUniforms } from './envMaterial.js';
import { GeoBatch, trs } from './batch.js';
import { analyzeTerrain, buildTiles, buildStrata, buildEdgesAndUnderside, buildPathSurface, buildGroundDetail } from './terrain.js';
import { buildWater, waterUniforms } from './water.js';
import { buildSky, buildClouds } from './sky.js';
import { buildScenery } from './scenery.js';
import { makePortal, makeCore, makeNodes } from './landmarks.js';

export const GROUND_Y = 0;
export const PATH_Y = -0.06;
export const WATER_Y = -0.16;

/** biome aliases for the generic terrain chars ('T' tree, '^' rock) */
const DECOR_ALIAS = {
  dunes: { tree: 'palm', bush: 'cactus', flowers: 'dune' },
  frost: { tree: 'pine', bush: 'snowDrift', flowers: 'snowDrift' },
  crystal: { tree: 'crystalCluster', bush: 'mushroom', flowers: 'crystal', pine: 'stalagmite' },
  void: { tree: 'voidShard', bush: 'floatingRubble', flowers: 'crystal', pine: 'obelisk' },
};
/** small companions sometimes scattered next to a main decoration */
const DECOR_SMALL = {
  verdant: ['bush', 'flowers', 'rock', 'mushroom'],
  dunes: ['rock', 'bones', 'urn', 'dune'],
  frost: ['snowDrift', 'rock', 'iceSpike'],
  crystal: ['crystal', 'mushroom', 'rock'],
  void: ['crystal', 'rock', 'floatingRubble'],
};
/**
 * Low ground cover that looks like the non-blocking detail scattered on buildable tiles (flower tufts, snow
 * lumps, sand ripples). It never stands alone on a BLOCKED cell: the cell gets a real obstacle and the
 * ground cover stays underneath it.
 */
const FLAT_DECOR = new Set(['flowers', 'dune', 'snowDrift', 'frozenPond']);
const GLOWY_DECOR = new Set(['crystal', 'crystalCluster', 'glowshroom', 'geode', 'voidShard', 'obelisk', 'runeStone', 'stalagmite']);

/**
 * Builds the 3D world for a Game: floating-island terrain (tiles, strata, road, water & falls),
 * decorations, spawn rifts, the Aether Core, power nodes, sky dome, clouds and distant scenery.
 *
 * Public API (used by GameView / Interaction / Fx / UI):
 *   group, theme, world, tiles, core, portals, gridLines
 *   setGridVisible(v)   pulseCore()   setCoreHealth(frac 0..1)   update(dt, t)   dispose()
 *   applyEnvironment(view)   — called by GameView once lights/renderer exist: biome lighting, fog, exposure, bloom
 * For weather FX: env {scene, sun, hemi, rim, renderer, base:{...}}, skyUniforms, spouts, portalSpots, coreSpot, glowLights
 */
export class MapView {
  constructor(game, world) {
    this.game = game;
    this.world = world;
    this.theme = world.theme;
    this.group = new THREE.Group();
    this.group.name = 'map';
    this.rng = new RNG(hashString(game.level.id + ':view'));
    this.animated = []; // { update(dt, t) }
    this._materials = [];
    this._disposers = [];
    this.camera = null;
    this.env = null;
    this.glowLights = [];
    resetEnvUniforms();
    this._build();
  }

  _mat(o) {
    const m = envMaterial(o);
    this._materials.push(m);
    return m;
  }

  _build() {
    const game = this.game;
    const g = game.grid;
    const th = this.theme;
    const rng = this.rng;
    const w = g.w;
    const h = g.h;
    const Y = { GROUND: GROUND_Y, PATH: PATH_Y, WATER: WATER_Y };
    const info = analyzeTerrain(game);
    this.info = info;

    // ---------------------------------------------------------------- tiles & strata
    const tiles = buildTiles(info, th, rng, Y);
    this.group.add(tiles.tiles);
    if (tiles.pathTiles) this.group.add(tiles.pathTiles);
    this.tiles = tiles.tiles;
    this.pathTiles = tiles.pathTiles;
    this._materials.push(...tiles.materials);

    const strata = buildStrata(info, th, rng);
    this.group.add(strata.mesh);
    this._materials.push(strata.material);

    // ---------------------------------------------------------------- road, ground detail, lip & underside
    const flat = new GeoBatch();
    buildPathSurface(info, th, rng, flat, Y);
    buildGroundDetail(info, th, rng, flat);
    this._addBatch(flat, { receive: true });

    const under = new GeoBatch();
    buildEdgesAndUnderside(info, th, rng, under, strata.bottoms);
    this._addBatch(under, {});

    // ---------------------------------------------------------------- decorations
    this._buildDecor(info);

    // ---------------------------------------------------------------- water & falls
    const water = buildWater(info, th, rng, Y);
    if (water.mesh) this.group.add(water.mesh);
    if (water.falls) this.group.add(water.falls);
    this.spouts = water.spouts;
    this._disposers.push(() => water.dispose());

    // ---------------------------------------------------------------- power nodes
    const nodeList = info.cells.filter((c) => c.type === T.NODE).map((c) => [c.x, c.z]);
    const nodes = makeNodes(nodeList, th, game);
    this.group.add(nodes);
    this.nodes = nodes;
    this.animated.push(nodes.userData);
    this._disposers.push(() => nodes.userData.dispose());

    // ---------------------------------------------------------------- spawn portals + core
    const spawnSeen = new Set();
    this.portals = [];
    this.portalSpots = [];
    game.paths.forEach((p) => {
      const s = p.start;
      const key = `${s.x.toFixed(1)},${s.z.toFixed(1)}`;
      if (spawnSeen.has(key)) return;
      spawnSeen.add(key);
      const portal = makePortal(th);
      portal.position.set(s.x, 0, s.z);
      const d = p.dirAt(0.01);
      portal.rotation.y = Math.atan2(d.x, d.z);
      this.group.add(portal);
      this.portals.push(portal);
      this.portalSpots.push({ x: s.x, z: s.z, dx: d.x, dz: d.z });
      this.animated.push(portal.userData);
      this._disposers.push(() => portal.userData.dispose());
    });

    const end = game.paths[0].end;
    const core = makeCore(th);
    core.position.set(end.x, 0, end.z);
    // face the incoming road
    const ed = game.paths[0].dirAt(game.paths[0].length - 0.01);
    core.rotation.y = Math.atan2(ed.x, ed.z);
    this.group.add(core);
    this.core = core;
    this.coreSpot = { x: end.x, z: end.z };
    this.animated.push(core.userData);
    this._disposers.push(() => core.userData.dispose());
    // keep the core in sync on its own too (UI may also call setCoreHealth explicitly)
    const syncCore = () => game.maxLives > 0 && core.userData.setHealth(game.lives / game.maxLives);
    syncCore();
    const offLives = game.on('livesChanged', syncCore);
    this._disposers.push(offLives);

    // ---------------------------------------------------------------- sky, clouds, distant scenery
    this.sky = buildSky(th);
    this.skyUniforms = this.sky.material.uniforms;
    this.group.add(this.sky);
    this._materials.push(this.sky.material);

    const clouds = buildClouds(th, rng, w, h);
    if (clouds) {
      this.group.add(clouds.mesh);
      this.animated.push(clouds);
      this._disposers.push(() => clouds.dispose());
      this.clouds = clouds;
    }

    const sceneryGeo = buildScenery(th, rng, w, h);
    if (sceneryGeo) {
      const sm = new THREE.Mesh(sceneryGeo, this._mat({ roughness: 0.95 }));
      sm.frustumCulled = false;
      sm.name = 'scenery';
      this.group.add(sm);
    }

    // ---------------------------------------------------------------- build grid overlay
    const lines = [];
    for (const c of info.cells) {
      if (c.type !== T.GRASS && c.type !== T.NODE) continue;
      const { x, z } = c;
      const y = 0.02;
      lines.push(x + 0.04, y, z + 0.04, x + 0.96, y, z + 0.04);
      lines.push(x + 0.96, y, z + 0.04, x + 0.96, y, z + 0.96);
      lines.push(x + 0.96, y, z + 0.96, x + 0.04, y, z + 0.96);
      lines.push(x + 0.04, y, z + 0.96, x + 0.04, y, z + 0.04);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    const lineMat = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: th.style === 'frost' ? 0.35 : 0.2, depthWrite: false });
    this._materials.push(lineMat);
    if (th.style === 'frost') lineMat.color.set('#3a4a8a');
    this.gridLines = new THREE.LineSegments(lg, lineMat);
    this.gridLines.visible = false;
    this.group.add(this.gridLines);
  }

  _addBatch(batch, { cast = false, receive = false } = {}) {
    const geo = batch.build();
    if (!geo) return null;
    const mesh = new THREE.Mesh(geo, this._mat({}));
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    this.group.add(mesh);
    return mesh;
  }

  _buildDecor(info) {
    const { g, cells } = info;
    const th = this.theme;
    const rng = this.rng;
    const st = th.style || 'verdant';
    const alias = DECOR_ALIAS[st] || {};
    const names = th.decor?.length ? th.decor : ['rock'];
    const small = DECOR_SMALL[st] || ['rock'];
    const blockers = names.map((n) => alias[n] || n).filter((n) => !FLAT_DECOR.has(n));
    if (!blockers.length) blockers.push('rock');
    const variants = new Map();
    const variant = (name) => {
      let list = variants.get(name);
      if (!list) {
        list = [];
        variants.set(name, list);
      }
      if (list.length < 4) {
        const geo = buildDecor(name, th, rng);
        list.push(geo);
        return geo;
      }
      return list[Math.floor(rng.next() * list.length)];
    };
    const batch = new GeoBatch();
    const glowSpots = [];
    for (const c of cells) {
      if (c.type !== T.BLOCKED) continue;
      let name = g.decor[g.idx(c.x, c.z)];
      if (!name || name === 'auto') name = names[Math.floor(rng.next() * names.length)];
      name = alias[name] || name;
      if (FLAT_DECOR.has(name)) {
        batch.add(variant(name), trs(c.x + 0.5, 0, c.z + 0.5, rng.next() * Math.PI * 2, rng.range(0.8, 0.95)), { phase: rng.next() * 6.28 });
        name = blockers[(c.x * 7 + c.z * 13) % blockers.length];
      }
      const s = rng.range(0.85, 1.15);
      const x = c.x + 0.5 + rng.range(-0.1, 0.1);
      const z = c.z + 0.5 + rng.range(-0.1, 0.1);
      batch.add(variant(name), trs(x, 0, z, rng.next() * Math.PI * 2, s), { phase: rng.next() * 6.28 });
      if (GLOWY_DECOR.has(name)) glowSpots.push({ x, z, name });
      if (rng.chance(0.3)) {
        const sn = alias[rng.pick(small)] || rng.pick(small);
        const a = rng.next() * Math.PI * 2;
        batch.add(variant(sn), trs(c.x + 0.5 + Math.cos(a) * 0.32, 0, c.z + 0.5 + Math.sin(a) * 0.32, rng.next() * 6, rng.range(0.45, 0.6)), { phase: rng.next() * 6.28 });
      }
    }
    const mesh = this._addBatch(batch, { cast: true, receive: true });
    if (mesh) mesh.name = 'decor';
    for (const list of variants.values()) for (const geo of list) geo.dispose();

    // coloured point lights at a few glowing decorations (crystal caverns)
    const nLights = th.light?.glowLights || 0;
    if (nLights && glowSpots.length) {
      rng.shuffle(glowSpots);
      const chosen = [];
      for (const s of glowSpots) {
        if (chosen.length >= nLights) break;
        if (chosen.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < 4)) continue;
        chosen.push(s);
      }
      chosen.forEach((s, i) => {
        const col = i % 2 ? th.foliage2 : th.foliage;
        const l = new THREE.PointLight(col, 3, 4.5, 1.5);
        l.position.set(s.x, 0.9, s.z);
        l.userData.base = 3;
        l.userData.phase = i * 1.7;
        this.group.add(l);
        this.glowLights.push(l);
      });
    }
  }

  /**
   * Biome lighting: called by GameView after it created the scene lights & renderer.
   * Tweaks fog, hemisphere/sun colours & direction, adds a coloured rim light, tone-mapping exposure and bloom.
   */
  applyEnvironment(view) {
    const th = this.theme;
    const L = th.light || {};
    const { scene, sun, hemi, renderer, camera } = view;
    this.camera = camera;
    const { w, h } = this.game.grid;
    const cx = w / 2;
    const cz = h / 2;
    if (scene.fog) {
      scene.fog.color.set(th.fog);
      if ('density' in scene.fog) scene.fog.density = th.fogDensity ?? scene.fog.density;
    }
    if (hemi) {
      hemi.color.set(th.ambient);
      hemi.groundColor.set(L.ground || th.cliffDark);
      hemi.intensity = th.ambientIntensity ?? hemi.intensity;
    }
    if (sun) {
      sun.color.set(th.sun);
      sun.intensity = th.sunIntensity ?? sun.intensity;
      const dir = new THREE.Vector3(...(L.sunDir || [-0.5, 1, 0.4])).normalize();
      sun.position.set(cx + dir.x * 22, dir.y * 22, cz + dir.z * 22);
      sun.target.position.set(cx, 0, cz);
      sun.target.updateMatrixWorld();
      if (sun.shadow?.camera) {
        sun.shadow.camera.far = 60;
        sun.shadow.camera.updateProjectionMatrix();
      }
    }
    let rim = null;
    if (L.rim && L.rimIntensity) {
      rim = new THREE.DirectionalLight(L.rim, L.rimIntensity);
      const rd = new THREE.Vector3(...(L.rimDir || [0.6, 0.5, -0.7])).normalize();
      rim.position.set(cx + rd.x * 20, rd.y * 20, cz + rd.z * 20);
      rim.target.position.set(cx, 0, cz);
      this.group.add(rim, rim.target);
    }
    if (renderer) {
      if (renderer.renderer) renderer.renderer.toneMappingExposure = th.exposure ?? 1;
      if (th.bloom) renderer.setBloom?.(...th.bloom);
      this._bloomPass = renderer.bloom;
    }
    this.env = {
      scene,
      sun,
      hemi,
      rim,
      renderer,
      base: {
        fogColor: scene.fog ? scene.fog.color.clone() : new THREE.Color(th.fog),
        fogDensity: scene.fog?.density ?? th.fogDensity ?? 0.01,
        sunIntensity: sun?.intensity ?? 0,
        sunColor: sun ? sun.color.clone() : new THREE.Color(th.sun),
        hemiIntensity: hemi?.intensity ?? 0,
        hemiColor: hemi ? hemi.color.clone() : new THREE.Color(th.ambient),
        rimIntensity: rim?.intensity ?? 0,
        exposure: th.exposure ?? 1,
      },
    };
  }

  setGridVisible(v) {
    this.gridLines.visible = v;
  }

  /** visual hit on the core (life lost) */
  pulseCore() {
    this.core?.userData.pulse();
  }

  /** core integrity 0..1 (lives / maxLives): cracks, dimming and colour shift */
  setCoreHealth(frac) {
    this.core?.userData.setHealth(frac);
  }

  update(dt, t) {
    envUniforms.uTime.value = t;
    waterUniforms.uTime.value = t;
    if (this.skyUniforms) this.skyUniforms.uTime.value = t;
    if (this.camera) this.sky.position.copy(this.camera.position);
    // the renderer rebuilds its bloom pass on quality changes: re-apply the biome bloom
    const r = this.env?.renderer;
    if (r && r.bloom && r.bloom !== this._bloomPass && this.theme.bloom) {
      r.setBloom(...this.theme.bloom);
      this._bloomPass = r.bloom;
    }
    for (const a of this.animated) a.update(dt, t);
    for (const l of this.glowLights) l.intensity = l.userData.base * (0.8 + 0.2 * Math.sin(t * 1.3 + l.userData.phase)) * envUniforms.uGlowBoost.value;
  }

  dispose() {
    for (const d of this._disposers) d();
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    for (const m of this._materials) m.dispose();
    this._materials = [];
    this._disposers = [];
  }
}
