import * as THREE from 'three';

/**
 * Environment materials: flat-shaded MeshStandardMaterial driven by vertex colours, extended with
 * optional per-vertex attributes (all default to 0 when a geometry lacks them):
 *   glow  : emissive strength of the vertex colour (> ~0.8 is picked up by bloom)
 *   sway  : wind sway amplitude (tile units) — set it proportional to height so bases stay put
 *   bob   : vertical bob amplitude for floating parts
 *   phase : animation phase offset (per object); instanced meshes also add their instance position
 *
 * Shared uniforms (envUniforms) are driven by MapView.update() and by weather FX:
 *   uTime, uWind (sway multiplier), uGlowBoost (multiplies all glow: crystal pulses, darkness...)
 */
export const envUniforms = {
  uTime: { value: 0 },
  uWind: { value: 1 },
  uGlowBoost: { value: 1 },
};

export function resetEnvUniforms() {
  envUniforms.uTime.value = 0;
  envUniforms.uWind.value = 1;
  envUniforms.uGlowBoost.value = 1;
}

/**
 * @param {object} o  { roughness, metalness, glowScale, transparent, opacity, side, instanced? }
 * Materials are NOT cached globally: MapView owns and disposes them.
 */
export function envMaterial(o = {}) {
  const m = new THREE.MeshStandardMaterial({
    color: o.color ?? '#ffffff',
    vertexColors: o.vertexColors ?? true,
    flatShading: o.flat ?? true,
    roughness: o.roughness ?? 0.9,
    metalness: o.metalness ?? 0.02,
    transparent: o.transparent ?? false,
    opacity: o.opacity ?? 1,
    side: o.side ?? THREE.FrontSide,
    depthWrite: o.depthWrite ?? true,
  });
  const glowScale = o.glowScale ?? 1;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = envUniforms.uTime;
    shader.uniforms.uWind = envUniforms.uWind;
    shader.uniforms.uGlowBoost = envUniforms.uGlowBoost;
    shader.uniforms.uGlowScale = { value: glowScale };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float glow;
        attribute float sway;
        attribute float bob;
        attribute float phase;
        uniform float uTime;
        uniform float uWind;
        varying float vGlow;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGlow = glow;
        {
          float ph = phase;
          #ifdef USE_INSTANCING
            ph += instanceMatrix[3].x * 1.37 + instanceMatrix[3].z * 0.91;
          #endif
          float w = sway * uWind;
          transformed.x += w * (sin(uTime * 1.7 + ph) * 0.8 + sin(uTime * 3.1 + ph * 1.9) * 0.2);
          transformed.z += w * cos(uTime * 1.3 + ph * 1.3) * 0.6;
          transformed.y += bob * sin(uTime * 1.1 + ph * 2.0);
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGlowScale;
        uniform float uGlowBoost;
        varying float vGlow;`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        #ifdef USE_COLOR
          totalEmissiveRadiance += vColor.rgb * vGlow * uGlowScale * uGlowBoost;
        #endif`,
      );
  };
  m.customProgramCacheKey = () => 'envMat-v1';
  return m;
}

/** add the env attributes (zeros) to a geometry that lacks them */
export function ensureEnvAttributes(geo) {
  const n = geo.attributes.position.count;
  for (const name of ['glow', 'sway', 'bob', 'phase']) {
    if (!geo.attributes[name]) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n), 1));
  }
  if (!geo.attributes.color) {
    const c = new Float32Array(n * 3).fill(1);
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  return geo;
}
