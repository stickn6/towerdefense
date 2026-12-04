/**
 * DAILY CHALLENGE + RANDOM MAPS (procedural levels). Headless & deterministic.
 *
 *   generateRandomLevel(seed, { world?, lanes?, size?, difficulty?, waves?, id?, name? }) -> level def
 *       seed        number | string
 *       world       0..4 (default: from the seed)
 *       lanes       1 | 2 | 3 (default: from the seed; 1-2)
 *       size        [w, h] | 'small' | 'medium' | 'large' (default: from the seed)
 *       difficulty  number multiplier (1 = normal) or a difficulty id ('casual'|'normal'|'veteran' -> 1:
 *                   game difficulty is applied separately through the game mods)
 *       waves       wave count (default 20; the last wave is the world's boss)
 *   generateDaily(dateKey 'YYYY-MM-DD') -> { level, mutators: [{ id, name, desc, icon }], extraMods: modSpec }
 *   todayKey(date?) -> 'YYYY-MM-DD' (UTC, so every player gets the same challenge)
 *   MUTATORS        the daily mutator list
 *
 * Map generation: lane 0 is a seeded self-avoiding random walk on a coarse grid (nodes 3 tiles apart, so
 * parallel roads always leave 2 buildable rows between them) from the west edge to the east edge, forced
 * to wander to a minimum length. Extra lanes walk in from the north/south/west edge over unused nodes and
 * MERGE into lane 0 (sharing its road from there to the Core), so roads never cross or overlap otherwise.
 * The island is then shaped (rounded corners, void notches; chasms crossed by bridges in the Void), and
 * decorated (ponds, rocks, trees, power nodes on the best tiles next to the road). Waves come from
 * src/sim/waveGen.js (generateWaveSet) with the world's enemies and bosses.
 */
import { RNG, hashString } from '../core/rng.js';
import { WORLDS } from './worlds.js';
import { ENEMIES } from './enemies.js';
import { TOWERS, TOWER_ORDER } from './towers.js';
import { generateWaveSet, hasAntiAir } from '../sim/waveGen.js';
import { WorldEvents } from '../sim/registry.js';
import { cutCorners } from './levels/mapTools.js';

export function todayKey(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

// ------------------------------------------------------------------ names & flavour
const NAME_PARTS = [
  [['Mossy', 'Sunlit', 'Whispering', 'Bramble', 'Dewy', 'Windswept', 'Lantern', 'Hidden'], ['Hollow', 'Meadow', 'Crossing', 'Glade', 'Thicket', 'Commons', 'Brook', 'Orchard']],
  [['Scorched', 'Shifting', 'Golden', 'Buried', 'Mirage', 'Sunken', 'Dusty', 'Gilded'], ['Dunes', 'Oasis', 'Ruins', 'Mesa', 'Caravan', 'Bazaar', 'Tombs', 'Wadi']],
  [['Frozen', 'Howling', 'Silent', 'Glacial', 'Rimed', 'Pale', 'Shivering', 'Aurora'], ['Pass', 'Shelf', 'Fjord', 'Spire', 'Drift', 'Crag', 'Tundra', 'Icefall']],
  [['Glimmering', 'Prismatic', 'Echoing', 'Lightless', 'Humming', 'Faceted', 'Amethyst', 'Glowing'], ['Grotto', 'Vein', 'Geode', 'Hollow', 'Lode', 'Cavern', 'Chamber', 'Deep']],
  [['Shattered', 'Starless', 'Drifting', 'Forgotten', 'Hollow', 'Fractured', 'Silent', 'Last'], ['Reach', 'Expanse', 'Rift', 'Abyss', 'Shard', 'Horizon', 'Orbit', 'Verge']],
];

/** signature world events per world (ids that are not registered are skipped at generation time) */
const WORLD_EVENTS = [
  [['gale'], ['thornbloom']],
  [['sandstorm'], ['dustdevil']],
  [['blizzard'], ['aurora']],
  [[{ id: 'darkness', first: 35, every: 48 }], [{ id: 'darkness', first: 35, every: 48 }, { id: 'crystalBloom', first: 55, every: 45, count: 2 }]],
  [[{ id: 'riftStorm', first: 40, every: 42, spawnCount: 1 }], [{ id: 'starfall', first: 25, every: 32, count: 2 }]],
];

/** extra enemies introduced in each world (besides the world's pool) */
function worldPool(wi) {
  const world = WORLDS[wi] || WORLDS[0];
  const ids = new Set(world.enemyPool || []);
  for (const [id, e] of Object.entries(ENEMIES)) if (e.world === wi && !e.boss && !e.summonOnly) ids.add(id);
  return [...ids].filter((id) => ENEMIES[id]);
}

/** a previous world's boss as the mid-way boss, the world's own boss as the finale */
function worldBosses(wi) {
  const own = (WORLDS[wi]?.bossPool || []).filter((id) => ENEMIES[id]);
  const prev = wi > 0 ? (WORLDS[wi - 1]?.bossPool || []).filter((id) => ENEMIES[id]) : own;
  const fin = own[own.length - 1] || 'boss_thornback';
  return { bossPool: [prev[0] || fin, fin], finalBoss: fin };
}

/**
 * Generated maps per world (tuned with the balance bot: 20 waves, normal): wave budget multiplier, and a
 * health multiplier (tougher enemies without extra bounty — bigger waves alone also pay for their defense).
 */
const WORLD_DIFFICULTY = [1.4, 1.4, 1.4, 1.4, 1.4];
const WORLD_HP = [1.85, 1.4, 1.15, 1.0, 1.2];

const SIZES = { small: [20, 12], medium: [23, 13], large: [26, 15] };

// ------------------------------------------------------------------ the generator
export function generateRandomLevel(seed = 1, opts = {}) {
  const seedNum = typeof seed === 'number' ? seed >>> 0 : hashString(String(seed));
  const rng = new RNG(hashString(`randmap:${seedNum}:${opts.world ?? ''}:${opts.lanes ?? ''}`));
  const world = clampInt(opts.world ?? rng.int(0, 4), 0, WORLDS.length - 1);
  const lanes = clampInt(opts.lanes ?? (rng.next() < 0.45 ? 1 : 2), 1, 3);
  let size = opts.size;
  if (typeof size === 'string') size = SIZES[size];
  if (!Array.isArray(size)) {
    const big = lanes > 1 ? 1 : 0;
    size = [rng.int(21, 24) + big * 2, rng.int(12, 13) + big];
  }
  const [w, h] = [clampInt(size[0], 16, 32), clampInt(size[1], 10, 20)];
  let diff = typeof opts.difficulty === 'number' ? opts.difficulty : 1;
  if (!(diff > 0)) diff = 1;

  // ---- roads: carve a few candidate layouts and keep the one that spreads best over the island
  let roads = null;
  let bestCover = -1;
  for (let attempt = 0, found = 0; attempt < 40 && found < 6; attempt++) {
    const r = carveRoads(rng, w, h, lanes, attempt);
    if (!r) continue;
    found++;
    const c = coverage(r.paths, w, h);
    if (c > bestCover) {
      bestCover = c;
      roads = r;
    }
  }
  if (!roads) roads = fallbackRoads(w, h, lanes);

  // ---- terrain
  const terrain = decorate(rng, w, h, roads.paths, world);

  // ---- waves
  const pool = worldPool(world);
  const { bossPool, finalBoss } = worldBosses(world);
  const towers = TOWER_ORDER.filter((id) => TOWERS[id]);
  const count = clampInt(opts.waves ?? 20, 5, 40);
  const waves = generateWaveSet({
    seed: `${seedNum}:${world}:${lanes}`,
    count,
    pool,
    bossPool,
    finalBoss,
    lanes: roads.paths.length,
    difficulty: (WORLD_DIFFICULTY[world] ?? 1.4) * diff,
    hpScale: (WORLD_HP[world] ?? 1.1) * lengthFactor(roads.paths),
    unlockBonus: world * 0.6,
    towers,
  });

  const [adjs, nouns] = NAME_PARTS[world] || NAME_PARTS[0];
  const name = opts.name || `${rng.pick(adjs)} ${rng.pick(nouns)}`;
  const W = WORLDS[world] || WORLDS[0];
  const lanesText = roads.paths.length === 1 ? 'A single winding road leads' : `${roads.paths.length === 2 ? 'Two roads converge' : 'Three roads converge'}`;
  const evChoice = WORLD_EVENTS[world] ? rng.pick(WORLD_EVENTS[world]) : [];
  const events = evChoice.filter((ev) => WorldEvents[typeof ev === 'string' ? ev : ev.id]).map((ev) => (typeof ev === 'string' ? ev : { ...ev }));

  return {
    id: opts.id || `random-${world}-${seedNum}`,
    world,
    index: 0,
    hidden: true,
    generated: true,
    seed: seedNum,
    name,
    desc: `An uncharted isle of the ${W.name}. ${lanesText} to the Aether Core through ${count} waves — and ${ENEMIES[finalBoss]?.name || 'a boss'} waits at the end.`,
    size: [w, h],
    terrain,
    paths: roads.paths,
    flyPaths: roads.paths.map(cutCorners),
    decor: 0.015,
    startGold: Math.round((420 + world * 110 + (roads.paths.length - 1) * 60) / 10) * 10,
    lives: 20,
    towers,
    waveDelay: 13,
    events,
    enemyPool: pool,
    bossPool,
    waves,
    tips: ['A procedurally generated island: every seed is a new battlefield.'],
  };
}

function clampInt(v, a, b) {
  return Math.max(a, Math.min(b, Math.round(Number(v) || 0)));
}

// ------------------------------------------------------------------ roads
const STEP = 3;

/**
 * Returns { paths: [[ [x, z], ... ], ...] } or null when this attempt failed.
 * Lane 0: west edge -> east edge. Extra lanes merge into lane 0.
 */
function carveRoads(rng, w, h, lanes, attempt) {
  const cols = Math.floor((w - 3) / STEP) + 1;
  const rows = Math.floor((h - 3) / STEP) + 1;
  if (cols < 4 || rows < 3) return null;
  const ox = Math.floor((w - 1 - (cols - 1) * STEP) / 2);
  const oz = Math.floor((h - 1 - (rows - 1) * STEP) / 2);
  const tx = (c) => ox + c * STEP;
  const tz = (r) => oz + r * STEP;
  const key = (c, r) => r * cols + c;
  /** like key() but -1 for cells off the coarse grid (no wrap-around between rows) */
  const cellKey = (c, r) => (c < 0 || r < 0 || c >= cols || r >= rows ? -1 : r * cols + c);

  // ---- lane 0: self-avoiding walk with a minimum length
  const relax = Math.min(0.5, attempt * 0.02);
  const minSteps = Math.round((cols - 1) * (lanes > 1 ? 1.7 : 2.1) * (1 - relax) + rows * 0.5);
  const maxSteps = Math.round(cols * rows * 0.75);
  const start = [0, rng.int(0, rows - 1)];
  const main = walk(rng, cols, rows, start, (c) => c === cols - 1, minSteps, maxSteps, new Set());
  if (!main) return null;
  const used = new Set(main.map(([c, r]) => key(c, r)));
  const toTiles = (cells) => cells.map(([c, r]) => [tx(c), tz(r)]);
  const last = main[main.length - 1];
  const p0 = [[-1, tz(start[1])], ...toTiles(main), [w, tz(last[1])]];
  const paths = [compress(p0)];

  // ---- extra lanes merge into lane 0 somewhere in its middle
  for (let li = 1; li < lanes; li++) {
    let lane = null;
    for (let tries = 0; tries < 12 && !lane; tries++) lane = extraLane(rng, tries);
    if (!lane) return null;
    paths.push(compress(lane));
  }
  return { paths };

  function extraLane(rng2, tries) {
    // entry: north, south or west edge at a free coarse node
    const opts = [];
    for (let c = 1; c < cols - 2; c++) {
      if (!used.has(key(c, 0))) opts.push({ cell: [c, 0], entry: [tx(c), -1] });
      if (!used.has(key(c, rows - 1))) opts.push({ cell: [c, rows - 1], entry: [tx(c), h] });
    }
    for (let r = 0; r < rows; r++) if (!used.has(key(0, r))) opts.push({ cell: [0, r], entry: [-1, tz(r)] });
    if (!opts.length) return null;
    const o = rng2.pick(opts);
    const lo = Math.floor(main.length * 0.3);
    const hi = Math.floor(main.length * 0.72);
    const idx = new Map(main.map(([c, r], i) => [key(c, r), i]));
    // goal: a free cell next to a lane-0 node in [lo, hi]
    const goal = (c, r) => {
      for (const [dc, dr] of DIRS) {
        const i = idx.get(cellKey(c + dc, r + dr));
        if (i != null && i >= lo && i <= hi) return true;
      }
      return false;
    };
    const own = walk(rng2, cols, rows, o.cell, goal, Math.max(4, 6 - (tries >> 2)), Math.max(8, Math.round(cols * 1.4)), used);
    if (!own) return null;
    const end = own[own.length - 1];
    // merge into the latest eligible lane-0 node next to the end cell
    let best = -1;
    for (const [dc, dr] of DIRS) {
      const i = idx.get(cellKey(end[0] + dc, end[1] + dr));
      if (i != null && i >= lo && i <= hi && i > best) best = i;
    }
    if (best < 0) return null;
    // long enough overall (own road + the shared road to the Core), in tiles
    if ((own.length + main.length - best) * STEP < 30) return null;
    for (const [c, r] of own) used.add(key(c, r));
    return [o.entry, ...toTiles(own), ...toTiles(main.slice(best)), [w, tz(last[1])]];
  }
}

const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

/**
 * Randomised DFS for a self-avoiding walk on the coarse grid from `start` to a cell where done(c, r),
 * with at least `minSteps` cells, at most `maxSteps`, avoiding `blocked` cell keys.
 */
function walk(rng, cols, rows, start, done, minSteps, maxSteps, blocked) {
  const key = (c, r) => r * cols + c;
  if (blocked.has(key(start[0], start[1]))) return null;
  const path = [start];
  const seen = new Set([key(start[0], start[1])]);
  let budget = 6000;
  const rec = (c, r) => {
    if (--budget <= 0) return false;
    if (path.length >= minSteps && done(c, r) && path.length > 1) return true;
    if (path.length >= maxSteps) return false;
    // weighted shuffle: wander vertically, drift east, rarely double back
    const cand = [];
    for (const [dc, dr] of DIRS) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const k = key(nc, nr);
      if (seen.has(k) || blocked.has(k)) continue;
      const wgt = dc > 0 ? 1.1 : dc < 0 ? 0.45 : 1.35;
      cand.push({ nc, nr, k, s: rng.next() * wgt });
    }
    cand.sort((a, b) => b.s - a.s);
    for (const n of cand) {
      seen.add(n.k);
      path.push([n.nc, n.nr]);
      if (rec(n.nc, n.nr)) return true;
      path.pop();
      seen.delete(n.k);
    }
    return false;
  };
  return rec(start[0], start[1]) ? path : null;
}

/** longer roads give the towers more time: scale the waves a little with the average road length */
function lengthFactor(paths) {
  let len = 0;
  for (const wp of paths) for (let i = 0; i < wp.length - 1; i++) len += Math.abs(wp[i + 1][0] - wp[i][0]) + Math.abs(wp[i + 1][1] - wp[i][1]);
  const avg = len / paths.length;
  return Math.max(0.92, Math.min(1.2, 0.8 + (0.2 * avg) / 45));
}

/** fraction of the island within 2 tiles of a road (higher = the roads use the whole map) */
function coverage(paths, w, h) {
  const near = new Uint8Array(w * h);
  for (const wp of paths)
    for (let i = 0; i < wp.length - 1; i++) {
      let [x, z] = wp[i];
      const [x1, z1] = wp[i + 1];
      const sx = Math.sign(x1 - x);
      const sz = Math.sign(z1 - z);
      const steps = Math.max(Math.abs(x1 - x), Math.abs(z1 - z));
      for (let k = 0; k <= steps; k++, x += sx, z += sz)
        for (let dz = -2; dz <= 2; dz++)
          for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx;
            const nz = z + dz;
            if (nx >= 0 && nz >= 0 && nx < w && nz < h) near[nz * w + nx] = 1;
          }
    }
  let n = 0;
  for (let i = 0; i < near.length; i++) n += near[i];
  return n / near.length;
}

/** drop collinear waypoints */
function compress(pts) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, az] = out[out.length - 1];
    const [bx, bz] = pts[i];
    const [cx, cz] = pts[i + 1];
    if ((bx - ax) * (cz - bz) - (bz - az) * (cx - bx) !== 0) out.push(pts[i]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** a simple serpentine (never needed in practice: the walk virtually always succeeds) */
function fallbackRoads(w, h) {
  const z1 = 2;
  const z2 = Math.floor(h / 2);
  const z3 = h - 3;
  return {
    paths: [
      [
        [-1, z1],
        [w - 4, z1],
        [w - 4, z2],
        [3, z2],
        [3, z3],
        [w, z3],
      ],
    ],
  };
}

// ------------------------------------------------------------------ terrain
function decorate(rng, w, h, paths, world) {
  const N = w * h;
  const grid = new Array(N).fill('.');
  const isPath = new Uint8Array(N);
  for (const wp of paths)
    for (let i = 0; i < wp.length - 1; i++) {
      let [x, z] = wp[i];
      const [x1, z1] = wp[i + 1];
      const sx = Math.sign(x1 - x);
      const sz = Math.sign(z1 - z);
      const steps = Math.max(Math.abs(x1 - x), Math.abs(z1 - z));
      for (let k = 0; k <= steps; k++) {
        if (x >= 0 && z >= 0 && x < w && z < h) isPath[z * w + x] = 1;
        x += sx;
        z += sz;
      }
    }
  // chebyshev distance to the road
  const dist = new Uint8Array(N).fill(255);
  const q = [];
  for (let i = 0; i < N; i++)
    if (isPath[i]) {
      dist[i] = 0;
      q.push(i);
    }
  for (let qi = 0; qi < q.length; qi++) {
    const i = q[qi];
    const x = i % w;
    const z = (i / w) | 0;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
        const ni = nz * w + nx;
        if (dist[ni] > dist[i] + 1) {
          dist[ni] = dist[i] + 1;
          q.push(ni);
        }
      }
  }
  const free = (x, z, d = 2) => x >= 0 && z >= 0 && x < w && z < h && !isPath[z * w + x] && dist[z * w + x] >= d && grid[z * w + x] === '.';
  const set = (x, z, ch) => {
    if (x >= 0 && z >= 0 && x < w && z < h && !isPath[z * w + x]) grid[z * w + x] = ch;
  };

  // ---- island shape: rounded corners + a few notches (never next to a road)
  for (let z = 0; z < h; z++) {
    const e = Math.min(z, h - 1 - z);
    const inset = e === 0 ? 3 : e === 1 ? 2 : e === 2 ? (rng.next() < 0.5 ? 1 : 0) : 0;
    for (let k = 0; k < inset; k++) {
      if (free(k, z, 2)) set(k, z, ' ');
      if (free(w - 1 - k, z, 2)) set(w - 1 - k, z, ' ');
    }
  }
  const notches = rng.int(2, 5);
  for (let n = 0; n < notches; n++) {
    const side = rng.int(0, 3);
    const len = rng.int(1, 3);
    const depth = rng.int(1, 2);
    const at = rng.int(3, (side < 2 ? w : h) - 4);
    for (let a = 0; a < len; a++)
      for (let d = 0; d < depth; d++) {
        const [x, z] = side === 0 ? [at + a, d] : side === 1 ? [at + a, h - 1 - d] : side === 2 ? [d, at + a] : [w - 1 - d, at + a];
        if (free(x, z, 2)) set(x, z, ' ');
      }
  }

  // ---- the Void: chasms crossed only by the roads' bridges
  if (world === 4) {
    const chasms = rng.int(1, 2);
    for (let c = 0; c < chasms; c++) {
      // a 2-wide chasm near the target column, where the fewest road tiles have to bridge it
      const target = Math.round(w * (chasms === 1 ? 0.5 : c === 0 ? 0.36 : 0.66));
      let x0 = target;
      let best = Infinity;
      for (let x = target - 2; x <= target + 2; x++) {
        let n = 0;
        for (let z = 0; z < h; z++) n += isPath[z * w + x] + isPath[z * w + x + 1];
        const score = n * 4 + Math.abs(x - target) + rng.next();
        if (score < best) {
          best = score;
          x0 = x;
        }
      }
      for (let z = 0; z < h; z++)
        for (let x = x0; x < x0 + 2; x++) {
          const i = z * w + x;
          if (!isPath[i] && dist[i] >= 1) grid[i] = ' ';
        }
    }
  }

  // ---- water ponds (the Void has floating rocks instead)
  const ponds = world === 4 ? 0 : rng.int(1, 3);
  for (let p = 0; p < ponds; p++) {
    for (let tries = 0; tries < 30; tries++) {
      const pw = rng.int(2, 3);
      const ph = rng.int(2, 3);
      const x0 = rng.int(1, w - pw - 1);
      const z0 = rng.int(1, h - ph - 1);
      let ok = true;
      for (let z = z0; z < z0 + ph && ok; z++) for (let x = x0; x < x0 + pw && ok; x++) ok = free(x, z, 2);
      if (!ok) continue;
      for (let z = z0; z < z0 + ph; z++) for (let x = x0; x < x0 + pw; x++) set(x, z, '~');
      break;
    }
  }

  // ---- rocks & trees (away from the road so build space next to it stays open)
  const rocks = world === 0 ? 'TTx^' : world === 2 ? 'Tx^^' : 'x^^';
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) if (free(x, z, 2) && rng.next() < 0.045) set(x, z, rocks[rng.int(0, rocks.length - 1)]);

  // ---- power nodes: tiles next to the road that see the most of it
  const want = (world === 3 ? 7 : 3) + rng.int(0, 2) + (paths.length - 1);
  const cand = [];
  for (let z = 0; z < h; z++)
    for (let x = 0; x < w; x++) {
      const i = z * w + x;
      if (isPath[i] || grid[i] !== '.' || dist[i] !== 1) continue;
      let cover = 0;
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (dx * dx + dz * dz <= 7 && x + dx >= 0 && z + dz >= 0 && x + dx < w && z + dz < h && isPath[(z + dz) * w + x + dx]) cover++;
      cand.push({ x, z, s: cover + rng.next() * 3 });
    }
  cand.sort((a, b) => b.s - a.s);
  const nodes = [];
  for (const c of cand) {
    if (nodes.length >= want) break;
    if (nodes.some((n) => Math.abs(n.x - c.x) + Math.abs(n.z - c.z) < 4)) continue;
    nodes.push(c);
    set(c.x, c.z, '*');
  }

  const rows = [];
  for (let z = 0; z < h; z++) rows.push(grid.slice(z * w, z * w + w).join(''));
  return rows;
}

// ------------------------------------------------------------------ daily mutators
/**
 * Daily mutators. `mods` is a modSpec merged into the game mods; `waves` tweaks the wave generator;
 * `pick(rng)` can build a modSpec dynamically. `tag` prevents two mutators of the same kind; `heat` is a rough
 * difficulty score (a day's mutators add up to at most MAX_HEAT so no daily stacks every handicap).
 */
const MAX_HEAT = 1.5;
/** dailies are a challenge: tougher waves than a plain random map of the same world (most mutators even out) */
const DAILY_HP = 1.3;

export const MUTATORS = [
  { id: 'glass', heat: 0, tag: 'damage', icon: '💥', name: 'Glass Cannons', desc: 'Towers deal +50% damage, but enemies move 30% faster.', mods: { towerDamage: { all: 1.5 }, enemySpeed: 1.3 } },
  { id: 'goldRush', heat: 0, tag: 'economy', icon: '💰', name: 'Gold Rush', desc: 'Enemies drop double gold, but you start with half your gold.', mods: { bounty: 2, startGoldMul: 0.5 } },
  { id: 'fog', heat: 1, tag: 'range', icon: '🌫️', name: 'Fog of War', desc: 'A thick fog rolls in: all towers have -15% range.', mods: { towerRange: { all: 0.85 } } },
  { id: 'ironclad', heat: 1, tag: 'health', icon: '🛡️', name: 'Ironclad Horde', desc: 'Enemies have +40% health — and drop +20% gold.', mods: { enemyHp: 1.4, bounty: 1.2 } },
  {
    id: 'austerity',
    heat: 1,
    tag: 'ban',
    icon: '🚫',
    name: 'Austerity',
    desc: 'Three towers are banned today.',
    pick(rng) {
      // never ban every anti-air tower
      const pool = ['cannon', 'frost', 'tesla', 'flame', 'mortar', 'prism', 'venom', 'railgun', 'vortex', 'missile', 'ballista', 'beacon', 'mine'];
      for (let tries = 0; tries < 20; tries++) {
        const ban = rng.shuffle(pool.slice()).slice(0, 3);
        const left = TOWER_ORDER.filter((id) => !ban.includes(id));
        if (!hasAntiAir(left) || (!left.includes('beacon') && !left.some((id) => TOWERS[id]?.tiers?.[0]?.stats?.splash))) continue;
        const names = ban.map((id) => TOWERS[id]?.name || id);
        return { mods: { bannedTowers: ban }, desc: `Banned today: ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}.` };
      }
      return { mods: { bannedTowers: ['mine', 'flame', 'mortar'] }, desc: 'Banned today: Aether Mine, Flame Brazier and Mortar.' };
    },
  },
  { id: 'frenzy', heat: 0, tag: 'speed', icon: '⚡', name: 'Frenzy', desc: 'Everything is faster: enemies +20% speed, towers fire 25% faster.', mods: { enemySpeed: 1.2, towerRate: { all: 1.25 } } },
  { id: 'interest', heat: 0, tag: 'economy', icon: '🏦', name: 'Compound Interest', desc: 'Earn 4% interest on your banked gold after every wave — but wave bonuses are halved.', mods: { interest: 0.04, waveBonus: 0.5 } },
  { id: 'noRefunds', heat: 0, tag: 'build', icon: '🔒', name: 'No Refunds', desc: 'Towers cost 15% less, but cannot be sold.', mods: { noSell: true, towerCost: { all: 0.85 } } },
  { id: 'glassCore', heat: 1, tag: 'lives', icon: '💔', name: 'Glass Core', desc: 'Only 10 lives — but every kill pays +25% gold.', mods: { livesCap: 10, bounty: 1.25 } },
  { id: 'eliteFew', heat: 0.5, tag: 'build', icon: '🎖️', name: 'The Elite Few', desc: 'Build at most 12 towers — but they deal +35% damage.', mods: { maxTowers: 12, towerDamage: { all: 1.35 } } },
  { id: 'arcaneStorm', heat: 0, tag: 'spells', icon: '✨', name: 'Arcane Storm', desc: 'Spells recharge twice as fast and hit 30% harder; towers deal 10% less damage.', mods: { spellCooldown: 0.5, spellPower: 1.3, towerDamage: { all: 0.9 } } },
  { id: 'heroesJourney', heat: 0, tag: 'hero', icon: '🦸', name: "Hero's Journey", desc: 'Your hero deals double damage and levels up twice as fast; towers cost 15% more.', mods: { heroDamage: 2, heroXp: 2, towerCost: { all: 1.15 } } },
  { id: 'inflation', heat: 1, tag: 'cost', icon: '📈', name: 'Inflation', desc: 'Towers and upgrades cost 25% more, but you start with 250 extra gold.', mods: { towerCost: { all: 1.25 }, startGold: 250 } },
  { id: 'longShots', heat: -0.5, tag: 'range', icon: '🎯', name: 'Long Shots', desc: 'All towers have +25% range but fire 15% slower.', mods: { towerRange: { all: 1.25 }, towerRate: { all: 0.85 } } },
  { id: 'bossRush', heat: 0.5, tag: 'waves', icon: '👹', name: 'Boss Rush', desc: 'A boss every 5 waves! Bosses and all other enemies drop +25% gold.', mods: { bounty: 1.25 }, waves: { bossEvery: 5 } },
  { id: 'motherLode', heat: 0.5, tag: 'economy', icon: '⛏️', name: 'Mother Lode', desc: 'Aether Mines produce double gold, but enemies have +20% health.', mods: { mineIncome: 2, enemyHp: 1.2 } },
  { id: 'cataclysm', heat: 0.5, tag: 'events', icon: '🌪️', name: 'Cataclysm', desc: 'World events strike 60% more often — and the island is never calm.', mods: { eventRate: 1.6 }, needsEvents: true },
  { id: 'hasteDay', heat: 0.5, tag: 'speed', icon: '⏩', name: 'Fast Forward', desc: 'Calling a wave early pays triple, but enemies have +15% health.', mods: { earlyCall: 3, enemyHp: 1.15 } },
];

/**
 * The challenge of the day: a generated island + 2-3 mutators. Same for every player on a given UTC date.
 */
export function generateDaily(dateKey = todayKey()) {
  const rng = new RNG(hashString(`daily:${dateKey}`));
  const world = rng.int(0, 4);
  const lanes = rng.next() < 0.5 ? 1 : 2;
  // pick mutators first: some of them change how the waves are generated
  const count = rng.next() < 0.4 ? 3 : 2;
  const picked = [];
  const tags = new Set();
  const candidates = rng.shuffle(MUTATORS.slice());
  let heat = 0;
  for (const m of candidates) {
    if (picked.length >= count) break;
    if (tags.has(m.tag) || heat + (m.heat || 0) > MAX_HEAT) continue;
    if (m.needsEvents && !WORLD_EVENTS[world]?.some((list) => list.some((ev) => WorldEvents[typeof ev === 'string' ? ev : ev.id]))) continue;
    picked.push(m);
    tags.add(m.tag);
    heat += m.heat || 0;
  }
  const mutators = [];
  const extraMods = {};
  const waveOpts = {};
  for (const m of picked) {
    const dyn = m.pick ? m.pick(rng) : null;
    const mods = dyn?.mods || m.mods || {};
    mergeSpec(extraMods, mods);
    Object.assign(waveOpts, m.waves || {});
    mutators.push({ id: m.id, name: m.name, desc: dyn?.desc || m.desc, icon: m.icon });
  }
  const seed = hashString(`daily-map:${dateKey}`);
  const level = generateRandomLevel(seed, { world, lanes, id: `daily-${dateKey}` });
  if (waveOpts.bossEvery) {
    const { bossPool, finalBoss } = worldBosses(world);
    level.waves = generateWaveSet({
      seed: `daily:${dateKey}`,
      count: level.waves.length,
      pool: level.enemyPool,
      bossPool,
      finalBoss,
      lanes: level.paths.length,
      difficulty: WORLD_DIFFICULTY[world] ?? 1.4,
      hpScale: (WORLD_HP[world] ?? 1.1) * lengthFactor(level.paths),
      unlockBonus: world * 0.6,
      bossEvery: waveOpts.bossEvery,
      towers: level.towers,
    });
  }
  level.waves = level.waves.map((w) => ({ ...w, hpMul: +((w.hpMul ?? 1) * DAILY_HP).toFixed(3) }));
  level.name = `Daily: ${level.name}`;
  if (extraMods.bannedTowers) level.desc += ` Banned: ${extraMods.bannedTowers.map((id) => TOWERS[id]?.name || id).join(', ')}.`;
  return { level, mutators, extraMods };
}

/** merge modSpecs the same way applyModSpec would combine them (numbers multiply, additive keys add) */
const ADDITIVE = new Set(['startGold', 'lives', 'interest', 'maxTowers']);
function mergeSpec(into, spec) {
  for (const [k, v] of Object.entries(spec)) {
    if (Array.isArray(v)) into[k] = [...(into[k] || []), ...v];
    else if (typeof v === 'object' && v) {
      into[k] = into[k] || {};
      for (const [kk, vv] of Object.entries(v)) into[k][kk] = (into[k][kk] ?? 1) * vv;
    } else if (typeof v === 'number') {
      if (k === 'maxTowers' || k === 'livesCap') into[k] = Math.min(into[k] ?? Infinity, v);
      else if (ADDITIVE.has(k)) into[k] = (into[k] || 0) + v;
      else into[k] = (into[k] ?? 1) * v;
    } else into[k] = v;
  }
  return into;
}
