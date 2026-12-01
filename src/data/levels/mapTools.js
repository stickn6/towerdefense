/**
 * MAP TOOLS — author levels as readable ASCII maps with the road drawn in.
 *
 *   const m = parseMap([
 *     'xx..^.......B.....xx',
 *     'A.aaaa......b.......',   // ...
 *   ]);
 *   // -> { size: [w, h], terrain: [...rows with roads as '#'], paths: [[[x, z], ...], ...] }
 *
 * Characters
 *   terrain   .  grass   ~ water   ^ rock   T tree   x decor   * power node   ' ' / _  void
 *   roads     a b c d    tiles used by one lane (lane 0..3)
 *             +          tiles shared by several lanes (crossings, merged roads)
 *             @          the Aether Core: shared final road tile (optional — otherwise the lanes leave the map)
 *   entries   A B C D    first road tile of a lane. On the map border the lane walks in from off the island;
 *                        inside the map it emerges from a rift portal right there.
 *
 * Tracing: each lane starts at its entry, keeps going straight while it can and otherwise takes the only
 * possible turn onto one of its own tiles ('a' for lane 0), a shared '+' tile or the core '@'.
 * An ambiguous fork or a dead end throws, so a broken map fails loudly at import (and in tools/check.mjs).
 * All lanes must end in the same place (the core). Pure function, headless.
 */
const LANES = 'abcd';
const TERRAIN_OK = new Set(['.', '~', '^', 'T', 'x', '*', ' ', '_', '#']);
const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

export function parseMap(rows, opts = {}) {
  const h = rows.length;
  const w = rows[0].length;
  const name = opts.name || 'map';
  rows.forEach((r, i) => {
    if (r.length !== w) throw new Error(`[parseMap ${name}] row ${i} has length ${r.length}, expected ${w}`);
  });
  const at = (x, z) => (x >= 0 && z >= 0 && x < w && z < h ? rows[z][x] : null);

  const lanes = [];
  for (let li = 0; li < LANES.length; li++) {
    const entryCh = LANES[li].toUpperCase();
    let entry = null;
    for (let z = 0; z < h && !entry; z++) for (let x = 0; x < w; x++) if (rows[z][x] === entryCh) entry = [x, z];
    if (!entry) break;
    lanes.push(traceLane(li, entry));
  }
  if (!lanes.length) throw new Error(`[parseMap ${name}] no lane entry (A) found`);

  // every lane must finish at the same point (the core)
  const end0 = lanes[0][lanes[0].length - 1];
  for (let i = 1; i < lanes.length; i++) {
    const e = lanes[i][lanes[i].length - 1];
    if (e[0] !== end0[0] || e[1] !== end0[1]) throw new Error(`[parseMap ${name}] lane ${LANES[i]} ends at ${e} but lane a ends at ${end0}`);
  }

  const terrain = rows.map((r) =>
    [...r]
      .map((ch) => {
        if (TERRAIN_OK.has(ch)) return ch;
        if (ch === '+' || ch === '@' || LANES.includes(ch) || LANES.toUpperCase().includes(ch)) return '#';
        throw new Error(`[parseMap ${name}] unknown map character "${ch}"`);
      })
      .join(''),
  );
  return { size: [w, h], terrain, paths: lanes.map(compress) };

  function compatible(li, ch) {
    return ch === LANES[li] || ch === '+' || ch === '@';
  }

  /** road distance (over this lane's tiles) to the lane's end: the core or a road tile on the border */
  function distToEnd(li) {
    const dist = new Map();
    const q = [];
    for (let z = 0; z < h; z++)
      for (let x = 0; x < w; x++) {
        const ch = rows[z][x];
        if (!compatible(li, ch)) continue;
        if (ch === '@' || x === 0 || z === 0 || x === w - 1 || z === h - 1) {
          dist.set(x + ',' + z, 0);
          q.push([x, z]);
        }
      }
    for (let i = 0; i < q.length; i++) {
      const [x, z] = q[i];
      const d = dist.get(x + ',' + z);
      for (const [dx, dz] of DIRS) {
        const k = x + dx + ',' + (z + dz);
        if (dist.has(k) || !compatible(li, at(x + dx, z + dz))) continue;
        dist.set(k, d + 1);
        q.push([x + dx, z + dz]);
      }
    }
    return dist;
  }

  function traceLane(li, [sx, sz]) {
    const tiles = [];
    const seen = new Set();
    let toEnd = null;
    let dir;
    const onBorder = sx === 0 || sz === 0 || sx === w - 1 || sz === h - 1;
    if (onBorder) {
      // walk in from one tile off the island edge
      dir = sx === 0 ? [1, 0] : sx === w - 1 ? [-1, 0] : sz === 0 ? [0, 1] : [0, -1];
      tiles.push([sx - dir[0], sz - dir[1]]);
    } else {
      const opts2 = DIRS.filter(([dx, dz]) => compatible(li, at(sx + dx, sz + dz)));
      if (opts2.length !== 1) throw new Error(`[parseMap ${name}] inner entry ${LANES[li].toUpperCase()} at ${sx},${sz} needs exactly one road neighbour`);
      dir = opts2[0];
    }
    let x = sx;
    let z = sz;
    for (let guard = 0; guard < w * h * 2; guard++) {
      tiles.push([x, z]);
      seen.add(x + ',' + z);
      if (at(x, z) === '@') return tiles;
      const straight = [x + dir[0], z + dir[1]];
      const left = [-dir[1], dir[0]];
      const right = [dir[1], -dir[0]];
      const ok = ([nx, nz]) => compatible(li, at(nx, nz)) && !seen.has(nx + ',' + nz);
      if (ok(straight)) {
        [x, z] = straight;
        continue;
      }
      let turns = [left, right].filter(([dx, dz]) => ok([x + dx, z + dz]));
      if (turns.length > 1) {
        // a T-junction onto a shared road: follow the road toward its end
        toEnd ??= distToEnd(li);
        const d = turns.map(([dx, dz]) => toEnd.get(x + dx + ',' + (z + dz)) ?? Infinity);
        if (d[0] === d[1]) throw new Error(`[parseMap ${name}] lane ${LANES[li]} forks ambiguously at ${x},${z}`);
        turns = [d[0] < d[1] ? turns[0] : turns[1]];
      }
      if (turns.length === 1) {
        dir = turns[0];
        x += dir[0];
        z += dir[1];
        continue;
      }
      // no continuation: leave the island if we are on its edge
      if (x === 0 || z === 0 || x === w - 1 || z === h - 1) {
        let out = dir;
        const nx = x + out[0];
        const nz = z + out[1];
        if (nx >= 0 && nz >= 0 && nx < w && nz < h) out = x === 0 ? [-1, 0] : x === w - 1 ? [1, 0] : z === 0 ? [0, -1] : [0, 1];
        tiles.push([x + out[0], z + out[1]]);
        return tiles;
      }
      throw new Error(`[parseMap ${name}] lane ${LANES[li]} hits a dead end at ${x},${z}`);
    }
    throw new Error(`[parseMap ${name}] lane ${LANES[li]} loops forever`);
  }
}

/** reduce a tile sequence to its corner waypoints */
function compress(tiles) {
  const out = [tiles[0]];
  for (let i = 1; i < tiles.length - 1; i++) {
    const [ax, az] = tiles[i - 1];
    const [bx, bz] = tiles[i];
    const [cx, cz] = tiles[i + 1];
    if (bx - ax !== cx - bx || bz - az !== cz - bz) out.push(tiles[i]);
  }
  out.push(tiles[tiles.length - 1]);
  return out;
}

/**
 * Convenience: build a level def from a map + the rest of the level fields.
 *   mapLevel(MAP_ROWS, { id, world, index, name, ..., hpScale? })
 * `hpScale` (balance knob: a number or ramp(from, to)) multiplies the health of every non-boss group and
 * `bossScale` (a number) the health of every boss group; neither is kept on the level.
 */
export function mapLevel(rows, def) {
  const m = parseMap(rows, { name: def.id });
  const { hpScale, bossScale, flyCut, ...rest } = def;
  const level = { size: m.size, terrain: m.terrain, paths: m.paths, ...rest };
  if (hpScale && hpScale !== 1 && level.waves) level.waves = scaleWaves(hpScale, level.waves);
  if (bossScale && bossScale !== 1 && level.waves) level.waves = scaleBosses(bossScale, level.waves);
  if (flyCut && !level.flyPaths) level.flyPaths = m.paths.map(cutCorners);
  return level;
}

/**
 * A flyer route that shadows a road but cuts across every other bend (rounded by the Path class),
 * so flyers pass over the defended ground instead of beelining from the portal to the Core.
 */
export function cutCorners(wp) {
  if (wp.length <= 3) return wp.slice();
  const out = [wp[0]];
  for (let i = 1; i < wp.length - 1; i += 2) out.push(wp[i]);
  out.push(wp[wp.length - 1]);
  return out;
}

/**
 * Multiply the health of every non-boss group of every wave (string-array or object form) — the
 * level-wide balance knob. `k` is a number or a function (waveIndex, waveCount) -> number (see ramp()). Boss groups keep their explicit `*hpMul` so bosses are tuned on their own.
 */
export function scaleWaves(k, waves) {
  return waves.map((w, i) => {
    const obj = Array.isArray(w) ? { g: w } : { ...w };
    const groups = obj.g || obj.groups || [];
    delete obj.groups;
    const ki = typeof k === 'function' ? k(i, waves.length) : k;
    obj.g = groups.map((g) => scaleGroup(g, +ki.toFixed(3)));
    return obj;
  });
}

/** multiply the health of every boss group (`boss_*`) of every wave by `k` (the boss-only balance knob) */
export function scaleBosses(k, waves) {
  return waves.map((w) => {
    const obj = Array.isArray(w) ? { g: w } : { ...w };
    const groups = obj.g || obj.groups || [];
    delete obj.groups;
    obj.g = groups.map((g) => {
      if (typeof g !== 'string') return /^boss_/.test(g.enemy) ? { ...g, hpMul: +((g.hpMul ?? 1) * k).toFixed(3) } : g;
      if (!/\bboss_/.test(g)) return g;
      const m = g.match(/\s\*([\d.]+)/);
      if (m) return g.replace(m[0], ` *${+(parseFloat(m[1]) * k).toFixed(3)}`);
      return `${g} *${+k.toFixed(3)}`;
    });
    return obj;
  });
}

/** a health ramp for scaleWaves: `from` on the first wave to `to` on the last (linear) */
export function ramp(from, to) {
  return (i, n) => from + ((to - from) * i) / Math.max(1, n - 1);
}

function scaleGroup(g, k) {
  if (typeof g !== 'string') return /^boss_/.test(g.enemy) ? g : { ...g, hpMul: (g.hpMul ?? 1) * k };
  if (/\bboss_/.test(g)) return g;
  const m = g.match(/\s\*([\d.]+)/);
  if (m) return g.replace(m[0], ` *${+(parseFloat(m[1]) * k).toFixed(3)}`);
  return `${g} *${k}`;
}
