import { T } from './constants.js';

/**
 * Tile grid. Cells hold a tile type (see constants.T); `decor` holds a decoration hint for the view
 * ('tree', 'rock', 'auto', ...) for BLOCKED tiles; `occupant` holds the tower standing on a tile.
 */
export class Grid {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.cells = new Uint8Array(w * h).fill(T.GRASS);
    this.decor = new Array(w * h).fill(null);
    this.occupant = new Array(w * h).fill(null);
    /** distance (in tiles, chebyshev) from the nearest path tile; filled by computePathDistance() */
    this.pathDist = new Uint8Array(w * h).fill(255);
  }

  idx(x, z) {
    return z * this.w + x;
  }

  inBounds(x, z) {
    return x >= 0 && z >= 0 && x < this.w && z < this.h;
  }

  get(x, z) {
    if (!this.inBounds(x, z)) return T.VOID;
    return this.cells[this.idx(x, z)];
  }

  set(x, z, type, decor = null) {
    if (!this.inBounds(x, z)) return;
    const i = this.idx(x, z);
    this.cells[i] = type;
    this.decor[i] = decor;
  }

  isBuildable(x, z) {
    if (!this.inBounds(x, z)) return false;
    const i = this.idx(x, z);
    const t = this.cells[i];
    return (t === T.GRASS || t === T.NODE) && !this.occupant[i];
  }

  /**
   * The point nearest to world point (x, z) that stands on ground (any non-VOID tile), kept `margin` tiles
   * inside the map and, when snapped, inside its tile. Points already on ground only get clamped to the map.
   * Keeps the hero (move orders, dives) on the island instead of hovering over the void.
   */
  nearestGround(x, z, margin = 0.3, out = { x: 0, z: 0 }) {
    out.x = Math.max(margin, Math.min(this.w - margin, x));
    out.z = Math.max(margin, Math.min(this.h - margin, z));
    if (this.get(Math.floor(out.x), Math.floor(out.z)) !== T.VOID) return out;
    let best = Infinity;
    for (let tz = 0; tz < this.h; tz++)
      for (let tx = 0; tx < this.w; tx++) {
        if (this.cells[tz * this.w + tx] === T.VOID) continue;
        const px = Math.max(tx + margin, Math.min(tx + 1 - margin, x));
        const pz = Math.max(tz + margin, Math.min(tz + 1 - margin, z));
        const d = (px - x) ** 2 + (pz - z) ** 2;
        if (d < best) {
          best = d;
          out.x = px;
          out.z = pz;
        }
      }
    return out;
  }

  getOccupant(x, z) {
    if (!this.inBounds(x, z)) return null;
    return this.occupant[this.idx(x, z)];
  }

  setOccupant(x, z, obj) {
    if (!this.inBounds(x, z)) return;
    this.occupant[this.idx(x, z)] = obj;
  }

  /** mark tiles covered by an axis-aligned (or diagonal, Bresenham) polyline of tile indices */
  rasterizePath(waypoints) {
    for (let i = 0; i < waypoints.length - 1; i++) {
      let [x0, z0] = waypoints[i];
      const [x1, z1] = waypoints[i + 1];
      const dx = Math.abs(x1 - x0);
      const dz = -Math.abs(z1 - z0);
      const sx = x0 < x1 ? 1 : -1;
      const sz = z0 < z1 ? 1 : -1;
      let err = dx + dz;
      for (;;) {
        if (this.inBounds(x0, z0)) this.set(x0, z0, T.PATH);
        if (x0 === x1 && z0 === z1) break;
        const e2 = 2 * err;
        if (e2 >= dz) {
          err += dz;
          x0 += sx;
        }
        if (e2 <= dx) {
          err += dx;
          z0 += sz;
        }
      }
    }
  }

  computePathDistance() {
    const { w, h } = this;
    const q = [];
    this.pathDist.fill(255);
    for (let z = 0; z < h; z++)
      for (let x = 0; x < w; x++)
        if (this.cells[this.idx(x, z)] === T.PATH) {
          this.pathDist[this.idx(x, z)] = 0;
          q.push(x, z);
        }
    for (let qi = 0; qi < q.length; qi += 2) {
      const x = q[qi];
      const z = q[qi + 1];
      const d = this.pathDist[this.idx(x, z)];
      for (let oz = -1; oz <= 1; oz++)
        for (let ox = -1; ox <= 1; ox++) {
          const nx = x + ox;
          const nz = z + oz;
          if (!this.inBounds(nx, nz)) continue;
          const ni = this.idx(nx, nz);
          if (this.pathDist[ni] > d + 1) {
            this.pathDist[ni] = d + 1;
            q.push(nx, nz);
          }
        }
    }
  }
}

const TERRAIN_CHARS = {
  '.': [T.GRASS, null],
  '#': [T.PATH, null],
  '~': [T.WATER, null],
  '^': [T.BLOCKED, 'rock'],
  T: [T.BLOCKED, 'tree'],
  x: [T.BLOCKED, 'auto'],
  '*': [T.NODE, null],
  ' ': [T.VOID, null],
  _: [T.VOID, null],
};

/**
 * Build the Grid for a level definition (see ARCHITECTURE.md "Level format").
 * Deterministic given rng.
 */
export function buildGrid(level, rng) {
  const [w, h] = level.size;
  const grid = new Grid(w, h);

  if (level.terrain) {
    for (let z = 0; z < h; z++) {
      const row = level.terrain[z] || '';
      for (let x = 0; x < w; x++) {
        const ch = row[x] ?? '.';
        const [type, decor] = TERRAIN_CHARS[ch] || [T.GRASS, null];
        grid.set(x, z, type, decor);
      }
    }
  }

  for (const [x, z] of level.water || []) grid.set(x, z, T.WATER);
  for (const [x, z] of level.blocked || []) grid.set(x, z, T.BLOCKED, 'auto');
  for (const [x, z] of level.nodes || []) grid.set(x, z, T.NODE);

  for (const wp of level.paths) grid.rasterizePath(wp);
  grid.computePathDistance();

  // random decoration: never directly adjacent to the path so the build area near it stays open
  const density = level.decor ?? 0.05;
  if (density > 0) {
    for (let z = 0; z < h; z++)
      for (let x = 0; x < w; x++) {
        const i = grid.idx(x, z);
        if (grid.cells[i] !== T.GRASS) continue;
        if (grid.pathDist[i] <= 1) continue;
        // more decoration toward the island edge
        const edge = Math.min(x, z, w - 1 - x, h - 1 - z);
        const p = density * (edge <= 1 ? 2.2 : 1);
        if (rng.next() < p) grid.set(x, z, T.BLOCKED, 'auto');
      }
  }
  return grid;
}
