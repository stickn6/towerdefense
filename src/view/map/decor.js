import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Decoration geometry builders, keyed by decor name (world.theme.decor lists names).
 * DecorBuilders[name] = (theme, rng) => BufferGeometry with vertex attributes
 *   color (required), glow (emissive strength, bloom), bob (floating parts) — see envMaterial.js.
 * Sized to sit on a 1x1 tile with the base at y = 0. Optional geo.userData.sway = wind amplitude.
 * MapView calls each builder a few times per map (variants) and bakes the instances into one batch.
 * Builders read `theme.style` ('verdant' | 'dunes' | 'frost' | 'crystal' | 'void') for biome-specific looks.
 */
export const DecorBuilders = Object.create(null);

const _c = new THREE.Color();

/**
 * Paint a geometry with a flat vertex colour (non-indexed so flat shading works).
 * @param glow  emissive strength (0 = matte), or an options object { glow, bob }
 */
export function paint(geo, color, glow = 0) {
  let g = geo;
  if (g.index) {
    g = geo.toNonIndexed();
    geo.dispose();
  }
  const o = typeof glow === 'object' && glow ? glow : { glow };
  const c = color instanceof THREE.Color ? color : _c.set(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n).fill(o.glow || 0), 1));
  g.setAttribute('bob', new THREE.BufferAttribute(new Float32Array(n).fill(o.bob || 0), 1));
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (g.attributes.normal) g.deleteAttribute('normal');
  return g;
}

/** merge painted parts: parts = [[geometry, color, glow|{glow, bob}?], ...] */
export function compose(parts) {
  const geos = parts.map(([g, c, o]) => paint(g, c, o ?? 0));
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  merged.computeVertexNormals();
  return merged;
}

/** scale -> rotate -> translate in place */
export const at = (geo, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => {
  if (Array.isArray(s)) geo.scale(s[0], s[1], s[2]);
  else if (s !== 1) geo.scale(s, s, s);
  if (rx) geo.rotateX(rx);
  if (ry) geo.rotateY(ry);
  if (rz) geo.rotateZ(rz);
  geo.translate(x, y, z);
  return geo;
};

export const jitterColor = (hex, rng, amt = 0.06, hue = 0.02) => {
  const c = new THREE.Color(hex);
  c.offsetHSL((rng.next() - 0.5) * hue, 0, (rng.next() - 0.5) * amt);
  return c;
};
const jc = jitterColor;
const lighten = (hex, l) => new THREE.Color(hex).offsetHSL(0, 0, l);

/** deterministic organic warp (duplicated vertices move together so faces stay closed) */
export function warp(geo, amt, seed = 0) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed) * 43758.5453;
    const r = (k - Math.floor(k) - 0.5) * 2;
    const k2 = Math.sin(x * 93.989 + y * 67.345 + z * 11.135 + seed * 1.7) * 24634.6345;
    const r2 = (k2 - Math.floor(k2) - 0.5) * 2;
    p.setXYZ(i, x * (1 + r * amt), y * (1 + r2 * amt * 0.8), z * (1 + r * amt * 0.7 + r2 * amt * 0.3));
  }
  return geo;
}

// ------------------------------------------------------------------ primitive shortcuts
const cyl = (rt, rb, h, seg = 6) => new THREE.CylinderGeometry(rt, rb, h, seg);
const cone = (r, h, seg = 6) => new THREE.ConeGeometry(r, h, seg);
const blob = (r, d = 0) => new THREE.IcosahedronGeometry(r, d);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const oct = (r) => new THREE.OctahedronGeometry(r, 0);
const dodec = (r) => new THREE.DodecahedronGeometry(r, 0);
/** pointed hexagonal crystal, base at y=0 */
const crystalGeo = (r, h, seg = 6) =>
  new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(r * 0.85, 0), new THREE.Vector2(r, h * 0.12), new THREE.Vector2(r * 0.92, h * 0.72), new THREE.Vector2(0, h)], seg);
/** dome (half sphere) base at y=0 */
const dome = (r, ws = 7, hs = 3) => new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, Math.PI / 2);
const lathe = (pts, seg = 8) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

const style = (t) => t.style || 'verdant';
const snowy = (t) => style(t) === 'frost';

// ====================================================================== VERDANT
DecorBuilders.tree = (t, rng) => {
  const h = rng.range(0.85, 1.15);
  const parts = [
    [at(cyl(0.05, 0.085, h * 0.55, 6), 0, h * 0.275, 0), t.trunk],
    [at(blob(0.36), 0, h * 0.66, 0, rng.next(), rng.next() * 3, 0, rng.range(0.95, 1.15)), jc(t.foliage, rng)],
    [at(blob(0.27), 0.15, h * 0.88, 0.05, 0, rng.next() * 3, 0), jc(t.foliage2, rng)],
    [at(blob(0.23), -0.17, h * 0.78, -0.1, 0, rng.next() * 3, 0), jc(t.foliage, rng, 0.1)],
  ];
  if (snowy(t)) parts.push([at(blob(0.24), 0.05, h * 0.98, 0, 0, 0, 0, [1, 0.45, 1]), '#f4f8ff']);
  else if (rng.chance(0.4)) {
    const fruit = rng.pick(['#ff5a5a', '#ffd84a', '#ffe0ef']);
    for (let i = 0; i < 5; i++) {
      const a = rng.next() * Math.PI * 2;
      parts.push([at(oct(0.045), Math.cos(a) * 0.3, h * rng.range(0.6, 0.9), Math.sin(a) * 0.3), fruit]);
    }
  }
  const g = compose(parts);
  g.userData.sway = 0.035;
  return g;
};

DecorBuilders.oak = (t, rng) => {
  const h = rng.range(1.05, 1.3);
  const parts = [
    [at(cyl(0.08, 0.13, h * 0.5, 7), 0, h * 0.25, 0), t.trunk],
    [at(cone(0.2, 0.12, 7), 0, 0.06, 0), lighten(t.trunk, -0.05)],
    [at(cyl(0.035, 0.05, 0.38, 5), 0.13, h * 0.5, 0, 0, 0, -0.8), t.trunk],
    [at(cyl(0.035, 0.05, 0.34, 5), -0.12, h * 0.52, 0.04, 0.2, 0, 0.8), t.trunk],
  ];
  const blobs = [
    [0, 0.72, 0, 0.42],
    [0.27, 0.66, 0.08, 0.3],
    [-0.27, 0.68, -0.05, 0.3],
    [0.05, 0.92, 0.15, 0.3],
    [-0.05, 0.9, -0.18, 0.28],
  ];
  for (const [x, y, z, r] of blobs) parts.push([at(blob(r), x, y * h, z, rng.next(), rng.next(), 0), jc(rng.chance(0.5) ? t.foliage : t.foliage2, rng, 0.08)]);
  const g = compose(parts);
  g.userData.sway = 0.03;
  return g;
};

DecorBuilders.birch = (t, rng) => {
  const h = rng.range(0.95, 1.2);
  const parts = [[at(cyl(0.04, 0.055, h * 0.8, 6), 0, h * 0.4, 0), '#ece8df']];
  for (let i = 0; i < 4; i++) parts.push([at(box(0.085, 0.025, 0.06), 0, h * (0.12 + i * 0.16), 0.012, 0, rng.next() * 3, 0), '#3a3430']);
  const leaf = lighten(t.foliage2, 0.06);
  parts.push([at(blob(0.22), 0, h * 0.72, 0, 0, 0, 0, [1, 1.3, 1]), jc(leaf, rng)]);
  parts.push([at(blob(0.17), 0.08, h * 0.95, 0.03, 0, 0, 0, [1, 1.25, 1]), jc('#c6e85a', rng)]);
  parts.push([at(blob(0.15), -0.1, h * 0.58, -0.05), jc(leaf, rng)]);
  const g = compose(parts);
  g.userData.sway = 0.04;
  return g;
};

DecorBuilders.pine = (t, rng) => {
  const s = rng.range(0.85, 1.2);
  const snow = snowy(t);
  const parts = [[at(cyl(0.05, 0.07, 0.3, 6), 0, 0.15, 0), t.trunk]];
  const tiers = [
    [0.38, 0.5, 0.38],
    [0.29, 0.44, 0.66],
    [0.2, 0.36, 0.92],
  ];
  tiers.forEach(([r, hh, y], i) => {
    const ry = rng.next();
    parts.push([at(cone(r * s, hh * s, 7), 0, y * s, 0, 0, ry, 0), jc(i === 2 ? t.foliage2 : t.foliage, rng)]);
    if (snow) {
      const k = i === 2 ? 0.75 : 0.6;
      parts.push([at(cone(r * s * k * 1.06, hh * s * k, 7), 0, (y + hh / 2 - (hh * k) / 2) * s + 0.012, 0, 0, ry, 0), i === 2 ? '#ffffff' : '#eef4ff']);
    }
  });
  if (snow) parts.push([at(dome(0.22, 6, 2), 0, 0, 0, 0, 0, 0, [1.4, 0.35, 1.4]), '#f2f6ff']);
  const g = compose(parts);
  g.userData.sway = 0.025;
  return g;
};

DecorBuilders.bush = (t, rng) => {
  const parts = [
    [at(blob(0.22), -0.08, 0.15, 0), jc(t.foliage2, rng)],
    [at(blob(0.19), 0.14, 0.13, 0.08), jc(t.foliage, rng)],
    [at(blob(0.16), 0.02, 0.11, -0.16), jc(t.foliage2, rng, 0.1)],
    [at(blob(0.13), 0.12, 0.25, -0.04), jc(t.foliage, rng, 0.1)],
  ];
  if (rng.chance(0.5)) {
    const berry = rng.pick(['#e8334a', '#4a6cff', '#ffcf3a']);
    for (let i = 0; i < 6; i++) {
      const a = rng.next() * Math.PI * 2;
      parts.push([at(oct(0.03), Math.cos(a) * 0.2, rng.range(0.12, 0.3), Math.sin(a) * 0.2), berry]);
    }
  }
  const g = compose(parts);
  g.userData.sway = 0.02;
  return g;
};

DecorBuilders.flowers = (t, rng) => {
  const parts = [[at(cyl(0.34, 0.36, 0.03, 9), 0, 0.015, 0), jc(t.foliage2, rng)]];
  const palette = rng.pick([
    ['#ff6b9d', '#ffd93d', '#ffffff'],
    ['#c77dff', '#ff8fd8', '#ffffff'],
    ['#ff5a3c', '#ffd93d', '#ff9a3c'],
    ['#7ab8ff', '#ffffff', '#ffe27a'],
  ]);
  const n = rng.int(7, 11);
  for (let i = 0; i < n; i++) {
    const a = rng.next() * Math.PI * 2;
    const r = rng.range(0.04, 0.3);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const hh = rng.range(0.08, 0.18);
    parts.push([at(cyl(0.008, 0.01, hh, 3), x, hh / 2, z), t.foliage]);
    parts.push([at(oct(0.045), x, hh + 0.02, z, 0, rng.next(), 0, [1, 0.6, 1]), palette[i % palette.length]]);
  }
  for (let i = 0; i < 3; i++) {
    const a = rng.next() * Math.PI * 2;
    parts.push([at(cone(0.03, 0.14, 3), Math.cos(a) * 0.25, 0.07, Math.sin(a) * 0.25, 0.2, a, 0), t.foliage]);
  }
  const g = compose(parts);
  g.userData.sway = 0.015;
  return g;
};

DecorBuilders.rock = (t, rng) => {
  const st = style(t);
  const parts = [];
  const big = rng.range(0.85, 1.2);
  if (st === 'dunes') {
    // wind-carved layered sandstone
    let y = 0;
    for (let i = 0; i < rng.int(3, 4); i++) {
      const hh = rng.range(0.1, 0.16);
      const r = (0.32 - i * 0.05) * big;
      parts.push([warp(at(cyl(r * rng.range(0.8, 1), r, hh, 7), rng.range(-0.04, 0.04), y + hh / 2, rng.range(-0.04, 0.04), 0, rng.next(), 0), 0.1, rng.next() * 9), jc(i % 2 ? t.rock : t.cliff, rng, 0.06)]);
      y += hh;
    }
    return compose(parts);
  }
  const rockCol = st === 'void' ? '#2c2448' : t.rock;
  parts.push([warp(at(dodec(0.28 * big), 0, 0.16 * big, 0, rng.next(), rng.next(), 0, [1, 0.8, 1]), 0.12, rng.next() * 9), jc(rockCol, rng, 0.1)]);
  parts.push([warp(at(dodec(0.15), 0.24, 0.08, 0.12, rng.next(), rng.next(), 0), 0.12, rng.next() * 9), jc(rockCol, rng, 0.12)]);
  if (rng.chance(0.5)) parts.push([at(dodec(0.09), -0.22, 0.05, 0.16, rng.next(), rng.next(), 0), jc(rockCol, rng, 0.12)]);
  if (st === 'verdant') parts.push([at(dome(0.2 * big, 6, 2), 0.02, 0.26 * big, -0.02, 0, 0, 0, [1.1, 0.35, 1]), jc('#5aa83a', rng)]);
  else if (st === 'frost') parts.push([at(dome(0.24 * big, 6, 2), 0, 0.25 * big, 0, 0, 0, 0, [1.1, 0.45, 1]), '#f4f8ff']);
  else if (st === 'crystal') parts.push([at(crystalGeo(0.06, 0.32), 0.08, 0.2, 0, 0.3, 0, -0.4), t.foliage, 1.4]);
  else if (st === 'void') parts.push([at(box(0.5 * big, 0.02, 0.025), 0, 0.2 * big, 0.2, 0, rng.next(), 0.3), t.foliage, 2]);
  return compose(parts);
};

DecorBuilders.stump = (t, rng) => {
  const parts = [
    [at(cyl(0.15, 0.18, 0.2, 8), 0, 0.1, 0), t.trunk],
    [at(cyl(0.135, 0.135, 0.02, 8), 0, 0.205, 0), '#d8b07a'],
    [at(cyl(0.06, 0.06, 0.022, 8), 0, 0.208, 0), '#b98a55'],
  ];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + rng.next();
    parts.push([at(cone(0.05, 0.22, 4), Math.cos(a) * 0.17, 0.04, Math.sin(a) * 0.17, Math.sin(a) * 1.3, 0, -Math.cos(a) * 1.3), t.trunk]);
  }
  if (rng.chance(0.6)) {
    parts.push([at(cyl(0.015, 0.02, 0.08, 5), 0.22, 0.04, 0.1), '#f4ecd8']);
    parts.push([at(dome(0.05, 6, 2), 0.22, 0.08, 0.1), '#e8433a']);
  }
  return compose(parts);
};

DecorBuilders.log = (t, rng) => {
  const len = rng.range(0.6, 0.8);
  const parts = [
    [at(cyl(0.1, 0.1, len, 7), 0, 0.1, 0, 0, 0, Math.PI / 2), t.trunk],
    [at(cyl(0.085, 0.085, 0.01, 7), len / 2 + 0.002, 0.1, 0, 0, 0, Math.PI / 2), '#d8b07a'],
    [at(cyl(0.085, 0.085, 0.01, 7), -len / 2 - 0.002, 0.1, 0, 0, 0, Math.PI / 2), '#d8b07a'],
    [at(box(len * 0.55, 0.03, 0.12), rng.range(-0.1, 0.1), 0.19, 0, 0, 0, 0), snowy(t) ? '#f4f8ff' : '#5aa83a'],
    [at(cyl(0.02, 0.03, 0.14, 4), 0.15, 0.25, 0.02, 0, 0, -0.5), t.trunk],
  ];
  if (rng.chance(0.5)) parts.push([at(dome(0.04, 6, 2), -0.15, 0.19, 0.08), '#ff9a3c']);
  return compose(parts);
};

DecorBuilders.mushroom = (t, rng) => {
  const glowy = style(t) === 'crystal' || style(t) === 'void';
  const parts = [];
  const n = rng.int(2, 4);
  for (let i = 0; i < n; i++) {
    const a = rng.next() * Math.PI * 2;
    const r = i === 0 ? 0 : rng.range(0.12, 0.26);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const hh = (i === 0 ? rng.range(0.3, 0.42) : rng.range(0.12, 0.24)) * (glowy ? 1.35 : 1);
    const cr = hh * rng.range(0.45, 0.6);
    parts.push([at(cyl(0.022 + cr * 0.12, 0.035 + cr * 0.15, hh, 6), x, hh / 2, z), glowy ? '#d8c8ff' : '#f4ecd8']);
    if (glowy) {
      const cap = i % 2 ? t.foliage2 : t.foliage;
      parts.push([at(dome(cr, 7, 2), x, hh - 0.01, z, 0, 0, 0, [1, 0.6, 1]), cap, 0.7]);
      parts.push([at(cyl(cr * 0.95, cr * 0.4, 0.02, 7), x, hh - 0.015, z), lighten(cap, 0.1), 1.4]);
    } else {
      parts.push([at(dome(cr, 7, 2), x, hh - 0.01, z, 0, 0, 0, [1, 0.7, 1]), rng.chance(0.75) ? '#e2382f' : '#c98a3a']);
      for (let k = 0; k < 3; k++) {
        const b = rng.next() * Math.PI * 2;
        parts.push([at(oct(cr * 0.16), x + Math.cos(b) * cr * 0.55, hh + cr * 0.32, z + Math.sin(b) * cr * 0.55), '#ffffff']);
      }
    }
  }
  return compose(parts);
};

// ====================================================================== DUNES
DecorBuilders.cactus = (t, rng) => {
  const h = rng.range(0.6, 0.95);
  const c = jc(t.foliage, rng);
  const parts = [
    [at(cyl(0.085, 0.1, h, 8), 0, h / 2, 0), c],
    [at(dome(0.085, 8, 2), 0, h, 0), c],
    [at(cyl(0.06, 0.06, 0.2, 7), 0.14, h * 0.4, 0, 0, 0, Math.PI / 2), c],
    [at(cyl(0.055, 0.06, 0.28, 7), 0.23, h * 0.4 + 0.12, 0), c],
    [at(dome(0.055, 7, 2), 0.23, h * 0.4 + 0.26, 0), c],
  ];
  if (rng.chance(0.7)) {
    parts.push([at(cyl(0.05, 0.05, 0.15, 7), -0.12, h * 0.6, 0, 0, 0, Math.PI / 2), c]);
    parts.push([at(cyl(0.045, 0.05, 0.2, 7), -0.19, h * 0.6 + 0.08, 0), c]);
    parts.push([at(dome(0.045, 7, 2), -0.19, h * 0.6 + 0.18, 0), c]);
  }
  if (rng.chance(0.5)) parts.push([at(oct(0.045), 0, h + 0.07, 0, 0, 0, 0, [1, 0.6, 1]), '#ff6bb0']);
  parts.push([at(dome(0.18, 7, 2), 0, 0, 0, 0, 0, 0, [1, 0.25, 1]), lighten(t.grass2, -0.05)]);
  return compose(parts);
};

DecorBuilders.palm = (t, rng) => {
  const parts = [];
  const segs = 6;
  const lean = rng.range(0.18, 0.35);
  let x = 0;
  let y = 0;
  for (let i = 0; i < segs; i++) {
    const hh = 0.17;
    const tilt = (lean * (i + 1)) / segs;
    parts.push([at(cyl(0.05 - i * 0.003, 0.062 - i * 0.003, hh, 6), x, y + hh / 2, 0, 0, 0, -tilt), i % 2 ? t.trunk : lighten(t.trunk, 0.06)]);
    x += Math.sin(tilt) * hh;
    y += Math.cos(tilt) * hh;
  }
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.next() * 0.3;
    const len = rng.range(0.45, 0.58);
    const frond = cone(0.09, len, 4);
    frond.scale(1, 1, 0.25);
    frond.translate(0, len / 2, 0);
    frond.rotateZ(-Math.PI / 2 + rng.range(0.25, 0.55)); // droop
    frond.rotateY(a);
    frond.translate(x, y, 0);
    parts.push([frond, jc(i % 2 ? t.foliage : t.foliage2, rng)]);
  }
  for (let i = 0; i < 3; i++) parts.push([at(blob(0.04), x + Math.cos(i * 2.1) * 0.05, y - 0.05, Math.sin(i * 2.1) * 0.05), '#6b4a2a']);
  parts.push([at(dome(0.16, 7, 2), 0, 0, 0, 0, 0, 0, [1, 0.25, 1]), lighten(t.grass2, -0.04)]);
  const g = compose(parts);
  g.userData.sway = 0.05;
  return g;
};

const sandstone = (t, rng) => jc(rng.chance(0.5) ? t.stone || t.rock : t.rock, rng, 0.08);

DecorBuilders.ruin = (t, rng) => {
  const parts = [];
  const cols = 3;
  const bw = 0.26;
  const bh = 0.17;
  for (let c = 0; c < cols; c++) {
    const hgt = c === 1 ? rng.int(2, 4) : rng.int(1, 3);
    for (let r = 0; r < hgt; r++) {
      const off = r % 2 ? bw / 2 : 0;
      const x = (c - 1) * bw + off - bw / 4;
      if (Math.abs(x) > 0.42) continue;
      parts.push([at(box(bw * 0.96, bh * 0.94, 0.2), x, bh / 2 + r * bh, 0, 0, rng.range(-0.05, 0.05), rng.range(-0.03, 0.03)), sandstone(t, rng)]);
    }
  }
  // terracotta trim + fallen block + rubble
  parts.push([at(box(0.8, 0.05, 0.24), 0, 0.025, 0), lighten(t.cliff, 0.05)]);
  parts.push([at(box(0.22, 0.16, 0.2), rng.range(-0.25, 0.25), 0.08, 0.3, 0, rng.next(), 0.15), sandstone(t, rng)]);
  for (let i = 0; i < 3; i++) parts.push([at(dodec(0.05), rng.range(-0.35, 0.35), 0.03, rng.range(-0.3, 0.35), rng.next(), rng.next(), 0), sandstone(t, rng)]);
  parts.push([at(dome(0.3, 7, 2), 0.15, 0, -0.15, 0, 0, 0, [1.3, 0.22, 1]), lighten(t.grass2, -0.03)]);
  return compose(parts);
};

DecorBuilders.pillar = (t, rng) => {
  const h = rng.range(0.55, 1.1);
  const col = sandstone(t, rng);
  const parts = [
    [at(box(0.36, 0.1, 0.36), 0, 0.05, 0), lighten(t.cliff, 0.02)],
    [at(box(0.3, 0.06, 0.3), 0, 0.13, 0), col],
    [at(cyl(0.11, 0.13, h, 10), 0, 0.16 + h / 2, 0), col],
    [at(cyl(0.135, 0.135, 0.04, 10), 0, 0.16 + h * 0.35, 0), lighten(t.cliff, 0.08)],
  ];
  if (h > 0.9) parts.push([at(box(0.32, 0.09, 0.32), 0, 0.2 + h, 0), col]);
  else {
    parts.push([at(box(0.3, 0.09, 0.3), 0.28, 0.05, 0.22, 0, 0.5, 0.15), col]);
    parts.push([at(cyl(0.11, 0.11, 0.3, 10), -0.28, 0.1, 0.2, 0, 0.6, Math.PI / 2), col]);
  }
  return compose(parts);
};

DecorBuilders.bones = (t, rng) => {
  const bone = '#efe4cc';
  const parts = [[at(cyl(0.025, 0.025, 0.7, 5), 0, 0.06, 0, 0, 0, Math.PI / 2), bone]];
  for (let i = 0; i < 5; i++) {
    const rib = new THREE.TorusGeometry(0.16 - Math.abs(i - 2) * 0.02, 0.016, 4, 8, Math.PI);
    parts.push([at(rib, -0.22 + i * 0.11, 0.05, 0, 0, Math.PI / 2, 0), bone]);
  }
  parts.push([at(blob(0.09), 0.42, 0.08, 0, 0, 0, 0, [1.2, 0.9, 1]), bone]);
  parts.push([at(box(0.1, 0.05, 0.09), 0.5, 0.05, 0), bone]);
  parts.push([at(oct(0.018), 0.47, 0.1, 0.045), '#2a1a12']);
  parts.push([at(oct(0.018), 0.47, 0.1, -0.045), '#2a1a12']);
  parts.push([at(dome(0.34, 7, 2), 0, 0, 0, 0, 0, 0, [1.4, 0.18, 1]), lighten(t.grass2, -0.03)]);
  const g = compose(parts);
  g.rotateY(rng.next() * Math.PI);
  return g;
};

DecorBuilders.dune = (t, rng) => {
  const parts = [[warp(at(dome(0.46, 8, 3), 0, 0, 0, 0, 0, 0, [1.1, 0.42, 0.85]), 0.06, rng.next() * 9), jc(t.grass2, rng, 0.04)]];
  parts.push([warp(at(dome(0.28, 7, 2), 0.25, 0, 0.2, 0, 0, 0, [1, 0.5, 1]), 0.06, rng.next() * 9), jc(t.grass, rng, 0.04)]);
  for (let i = 0; i < 4; i++) parts.push([at(box(0.5 - i * 0.08, 0.012, 0.03), -0.05, 0.13 - i * 0.025, -0.25 + i * 0.12, 0, 0.3, 0), lighten(t.grass, 0.05)]);
  if (rng.chance(0.5)) parts.push([at(cone(0.06, 0.18, 4), -0.3, 0.09, 0.2, 0.2, 0, 0.3), '#b5a05a']);
  return compose(parts);
};

DecorBuilders.urn = (t, rng) => {
  const parts = [];
  const n = rng.int(2, 3);
  for (let i = 0; i < n; i++) {
    const s = i === 0 ? 1 : rng.range(0.6, 0.8);
    const pot = lathe(
      [
        [0, 0],
        [0.07, 0],
        [0.13, 0.08],
        [0.14, 0.17],
        [0.08, 0.27],
        [0.065, 0.31],
        [0.08, 0.34],
        [0, 0.34],
      ],
      8,
    );
    pot.scale(s, s, s);
    const tipped = i > 0 && rng.chance(0.4);
    if (tipped) pot.rotateZ(Math.PI / 2).translate(0, 0.13 * s, 0);
    const a = (i / n) * Math.PI * 2 + rng.next();
    const r = i === 0 ? 0 : 0.24;
    pot.translate(Math.cos(a) * r, 0, Math.sin(a) * r);
    parts.push([pot, jc(rng.chance(0.5) ? t.cliff : '#c46a3a', rng)]);
    if (!tipped) parts.push([at(cyl(0.142 * s, 0.142 * s, 0.03 * s, 8), Math.cos(a) * r, 0.17 * s, Math.sin(a) * r), '#3a2418']);
  }
  return compose(parts);
};

DecorBuilders.obelisk = (t, rng) => {
  const st = style(t);
  const h = rng.range(0.95, 1.3);
  const shaft = cyl(0.1, 0.17, h, 4);
  shaft.rotateY(Math.PI / 4);
  shaft.translate(0, h / 2 + 0.1, 0);
  const cap = cone(0.1 * Math.SQRT2 * 0.72, 0.16, 4);
  cap.rotateY(Math.PI / 4);
  if (st === 'void') {
    const parts = [
      [at(box(0.44, 0.1, 0.44), 0, 0.05, 0), '#16102a'],
      [shaft, '#1c1432'],
      [at(cap, 0, h + 0.36, 0), t.foliage, { glow: 2.2, bob: 0.05 }],
      [at(box(0.012, h * 0.7, 0.03), 0, h * 0.5 + 0.1, 0.13), t.foliage, 2.4],
      [at(box(0.03, h * 0.5, 0.012), 0.13, h * 0.45 + 0.1, 0), t.foliage2, 2.2],
      [at(new THREE.TorusGeometry(0.2, 0.012, 4, 16), 0, h + 0.1, 0, Math.PI / 2, 0, 0), t.foliage2, { glow: 1.8, bob: 0.04 }],
    ];
    for (let i = 0; i < 3; i++) parts.push([at(box(0.07, 0.012, 0.01), 0, 0.3 + i * 0.18, 0.15 - i * 0.008), t.foliage, 2.4]);
    return compose(parts);
  }
  const stone = st === 'dunes' ? t.stone || t.rock : t.rock;
  const parts = [
    [at(box(0.46, 0.1, 0.46), 0, 0.05, 0), lighten(t.cliff, 0.02)],
    [shaft, jc(stone, rng, 0.05)],
    [at(cap, 0, h + 0.18, 0), '#ffcf4a', 0.9],
  ];
  for (let i = 0; i < 4; i++) parts.push([at(box(0.08, 0.025, 0.01), 0, 0.35 + i * 0.15, 0.13 - i * 0.012), '#6a3a1e']);
  return compose(parts);
};

// ====================================================================== FROST
DecorBuilders.iceSpike = (t, rng) => {
  const parts = [[at(dome(0.3, 7, 2), 0, 0, 0, 0, 0, 0, [1.2, 0.35, 1.1]), '#f2f6ff']];
  const n = rng.int(3, 5);
  for (let i = 0; i < n; i++) {
    const a = rng.next() * Math.PI * 2;
    const r = i === 0 ? 0 : rng.range(0.1, 0.24);
    const hh = i === 0 ? rng.range(0.7, 1.0) : rng.range(0.3, 0.6);
    parts.push([
      at(crystalGeo(rng.range(0.06, 0.1), hh, 5), Math.cos(a) * r, 0, Math.sin(a) * r, Math.sin(a) * r * 1.6, rng.next(), -Math.cos(a) * r * 1.6),
      rng.pick(['#bff4ff', '#9fe6ff', '#d6f8ff']),
      rng.range(0.25, 0.5),
    ]);
  }
  return compose(parts);
};

DecorBuilders.snowman = (t, rng) => {
  const parts = [
    [at(blob(0.2, 1), 0, 0.18, 0), '#f6f9ff'],
    [at(blob(0.15, 1), 0, 0.45, 0), '#f6f9ff'],
    [at(blob(0.11, 1), 0, 0.65, 0), '#f6f9ff'],
    [at(cone(0.025, 0.14, 5), 0, 0.66, 0.15, Math.PI / 2, 0, 0), '#ff8a2a'],
    [at(oct(0.018), 0.045, 0.7, 0.095), '#1a1a22'],
    [at(oct(0.018), -0.045, 0.7, 0.095), '#1a1a22'],
    [at(new THREE.TorusGeometry(0.11, 0.03, 4, 10), 0, 0.555, 0, Math.PI / 2, 0, 0), rng.pick(['#e83a4a', '#3a8aff', '#3ac46a'])],
    [at(cyl(0.008, 0.012, 0.3, 4), 0.22, 0.5, 0, 0, 0, 1.0), '#5a4030'],
    [at(cyl(0.008, 0.012, 0.3, 4), -0.22, 0.52, 0, 0, 0, -1.1), '#5a4030'],
  ];
  for (let i = 0; i < 3; i++) parts.push([at(oct(0.015), 0, 0.5 - i * 0.06, 0.145 - i * 0.004), '#1a1a22']);
  if (rng.chance(0.6)) {
    parts.push([at(cyl(0.07, 0.07, 0.12, 8), 0, 0.8, 0), '#1e1e2a']);
    parts.push([at(cyl(0.11, 0.11, 0.015, 8), 0, 0.745, 0), '#1e1e2a']);
  }
  return compose(parts);
};

DecorBuilders.frozenPond = (t, rng) => {
  const parts = [
    [at(new THREE.TorusGeometry(0.38, 0.07, 4, 12), 0, 0.02, 0, Math.PI / 2, 0, 0, [1, 1, 0.6]), '#f2f6ff'],
    [at(cyl(0.38, 0.38, 0.025, 12), 0, 0.02, 0), '#8fdcff', 0.22],
    [at(box(0.3, 0.004, 0.012), 0.02, 0.034, 0.05, 0, 0.6, 0), '#e6fbff', 0.6],
    [at(box(0.18, 0.004, 0.01), -0.08, 0.034, -0.06, 0, -0.4, 0), '#e6fbff', 0.6],
  ];
  if (rng.chance(0.6)) parts.push([at(dodec(0.08), 0.3, 0.05, -0.22, 1, 1, 0), t.rock]);
  return compose(parts);
};

DecorBuilders.snowDrift = (t, rng) => {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    parts.push([warp(at(dome(rng.range(0.18, 0.3), 7, 2), rng.range(-0.2, 0.2), 0, rng.range(-0.2, 0.2), 0, 0, 0, [1.3, rng.range(0.4, 0.7), 1]), 0.08, rng.next() * 9), i ? '#eef4fd' : '#ffffff']);
  }
  if (rng.chance(0.5)) parts.push([at(dodec(0.1), 0.2, 0.06, 0.15, 1, 2, 0), t.rock]);
  return compose(parts);
};

DecorBuilders.deadTree = (t, rng) => {
  const h = rng.range(0.75, 1.0);
  const bark = '#4a3a34';
  const parts = [[at(cyl(0.035, 0.07, h, 5), 0, h / 2, 0), bark]];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rng.next();
    const y = h * rng.range(0.45, 0.85);
    const len = rng.range(0.2, 0.32);
    const br = cyl(0.012, 0.025, len, 4);
    br.translate(0, len / 2, 0);
    br.rotateZ(-0.9);
    br.rotateY(a);
    br.translate(0, y, 0);
    parts.push([br, bark]);
    parts.push([at(box(len * 0.5, 0.02, 0.04), Math.cos(-a) * len * 0.35, y + len * 0.38, Math.sin(-a) * len * 0.35, 0, a, 0.6), '#f4f8ff']);
  }
  parts.push([at(dome(0.2, 6, 2), 0, 0, 0, 0, 0, 0, [1.4, 0.35, 1.4]), '#f2f6ff']);
  return compose(parts);
};

DecorBuilders.iceBlock = (t, rng) => {
  const parts = [];
  const n = rng.int(2, 3);
  for (let i = 0; i < n; i++) {
    const s = i === 0 ? rng.range(0.26, 0.34) : rng.range(0.14, 0.22);
    const x = i === 0 ? 0 : rng.range(-0.25, 0.25);
    const z = i === 0 ? 0 : rng.range(-0.25, 0.25);
    parts.push([at(box(s, s, s), x, s / 2, z, rng.range(-0.15, 0.15), rng.next(), rng.range(-0.1, 0.1)), rng.pick(['#a8ecff', '#c4f4ff', '#8fdcff']), 0.3]);
    parts.push([at(box(s * 1.02, 0.04, s * 1.02), x, s + 0.01, z, 0, 0, 0), '#ffffff']);
  }
  return compose(parts);
};

// ====================================================================== CRYSTAL
DecorBuilders.crystal = (t, rng) => {
  const parts = [[warp(at(dodec(0.2), 0, 0.04, 0, 0, 0, 0, [1.2, 0.45, 1.2]), 0.12, rng.next() * 9), style(t) === 'void' ? '#1c1432' : jc(t.rock, rng, 0.05)]];
  const n = rng.int(3, 5);
  const main = rng.chance(0.5) ? t.foliage : t.foliage2;
  for (let i = 0; i < n; i++) {
    const a = rng.next() * Math.PI * 2;
    const r = i === 0 ? 0 : rng.range(0.08, 0.2);
    const hh = i === 0 ? rng.range(0.6, 0.9) : rng.range(0.25, 0.5);
    parts.push([
      at(crystalGeo(i === 0 ? 0.1 : rng.range(0.05, 0.08), hh, 6), Math.cos(a) * r, 0.02, Math.sin(a) * r, Math.sin(a) * r * 2, rng.next(), -Math.cos(a) * r * 2),
      jc(i === n - 1 ? (main === t.foliage ? t.foliage2 : t.foliage) : main, rng, 0.1),
      rng.range(1.0, 1.5),
    ]);
  }
  return compose(parts);
};

DecorBuilders.crystalCluster = (t, rng) => {
  const parts = [[warp(at(dodec(0.32), 0, 0.05, 0, 0, 0, 0, [1.3, 0.45, 1.3]), 0.15, rng.next() * 9), jc(t.rock, rng, 0.06)]];
  const n = rng.int(6, 9);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng.next() * 0.4;
    const r = i === 0 ? 0 : rng.range(0.12, 0.3);
    const hh = i === 0 ? rng.range(0.9, 1.25) : rng.range(0.3, 0.75);
    const tilt = i === 0 ? 0 : 0.35 + r;
    parts.push([
      at(crystalGeo(i === 0 ? 0.13 : rng.range(0.06, 0.1), hh, 6), Math.cos(a) * r, 0.05, Math.sin(a) * r, Math.sin(a) * tilt, rng.next(), -Math.cos(a) * tilt),
      jc(i % 3 === 2 ? t.foliage2 : t.foliage, rng, 0.12),
      rng.range(1.1, 1.7),
    ]);
  }
  return compose(parts);
};

DecorBuilders.geode = (t, rng) => {
  const shell = new THREE.SphereGeometry(0.32, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.62);
  warp(shell, 0.08, rng.next() * 9);
  shell.scale(1, 0.7, 1);
  const inner = new THREE.SphereGeometry(0.28, 8, 3, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45);
  inner.rotateX(Math.PI);
  inner.scale(1, 0.55, 1);
  inner.translate(0, 0.17, 0);
  const col = rng.chance(0.5) ? t.foliage2 : t.foliage;
  const parts = [
    [shell, jc(t.rock, rng, 0.06)],
    [inner, lighten(col, -0.15), 0.6],
  ];
  for (let i = 0; i < 7; i++) {
    const a = rng.next() * Math.PI * 2;
    const r = rng.range(0, 0.18);
    parts.push([at(crystalGeo(0.04, rng.range(0.12, 0.26), 5), Math.cos(a) * r, 0.1, Math.sin(a) * r, rng.range(-0.3, 0.3), 0, rng.range(-0.3, 0.3)), jc(col, rng, 0.12), 1.8]);
  }
  return compose(parts);
};

DecorBuilders.stalagmite = (t, rng) => {
  const parts = [];
  const n = rng.int(2, 3);
  for (let i = 0; i < n; i++) {
    const hh = i === 0 ? rng.range(0.8, 1.15) : rng.range(0.35, 0.6);
    const r = i === 0 ? 0.17 : 0.1;
    const x = i === 0 ? 0 : rng.range(-0.22, 0.22);
    const z = i === 0 ? 0 : rng.range(-0.22, 0.22);
    parts.push([warp(at(cone(r, hh, 6), x, hh / 2, z), 0.1, rng.next() * 9), jc(t.rock, rng, 0.08)]);
    parts.push([at(cyl(r * 0.62, r * 0.7, 0.04, 6), x, hh * 0.35, z), rng.chance(0.5) ? t.foliage : t.foliage2, 1.6]);
    parts.push([at(oct(r * 0.32), x, hh + 0.03, z, 0, 0, 0, [1, 1.6, 1]), t.foliage, { glow: 2, bob: 0.03 }]);
  }
  return compose(parts);
};

DecorBuilders.glowshroom = (t, rng) => {
  const parts = [];
  const n = rng.int(1, 2);
  for (let i = 0; i < n; i++) {
    const hh = i === 0 ? rng.range(0.75, 1.0) : rng.range(0.4, 0.55);
    const x = i === 0 ? 0 : rng.range(-0.22, 0.22);
    const z = i === 0 ? 0 : rng.range(-0.22, 0.22);
    const cr = hh * 0.42;
    const cap = i === 0 ? t.foliage2 : t.foliage;
    const stem = cyl(0.04, 0.07, hh, 6);
    stem.translate(0, hh / 2, 0);
    stem.rotateZ(rng.range(-0.15, 0.15));
    parts.push([stem.translate(x, 0, z), '#cdb8ff']);
    parts.push([at(dome(cr, 8, 3), x, hh - 0.02, z, 0, 0, 0, [1, 0.55, 1]), jc(cap, rng, 0.08), 0.55]);
    parts.push([at(cyl(cr * 0.97, cr * 0.3, 0.05, 8), x, hh - 0.04, z), lighten(cap, 0.1), 1.4]);
    for (let k = 0; k < 4; k++) {
      const b = rng.next() * Math.PI * 2;
      parts.push([at(oct(cr * 0.1), x + Math.cos(b) * cr * 0.6, hh + cr * 0.32, z + Math.sin(b) * cr * 0.6), '#ffffff', 2.5]);
    }
  }
  const g = compose(parts);
  g.userData.sway = 0.02;
  return g;
};

// ====================================================================== VOID
DecorBuilders.voidShard = (t, rng) => {
  const parts = [[warp(at(dodec(0.24), 0, 0.06, 0, 0, 0, 0, [1.3, 0.5, 1.2]), 0.18, rng.next() * 9), '#1a1230']];
  parts.push([at(new THREE.RingGeometry(0.22, 0.3, 12), 0, 0.022, 0, -Math.PI / 2, 0, 0), t.foliage, 1.3]);
  const n = rng.int(2, 3);
  for (let i = 0; i < n; i++) {
    const hh = i === 0 ? rng.range(0.55, 0.8) : rng.range(0.2, 0.35);
    const y = i === 0 ? 0.35 : rng.range(0.45, 0.9);
    const a = rng.next() * Math.PI * 2;
    const r = i === 0 ? 0 : 0.24;
    const shard = oct(0.12);
    shard.scale(0.6, hh * 4, 0.45);
    parts.push([at(shard, Math.cos(a) * r, y + hh * 0.5, Math.sin(a) * r, rng.range(-0.3, 0.3), rng.next() * 3, rng.range(-0.3, 0.3)), i === 1 ? t.foliage2 : t.foliage, { glow: rng.range(1.4, 2.0), bob: rng.range(0.05, 0.09) }]);
  }
  return compose(parts);
};

DecorBuilders.floatingRubble = (t, rng) => {
  const parts = [
    [at(new THREE.RingGeometry(0.16, 0.3, 12), 0, 0.022, 0, -Math.PI / 2, 0, 0), t.foliage2, 1.3],
    [warp(at(dodec(0.14), 0, 0.03, 0, 0, 0, 0, [1.4, 0.4, 1.4]), 0.2, rng.next() * 9), '#1a1230'],
    [at(oct(0.07), 0, 0.14, 0, 0, 0, 0, [1, 1.8, 1]), t.foliage, { glow: 2, bob: 0.04 }],
  ];
  const n = rng.int(3, 5);
  for (let i = 0; i < n; i++) {
    const a = rng.next() * Math.PI * 2;
    const r = rng.range(0.05, 0.27);
    const sz = rng.range(0.07, 0.15);
    const y = rng.range(0.32, 0.85);
    const bob = rng.range(0.05, 0.1);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    parts.push([warp(at(dodec(sz), x, y, z, rng.next(), rng.next(), 0), 0.2, rng.next() * 9), jc(t.rock, rng, 0.1), { bob }]);
    // glowing shard hanging under each rock
    parts.push([at(oct(sz * 0.45), x, y - sz * 0.95, z, 0, rng.next(), 0, [0.8, 1.9, 0.8]), rng.chance(0.5) ? t.foliage : t.foliage2, { glow: 2.2, bob }]);
  }
  return compose(parts);
};

DecorBuilders.runeStone = (t, rng) => {
  const h = rng.range(0.6, 0.85);
  const slab = box(0.3, h, 0.14);
  slab.translate(0, h / 2, 0);
  warp(slab, 0.06, rng.next() * 9);
  const rune = style(t) === 'void' ? t.foliage : t.accent;
  const parts = [
    [slab, jc(style(t) === 'void' ? '#241a3c' : t.rock, rng, 0.05)],
    [at(box(0.025, h * 0.5, 0.01), 0, h * 0.5, 0.075), rune, 2.4],
    [at(box(0.14, 0.022, 0.01), 0, h * 0.62, 0.075, 0, 0, 0.5), rune, 2.4],
    [at(box(0.1, 0.022, 0.01), 0, h * 0.38, 0.075, 0, 0, -0.6), rune, 2.4],
    [at(new THREE.RingGeometry(0.2, 0.26, 10), 0, 0.022, 0, -Math.PI / 2, 0, 0), rune, 1.2],
    [at(oct(0.05), 0, h + 0.18, 0), rune, { glow: 2.5, bob: 0.05 }],
  ];
  return compose(parts);
};

/** fallback for unknown decor names */
export function buildDecor(name, theme, rng) {
  const b = DecorBuilders[name] || DecorBuilders.rock;
  return b(theme, rng);
}
