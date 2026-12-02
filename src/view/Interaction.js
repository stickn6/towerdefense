import * as THREE from 'three';
import { TOWERS } from '../data/towers.js';
import { buildTowerModel } from './models/towerModels.js';
import { NODE_BONUS } from '../sim/constants.js';
import { modFor } from '../sim/Tower.js';
import { SpellDefs } from '../sim/registry.js';

/**
 * Pointer interaction with the 3D map: hover/picking, build placement ghost, selection,
 * range rings, spell & hero-ability targeting, hero movement.
 *
 * Modes: 'none' | 'build' (buildType) | 'spell' (spellSlot) | 'heroAbility'
 * Emits on appBus:
 *   'selectionChanged' { selected: Tower|Hero|null }
 *   'modeChanged'      { mode, buildType, spellSlot }
 *   'hoverChanged'     { tx, tz, x, z, inside }
 *   'toast'            { text, kind: 'error'|'info' }
 */
export class Interaction {
  constructor({ game, scene, camera, dom, views, map, cameraController, appBus }) {
    this.game = game;
    this.scene = scene;
    this.camera = camera;
    this.dom = dom;
    this.views = views;
    this.map = map;
    this.cam = cameraController;
    this.bus = appBus;
    this.mode = 'none';
    this.buildType = null;
    this.spellSlot = -1;
    this.selected = null;
    this.hover = { tx: -1, tz: -1, x: 0, z: 0, inside: false };
    this.enabled = true;

    this.raycaster = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.ndc = new THREE.Vector2();
    this._hit = new THREE.Vector3();

    this.group = new THREE.Group();
    this.group.name = 'interaction';
    scene.add(this.group);

    // hover tile highlight
    const tileGeo = new THREE.PlaneGeometry(0.96, 0.96);
    tileGeo.rotateX(-Math.PI / 2);
    this.tileMark = new THREE.Mesh(tileGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.25, depthWrite: false }));
    this.tileMark.position.y = 0.03;
    this.tileMark.visible = false;
    this.group.add(this.tileMark);

    this.rangeRing = makeRangeRing('#ffffff');
    this.group.add(this.rangeRing);
    this.spellRing = makeRangeRing('#ff9a3c');
    this.group.add(this.spellRing);
    this.selRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 32), new THREE.MeshBasicMaterial({ color: '#fff59d', transparent: true, opacity: 0.9, depthWrite: false }));
    this.selRing.rotation.x = -Math.PI / 2;
    this.selRing.visible = false;
    this.group.add(this.selRing);
    this.moveMark = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.22, 24), new THREE.MeshBasicMaterial({ color: '#80ff80', transparent: true, depthWrite: false }));
    this.moveMark.rotation.x = -Math.PI / 2;
    this.moveMark.visible = false;
    this.group.add(this.moveMark);
    this.ghost = null;
    this.ghostKey = null;

    this._h = {
      move: (e) => this._onMove(e),
      up: (e) => this._onUp(e),
      down: (e) => {
        this._downAt = { x: e.clientX, y: e.clientY, button: e.button, t: performance.now() };
      },
      leave: () => {
        this.hover.inside = false;
      },
    };
    dom.addEventListener('pointermove', this._h.move);
    dom.addEventListener('pointerdown', this._h.down);
    dom.addEventListener('pointerup', this._h.up);
    dom.addEventListener('pointerleave', this._h.leave);
    this._offSold = game.on('towerSold', ({ tower }) => {
      if (this.selected === tower) this.select(null);
    });
  }

  // ---------------------------------------------------------------- public API (used by the UI)
  setMode(mode, arg = null) {
    this.mode = mode;
    this.buildType = mode === 'build' ? arg : null;
    this.spellSlot = mode === 'spell' ? arg : -1;
    if (mode === 'build') this.select(null);
    this.map.setGridVisible(mode === 'build');
    this._clearGhost();
    this.bus.emit('modeChanged', { mode, buildType: this.buildType, spellSlot: this.spellSlot });
  }

  cancel() {
    if (this.mode !== 'none') this.setMode('none');
    else this.select(null);
  }

  select(entity) {
    if (this.selected === entity) return;
    this.selected = entity;
    this.bus.emit('selectionChanged', { selected: entity });
  }

  // ---------------------------------------------------------------- picking
  _pick(e) {
    const rect = this.dom.getBoundingClientRect();
    this.ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.plane, this._hit);
    if (!hit) return null;
    return { x: hit.x, z: hit.z, tx: Math.floor(hit.x), tz: Math.floor(hit.z) };
  }

  _onMove(e) {
    if (!this.enabled) return;
    const p = this._pick(e);
    if (!p) return;
    const changed = p.tx !== this.hover.tx || p.tz !== this.hover.tz;
    this.hover.tx = p.tx;
    this.hover.tz = p.tz;
    this.hover.x = p.x;
    this.hover.z = p.z;
    this.hover.inside = this.game.grid.inBounds(p.tx, p.tz);
    if (changed) this.bus.emit('hoverChanged', { ...this.hover });
  }

  _onUp(e) {
    if (!this.enabled || !this._downAt) return;
    const moved = Math.hypot(e.clientX - this._downAt.x, e.clientY - this._downAt.y);
    const button = this._downAt.button;
    this._downAt = null;
    if (moved > 8 || this.cam.consumedClick) return;
    if (button === 2) {
      this.cancel();
      return;
    }
    if (button !== 0) return;
    this._onMove(e);
    const p = this._pick(e);
    if (!p) return;
    this.click(p.x, p.z, e.shiftKey);
  }

  /** perform a primary click at world point (x, z) */
  click(x, z, keepMode = false) {
    const g = this.game;
    const tx = Math.floor(x);
    const tz = Math.floor(z);
    if (this.mode === 'build') {
      const chk = g.canBuild(this.buildType, tx, tz);
      if (chk.ok) {
        g.build(this.buildType, tx, tz);
        if (!keepMode || g.gold < g.towerCost(this.buildType)) this.setMode('none');
      } else {
        const existing = g.towerAt(tx, tz);
        if (existing) {
          this.setMode('none');
          this.select(existing);
        } else this.bus.emit('toast', { text: chk.reason, kind: 'error' });
      }
      return;
    }
    if (this.mode === 'spell') {
      if (g.castSpell(this.spellSlot, x, z)) this.setMode('none');
      return;
    }
    if (this.mode === 'heroAbility') {
      if (g.heroAbility(x, z)) this.setMode('none');
      return;
    }
    const hero = g.hero;
    const onHero = !!hero && (hero.x - x) ** 2 + (hero.z - z) ** 2 < 0.45 ** 2;
    const tower = g.towerAt(tx, tz);
    if (tower) {
      // the tower owns its tile, even when the hero stands on it; clicking the selected tower again
      // picks the hero there (the hero portrait / H also select it)
      this.select(onHero && this.selected === tower ? hero : tower);
      return;
    }
    if (onHero) {
      this.select(hero);
      return;
    }
    if (this.selected && this.selected.kind === 'hero') {
      g.moveHero(x, z);
      this.moveMark.position.set(hero.moveX, 0.04, hero.moveZ);
      this.moveMark.visible = true;
      this._moveMarkT = 0.8;
      return;
    }
    this.select(null);
  }

  // ---------------------------------------------------------------- visuals
  _clearGhost() {
    if (this.ghost) {
      this.group.remove(this.ghost);
      // the ghost's materials are private clones; its geometries are mostly the shared tower-kit ones
      this.ghost.traverse((o) => {
        if (!o.isMesh) return;
        if (!o.geometry.userData?.shared) o.geometry.dispose();
        o.material.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
      this.ghost = null;
      this.ghostKey = null;
    }
  }

  _ensureGhost(type) {
    if (this.ghostKey === type) return;
    this._clearGhost();
    const model = buildTowerModel(TOWERS[type], 1, null);
    model.traverse((o) => {
      if (o.isMesh) {
        o.material = o.material.clone();
        o.material.transparent = true;
        o.material.opacity = 0.55;
        o.material.depthWrite = false;
        o.castShadow = false;
      }
    });
    this.ghost = model;
    this.ghostKey = type;
    this.group.add(model);
  }

  update(dt, time) {
    const g = this.game;
    const h = this.hover;
    // hover tile
    const showTile = h.inside && (this.mode === 'build' || this.mode === 'none');
    this.tileMark.visible = showTile;
    if (showTile) {
      this.tileMark.position.set(h.tx + 0.5, 0.03, h.tz + 0.5);
      let color = '#ffffff';
      if (this.mode === 'build') color = g.canBuild(this.buildType, h.tx, h.tz).ok ? '#6bff8a' : '#ff5a5a';
      else if (!g.towerAt(h.tx, h.tz)) this.tileMark.visible = false;
      this.tileMark.material.color.set(color);
    }

    // ghost + range preview
    this.rangeRing.visible = false;
    if (this.mode === 'build' && this.buildType && h.inside) {
      this._ensureGhost(this.buildType);
      this.ghost.visible = true;
      this.ghost.position.set(h.tx + 0.5, 0, h.tz + 0.5);
      this.ghost.rotation.y = Math.sin(time * 2) * 0.2;
      const def = TOWERS[this.buildType];
      let r = (def.tiers[0].stats.range || 0) * modFor(g.mods.towerRange, def.id) * g.rangeMul;
      if (g.grid.get(h.tx, h.tz) === 5) r *= NODE_BONUS.range;
      const ok = g.canBuild(this.buildType, h.tx, h.tz).ok;
      if (r > 0) showRing(this.rangeRing, h.tx + 0.5, h.tz + 0.5, r, ok ? '#9cff9c' : '#ff7070', time, def.tiers[0].stats.minRange);
    } else if (this.ghost) {
      this.ghost.visible = false;
    }

    // selection
    const sel = this.selected;
    if (sel && sel.kind === 'tower' && !g.towers.includes(sel)) this.select(null);
    if (this.selected) {
      const s = this.selected;
      this.selRing.visible = true;
      this.selRing.position.set(s.x, 0.04, s.z);
      this.selRing.rotation.z += dt;
      const r = s.stats.range || 0;
      if (r > 0 && this.mode === 'none') showRing(this.rangeRing, s.x, s.z, r, s.kind === 'hero' ? '#9cf' : '#ffffff', time, s.stats.minRange);
    } else this.selRing.visible = false;

    // spell / ability targeting
    let spellR = 0;
    let spellColor = '#ff9a3c';
    if (this.mode === 'spell') {
      const slot = g.spellbook.slots[this.spellSlot];
      spellR = slot?.def.radius || 1;
      spellColor = slot?.def.color || spellColor;
    } else if (this.mode === 'heroAbility' && g.hero) {
      spellR = g.hero.def.ability?.radius || 1;
      spellColor = g.hero.def.color || spellColor;
    }
    if (spellR > 0) showRing(this.spellRing, h.x, h.z, spellR, spellColor, time);
    else this.spellRing.visible = false;

    if (this._moveMarkT > 0) {
      this._moveMarkT -= dt;
      this.moveMark.scale.setScalar(1 + (0.8 - this._moveMarkT) * 1.5);
      this.moveMark.material.opacity = Math.max(0, this._moveMarkT / 0.8);
      if (this._moveMarkT <= 0) this.moveMark.visible = false;
    }
  }

  dispose() {
    const d = this.dom;
    d.removeEventListener('pointermove', this._h.move);
    d.removeEventListener('pointerdown', this._h.down);
    d.removeEventListener('pointerup', this._h.up);
    d.removeEventListener('pointerleave', this._h.leave);
    this._offSold();
    this._clearGhost();
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose?.();
    });
  }
}

function makeRangeRing(color) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.08, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2;
  const edge = new THREE.Mesh(new THREE.RingGeometry(0.975, 1, 96), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false }));
  edge.rotation.x = -Math.PI / 2;
  const inner = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 64), new THREE.MeshBasicMaterial({ color: '#ff5050', transparent: true, opacity: 0.5, depthWrite: false }));
  inner.rotation.x = -Math.PI / 2;
  inner.visible = false;
  g.add(disc, edge);
  g.userData = { disc, edge, inner, color: null };
  g.add(inner);
  g.visible = false;
  g.renderOrder = 5;
  return g;
}

function showRing(ring, x, z, r, color, time, minRange = 0) {
  ring.visible = true;
  ring.position.set(x, 0.035, z);
  const { disc, edge, inner } = ring.userData;
  disc.scale.setScalar(r);
  edge.scale.setScalar(r);
  if (ring.userData.color !== color) {
    disc.material.color.set(color);
    edge.material.color.set(color);
    ring.userData.color = color;
  }
  edge.material.opacity = 0.55 + Math.sin(time * 4) * 0.15;
  inner.visible = !!minRange;
  if (minRange) inner.scale.setScalar(minRange);
}

export { SpellDefs };
