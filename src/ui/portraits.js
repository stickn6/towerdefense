import * as THREE from 'three';
import { h } from './dom.js';
import { ENEMIES } from '../data/enemies.js';
import { TOWERS } from '../data/towers.js';
import { HeroDefs } from '../sim/registry.js';
import { buildEnemyModel } from '../view/models/enemyModels.js';
import { buildTowerModel } from '../view/models/towerModels.js';
import { buildHeroModel } from '../view/models/heroModels.js';

/**
 * 3D model portraits for menus, codex and HUD cards.
 *   portrait('enemy' | 'tower' | 'hero', id, { size, fallback, tier, branch, silhouette }) -> HTMLElement
 * The element shows `fallback` (emoji) immediately; the low-poly model is rendered asynchronously
 * (a few per frame) by a small, lazily created offscreen WebGL renderer and cached as a data URL.
 * The renderer is released again after a few idle seconds.
 */
const cache = new Map(); // key -> dataURL | null (failed)
const waiting = new Map(); // key -> [elements]
const queue = [];
let ctx = null;
let timer = null;
let idleTimer = null;
let disabled = false;

const RES = 192;

export function portrait(kind, id, opts = {}) {
  const size = opts.size || 96;
  const tier = opts.tier || 1;
  const branch = opts.branch || null;
  const sil = !!opts.silhouette;
  const key = `${kind}:${id}:${tier}:${branch || ''}:${sil ? 's' : ''}`;
  const el = h('div.portrait' + (sil ? '.sil' : ''), { style: { width: size + 'px', height: size + 'px', '--fs': Math.round(size * 0.5) + 'px' } }, h('span.portrait-fb', null, opts.fallback || '❔'));
  const url = cache.get(key);
  if (url) setImg(el, url);
  else if (url === undefined && !disabled) {
    let list = waiting.get(key);
    if (!list) {
      waiting.set(key, (list = []));
      queue.push({ key, kind, id, tier, branch, sil });
      schedule();
    }
    list.push(el);
  }
  return el;
}

/**
 * Render portraits ahead of time (e.g. at level start, while the player is still building) so that
 * HUD cards never have to spin up the offscreen renderer mid-battle.
 *   prewarm([{ kind, id, tier?, branch?, silhouette? }, ...])
 */
export function prewarm(list) {
  if (disabled) return;
  for (const o of list) {
    const key = `${o.kind}:${o.id}:${o.tier || 1}:${o.branch || ''}:${o.silhouette ? 's' : ''}`;
    if (cache.has(key) || waiting.has(key)) continue;
    waiting.set(key, []);
    queue.push({ key, kind: o.kind, id: o.id, tier: o.tier || 1, branch: o.branch || null, sil: !!o.silhouette });
  }
  schedule();
}

function setImg(el, url) {
  if (!url) return;
  const img = new Image();
  img.src = url;
  img.alt = '';
  img.draggable = false;
  img.className = 'portrait-img';
  el.appendChild(img);
  el.classList.add('ready');
}

function schedule() {
  if (timer || !queue.length) return;
  timer = setTimeout(work, 16);
}

function work() {
  timer = null;
  const t0 = performance.now();
  while (queue.length && performance.now() - t0 < 8) {
    const job = queue.shift();
    let url = null;
    try {
      url = render(job);
    } catch (err) {
      console.warn('[portraits] render failed', job.key, err);
      url = null;
    }
    cache.set(job.key, url);
    for (const el of waiting.get(job.key) || []) setImg(el, url);
    waiting.delete(job.key);
    if (disabled) break;
  }
  if (queue.length && !disabled) schedule();
  clearTimeout(idleTimer);
  idleTimer = setTimeout(release, 6000);
}

function init() {
  if (ctx) return ctx;
  const canvas = document.createElement('canvas');
  canvas.width = RES;
  canvas.height = RES;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  } catch (err) {
    disabled = true;
    queue.length = 0;
    return null;
  }
  renderer.setPixelRatio(1);
  renderer.setSize(RES, RES, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#e6efff', '#3a2c22', 1.4));
  const key = new THREE.DirectionalLight('#fff4e0', 2.6);
  key.position.set(3, 5, 4);
  const rim = new THREE.DirectionalLight('#7fdcff', 1.6);
  rim.position.set(-4, 3, -3);
  scene.add(key, rim);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 100);
  const silMat = new THREE.MeshBasicMaterial({ color: '#0d1430' });
  ctx = { renderer, scene, camera, canvas, silMat, box: new THREE.Box3(), v: new THREE.Vector3(), sphere: new THREE.Sphere() };
  return ctx;
}

function release() {
  if (!ctx || queue.length) return;
  try {
    ctx.renderer.dispose();
    ctx.renderer.forceContextLoss?.();
  } catch {
    /* ignore */
  }
  ctx = null;
}

function build(job) {
  if (job.kind === 'enemy') {
    const def = ENEMIES[job.id];
    return def ? buildEnemyModel(def) : null;
  }
  if (job.kind === 'tower') {
    const def = TOWERS[job.id];
    return def ? buildTowerModel(def, job.tier, job.branch) : null;
  }
  if (job.kind === 'hero') {
    const def = HeroDefs[job.id];
    return def ? buildHeroModel(def) : null;
  }
  return null;
}

function render(job) {
  const c = init();
  if (!c) return null;
  const model = build(job);
  if (!model) return null;
  // ground auras / decals flagged by the model (userData.noPortrait) would set the framing and shrink the
  // creature to a dot: drop them from this freshly built copy
  const skip = [];
  model.traverse((o) => o.userData?.noPortrait && skip.push(o));
  for (const o of skip) o.parent?.remove(o);
  const { renderer, scene, camera, box, sphere } = c;
  model.rotation.y = job.kind === 'tower' ? -0.5 : -0.75;
  if (job.kind === 'tower' && model.userData.turret) model.userData.turret.rotation.y = 0.35;
  scene.add(model);
  model.updateMatrixWorld(true);
  box.setFromObject(model);
  if (box.isEmpty()) {
    scene.remove(model);
    return null;
  }
  box.getBoundingSphere(sphere);
  const center = sphere.center;
  const r = Math.max(0.05, sphere.radius);
  const dist = (r / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 0.92;
  const dir = c.v.set(0.15, 0.42, 1).normalize();
  camera.position.copy(center).addScaledVector(dir, dist);
  camera.lookAt(center.x, center.y - r * 0.04, center.z);
  camera.near = dist * 0.1;
  camera.far = dist * 4;
  camera.updateProjectionMatrix();
  scene.overrideMaterial = job.sil ? c.silMat : null;
  renderer.render(scene, camera);
  const url = c.canvas.toDataURL('image/webp', 0.92);
  scene.remove(model);
  scene.overrideMaterial = null;
  return url;
}
