/**
 * GLSL snippets that keep custom shaders finite on every GPU (see ARCHITECTURE.md §12.1, "Shader rules").
 *
 * GLSL leaves pow(x < 0, y), log(x <= 0), sqrt(x < 0), normalize(0) and atan(0, 0) undefined. Real
 * drivers return NaN for most of them (D3D's fxc compiles pow as exp(log(x) * y)); SwiftShader, our
 * headless test renderer, returns |x|^y instead, so tests never see the difference. Under MSAA, varyings
 * of partially covered edge pixels are evaluated at the pixel centre and EXTRAPOLATE past the triangle,
 * so an attribute that is 0..1 on the vertices can reach -0.1 or 1.1 there.
 */

/** atan(y, x) with the (0, 0) case pinned to 0 (spec: undefined; some GPUs return NaN) */
export const GLSL_SAFE_ATAN = /* glsl */ `
  float safeAtan(float y, float x) { return atan(y, (x == 0.0 && y == 0.0) ? 1.0 : x); }
`;

/**
 * finite4(v): every NaN / +-Inf component of v becomes 0, the others pass through untouched.
 * Uses an exponent-bit test (all exponent bits set = NaN or Inf) instead of isnan()/isinf() or x != x,
 * which fxc may optimise away, and a boolean-selector mix(), which the spec defines as a pure select
 * ("components of x and y that are not selected ... have no effect on the results"), so the bad value
 * never takes part in arithmetic and the result does not depend on vendor min/max NaN semantics.
 * Needs GLSL ES 3.00 (WebGL2; three emits #version 300 es for every material).
 */
export const GLSL_FINITE = /* glsl */ `
  bvec4 nonFinite4(vec4 v) {
    return equal(floatBitsToUint(v) & uvec4(0x7f800000u), uvec4(0x7f800000u));
  }
  vec4 finite4(vec4 v) { return mix(v, vec4(0.0), nonFinite4(v)); }
`;
