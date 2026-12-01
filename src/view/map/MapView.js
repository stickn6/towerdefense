import * as THREE from 'three';
import { RNG, hashString } from '../../core/rng.js';
import { T } from '../../sim/constants.js';
import { buildDecor } from './decor.js';
import { basic, glow, mat } from '../materials.js';

export const GROUND_Y = 0;
export const PATH_Y = -0.06;
export const WATER_Y = -0.16;

/**
 * Builds the 3D terrain for a Game: floating-island tiles, cliffs, path, water, decorations,
 * spawn portals, the Aether Core, power nodes, clouds, sky dome and distant islets.
 */
export class MapView {
  constructor(game, world) {
    this.game = game;
    this.world = world;
    this.theme = world.theme;
    this.group = new THREE.Group();
    this.group.name = 'map';
    this.rng = new RNG(hashString(game.level.id + ':view'));
    this.animated = []; // { obj, update(dt, t) }
    this._build();
  }

  _build() {
    const g = this.game.grid;
    const th = this.theme;
    const rng = this.rng;
    const w = g.w;
    const h = g.h;

    // ---------------------------------------------------------------- tiles
    const tileGeo = new THREE.BoxGeometry(1, 0.4, 1);
    tileGeo.translate(0, -0.2, 0);
    const tileMat = mat('#ffffff', { roughness: 0.95 });
    const cells = [];
    for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) if (g.get(x, z) !== T.VOID) cells.push([x, z, g.get(x, z)]);

    // bridge tiles for path segments outside the grid
    const bridges = [];
    for (const wp of this.game.level.paths) {
      for (let i = 0; i < wp.length - 1; i++) {
        let [x0, z0] = wp[i];
        const [x1, z1] = wp[i + 1];
        const sx = Math.sign(x1 - x0);
        const sz = Math.sign(z1 - z0);
        for (let k = 0; k < 200; k++) {
          if (!g.inBounds(x0, z0)) bridges.push([x0, z0]);
          if (x0 === x1 && z0 === z1) break;
          if (x0 !== x1) x0 += sx;
          else z0 += sz;
        }
      }
    }

    const tiles = new THREE.InstancedMesh(tileGeo, tileMat, cells.length + bridges.length);
    tiles.receiveShadow = true;
    const m4 = new THREE.Matrix4();
    const col = new THREE.Color();
    let n = 0;
    const grassA = new THREE.Color(th.grass);
    const grassB = new THREE.Color(th.grass2);
    const pathA = new THREE.Color(th.path);
    const pathB = new THREE.Color(th.path2);
    for (const [x, z, type] of cells) {
      let y = 0;
      if (type === T.PATH) {
        y = PATH_Y;
        col.copy(pathA).lerp(pathB, rng.next() * 0.8);
      } else if (type === T.WATER) {
        y = WATER_Y - 0.12;
        col.set(th.cliff);
      } else {
        y = (rng.next() - 0.5) * 0.03;
        const noise = (Math.sin(x * 0.9 + z * 0.4) + Math.cos(z * 0.7 - x * 0.3)) * 0.25 + 0.5;
        col.copy(grassA).lerp(grassB, Math.min(1, Math.max(0, noise + (rng.next() - 0.5) * 0.4)));
      }
      m4.makeTranslation(x + 0.5, y, z + 0.5);
      tiles.setMatrixAt(n, m4);
      tiles.setColorAt(n, col);
      n++;
    }
    for (const [x, z] of bridges) {
      m4.makeScale(1, 0.5, 0.9).setPosition(x + 0.5, PATH_Y, z + 0.5);
      tiles.setMatrixAt(n, m4);
      tiles.setColorAt(n, col.set(th.trunk).offsetHSL(0, 0, (rng.next() - 0.5) * 0.08));
      n++;
    }
    tiles.instanceMatrix.needsUpdate = true;
    if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
    this.group.add(tiles);
    this.tiles = tiles;

    // ---------------------------------------------------------------- path edge stones
    const stoneGeo = new THREE.BoxGeometry(0.16, 0.08, 0.16);
    const stones = [];
    for (const [x, z, type] of cells) {
      if (type !== T.PATH) continue;
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nt = g.get(x + dx, z + dz);
        if (nt === T.PATH || nt === T.VOID) continue;
        if (!g.inBounds(x + dx, z + dz)) continue;
        for (let k = 0; k < 3; k++) {
          const along = (k - 1) * 0.32 + (rng.next() - 0.5) * 0.08;
          stones.push([x + 0.5 + dx * 0.45 + (dz ? along : 0), z + 0.5 + dz * 0.45 + (dx ? along : 0)]);
        }
      }
    }
    if (stones.length) {
      const sm = new THREE.InstancedMesh(stoneGeo, mat('#ffffff'), stones.length);
      stones.forEach(([x, z], i) => {
        m4.makeRotationY(rng.next() * 3).setPosition(x, PATH_Y + 0.02, z);
        sm.setMatrixAt(i, m4);
        sm.setColorAt(i, col.set(th.rock).offsetHSL(0, 0, (rng.next() - 0.3) * 0.12));
      });
      sm.receiveShadow = true;
      this.group.add(sm);
    }

    // ---------------------------------------------------------------- cliffs (island underside)
    const edgeDist = new Float32Array(w * h).fill(0);
    for (let z = 0; z < h; z++)
      for (let x = 0; x < w; x++) {
        let d = Math.min(x, z, w - 1 - x, h - 1 - z) + 1;
        // distance to void tiles
        for (let r = 1; r < 5 && r < d; r++) {
          let found = false;
          for (let oz = -r; oz <= r && !found; oz++)
            for (let ox = -r; ox <= r; ox++) if (g.get(x + ox, z + oz) === T.VOID && g.inBounds(x + ox, z + oz)) found = true;
          if (found) {
            d = r;
            break;
          }
        }
        edgeDist[z * w + x] = d;
      }
    const cliffGeo = new THREE.BoxGeometry(1, 1, 1);
    cliffGeo.translate(0, -0.5, 0);
    const cliffs = new THREE.InstancedMesh(cliffGeo, mat('#ffffff', { roughness: 1 }), cells.length);
    const cTop = new THREE.Color(th.cliff);
    const cBot = new THREE.Color(th.cliffDark);
    cells.forEach(([x, z], i) => {
      const d = edgeDist[z * w + x];
      const depth = 0.6 + Math.min(d, 6) * 0.55 + rng.next() * 0.5;
      const inset = d <= 1 ? 0.92 : 1;
      m4.makeScale(inset, depth, inset).setPosition(x + 0.5, -0.38, z + 0.5);
      cliffs.setMatrixAt(i, m4);
      cliffs.setColorAt(i, col.copy(cTop).lerp(cBot, Math.min(1, depth / 4)));
    });
    cliffs.castShadow = false;
    cliffs.receiveShadow = true;
    this.group.add(cliffs);

    // hanging rocks under the island
    const hangGeo = new THREE.ConeGeometry(0.5, 1, 5);
    hangGeo.rotateX(Math.PI);
    hangGeo.translate(0, -0.5, 0);
    const hangCount = Math.floor(cells.length / 6);
    const hangs = new THREE.InstancedMesh(hangGeo, mat(th.cliffDark, { roughness: 1 }), hangCount);
    for (let i = 0; i < hangCount; i++) {
      const [x, z] = cells[Math.floor(rng.next() * cells.length)];
      const d = edgeDist[z * w + x];
      const base = -0.38 - (0.6 + Math.min(d, 6) * 0.55);
      const s = rng.range(0.6, 1.4);
      m4.makeScale(s, rng.range(1, 3) * s, s).setPosition(x + 0.5 + rng.range(-0.3, 0.3), base + 0.2, z + 0.5 + rng.range(-0.3, 0.3));
      hangs.setMatrixAt(i, m4);
    }
    this.group.add(hangs);

    // ---------------------------------------------------------------- water
    const water = cells.filter((c) => c[2] === T.WATER);
    if (water.length) {
      const wg = new THREE.PlaneGeometry(1, 1);
      wg.rotateX(-Math.PI / 2);
      const wm = mat(th.water, { transparent: true, opacity: 0.82, roughness: 0.15, metalness: 0.2, emissive: th.water, emissiveIntensity: 0.25 });
      const wmesh = new THREE.InstancedMesh(wg, wm, water.length);
      water.forEach(([x, z], i) => {
        m4.makeTranslation(x + 0.5, WATER_Y, z + 0.5);
        wmesh.setMatrixAt(i, m4);
      });
      wmesh.receiveShadow = true;
      this.group.add(wmesh);
      this.animated.push({
        update: (dt, t) => {
          wmesh.position.y = Math.sin(t * 1.2) * 0.015;
        },
      });
    }

    // ---------------------------------------------------------------- decorations
    const decorNames = th.decor || ['rock'];
    const byName = new Map();
    for (const [x, z, type] of cells) {
      if (type !== T.BLOCKED) continue;
      let name = g.decor[g.idx(x, z)];
      if (!name || name === 'auto') name = decorNames[Math.floor(rng.next() * decorNames.length)];
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push([x, z]);
    }
    // sparse decorative grass tufts / pebbles on buildable tiles (purely visual)
    for (const [name, spots] of byName) {
      const variants = [0, 1, 2].map(() => buildDecor(name, th, rng));
      const buckets = [[], [], []];
      for (const s of spots) buckets[Math.floor(rng.next() * 3)].push(s);
      variants.forEach((geo, vi) => {
        const list = buckets[vi];
        if (!list.length) {
          geo.dispose();
          return;
        }
        const im = new THREE.InstancedMesh(geo, mat('#ffffff', { vertexColors: true }), list.length);
        list.forEach(([x, z], i) => {
          const s = rng.range(0.85, 1.2);
          m4.makeRotationY(rng.next() * Math.PI * 2)
            .scale(new THREE.Vector3(s, s, s))
            .setPosition(x + 0.5 + rng.range(-0.12, 0.12), 0, z + 0.5 + rng.range(-0.12, 0.12));
          im.setMatrixAt(i, m4);
        });
        im.castShadow = true;
        im.receiveShadow = true;
        this.group.add(im);
      });
    }

    // ---------------------------------------------------------------- power nodes
    const nodes = cells.filter((c) => c[2] === T.NODE);
    for (const [x, z] of nodes) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.42, 24), glow(th.accent, 1.8));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x + 0.5, 0.015, z + 0.5);
      this.group.add(ring);
      const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), glow(th.accent, 2.5));
      rune.position.set(x + 0.5, 0.35, z + 0.5);
      this.group.add(rune);
      const phase = rng.next() * 6;
      this.animated.push({
        update: (dt, t) => {
          rune.position.y = 0.3 + Math.sin(t * 2 + phase) * 0.06;
          rune.rotation.y += dt * 1.5;
          ring.material.emissiveIntensity = 1.4 + Math.sin(t * 3 + phase) * 0.5;
        },
      });
    }

    // ---------------------------------------------------------------- spawn portals + core
    const spawnSeen = new Set();
    this.portals = [];
    this.game.paths.forEach((p) => {
      const s = p.start;
      const key = `${s.x.toFixed(1)},${s.z.toFixed(1)}`;
      if (spawnSeen.has(key)) return;
      spawnSeen.add(key);
      const portal = makePortal(th.accent === '#fff2a8' ? '#b44dff' : th.accent);
      portal.position.set(s.x, 0, s.z);
      const d = p.dirAt(0.01);
      portal.rotation.y = Math.atan2(d.x, d.z);
      this.group.add(portal);
      this.portals.push(portal);
      this.animated.push({ update: (dt, t) => portal.userData.update(dt, t) });
    });

    const end = this.game.paths[0].end;
    const core = makeCore();
    core.position.set(end.x, 0, end.z);
    this.group.add(core);
    this.core = core;
    this.animated.push({ update: (dt, t) => core.userData.update(dt, t) });

    // ---------------------------------------------------------------- sky, clouds, distant islets
    this._buildSky();
    this._buildClouds(w, h);
    this._buildIslets(w, h);

    // ---------------------------------------------------------------- build grid overlay
    const lines = [];
    for (const [x, z, type] of cells) {
      if (type !== T.GRASS && type !== T.NODE) continue;
      const y = 0.02;
      lines.push(x + 0.04, y, z + 0.04, x + 0.96, y, z + 0.04);
      lines.push(x + 0.96, y, z + 0.04, x + 0.96, y, z + 0.96);
      lines.push(x + 0.96, y, z + 0.96, x + 0.04, y, z + 0.96);
      lines.push(x + 0.04, y, z + 0.96, x + 0.04, y, z + 0.04);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    this.gridLines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.18, depthWrite: false }));
    this.gridLines.visible = false;
    this.group.add(this.gridLines);
  }

  _buildSky() {
    const th = this.theme;
    const geo = new THREE.SphereGeometry(300, 24, 16);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(th.skyTop) },
        bottom: { value: new THREE.Color(th.skyBottom) },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 bottom; varying vec3 vP;
        void main(){ float t = smoothstep(-0.35, 0.65, vP.y); gl_FragColor = vec4(mix(bottom, top, t), 1.0);
        #include <colorspace_fragment>
        }`,
    });
    const sky = new THREE.Mesh(geo, m);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    this.sky = sky;
    this.group.add(sky);
  }

  _buildClouds(w, h) {
    const rng = this.rng;
    const cloudMat = mat('#ffffff', { transparent: true, opacity: 0.88, roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.15 });
    const geo = new THREE.IcosahedronGeometry(1, 1);
    this.clouds = [];
    for (let i = 0; i < 14; i++) {
      const c = new THREE.Group();
      const puffs = rng.int(3, 6);
      for (let k = 0; k < puffs; k++) {
        const m = new THREE.Mesh(geo, cloudMat);
        const s = rng.range(0.8, 1.8);
        m.scale.set(s * 1.3, s * 0.7, s);
        m.position.set(k * 1.1 - puffs * 0.5, rng.range(-0.2, 0.3), rng.range(-0.5, 0.5));
        c.add(m);
      }
      const angle = rng.next() * Math.PI * 2;
      const r = Math.max(w, h) * rng.range(0.55, 1.1);
      c.position.set(w / 2 + Math.cos(angle) * r, rng.range(-6, -2.5), h / 2 + Math.sin(angle) * r);
      c.userData.speed = rng.range(0.08, 0.25);
      this.group.add(c);
      this.clouds.push(c);
    }
    this.animated.push({
      update: (dt) => {
        for (const c of this.clouds) {
          c.position.x += c.userData.speed * dt;
          if (c.position.x > w / 2 + Math.max(w, h) * 1.2) c.position.x = w / 2 - Math.max(w, h) * 1.2;
        }
      },
    });
  }

  _buildIslets(w, h) {
    const rng = this.rng;
    const th = this.theme;
    for (let i = 0; i < 7; i++) {
      const g = new THREE.Group();
      const s = rng.range(1, 2.6);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(s, s * 0.9, 0.3, 7), mat(th.grass));
      const bottom = new THREE.Mesh(new THREE.ConeGeometry(s * 0.9, s * 2.2, 7), mat(th.cliff));
      bottom.rotation.x = Math.PI;
      bottom.position.y = -s * 1.1 - 0.15;
      g.add(top, bottom);
      const angle = (i / 7) * Math.PI * 2 + rng.next();
      const r = Math.max(w, h) * rng.range(0.9, 1.5);
      g.position.set(w / 2 + Math.cos(angle) * r, rng.range(-5, 3), h / 2 + Math.sin(angle) * r);
      const phase = rng.next() * 6;
      const baseY = g.position.y;
      this.animated.push({ update: (dt, t) => (g.position.y = baseY + Math.sin(t * 0.4 + phase) * 0.3) });
      this.group.add(g);
    }
  }

  setGridVisible(v) {
    this.gridLines.visible = v;
  }

  /** visual hit on the core (life lost) */
  pulseCore() {
    this.core.userData.pulse = 1;
  }

  update(dt, t) {
    for (const a of this.animated) a.update(dt, t);
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
}

function makePortal(color) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.08, 8, 24), glow(color, 2.2));
  ring.position.y = 0.65;
  g.add(ring);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), basic(color, { transparent: true, opacity: 0.45, additive: true, side: THREE.DoubleSide }));
  disc.position.y = 0.65;
  g.add(disc);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 0.12, 8), mat('#3a3346'));
  base.position.y = 0.0;
  g.add(base);
  for (let i = 0; i < 2; i++) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.2, 0.14), mat('#4a4257'));
    pillar.position.set(i ? 0.66 : -0.66, 0.6, 0);
    g.add(pillar);
  }
  g.userData.update = (dt, t) => {
    disc.material.opacity = 0.35 + Math.sin(t * 3) * 0.12;
    disc.rotation.z += dt;
    ring.rotation.z -= dt * 0.6;
  };
  return g;
}

function makeCore() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.25, 8), mat('#d8d3c4'));
  base.position.y = 0.05;
  base.castShadow = true;
  g.add(base);
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 0.35, 8), mat('#bdb6a3'));
  ped.position.y = 0.33;
  g.add(ped);
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), glow('#5ef2ff', 2.2));
  crystal.scale.set(1, 1.6, 1);
  crystal.position.y = 1.15;
  crystal.castShadow = true;
  g.add(crystal);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.03, 6, 32), glow('#5ef2ff', 2));
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 1.15;
  g.add(halo);
  g.userData.pulse = 0;
  g.userData.update = (dt, t) => {
    crystal.rotation.y += dt * 0.8;
    crystal.position.y = 1.15 + Math.sin(t * 1.6) * 0.08;
    halo.rotation.z += dt * 0.5;
    halo.position.y = crystal.position.y;
    const p = g.userData.pulse;
    if (p > 0) g.userData.pulse = Math.max(0, p - dt * 1.8);
    const red = g.userData.pulse;
    crystal.material.emissive.setRGB(0.37 + red * 0.63, 0.95 * (1 - red), 1 * (1 - red));
    crystal.material.color.copy(crystal.material.emissive);
    const s = 1 + red * 0.25;
    crystal.scale.set(s, 1.6 * s, s);
  };
  // unique material so the red flash doesn't affect other glow('#5ef2ff') users
  crystal.material = crystal.material.clone();
  return g;
}
