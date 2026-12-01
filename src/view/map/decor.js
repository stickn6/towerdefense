import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Decoration geometry builders, keyed by decor name (world.theme.decor lists names).
 * DecorBuilders[name] = (theme, rng) => BufferGeometry with a 'color' vertex attribute,
 * sized to sit on a 1x1 tile with its base at y = 0. MapView instances these.
 * Builders are called a few times per map with different rng draws for variety (variants).
 */
export const DecorBuilders = Object.create(null);

/** paint a geometry with a flat vertex color (non-indexed so flat shading works) */
export function paint(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = c.r;
    arr[i * 3 + 1] = c.g;
    arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}

/** merge painted parts: parts = [[geometry, color], ...] */
export function compose(parts) {
  const geos = parts.map(([g, c]) => paint(g, c));
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  merged.computeVertexNormals();
  return merged;
}

const at = (geo, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => {
  geo.scale(s, s, s);
  if (rx || ry || rz) geo.rotateX(rx).rotateY(ry).rotateZ(rz);
  geo.translate(x, y, z);
  return geo;
};

const jitterColor = (hex, rng, amt = 0.06) => {
  const c = new THREE.Color(hex);
  c.offsetHSL((rng.next() - 0.5) * 0.02, 0, (rng.next() - 0.5) * amt);
  return c;
};

DecorBuilders.tree = (t, rng) => {
  const h = rng.range(0.55, 0.8);
  return compose([
    [at(new THREE.CylinderGeometry(0.06, 0.09, h * 0.5, 6), 0, h * 0.25, 0), t.trunk],
    [at(new THREE.IcosahedronGeometry(0.32, 0), 0, h * 0.62, 0, 0, rng.next() * 3, 0, rng.range(0.9, 1.15)), jitterColor(t.foliage, rng)],
    [at(new THREE.IcosahedronGeometry(0.22, 0), 0.12, h * 0.85, 0.05, 0, rng.next() * 3, 0), jitterColor(t.foliage2, rng)],
  ]);
};

DecorBuilders.pine = (t, rng) => {
  const s = rng.range(0.8, 1.15);
  return compose([
    [at(new THREE.CylinderGeometry(0.05, 0.07, 0.25, 6), 0, 0.12, 0), t.trunk],
    [at(new THREE.ConeGeometry(0.34 * s, 0.45 * s, 7), 0, 0.35, 0), jitterColor(t.foliage, rng)],
    [at(new THREE.ConeGeometry(0.26 * s, 0.4 * s, 7), 0, 0.6, 0), jitterColor(t.foliage, rng)],
    [at(new THREE.ConeGeometry(0.17 * s, 0.32 * s, 7), 0, 0.83, 0), jitterColor(t.foliage2, rng)],
  ]);
};

DecorBuilders.bush = (t, rng) =>
  compose([
    [at(new THREE.IcosahedronGeometry(0.22, 0), -0.08, 0.14, 0), jitterColor(t.foliage2, rng)],
    [at(new THREE.IcosahedronGeometry(0.18, 0), 0.14, 0.12, 0.08), jitterColor(t.foliage, rng)],
    [at(new THREE.IcosahedronGeometry(0.15, 0), 0.02, 0.1, -0.15), jitterColor(t.foliage2, rng)],
  ]);

DecorBuilders.rock = (t, rng) =>
  compose([
    [at(new THREE.DodecahedronGeometry(0.28, 0), 0, 0.14, 0, rng.next(), rng.next(), 0, rng.range(0.8, 1.2)), jitterColor(t.rock, rng, 0.1)],
    [at(new THREE.DodecahedronGeometry(0.15, 0), 0.22, 0.08, 0.12, rng.next(), rng.next(), 0), jitterColor(t.rock, rng, 0.1)],
  ]);

DecorBuilders.flowers = (t, rng) => {
  const parts = [[at(new THREE.CylinderGeometry(0.3, 0.32, 0.04, 8), 0, 0.02, 0), t.foliage2]];
  const colors = ['#ff6b9d', '#ffd93d', '#ffffff', '#c77dff'];
  for (let i = 0; i < 5; i++) {
    const a = rng.next() * Math.PI * 2;
    const r = rng.range(0.05, 0.25);
    parts.push([at(new THREE.OctahedronGeometry(0.05, 0), Math.cos(a) * r, 0.1, Math.sin(a) * r), rng.pick(colors)]);
  }
  return compose(parts);
};

DecorBuilders.cactus = (t, rng) => {
  const h = rng.range(0.5, 0.8);
  return compose([
    [at(new THREE.CylinderGeometry(0.09, 0.1, h, 7), 0, h / 2, 0), jitterColor(t.foliage, rng)],
    [at(new THREE.CylinderGeometry(0.06, 0.06, 0.25, 6), 0.14, h * 0.55, 0, 0, 0, 0), jitterColor(t.foliage, rng)],
    [at(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 6), 0.08, h * 0.42, 0, 0, 0, Math.PI / 2), jitterColor(t.foliage, rng)],
  ]);
};

DecorBuilders.crystal = (t, rng) => {
  const parts = [];
  const n = rng.int(2, 4);
  for (let i = 0; i < n; i++) {
    const h = rng.range(0.3, 0.7);
    parts.push([
      at(new THREE.ConeGeometry(0.09, h, 5), rng.range(-0.15, 0.15), h / 2, rng.range(-0.15, 0.15), rng.range(-0.3, 0.3), 0, rng.range(-0.3, 0.3)),
      jitterColor(i % 2 ? t.foliage : t.foliage2, rng, 0.1),
    ]);
  }
  return compose(parts);
};

/** fallback for unknown decor names */
export function buildDecor(name, theme, rng) {
  const b = DecorBuilders[name] || DecorBuilders.rock;
  return b(theme, rng);
}
