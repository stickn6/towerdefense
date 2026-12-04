import * as THREE from 'three';

/**
 * Shared material cache. Reuse materials across meshes to keep draw state small.
 *   mat('#ff0000')                         -> MeshStandardMaterial (flat-shaded low-poly look)
 *   mat('#ff0000', { emissive: '#ff0000', emissiveIntensity: 2 })
 *   basic('#fff', { transparent: true, opacity: 0.5 })  -> MeshBasicMaterial
 * Never dispose cached materials individually; call clearMaterialCache() on full teardown.
 */
const cache = new Map();

export function mat(color, opts = {}) {
  const key = 's|' + color + '|' + JSON.stringify(opts);
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: opts.roughness ?? 0.85,
      metalness: opts.metalness ?? 0.05,
      flatShading: opts.flat ?? true,
      emissive: opts.emissive ?? '#000000',
      emissiveIntensity: opts.emissiveIntensity ?? 1,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1,
      vertexColors: opts.vertexColors ?? false,
      side: opts.side ?? THREE.FrontSide,
      depthWrite: opts.depthWrite ?? true,
    });
    cache.set(key, m);
  }
  return m;
}

export function basic(color, opts = {}) {
  const key = 'b|' + color + '|' + JSON.stringify(opts);
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      color,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: opts.depthWrite ?? !opts.transparent,
      side: opts.side ?? THREE.FrontSide,
      toneMapped: opts.toneMapped ?? true,
      // additive double-sided materials need no back-then-front split (see three's transparent DoubleSide path)
      forceSinglePass: opts.forceSinglePass ?? (!!opts.additive && opts.side === THREE.DoubleSide),
    });
    cache.set(key, m);
  }
  return m;
}

/** a glowing (bloom-friendly) material: bright emissive color */
export function glow(color, intensity = 2.5) {
  return mat(color, { emissive: color, emissiveIntensity: intensity, roughness: 0.4 });
}

export function clearMaterialCache() {
  for (const m of cache.values()) m.dispose();
  cache.clear();
}

/** dispose geometries (and non-cached materials when `materials` is true) under an Object3D */
export function disposeObject(obj, { materials = false } = {}) {
  obj.traverse((o) => {
    if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose();
    // per-object GPU state: instance buffers (+ their vertex array objects)
    if (o.isInstancedMesh) o.dispose();
    if (materials && o.material) {
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) if (!isCached(m)) m.dispose();
    }
  });
}

function isCached(m) {
  for (const v of cache.values()) if (v === m) return true;
  return false;
}

/** mark a geometry as shared so disposeObject() leaves it alone */
export function shared(geo) {
  geo.userData.shared = true;
  return geo;
}

/** color helper: THREE.Color from css string with optional lightness offset */
export function shade(color, l = 0) {
  const c = new THREE.Color(color);
  if (l) c.offsetHSL(0, 0, l);
  return c;
}
