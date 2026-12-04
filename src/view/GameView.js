import * as THREE from 'three';
import { MapView } from './map/MapView.js';
import { EntityViews } from './EntityViews.js';
import { CameraController } from './CameraController.js';
import { Interaction } from './Interaction.js';
import { Fx } from './fx/Fx.js';
import { WORLDS } from '../data/worlds.js';
import '../view/fx/index.js';
import { warmUpShaders } from './warmup.js';

/**
 * Everything 3D for one running level. Created by App.startLevel(), disposed on exit.
 *   view.update(realDt, time)    — per animation frame (after the sim stepped)
 * Exposes: scene, camera, map, views, fx, interaction, cameraController, weather
 * opts.onError(where, err): reporter for a sub-step that throws (each one is isolated, so one broken
 * subsystem cannot stop the others or the frame); defaults to console.error.
 */
export class GameView {
  constructor({ game, renderer, appBus, fxLayer, settings, onError }) {
    this.game = game;
    this.onError = onError || ((where, err) => console.error(`[GameView] ${where}`, err));
    this.renderer = renderer;
    this.world = WORLDS[game.level.world] || WORLDS[0];
    const th = this.world.theme;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(th.fog, th.fogDensity ?? 0.012);
    this.scene = scene;
    // start with the canvas aspect so the camera controller frames the board for this screen shape
    const camera = new THREE.PerspectiveCamera(45, renderer.width / Math.max(1, renderer.height) || 1, 0.1, 700);
    this.camera = camera;

    // lighting
    const hemi = new THREE.HemisphereLight(th.ambient, th.cliffDark, th.ambientIntensity ?? 0.9);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(th.sun, th.sunIntensity ?? 2.5);
    const { w, h } = game.grid;
    sun.position.set(w * 0.5 - 8, 16, h * 0.5 + 6);
    sun.target.position.set(w * 0.5, 0, h * 0.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const ext = Math.max(w, h) * 0.75;
    Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 1, far: 60 });
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target);
    this.sun = sun;
    this.hemi = hemi;

    this.map = new MapView(game, this.world);
    scene.add(this.map.group);

    // portrait screens turn the board 90°: pick the turn that puts the Core toward the bottom of the screen
    const p0 = game.paths[0];
    const portraitYaw = p0 && p0.end.x < p0.start.x ? -Math.PI / 2 : Math.PI / 2;
    this.cameraController = new CameraController(camera, renderer.canvas, { minX: -1, maxX: w + 1, minZ: -1, maxZ: h + 1 }, { portraitYaw });
    this.views = new EntityViews(game, scene, camera);
    this.fx = new Fx({ game, scene, camera, views: this.views, map: this.map, cameraController: this.cameraController, layer: fxLayer, settings, onError: this.onError });
    this.interaction = new Interaction({
      game,
      scene,
      camera,
      dom: renderer.canvas,
      views: this.views,
      map: this.map,
      cameraController: this.cameraController,
      appBus,
    });
    renderer.setScene(scene, camera);
    const dark = ['crystal', 'void'].includes(this.world.id);
    renderer.setBloom(dark ? 0.8 : 0.5, dark ? 0.7 : 0.85, 0.45);
    // biome art direction: fog, light colours/direction, rim light, exposure, bloom (src/view/map/MapView.js)
    this.map.applyEnvironment?.(this);
    this.time = 0;
    // link every shader the battle can need now (lights, fog and render target are final at this point)
    this.warmup = warmUpShaders(this);
  }

  /**
   * @param dt      animation dt scaled by game speed (0 while paused)
   * @param realDt  wall-clock dt (camera keeps responding while paused)
   */
  update(dt, realDt = dt) {
    this.time += dt;
    const t = this.time;
    try {
      this.cameraController.update(realDt);
    } catch (err) {
      this.onError('camera', err);
    }
    try {
      this.map.update(dt, t);
    } catch (err) {
      this.onError('map', err);
    }
    try {
      this.views.update(dt, t);
    } catch (err) {
      this.onError('entities', err);
    }
    try {
      this.interaction.update(realDt, t);
    } catch (err) {
      this.onError('interaction', err);
    }
    try {
      this.fx.update(dt, this.renderer.width, this.renderer.height);
    } catch (err) {
      this.onError('fx', err);
    }
  }

  /**
   * Re-run the shader warm-up (App calls it after a WebGL context restore: three dropped every program with the
   * old context, and the warm-up objects are out of the scene, so the renderer's own re-compile misses them).
   */
  rewarm() {
    this.warmup?.dispose();
    this.warmup = warmUpShaders(this);
  }

  /** project a world point to screen pixels (for DOM anchoring); returns null when behind camera */
  toScreen(x, y, z, out = { x: 0, y: 0 }) {
    const v = _v.set(x, y, z).project(this.camera);
    if (v.z > 1) return null;
    out.x = (v.x * 0.5 + 0.5) * this.renderer.width;
    out.y = (-v.y * 0.5 + 0.5) * this.renderer.height;
    return out;
  }

  dispose() {
    this.warmup?.dispose();
    this.interaction.dispose();
    this.fx.dispose();
    this.views.dispose();
    this.cameraController.dispose();
    this.map.dispose();
    this.scene.traverse((o) => {
      o.geometry?.dispose?.();
      // shadow-casting lights own a render target (map + depth texture) that three never frees on its own
      if (o.isLight) o.dispose?.();
    });
  }
}

const _v = new THREE.Vector3();
