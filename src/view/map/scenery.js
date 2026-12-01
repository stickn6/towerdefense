import * as THREE from 'three';
import { GeoBatch, trs } from './batch.js';
import { DecorBuilders, paint, compose, at, warp } from './decor.js';
import { makeBoardOcclusionTest } from './viewFilter.js';

/**
 * Distant per-biome scenery, baked into one batch (bobbing islets via the env material `bob` attr):
 *   islets   — floating grass islets with trees, rocks and tiny waterfalls (Verdant)
 *   mesas    — stepped terracotta mesas, ruins and a golden-capped pyramid (Dunes)
 *   glaciers — snow-capped ice islets with blue undersides, pines and a far glacier peak (Frost)
 *   spires   — colossal glowing crystal spires rising from the abyss + floating geodes (Crystal)
 *   debris   — drifting rubble, broken arches, shard clusters and a ringed planet (Void)
 * Placement keeps the band between the camera and the board clear (near/south objects sit far below).
 */
export function buildScenery(theme, rng, w, h) {
  const batch = new GeoBatch();
  const cx = w / 2;
  const cz = h / 2;
  const span = Math.max(w, h * 1.4);
  const kind = theme.scenery || 'islets';
  const disposables = [];
  const keep = (g) => (disposables.push(g), g);

  const occludes = makeBoardOcclusionTest(w, h);
  /** pick a position around the map that does not cover the board in the default view */
  let placed = 0;
  const place = (rMin, rMax, yMin, yMax, size = 2, cyOff = -size * 0.5) => {
    let best = null;
    // the first few pieces must be visible from the default camera (framing the board)
    const wantInside = placed++ < 5;
    for (let tries = 0; tries < (wantInside ? 80 : 30); tries++) {
      const a = rng.next() * Math.PI * 2;
      const r = span * rng.range(rMin, rMax);
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r * 0.85;
      const south = Math.max(0, Math.sin(a));
      const y = rng.range(yMin, yMax) - south * span * 0.45 - (r / span) * 2;
      best = [x, y, z];
      if (!occludes(x, y + cyOff, z, size, wantInside && tries < 70)) return best;
    }
    return [best[0], best[1] - 30, best[2]];
  };

  /** place a big landmark: try candidate spots (relative to the map centre / span) until one frames well */
  const landmark = (cands, radius) => {
    for (const [ox, y, oz] of cands) {
      const x = cx + ox * span;
      const z = cz + oz * span;
      if (!occludes(x, y, z, radius)) return [x, y, z];
    }
    const [ox, y, oz] = cands[cands.length - 1];
    return [cx + ox * span, y - 20, cz + oz * span];
  };

  const decorVariants = (names) => names.map((n) => keep(DecorBuilders[n](theme, rng)));

  const islet = (topCol, cliffCols, r, bob, decor, extra) => {
    const parts = [];
    const top = warp(new THREE.CylinderGeometry(r, r * 0.92, 0.35, 8), 0.06, rng.next() * 9);
    parts.push([at(top, 0, -0.175, 0), topCol, { bob }]);
    let y = -0.35;
    cliffCols.forEach((c, i) => {
      const hh = r * (0.5 + i * 0.25);
      const rr = r * (0.92 - i * 0.25);
      const seg = warp(new THREE.CylinderGeometry(rr, rr * 0.7, hh, 8), 0.08, rng.next() * 9);
      parts.push([at(seg, 0, y - hh / 2, 0), c, { bob }]);
      y -= hh;
    });
    const tip = warp(new THREE.ConeGeometry(r * 0.45, r * 1.4, 7), 0.1, rng.next() * 9);
    tip.rotateX(Math.PI);
    parts.push([at(tip, 0, y - r * 0.7, 0), cliffCols[cliffCols.length - 1], { bob }]);
    if (extra) extra(parts, r, bob);
    const geo = compose(parts);
    return { geo, decor, r, bob };
  };

  const addIslet = (spec, x, y, z) => {
    const ry = rng.next() * Math.PI * 2;
    const phase = rng.next() * 6;
    batch.add(spec.geo, trs(x, y, z, ry, 1), { phase });
    keep(spec.geo);
    if (spec.decor?.length) {
      const n = Math.max(1, Math.round(spec.r * 1.6));
      for (let i = 0; i < n; i++) {
        const a = rng.next() * Math.PI * 2;
        const rr = rng.range(0, spec.r * 0.65);
        const dg = rng.pick(spec.decor);
        bobify(dg, spec.bob);
        batch.add(dg, trs(x + Math.cos(a) * rr, y, z + Math.sin(a) * rr, rng.next() * 6, rng.range(0.9, 1.5)), { phase });
      }
    }
  };

  const strata = theme.strata?.length ? theme.strata : [theme.cliff, theme.cliffDark];

  if (kind === 'islets' || kind === 'glaciers' || kind === 'mesas') {
    const snow = kind === 'glaciers';
    const mesa = kind === 'mesas';
    const decor = decorVariants(kind === 'islets' ? ['tree', 'oak', 'pine', 'bush', 'tree'] : kind === 'glaciers' ? ['pine', 'pine', 'iceSpike', 'deadTree'] : ['cactus', 'palm', 'pillar', 'ruin']);
    const count = mesa ? 9 : 11;
    for (let i = 0; i < count; i++) {
      const r = rng.range(1.0, 3.2);
      const bob = 0.25;
      let spec;
      if (mesa) {
        spec = islet(theme.grass, [strata[0], strata[1], strata[2] || strata[0]], r, bob, decor, (parts, rr, b) => {
          // stepped mesa cap
          if (rng.chance(0.6)) {
            const hh = rng.range(0.6, 1.4);
            parts.push([warp(at(new THREE.CylinderGeometry(rr * 0.55, rr * 0.7, hh, 8), 0, hh / 2, 0), 0.06, rng.next() * 9), strata[1], { bob: b }]);
            parts.push([at(new THREE.CylinderGeometry(rr * 0.56, rr * 0.56, 0.08, 8), 0, hh, 0), theme.grass2, { bob: b }]);
          }
        });
      } else {
        spec = islet(snow ? '#eef4fb' : theme.grass, snow ? ['#9fd8f5', '#5f8fcc', '#3a5a9a'] : [theme.cliff, strata[1] || theme.cliffDark, theme.cliffDark], r, bob, decor, (parts, rr, b) => {
          if (snow) {
            for (let k = 0; k < 3; k++) {
              const a = rng.next() * Math.PI * 2;
              parts.push([at(new THREE.ConeGeometry(rr * 0.12, rr * 0.9, 5), Math.cos(a) * rr * 0.75, -rr * 0.7, Math.sin(a) * rr * 0.75, Math.PI), '#bff4ff', { glow: 0.35, bob: b }]);
            }
          } else if (rng.chance(0.5)) {
            // a little waterfall ribbon
            const a = rng.next() * Math.PI * 2;
            const fall = new THREE.BoxGeometry(rr * 0.3, rr * 1.6, 0.05);
            parts.push([at(fall, Math.cos(a) * rr * 0.95, -rr * 0.75, Math.sin(a) * rr * 0.95, 0, -a + Math.PI / 2, 0), '#cfefff', { glow: 0.25, bob: b }]);
          }
        });
      }
      const [x, y, z] = place(1.15, 2.8, -6, 1.5, r * 1.8);
      addIslet(spec, x, y, z);
    }
    // landmark piece far away
    if (mesa) {
      const parts = [];
      const base = 8;
      parts.push([at(new THREE.ConeGeometry(base, base * 0.85, 4), 0, base * 0.425, 0, 0, Math.PI / 4, 0), theme.stone || theme.rock, { bob: 0.2 }]);
      parts.push([at(new THREE.ConeGeometry(base * 0.16, base * 0.14, 4), 0, base * 0.85 - base * 0.07, 0, 0, Math.PI / 4, 0), '#ffd25a', { glow: 1.4, bob: 0.2 }]);
      parts.push([at(new THREE.CylinderGeometry(base * 1.1, base * 0.8, 1.2, 8), 0, -0.6, 0), theme.grass, { bob: 0.2 }]);
      parts.push([at(new THREE.ConeGeometry(base * 0.8, base * 1.6, 8), 0, -1.2 - base * 0.8, 0, Math.PI), strata[1], { bob: 0.2 }]);
      const geo = keep(compose(parts));
      const [lx, ly, lz] = landmark(
        [
          [-1.1, -12, -2.6],
          [-1.4, -16, -2.4],
          [1.2, -14, -2.6],
          [-1.6, -8, -1.8],
          [0, -26, -3.2],
        ],
        9,
      );
      batch.add(geo, trs(lx, ly, lz, 0.3, 1), { phase: 1 });
    } else if (snow) {
      const parts = [];
      for (let k = 0; k < 4; k++) {
        const hh = rng.range(10, 18);
        const rr = rng.range(4, 7);
        const x = k * 6 - 9;
        parts.push([warp(at(new THREE.ConeGeometry(rr, hh, 7), x, hh / 2, rng.range(-2, 2)), 0.08, k), '#8fb2e6', { bob: 0.15 }]);
        parts.push([warp(at(new THREE.ConeGeometry(rr * 0.45, hh * 0.45, 7), x, hh * 0.775, 0), 0.06, k + 3), '#f4f8ff', { bob: 0.15 }]);
      }
      parts.push([at(new THREE.CylinderGeometry(16, 10, 2, 9), 0, -1, 0), '#e6eef9', { bob: 0.15 }]);
      parts.push([at(new THREE.ConeGeometry(10, 16, 9), 0, -10, 0, Math.PI), '#5f8fcc', { glow: 0.12, bob: 0.15 }]);
      const geo = keep(compose(parts));
      const [lx, ly, lz] = landmark(
        [
          [1.0, -20, -3.0],
          [1.3, -24, -2.8],
          [-1.1, -20, -3.0],
          [0.6, -30, -3.4],
        ],
        14,
      );
      batch.add(geo, trs(lx, ly, lz, -0.4, 0.7), { phase: 2 });
    }
  } else if (kind === 'spires') {
    // giant crystal spires rising from the abyss
    for (let i = 0; i < 14; i++) {
      const hgt = rng.range(9, 24);
      const r = rng.range(0.7, 1.8);
      // the spire is lifted so that its tip pokes up to y; test the visible upper part only
      const [x, y, z] = place(1.7, 3.6, -8, 0, hgt * 0.3, -hgt * 0.25);
      const col = rng.chance(0.55) ? theme.foliage : theme.foliage2;
      const parts = [];
      const main = new THREE.LatheGeometry(
        [new THREE.Vector2(0, 0), new THREE.Vector2(r, 0), new THREE.Vector2(r * 1.05, hgt * 0.75), new THREE.Vector2(0, hgt)].map((v) => v),
        6,
      );
      parts.push([main, col, { glow: rng.range(0.7, 1.1) }]);
      for (let k = 0; k < 3; k++) {
        const a = rng.next() * Math.PI * 2;
        const hh = hgt * rng.range(0.25, 0.5);
        const side = new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(r * 0.5, 0), new THREE.Vector2(r * 0.5, hh * 0.75), new THREE.Vector2(0, hh)], 6);
        side.rotateZ(rng.range(0.3, 0.6));
        side.rotateY(a);
        parts.push([at(side, Math.cos(a) * r * 0.6, hgt * rng.range(0.05, 0.3), Math.sin(a) * r * 0.6), rng.chance(0.5) ? theme.foliage2 : theme.foliage, { glow: 0.9 }]);
      }
      const geo = keep(compose(parts));
      batch.add(geo, trs(x, y - hgt, z, rng.next() * 6, 1, rng.range(-0.12, 0.12), rng.range(-0.12, 0.12)), { phase: rng.next() * 6 });
    }
    const decor = decorVariants(['crystalCluster', 'crystal', 'glowshroom', 'geode']);
    for (let i = 0; i < 8; i++) {
      const r = rng.range(0.9, 2.4);
      const spec = islet(theme.grass, [theme.cliff, strata[1] || theme.cliffDark, theme.cliffDark], r, 0.25, decor, (parts, rr, b) => {
        for (let k = 0; k < 3; k++) {
          const a = rng.next() * Math.PI * 2;
          parts.push([at(new THREE.ConeGeometry(rr * 0.12, rr * 0.9, 5), Math.cos(a) * rr * 0.7, -rr * 0.8, Math.sin(a) * rr * 0.7, Math.PI), rng.chance(0.5) ? theme.foliage : theme.foliage2, { glow: 1.3, bob: b }]);
        }
      });
      const [x, y, z] = place(1.15, 2.6, -5, 1, r * 1.8);
      addIslet(spec, x, y, z);
    }
  } else if (kind === 'debris') {
    // drifting rubble with neon cracks
    const rock = keep(compose([[warp(new THREE.DodecahedronGeometry(1, 0), 0.22, 5), theme.cliff, { bob: 0.4 }]]));
    const rock2 = keep(
      compose([
        [warp(new THREE.DodecahedronGeometry(1, 0), 0.25, 9), theme.rock, { bob: 0.4 }],
        [at(new THREE.BoxGeometry(1.6, 0.04, 0.06), 0, 0.2, 0.75, 0, 0.4, 0.2), theme.foliage, { glow: 2, bob: 0.4 }],
      ]),
    );
    for (let i = 0; i < 26; i++) {
      const [x, y, z] = place(0.9, 2.8, -10, 2, 1.5);
      batch.add(rng.chance(0.5) ? rock : rock2, trs(x, y, z, rng.next() * 6, rng.range(0.3, 1.6), rng.next() * 3, rng.next() * 3), { phase: rng.next() * 6 });
    }
    // broken arches
    for (let i = 0; i < 3; i++) {
      const arch = new THREE.TorusGeometry(2.4, 0.35, 5, 10, Math.PI * rng.range(0.55, 0.85));
      const g2 = keep(
        compose([
          [arch, '#2a2044', { bob: 0.3 }],
          [at(new THREE.TorusGeometry(2.4, 0.06, 4, 10, Math.PI * 0.5), 0, 0, 0.32), theme.foliage2, { glow: 1.8, bob: 0.3 }],
        ]),
      );
      const [x, y, z] = place(1.4, 2.6, -8, 0, 3);
      batch.add(g2, trs(x, y, z, rng.next() * 6, rng.range(0.8, 1.3), 0, rng.range(-0.4, 0.4)), { phase: rng.next() * 6 });
    }
    // shard islets
    const decor = decorVariants(['voidShard', 'obelisk', 'floatingRubble', 'crystal']);
    for (let i = 0; i < 7; i++) {
      const r = rng.range(0.8, 2.2);
      const spec = islet(theme.grass, [theme.cliff, strata[1] || theme.cliffDark, theme.cliffDark], r, 0.3, decor, (parts, rr, b) => {
        parts.push([at(new THREE.TorusGeometry(rr * 1.02, 0.03, 3, 16), 0, -0.02, 0, Math.PI / 2), theme.accent, { glow: 2, bob: b }]);
      });
      const [x, y, z] = place(1.15, 2.6, -5, 1, r * 1.8);
      addIslet(spec, x, y, z);
    }
    // ringed planet in the backdrop
    const planet = keep(
      compose([
        [new THREE.IcosahedronGeometry(14, 2), '#4a2a9a', { glow: 0.45 }],
        [at(new THREE.TorusGeometry(24, 1.2, 2, 48), 0, 0, 0, Math.PI / 2 - 0.25, 0, 0.2, [1, 1, 0.15]), '#ff7ae0', { glow: 0.8 }],
        [at(new THREE.TorusGeometry(20, 0.6, 2, 48), 0, 0, 0, Math.PI / 2 - 0.25, 0, 0.2, [1, 1, 0.15]), '#7a8aff', { glow: 0.8 }],
      ]),
    );
    const [px, py, pz] = landmark(
      [
        [-1.2, -30, -3.3],
        [-1.5, -36, -3.0],
        [1.3, -32, -3.3],
        [-0.9, -44, -3.6],
        [0.2, -50, -3.8],
      ],
      22,
    );
    batch.add(planet, trs(px, py, pz, 0.4, 1), { phase: 0 });
  }

  const geo = batch.build();
  for (const d of disposables) d.dispose();
  return geo;
}

/** set a uniform bob amplitude on a decor geometry so it floats with its islet */
function bobify(geo, amt) {
  const b = geo.attributes.bob;
  if (!b || b.userData?.bobbed === amt) return;
  for (let i = 0; i < b.count; i++) b.setX(i, Math.max(b.getX(i), amt));
  b.userData = { bobbed: amt };
}

export { paint };
