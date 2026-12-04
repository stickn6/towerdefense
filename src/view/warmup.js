import * as THREE from 'three';
import { KINDS } from './fx/fxkit.js';
import { buildTowerModel } from './models/towerModels.js';
import { disposeObject } from './materials.js';
import { TOWERS } from '../data/towers.js';
import { ENEMIES } from '../data/enemies.js';
import { WORLDS } from '../data/worlds.js';

/**
 * Shader warm-up for one level view (called at the end of the GameView constructor, and again by
 * GameView.rewarm() after a WebGL context restore, which drops every linked program).
 *
 * Every program the battle can need is linked at load instead of mid-fight (first explosion, first
 * boss death, a spell, a world event...), and stays linked for the whole level: three frees a program
 * as soon as the last material using it is disposed, and most fx materials live for a fraction of a
 * second, so without long-lived users their programs were destroyed and re-linked over and over.
 *
 *   - one mesh of every pooled fx kind (they go back to the Fx pool, which owns them for the level)
 *   - "keeper" materials covering the per-effect MeshBasicMaterial variants (kept until dispose)
 *   - module-specific objects (FxModules[].warmup: boss-death ghost, rift tear, ...)
 *   - one pooled model per enemy type of the level (also saves the build at its first spawn)
 *   - every look of every available tower (temporary; their geometry merges stay cached)
 *
 * Compiling happens with the render target the scene is drawn into (the composer's scene target when
 * post-processing is on), so tone mapping / output colour space match the programs used at runtime.
 * Returns a dispose() for the keepers.
 */
export function warmUpShaders(view) {
  const { renderer, scene, camera, game, fx, views } = view;
  const gl = renderer.renderer;
  const root = new THREE.Group();
  root.name = 'shaderWarmup';
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;

  // pooled fx kinds
  const pooled = [];
  for (const kind of Object.keys(KINDS)) {
    const m = fx.pool.get(kind);
    root.add(m);
    pooled.push(m);
  }

  // keeper materials (program keys depend on side / single-pass / transparency, not on colour)
  const keepers = [
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true }),
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), // closed shapes: back + front pass
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    new THREE.MeshBasicMaterial(),
  ];
  const keepGeo = new THREE.PlaneGeometry(0.01, 0.01);
  for (const m of keepers) root.add(new THREE.Mesh(keepGeo, m));

  // the level's enemies: one pooled model per type (built on the first run; a re-run after a context restore
  // borrows one from the pool, since models already in play are compiled with the scene)
  const enemyDefs = rosterOf(game);
  views.prebuildEnemies(enemyDefs);
  const enemyModels = [];
  for (const def of enemyDefs) {
    const pool = views.enemyPool.get(def.id);
    const m = pool && pool[pool.length - 1];
    if (m && !m.parent) enemyModels.push(m);
  }
  for (const m of enemyModels) root.add(m);

  // module objects (owned and disposed by Fx)
  for (const o of fx.warmup({ enemyDefs })) root.add(o);

  // every look of the towers this level offers
  const towers = [];
  for (const id of game.availableTowers || []) {
    const def = TOWERS[id];
    if (!def) continue;
    for (const [tier, branch] of LOOKS) {
      if (branch && !def.branches?.[branch]) continue;
      if (!branch && tier > (def.tiers?.length || 1)) continue;
      const t = buildTowerModel(def, tier, branch);
      towers.push(t);
      root.add(t);
    }
  }

  scene.add(root);
  const prev = gl.getRenderTarget();
  try {
    gl.setRenderTarget(renderer.composer ? renderer.composer.renderTarget2 : null);
    gl.compile(scene, camera);
  } catch (err) {
    console.warn('[view] shader warm-up failed', err);
  } finally {
    gl.setRenderTarget(prev);
    scene.remove(root);
    for (const m of enemyModels) root.remove(m);
    for (const m of pooled) fx.pool.release(m);
    for (const t of towers) disposeObject(t);
  }
  const ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  return {
    ms,
    programs: gl.info.programs?.length ?? 0,
    dispose() {
      for (const m of keepers) m.dispose();
      keepGeo.dispose();
    },
  };
}

const LOOKS = [
  [1, null],
  [2, null],
  [3, null],
  [3, 'a'],
  [3, 'b'],
];

/** enemy defs this level can field: its waves (endless: the world's pools), bosses, and their summons */
function rosterOf(game) {
  const ids = new Set();
  const waves = game.waves;
  for (const w of [...(waves?.defs || []), ...(waves?.cache || [])]) for (const g of w?.groups || []) if (g.enemy) ids.add(g.enemy);
  const world = WORLDS[game.level?.world] || null;
  if (game.level?.endless || !ids.size) for (const id of [...(world?.enemyPool || []), ...(world?.bossPool || [])]) ids.add(id);
  const defs = [];
  for (const id of ids) if (ENEMIES[id]) defs.push(ENEMIES[id]);
  return defs;
}
