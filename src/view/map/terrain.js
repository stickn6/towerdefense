import * as THREE from 'three';
import { T } from '../../sim/constants.js';
import { GeoBatch, trs } from './batch.js';
import { paint, compose, at, warp, jitterColor } from './decor.js';

/**
 * Island terrain: chamfered ground tiles, sunken road with per-biome surfaces and curbs, layered rock
 * strata under the island, overhanging lip drips, hanging roots/icicles/crystals and subtle ground
 * detail on buildable tiles. Everything is instanced or baked into a few batches.
 */
export const TILE_TOP = 0;
export const TILE_H = 0.3;
export const DIRS4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** shared terrain analysis used by every builder */
export function analyzeTerrain(game) {
  const g = game.grid;
  const w = g.w;
  const h = g.h;
  const land = (x, z) => g.inBounds(x, z) && g.get(x, z) !== T.VOID;
  const cells = [];
  for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) if (land(x, z)) cells.push({ x, z, type: g.get(x, z) });

  // bridges: path segments outside the island (incl. over interior void holes)
  const bridgeKeys = new Set();
  const bridges = [];
  for (const wp of game.level.paths) {
    for (let i = 0; i < wp.length - 1; i++) {
      let [x0, z0] = wp[i];
      const [x1, z1] = wp[i + 1];
      const sx = Math.sign(x1 - x0);
      const sz = Math.sign(z1 - z0);
      for (let k = 0; k < 400; k++) {
        if (!land(x0, z0)) {
          const key = x0 + ',' + z0;
          if (!bridgeKeys.has(key)) {
            bridgeKeys.add(key);
            bridges.push({ x: x0, z: z0 });
          }
        }
        if (x0 === x1 && z0 === z1) break;
        if (x0 !== x1) x0 += sx;
        else z0 += sz;
      }
    }
  }

  // edge distance (BFS from non-land, 4-neighbour)
  const edgeDist = new Uint8Array(w * h).fill(255);
  const q = [];
  for (const c of cells) {
    for (const [dx, dz] of DIRS4)
      if (!land(c.x + dx, c.z + dz)) {
        edgeDist[c.z * w + c.x] = 1;
        q.push(c.x, c.z);
        break;
      }
  }
  for (let qi = 0; qi < q.length; qi += 2) {
    const x = q[qi];
    const z = q[qi + 1];
    const d = edgeDist[z * w + x];
    for (const [dx, dz] of DIRS4) {
      const nx = x + dx;
      const nz = z + dz;
      if (!land(nx, nz)) continue;
      const i = nz * w + nx;
      if (edgeDist[i] > d + 1) {
        edgeDist[i] = d + 1;
        q.push(nx, nz);
      }
    }
  }
  const isPathLike = (x, z) => (g.inBounds(x, z) && g.get(x, z) === T.PATH) || bridgeKeys.has(x + ',' + z);
  return { g, w, h, cells, bridges, bridgeKeys, edgeDist, land, isPathLike };
}

/** smooth-ish value noise for colour patches */
function patch(x, z, s = 1) {
  return (Math.sin(x * 0.7 * s + z * 0.35 * s) + Math.cos(z * 0.62 * s - x * 0.28 * s) + Math.sin((x + z) * 0.23 * s + 1.7)) / 3;
}

/** tile geometry: chamfered top + skirt; vertex colour darkens below the lip (soil) */
function makeTileGeo(chamfer = 0.045, lipDark = 0.62) {
  const top = new THREE.CylinderGeometry((0.5 - chamfer) * Math.SQRT2, 0.5 * Math.SQRT2, chamfer, 4, 1);
  top.rotateY(Math.PI / 4);
  top.translate(0, -chamfer / 2, 0);
  const body = new THREE.BoxGeometry(1, TILE_H - chamfer, 1);
  body.translate(0, -chamfer - (TILE_H - chamfer) / 2, 0);
  const a = paint(top, '#ffffff');
  const b = paint(body, '#ffffff');
  // darken the skirt below the lip
  const pc = b.attributes.position;
  const cc = b.attributes.color;
  for (let i = 0; i < pc.count; i++) {
    const y = pc.getY(i);
    const k = y < -chamfer - 0.06 ? lipDark : 0.92;
    cc.setXYZ(i, k, k, k);
  }
  const geo = new THREE.BufferGeometry();
  const merged = [a, b];
  let n = 0;
  for (const m of merged) n += m.attributes.position.count;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  let o = 0;
  for (const m of merged) {
    pos.set(m.attributes.position.array, o * 3);
    col.set(m.attributes.color.array, o * 3);
    o += m.attributes.position.count;
    m.dispose();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Ground tiles (grass / blocked / node / water basin) + path tiles.
 * Returns { tiles: InstancedMesh, pathTiles: InstancedMesh|null, materials: [] }
 */
export function buildTiles(info, theme, rng, Y) {
  const { cells, bridges } = info;
  const grassA = new THREE.Color(theme.grass);
  const grassB = new THREE.Color(theme.grass2);
  const col = new THREE.Color();
  const m4 = new THREE.Matrix4();
  const materials = [];

  const ground = cells.filter((c) => c.type !== T.PATH);
  const tileMat = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 });
  materials.push(tileMat);
  const tileGeo = makeTileGeo(0.045, theme.style === 'void' || theme.style === 'crystal' ? 0.55 : 0.6);
  const tiles = new THREE.InstancedMesh(tileGeo, tileMat, Math.max(1, ground.length));
  tiles.count = ground.length;
  tiles.receiveShadow = true;
  ground.forEach((c, i) => {
    let y = (rng.next() - 0.5) * 0.024;
    if (c.type === T.WATER) {
      y = Y.WATER - 0.1;
      col.set(theme.waterDeep || theme.cliffDark).multiplyScalar(0.6);
    } else {
      const n = patch(c.x, c.z) * 0.5 + 0.5;
      const t = THREE.MathUtils.clamp(n + (rng.next() - 0.5) * 0.35, 0, 1);
      col.copy(grassA).lerp(grassB, t);
      col.offsetHSL((rng.next() - 0.5) * 0.012, (rng.next() - 0.5) * 0.04, (rng.next() - 0.5) * 0.03);
      if (theme.style === 'verdant' && rng.chance(0.06)) col.offsetHSL(0.015, 0.05, 0.04);
      if (theme.style === 'frost' && rng.chance(0.08)) col.offsetHSL(0.02, 0.1, -0.03);
    }
    m4.makeTranslation(c.x + 0.5, y, c.z + 0.5);
    tiles.setMatrixAt(i, m4);
    tiles.setColorAt(i, col);
  });
  tiles.instanceMatrix.needsUpdate = true;
  if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;

  // ------------------------------------------------ path tiles (flat, seamless; joints may glow)
  const pcells = cells.filter((c) => c.type === T.PATH);
  const all = [...pcells.map((c) => ({ x: c.x, z: c.z, bridge: false })), ...bridges.map((b) => ({ x: b.x, z: b.z, bridge: true }))];
  let pathTiles = null;
  if (all.length) {
    const glow = theme.pathGlow || 0;
    const pathMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      flatShading: true,
      roughness: 0.95,
      metalness: 0,
      emissive: glow > 0 ? theme.grout : '#000000',
      emissiveIntensity: glow,
    });
    materials.push(pathMat);
    const pg = new THREE.BoxGeometry(1, 0.26, 1);
    pg.translate(0, -0.13, 0);
    pathTiles = new THREE.InstancedMesh(pg, pathMat, all.length);
    pathTiles.receiveShadow = true;
    const pA = new THREE.Color(glow > 0 ? theme.grout : theme.path);
    const pB = new THREE.Color(glow > 0 ? theme.grout : theme.path2);
    all.forEach((c, i) => {
      if (c.bridge) {
        // bridge deck base sits a bit lower and thinner; the deck itself is in the path batch
        m4.makeScale(0.94, 0.55, 0.94).setPosition(c.x + 0.5, Y.PATH - 0.04, c.z + 0.5);
        col.set(glow > 0 ? theme.grout : theme.cliffDark);
      } else {
        m4.makeTranslation(c.x + 0.5, Y.PATH - 0.012, c.z + 0.5);
        col.copy(pA).lerp(pB, rng.next() * 0.7);
        if (glow > 0) col.multiplyScalar(0.25);
      }
      pathTiles.setMatrixAt(i, m4);
      pathTiles.setColorAt(i, col);
    });
    pathTiles.instanceMatrix.needsUpdate = true;
    if (pathTiles.instanceColor) pathTiles.instanceColor.needsUpdate = true;
  }
  return { tiles, pathTiles, materials, geos: [tileGeo] };
}

/**
 * Layered rock strata under the island (one InstancedMesh of boxes). Bands sit at global heights so
 * they read as geological layers; edge cells recede with depth (inverted-mountain silhouette).
 * Returns { mesh, bottoms: [{x, z, y}] } — bottoms are where hanging details attach.
 */
export function buildStrata(info, theme, rng) {
  const { cells, edgeDist, w, land } = info;
  const strata = theme.strata?.length ? theme.strata : [theme.cliff, theme.cliffDark];
  const bounds = [-TILE_H];
  let y = -TILE_H;
  for (let i = 0; i < 26; i++) {
    y -= 0.3 + (i % 3) * 0.1 + (i > 3 ? 0.14 : 0) + (i > 9 ? 0.2 : 0);
    bounds.push(y);
  }
  const boxes = [];
  const bottoms = [];
  for (const c of cells) {
    const d = edgeDist[c.z * w + c.x];
    const out = DIRS4.map(([dx, dz]) => !land(c.x + dx, c.z + dz));
    const isEdge = out.some(Boolean);
    const depth = 1.25 + (Math.min(d, 8) - 1) * 1.55 + rng.next() * 0.45;
    let k = 0;
    let inset = 0;
    while (k < bounds.length - 1 && -bounds[k] < TILE_H + depth) {
      const top = bounds[k] + (k ? (rng.next() - 0.5) * 0.05 : 0);
      const bot = bounds[k + 1] + (rng.next() - 0.5) * 0.05;
      if (isEdge && k > 0) inset = Math.min(0.42, inset + rng.range(0.03, 0.1));
      // extents (inset only on outward sides)
      let x0 = c.x;
      let x1 = c.x + 1;
      let z0 = c.z;
      let z1 = c.z + 1;
      const wob = k === 0 ? 0 : rng.range(-0.025, 0.04);
      if (out[0]) x1 -= inset + wob;
      if (out[1]) x0 += inset + wob;
      if (out[2]) z1 -= inset + wob;
      if (out[3]) z0 += inset + wob;
      const ci = (k + (k > 0 && rng.chance(0.08) ? 1 : 0)) % strata.length;
      boxes.push({ x0, x1, z0, z1, top, bot, color: strata[ci], dark: Math.min(0.45, k * 0.045) });
      k++;
    }
    const last = boxes[boxes.length - 1];
    bottoms.push({ x: (last.x0 + last.x1) / 2, z: (last.z0 + last.z1) / 2, y: last.bot, edge: isEdge, w: last.x1 - last.x0, d: last.z1 - last.z0 });
  }
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 1, metalness: 0 });
  const mesh = new THREE.InstancedMesh(geo, mat, boxes.length);
  const m4 = new THREE.Matrix4();
  const col = new THREE.Color();
  boxes.forEach((b, i) => {
    m4.makeScale(b.x1 - b.x0, b.top - b.bot, b.z1 - b.z0).setPosition((b.x0 + b.x1) / 2, (b.top + b.bot) / 2, (b.z0 + b.z1) / 2);
    mesh.setMatrixAt(i, m4);
    col.set(b.color).offsetHSL(0, 0, (rng.next() - 0.5) * 0.04 - b.dark * 0.3);
    mesh.setColorAt(i, col);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.receiveShadow = true;
  return { mesh, bottoms, material: mat, geo };
}

/**
 * Lip drips / neon rim along the island's top edge, plus hanging roots / icicles / crystals /
 * stalactites under the island. Adds into `batch` (env material: glow + sway supported).
 */
export function buildEdgesAndUnderside(info, theme, rng, batch, bottoms) {
  const { cells, land } = info;
  const st = theme.style;
  const fringe = theme.fringe || theme.grass;
  const drip = paint(new THREE.ConeGeometry(1, 1, 4), '#ffffff');
  drip.rotateX(Math.PI);
  drip.translate(0, -0.5, 0);
  const tint = new THREE.Color();
  const tmpCol = (hex, l = 0) => tint.set(hex).offsetHSL(0, 0, l).clone();
  const rim = paint(new THREE.BoxGeometry(1, 1, 1), '#ffffff', 1);

  for (const c of cells) {
    if (c.type === T.PATH) continue;
    DIRS4.forEach(([dx, dz]) => {
      if (land(c.x + dx, c.z + dz)) return;
      // face centre on the outward side
      const fx = c.x + 0.5 + dx * 0.5;
      const fz = c.z + 0.5 + dz * 0.5;
      const along = dz !== 0 ? [1, 0] : [0, 1];
      if (st === 'void') {
        // neon rim along the lip
        batch.add(rim, trs(fx + dx * 0.005, -0.03, fz + dz * 0.005, 0, [along[0] ? 0.98 : 0.03, 0.025, along[1] ? 0.98 : 0.03]), { tint: tmpCol(theme.accent), glowMul: 2.2 });
        return;
      }
      const n = rng.int(2, 4);
      for (let i = 0; i < n; i++) {
        const t = rng.range(-0.42, 0.42);
        const r = rng.range(0.06, 0.12);
        const hh = rng.range(0.14, 0.32);
        const x = fx + along[0] * t + dx * 0.01;
        const z = fz + along[1] * t + dz * 0.01;
        batch.add(drip, trs(x, -0.02, z, rng.next(), [r, hh, r * 0.6]), { tint: tmpCol(fringe, (rng.next() - 0.5) * 0.06) });
        if (st === 'frost' && rng.chance(0.55)) batch.add(drip, trs(x + along[0] * 0.05, -0.08, z + along[1] * 0.05, 0, [0.025, rng.range(0.2, 0.45), 0.025]), { tint: tmpCol('#bff4ff'), glowMul: 0 });
      }
    });
  }
  rim.dispose();

  // ------------------------------------------------ hanging stuff under the island
  const under = theme.under;
  const rock = paint(new THREE.ConeGeometry(0.5, 1, 5), '#ffffff');
  rock.rotateX(Math.PI);
  rock.translate(0, -0.5, 0);
  warp(rock, 0.12, 3);
  const strata = theme.strata?.length ? theme.strata : [theme.cliff, theme.cliffDark];
  const darkest = strata[strata.length - 1];
  for (const b of bottoms) {
    if (rng.next() > (b.edge ? 0.55 : 0.35)) continue;
    const s = rng.range(0.35, 0.8);
    batch.add(rock, trs(b.x + rng.range(-0.2, 0.2), b.y + 0.05, b.z + rng.range(-0.2, 0.2), rng.next() * 3, [s, rng.range(0.8, 2.6) * s, s]), { tint: tmpCol(darkest, (rng.next() - 0.5) * 0.06) });
  }
  // style extras hanging from the lip & bottom
  const edgeCells = cells.filter((c) => DIRS4.some(([dx, dz]) => !land(c.x + dx, c.z + dz)));
  if (under === 'roots') {
    const root = paint(new THREE.CylinderGeometry(0.012, 0.022, 1, 4), '#ffffff');
    root.translate(0, -0.5, 0);
    const leaf = paint(new THREE.OctahedronGeometry(0.05, 0), '#ffffff');
    for (const c of edgeCells) {
      if (!rng.chance(0.55)) continue;
      const [dx, dz] = DIRS4.find(([ox, oz]) => !land(c.x + ox, c.z + oz));
      const t = rng.range(-0.4, 0.4);
      const x = c.x + 0.5 + dx * 0.5 + (dz ? t : 0) + dx * 0.02;
      const z = c.z + 0.5 + dz * 0.5 + (dx ? t : 0) + dz * 0.02;
      const len = rng.range(0.5, 1.4);
      batch.add(root, trs(x, -0.25, z, 0, [1, len, 1], dz * 0.15, -dx * 0.15), { tint: tmpCol(theme.trunk, -0.05), sway: 0.06 });
      if (rng.chance(0.6)) batch.add(leaf, trs(x, -0.25 - len * 0.6, z, rng.next(), [1, 1.6, 1]), { tint: tmpCol(theme.foliage2), sway: 0.05 });
    }
    root.dispose();
    leaf.dispose();
  } else if (under === 'icicles' || under === 'crystals' || under === 'sandstone' || under === 'void') {
    const spike = paint(new THREE.ConeGeometry(1, 1, 5), '#ffffff', under === 'icicles' ? 0.35 : under === 'sandstone' ? 0 : 1.4);
    spike.rotateX(Math.PI);
    spike.translate(0, -0.5, 0);
    const palette = under === 'icicles' ? ['#bff4ff', '#e6fbff', '#9fe6ff'] : under === 'crystals' ? [theme.foliage, theme.foliage2] : under === 'void' ? [theme.foliage, theme.foliage2] : strata;
    for (const b of bottoms) {
      if (!rng.chance(b.edge ? 0.45 : 0.18)) continue;
      const n = rng.int(1, 3);
      for (let i = 0; i < n; i++) {
        const r = rng.range(0.05, 0.14);
        batch.add(spike, trs(b.x + rng.range(-0.3, 0.3), b.y + 0.06, b.z + rng.range(-0.3, 0.3), rng.next(), [r, rng.range(0.4, 1.3), r], rng.range(-0.15, 0.15), rng.range(-0.15, 0.15)), {
          tint: tmpCol(rng.pick(palette)),
        });
      }
    }
    // a few right under the lip so they read from the default camera
    for (const c of edgeCells) {
      if (!rng.chance(under === 'sandstone' ? 0.15 : 0.35)) continue;
      const [dx, dz] = DIRS4.find(([ox, oz]) => !land(c.x + ox, c.z + oz));
      const t = rng.range(-0.4, 0.4);
      const r = rng.range(0.03, 0.07);
      batch.add(spike, trs(c.x + 0.5 + dx * 0.4 + (dz ? t : 0), -0.3, c.z + 0.5 + dz * 0.4 + (dx ? t : 0), rng.next(), [r, rng.range(0.25, 0.6), r]), { tint: tmpCol(rng.pick(palette)) });
    }
    spike.dispose();
    if (under === 'void') {
      // floating rubble orbiting below the island
      const chunk = warp(paint(new THREE.DodecahedronGeometry(0.2, 0), '#ffffff', { bob: 0.12 }), 0.2, 7);
      for (let i = 0; i < Math.min(26, bottoms.length / 4); i++) {
        const b = rng.pick(bottoms);
        batch.add(chunk, trs(b.x + rng.range(-1.2, 1.2), b.y - rng.range(0.4, 2.2), b.z + rng.range(-1.2, 1.2), rng.next() * 3, rng.range(0.5, 1.6), rng.next(), rng.next()), { tint: tmpCol(theme.cliff), phase: rng.next() * 6 });
      }
      chunk.dispose();
    }
  }
  drip.dispose();
  rock.dispose();
}

/**
 * Road surface per biome (cobbles, sand ruts, packed snow, crystal slabs, void slabs), bridges and curbs.
 */
export function buildPathSurface(info, theme, rng, batch, Y) {
  const { cells, bridges, isPathLike, land, g } = info;
  const st = theme.pathStyle || 'cobble';
  const stone = theme.stone || theme.rock;
  const tint = new THREE.Color();
  const tc = (hex, l = 0, amt = 0.05) => tint.set(hex).offsetHSL((rng.next() - 0.5) * 0.01, 0, l + (rng.next() - 0.5) * amt).clone();
  const pathCells = [...cells.filter((c) => c.type === T.PATH).map((c) => ({ x: c.x, z: c.z, bridge: false })), ...bridges.map((b) => ({ x: b.x, z: b.z, bridge: true }))];
  const top = Y.PATH;

  const cob = warp(paint(new THREE.CylinderGeometry(0.5, 0.52, 1, 6), '#ffffff'), 0.06, 1);
  const slab = paint(new THREE.BoxGeometry(1, 1, 1), '#ffffff');
  const glowBox = paint(new THREE.BoxGeometry(1, 1, 1), '#ffffff', 1);
  const disc = paint(new THREE.CylinderGeometry(0.5, 0.5, 1, 7), '#ffffff');
  const dome = paint(new THREE.SphereGeometry(0.5, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2), '#ffffff');
  const spike = paint(new THREE.ConeGeometry(0.5, 1, 5), '#ffffff', 1);
  spike.translate(0, 0.5, 0);
  const pebble = paint(new THREE.DodecahedronGeometry(0.5, 0), '#ffffff');

  for (const c of pathCells) {
    const cx = c.x + 0.5;
    const cz = c.z + 0.5;
    const horiz = isPathLike(c.x - 1, c.z) || isPathLike(c.x + 1, c.z);
    const vert = isPathLike(c.x, c.z - 1) || isPathLike(c.x, c.z + 1);
    const corner = horiz && vert;
    if (c.bridge) {
      buildBridgeTile(c, { horiz, vert }, theme, rng, batch, top, { slab, glowBox, spike, tc, isPathLike, land });
      continue;
    }
    if (st === 'cobble') {
      for (let i = 0; i < 3; i++)
        for (let k = 0; k < 3; k++) {
          if (rng.chance(0.12)) continue;
          const x = cx + (i - 1) * 0.31 + rng.range(-0.035, 0.035);
          const z = cz + (k - 1) * 0.31 + rng.range(-0.035, 0.035);
          const s = rng.range(0.24, 0.3);
          batch.add(cob, trs(x, top - 0.018 + rng.range(-0.006, 0.006), z, rng.next() * 3, [s, 0.04, s * rng.range(0.85, 1.1)]), { tint: tc(stone, -0.02, 0.12) });
        }
    } else if (st === 'sand') {
      if (!corner) {
        for (const off of [-0.2, 0.2]) {
          const sx = horiz ? 1 : 0.07;
          const sz = horiz ? 0.07 : 1;
          batch.add(slab, trs(cx + (horiz ? 0 : off), top - 0.008, cz + (horiz ? off : 0), 0, [sx, 0.012, sz]), { tint: tc(theme.path2, -0.06, 0.02) });
        }
      }
      if (rng.chance(0.25)) {
        for (let i = 0; i < rng.int(2, 4); i++) {
          const s = rng.range(0.2, 0.3);
          batch.add(slab, trs(cx + rng.range(-0.3, 0.3), top - 0.012, cz + rng.range(-0.3, 0.3), rng.range(-0.2, 0.2), [s, 0.035, s]), { tint: tc(stone, 0, 0.08) });
        }
      }
      for (let i = 0; i < 2; i++) {
        batch.add(slab, trs(cx + rng.range(-0.35, 0.35), top - 0.01, cz + rng.range(-0.35, 0.35), horiz ? Math.PI / 2 : 0, [0.3, 0.012, 0.025]), { tint: tc(theme.path, 0.06, 0.02) });
      }
    } else if (st === 'snow') {
      if (rng.chance(0.3)) batch.add(disc, trs(cx + rng.range(-0.2, 0.2), top - 0.01, cz + rng.range(-0.2, 0.2), rng.next() * 3, [rng.range(0.3, 0.55), 0.012, rng.range(0.25, 0.45)]), { tint: tc('#bfefff'), glowMul: 0 });
      // footprints
      for (let i = 0; i < 3; i++) {
        const t = (i - 1) * 0.3 + rng.range(-0.04, 0.04);
        const side = i % 2 ? 0.08 : -0.08;
        const x = cx + (horiz ? t : side);
        const z = cz + (horiz ? side : t);
        batch.add(disc, trs(x, top - 0.008, z, horiz ? Math.PI / 2 : 0, [0.07, 0.01, 0.12]), { tint: tc(theme.path2, -0.08, 0.02) });
      }
    } else if (st === 'crystal') {
      const s = 0.86;
      batch.add(slab, trs(cx + rng.range(-0.015, 0.015), top - 0.02, cz + rng.range(-0.015, 0.015), rng.range(-0.03, 0.03), [s, 0.04, s]), { tint: tc(stone, 0, 0.06) });
      if (rng.chance(0.35)) {
        const inlay = rng.pick([theme.foliage, theme.foliage2]);
        batch.add(glowBox, trs(cx, top + 0.002, cz, Math.PI / 4, [0.12, 0.012, 0.12]), { tint: tc(inlay, 0, 0.02), glowMul: 1.6 });
      }
    } else if (st === 'void') {
      const splitX = rng.chance(0.5);
      const cut = rng.range(-0.12, 0.12);
      const a0 = -0.46;
      const a1 = 0.46;
      const parts = [
        [a0, cut - 0.035],
        [cut + 0.035, a1],
      ];
      for (const [p0, p1] of parts) {
        const len = p1 - p0;
        const mid = (p0 + p1) / 2;
        const x = cx + (splitX ? mid : 0);
        const z = cz + (splitX ? 0 : mid);
        batch.add(slab, trs(x, top - 0.02 + rng.range(-0.006, 0.006), z, rng.range(-0.04, 0.04), splitX ? [len, 0.045, 0.9] : [0.9, 0.045, len]), { tint: tc(stone, 0, 0.08) });
      }
    }
  }

  // ------------------------------------------------ curbs along path borders
  for (const c of cells) {
    if (c.type !== T.PATH) continue;
    for (const [dx, dz] of DIRS4) {
      const nx = c.x + dx;
      const nz = c.z + dz;
      if (!g.inBounds(nx, nz) || isPathLike(nx, nz) || !land(nx, nz)) continue;
      const fx = c.x + 0.5 + dx * 0.46;
      const fz = c.z + 0.5 + dz * 0.46;
      const along = dz !== 0 ? [1, 0] : [0, 1];
      if (st === 'cobble') {
        for (let k = 0; k < 3; k++) {
          const t = (k - 1) * 0.33 + rng.range(-0.04, 0.04);
          batch.add(pebble, trs(fx + along[0] * t, top + 0.01, fz + along[1] * t, rng.next() * 3, [rng.range(0.13, 0.19), 0.09, rng.range(0.12, 0.17)]), { tint: tc(theme.rock, 0, 0.12) });
        }
      } else if (st === 'sand') {
        if (rng.chance(0.4)) batch.add(slab, trs(fx + along[0] * rng.range(-0.25, 0.25), top + 0.02, fz + along[1] * rng.range(-0.25, 0.25), rng.range(-0.2, 0.2), [along[0] ? 0.32 : 0.12, 0.1, along[1] ? 0.32 : 0.12]), { tint: tc(stone, 0, 0.08) });
        batch.add(dome, trs(fx + along[0] * rng.range(-0.3, 0.3), top - 0.005, fz + along[1] * rng.range(-0.3, 0.3), 0, [along[0] ? 0.5 : 0.2, 0.08, along[1] ? 0.5 : 0.2]), { tint: tc(theme.grass, 0, 0.03) });
      } else if (st === 'snow') {
        for (let k = 0; k < 2; k++) {
          const t = (k - 0.5) * 0.45 + rng.range(-0.06, 0.06);
          batch.add(dome, trs(fx + along[0] * t, top - 0.01, fz + along[1] * t, rng.next(), [along[0] ? 0.5 : 0.2, rng.range(0.08, 0.13), along[1] ? 0.5 : 0.2]), { tint: tc('#f4f8ff', 0, 0.02) });
        }
      } else if (st === 'crystal') {
        batch.add(slab, trs(fx, top + 0.005, fz, 0, [along[0] ? 1 : 0.08, 0.05, along[1] ? 1 : 0.08]), { tint: tc(theme.cliff, 0, 0.04) });
        if (rng.chance(0.45)) {
          const t = rng.range(-0.35, 0.35);
          batch.add(spike, trs(fx + along[0] * t, top + 0.02, fz + along[1] * t, rng.next(), [0.06, rng.range(0.12, 0.22), 0.06], rng.range(-0.2, 0.2), rng.range(-0.2, 0.2)), { tint: tc(rng.pick([theme.foliage, theme.foliage2]), 0, 0.03), glowMul: 1.5 });
        }
      } else if (st === 'void') {
        batch.add(glowBox, trs(fx + dx * 0.02, top + 0.004, fz + dz * 0.02, 0, [along[0] ? 0.9 : 0.025, 0.012, along[1] ? 0.9 : 0.025]), { tint: tc(theme.grout, 0, 0.02), glowMul: 1.8 });
        batch.add(slab, trs(fx - dx * 0.0, top + 0.012, fz, 0, [along[0] ? 1 : 0.06, 0.05, along[1] ? 1 : 0.06]), { tint: tc(theme.cliff, 0.04, 0.04) });
      }
    }
  }
  for (const gg of [cob, slab, glowBox, disc, dome, spike, pebble]) gg.dispose();
}

function buildBridgeTile(c, dir, theme, rng, batch, top, k) {
  const { slab, glowBox, spike, tc } = k;
  const cx = c.x + 0.5;
  const cz = c.z + 0.5;
  const st = theme.pathStyle || 'cobble';
  const horiz = dir.horiz || !dir.vert;
  if (st === 'cobble') {
    // wooden planks across the walking direction + rope rails
    for (let i = 0; i < 5; i++) {
      const t = (i - 2) * 0.2;
      batch.add(slab, trs(cx + (horiz ? t : 0), top - 0.025, cz + (horiz ? 0 : t), rng.range(-0.04, 0.04), horiz ? [0.17, 0.05, 0.96] : [0.96, 0.05, 0.17]), { tint: tc(theme.trunk, 0.05, 0.1) });
    }
    for (const s of [-0.48, 0.48]) {
      batch.add(slab, trs(cx + (horiz ? 0 : s), top + 0.14, cz + (horiz ? s : 0), 0, horiz ? [1, 0.03, 0.03] : [0.03, 0.03, 1]), { tint: tc('#c8a06a') });
      batch.add(slab, trs(cx + (horiz ? -0.45 : s), top + 0.06, cz + (horiz ? s : -0.45), 0, [0.06, 0.24, 0.06]), { tint: tc(theme.trunk, -0.05) });
    }
  } else if (st === 'sand' || st === 'snow') {
    const col = st === 'sand' ? theme.stone || theme.rock : '#cfefff';
    batch.add(slab, trs(cx, top - 0.03, cz, 0, [horiz ? 1 : 0.92, 0.07, horiz ? 0.92 : 1]), { tint: tc(col, 0, 0.05), glowMul: 0 });
    for (const s of [-0.46, 0.46]) batch.add(slab, trs(cx + (horiz ? 0 : s), top + 0.04, cz + (horiz ? s : 0), 0, horiz ? [1, 0.1, 0.07] : [0.07, 0.1, 1]), { tint: tc(st === 'sand' ? theme.cliff : '#e6fbff', 0, 0.05) });
    if (st === 'snow') batch.add(glowBox, trs(cx, top - 0.065, cz, 0, [horiz ? 1 : 0.9, 0.012, horiz ? 0.9 : 1]), { tint: tc('#9fe6ff'), glowMul: 0.4 });
    // support arch under the deck
    batch.add(slab, trs(cx, top - 0.3, cz, 0, [horiz ? 0.3 : 0.7, 0.45, horiz ? 0.7 : 0.3]), { tint: tc(st === 'sand' ? theme.cliff : theme.cliffDark, -0.05) });
  } else {
    // crystal / void: floating slab with glowing rails
    batch.add(slab, trs(cx, top - 0.03, cz, rng.range(-0.03, 0.03), [0.9, 0.06, 0.9]), { tint: tc(theme.stone || theme.rock, 0, 0.05) });
    for (const s of [-0.47, 0.47]) batch.add(glowBox, trs(cx + (horiz ? 0 : s), top + 0.0, cz + (horiz ? s : 0), 0, horiz ? [1, 0.025, 0.03] : [0.03, 0.025, 1]), { tint: tc(theme.grout || theme.accent), glowMul: 2 });
    batch.add(spike, trs(cx, top - 0.06, cz, 0, [0.4, 0.6, 0.4], Math.PI), { tint: tc(theme.cliffDark), glowMul: 0 });
  }
}

/**
 * Subtle ground detail on buildable / blocked tiles (kept low and off-centre for grid readability).
 */
export function buildGroundDetail(info, theme, rng, batch) {
  const { cells } = info;
  const st = theme.ground || 'grass';
  const tint = new THREE.Color();
  const tc = (hex, l = 0, amt = 0.06) => tint.set(hex).offsetHSL((rng.next() - 0.5) * 0.015, 0, l + (rng.next() - 0.5) * amt).clone();

  const blade = paint(new THREE.ConeGeometry(0.02, 1, 3), '#ffffff');
  blade.translate(0, 0.5, 0);
  const tuft = compose([
    [at(new THREE.ConeGeometry(0.018, 0.1, 3), 0, 0.05, 0, 0, 0, 0.25), '#ffffff'],
    [at(new THREE.ConeGeometry(0.018, 0.13, 3), 0.02, 0.065, 0.01, 0.1, 1, -0.15), '#ffffff'],
    [at(new THREE.ConeGeometry(0.018, 0.09, 3), -0.02, 0.045, -0.01, -0.25, 2, 0.1), '#ffffff'],
    [at(new THREE.ConeGeometry(0.016, 0.08, 3), 0.0, 0.04, 0.025, 0.3, 0.5, 0), '#ffffff'],
  ]);
  const pebble = warp(paint(new THREE.DodecahedronGeometry(0.5, 0), '#ffffff'), 0.15, 2);
  const lump = paint(new THREE.SphereGeometry(0.5, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), '#ffffff');
  const shard = paint(new THREE.ConeGeometry(0.5, 1, 4), '#ffffff', 1);
  shard.translate(0, 0.5, 0);
  const flat = paint(new THREE.BoxGeometry(1, 1, 1), '#ffffff', 1);
  const flower = compose([
    [at(new THREE.CylinderGeometry(0.006, 0.006, 0.08, 3), 0, 0.04, 0), '#3d8a2a'],
    [at(new THREE.OctahedronGeometry(0.03, 0), 0, 0.085, 0, 0, 0, 0, [1, 0.6, 1]), '#ffffff'],
  ]);
  const flowerCols = ['#ffffff', '#ffe066', '#ff8fc8', '#b08cff'];

  const spot = (c) => {
    // keep away from the tile centre (tower footprint) and slightly inside the tile
    const a = rng.next() * Math.PI * 2;
    const r = rng.range(0.26, 0.44);
    return [c.x + 0.5 + Math.cos(a) * r, c.z + 0.5 + Math.sin(a) * r];
  };
  for (const c of cells) {
    if (c.type !== T.GRASS && c.type !== T.BLOCKED) continue;
    const n = rng.int(0, c.type === T.BLOCKED ? 2 : 3);
    for (let i = 0; i < n; i++) {
      const [x, z] = spot(c);
      const r = rng.next();
      if (st === 'grass') {
        if (r < 0.62) batch.add(tuft, trs(x, 0, z, rng.next() * 6, rng.range(0.8, 1.3)), { tint: tc(rng.chance(0.5) ? theme.grass2 : theme.foliage2, -0.04), sway: 0.02, phase: x + z });
        else if (r < 0.8) batch.add(flower, trs(x, 0, z, rng.next() * 6, rng.range(0.8, 1.2)), { tint: tc(rng.pick(flowerCols), 0, 0.02), sway: 0.015, phase: x * 2 });
        else batch.add(pebble, trs(x, 0.005, z, rng.next() * 6, [rng.range(0.05, 0.09), 0.04, rng.range(0.05, 0.08)]), { tint: tc(theme.rock, 0, 0.1) });
      } else if (st === 'sand') {
        if (r < 0.4) batch.add(pebble, trs(x, 0.005, z, rng.next() * 6, [rng.range(0.05, 0.09), 0.04, rng.range(0.05, 0.08)]), { tint: tc(theme.rock, 0, 0.1) });
        else if (r < 0.65) batch.add(tuft, trs(x, 0, z, rng.next() * 6, rng.range(0.7, 1.1)), { tint: tc('#b8a457', 0, 0.08), sway: 0.015, phase: x });
        else batch.add(flat, trs(x, 0.002, z, 0.4, [rng.range(0.18, 0.3), 0.008, 0.025]), { tint: tc(theme.grass, 0.06, 0.02), glowMul: 0 });
      } else if (st === 'snow') {
        if (r < 0.55) batch.add(lump, trs(x, -0.005, z, rng.next() * 6, [rng.range(0.12, 0.22), rng.range(0.04, 0.07), rng.range(0.1, 0.18)]), { tint: tc('#ffffff', 0, 0.02) });
        else if (r < 0.75) batch.add(shard, trs(x, 0, z, rng.next() * 6, [0.035, rng.range(0.06, 0.12), 0.035], rng.range(-0.3, 0.3)), { tint: tc('#bff4ff', 0, 0.02), glowMul: 0.35 });
        else batch.add(pebble, trs(x, 0.01, z, rng.next() * 6, [rng.range(0.05, 0.09), 0.05, rng.range(0.05, 0.08)]), { tint: tc(theme.rock, 0, 0.08) });
      } else if (st === 'shards') {
        if (r < 0.5) batch.add(shard, trs(x, 0, z, rng.next() * 6, [0.035, rng.range(0.07, 0.13), 0.035], rng.range(-0.35, 0.35), 0, rng.range(-0.35, 0.35)), { tint: tc(rng.pick([theme.foliage, theme.foliage2]), 0, 0.03), glowMul: 1.3 });
        else if (r < 0.75) batch.add(lump, trs(x, -0.005, z, rng.next() * 6, [rng.range(0.1, 0.18), 0.025, rng.range(0.1, 0.16)]), { tint: tc(theme.grass2, -0.03, 0.04) });
        else batch.add(pebble, trs(x, 0.005, z, rng.next() * 6, [rng.range(0.05, 0.08), 0.04, rng.range(0.05, 0.07)]), { tint: tc(theme.rock, 0, 0.08) });
      } else if (st === 'void') {
        if (r < 0.4) batch.add(flat, trs(x, 0.003, z, rng.next() * 6, [rng.range(0.15, 0.28), 0.006, 0.014]), { tint: tc(rng.pick([theme.foliage, theme.foliage2]), 0, 0.02), glowMul: 1.4 });
        else if (r < 0.7) batch.add(shard, trs(x, 0.06, z, rng.next() * 6, [0.03, rng.range(0.06, 0.1), 0.03], rng.range(-0.4, 0.4)), { tint: tc(theme.foliage2, 0, 0.03), glowMul: 1.1 });
        else batch.add(pebble, trs(x, 0.005, z, rng.next() * 6, [rng.range(0.05, 0.08), 0.04, rng.range(0.05, 0.07)]), { tint: tc(theme.rock, 0, 0.08) });
      }
    }
  }
  for (const gg of [blade, tuft, pebble, lump, shard, flat, flower]) gg.dispose();
}

export { jitterColor };
