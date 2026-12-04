import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { GLSL_FINITE } from './shaderGuards.js';

/**
 * Owns the single WebGLRenderer + post-processing chain. Scenes are swapped in/out
 * (menu backdrop, level scene) via setScene().
 *
 * Quality:
 *   low    — no post-processing (direct render with the canvas' native MSAA), no shadows, DPR 1
 *   medium — half-res bloom + colour grade/vignette + FXAA, shadows (map refreshed at 30Hz), DPR <= 1.25
 *   high   — bloom + colour grade/vignette, 4x MSAA scene target, shadows, DPR <= 1.5
 * `requestedQuality` is what the player chose; `quality` is what actually runs: it is capped by
 * `qualityCap` (no float colour buffers -> low; a scene target the driver cannot complete -> one step down).
 *
 * Chain: RenderPass (linear HDR) -> UnrealBloom -> [health probe] -> OutputPass (ACES tone map + sRGB)
 *        -> Grade (contrast, saturation, split-tone, vignette, screen flash, damage pulse, aberration, dither)
 *        -> FXAA (medium)
 *
 * NaN/Inf firewall: a non-finite texel written by any scene shader is zeroed where the chain first reads
 * it — the bloom bright-pass (otherwise the blur + mip chain spreads one NaN texel over the whole frame)
 * and the OutputPass (which reads the scene per pixel with texelFetch, so filtering cannot leak a NaN
 * neighbour). Grade sanitises its (neighbour) samples too. A bad pixel stays a single black pixel. The
 * bright-pass also limits what one texel may bloom with (firefly limits), so a sparse field of huge finite
 * values cannot wash the frame out either.
 *
 * Self-check: every ~1.5 s a 16x9 probe summarises the HDR scene target (before OutputPass) and the
 * tone-mapped image (after it) — non-finite and near-black tap fractions — and reads it back
 * asynchronously (PBO + fence, no stall). Three bad checks in a row emit 'selfCheckFailed'. A probe that
 * could not be read or was not drawn says nothing about the picture: three of those in a row turn the
 * self-check off ('selfCheckDisabled'), never the quality down.
 *
 * API: setQuality(q) setScene(scene, camera) setBloom(strength, threshold, radius) setExposure(v)
 *      setGrade({contrast, saturation, vignette, shadowTint, highTint}) flash(color, amount)
 *      pulse(color, amount) aberrate(amount) resize() render() setFirewall(on) graphicsInfo() dispose()
 * Events (opts.onEvent(type, detail)): contextLost, contextRestored, qualityCapped, selfCheckFailed,
 * selfCheckDisabled.
 * ScreenFx (export) forwards flash/pulse/aberrate to the live renderer (used by the FX layer).
 */
export const ScreenFx = {
  renderer: null,
  flash(color, amount) {
    this.renderer?.flash(color, amount);
  },
  pulse(color, amount) {
    this.renderer?.pulse(color, amount);
  },
  aberrate(amount) {
    this.renderer?.aberrate(amount);
  },
};

/** thrown when no WebGL2 context can be created (main.js shows a full-screen message) */
export class GraphicsUnavailableError extends Error {
  constructor(cause) {
    super('WebGL2 is not available');
    this.name = 'GraphicsUnavailableError';
    this.cause = cause;
  }
}

export const QUALITY_ORDER = ['low', 'medium', 'high'];
/** the next quality step down, or null below low */
export function lowerQuality(q) {
  const i = QUALITY_ORDER.indexOf(q);
  return i > 0 ? QUALITY_ORDER[i - 1] : null;
}
const minQuality = (a, b) => QUALITY_ORDER[Math.min(QUALITY_ORDER.indexOf(a), QUALITY_ORDER.indexOf(b))];

const GradeShader = {
  name: 'GradeShader',
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.1 },
    uSaturation: { value: 1.14 },
    uVignette: { value: 0.32 },
    uVigRadius: { value: 1.08 },
    uVigSoft: { value: 0.78 },
    uAspect: { value: 1.6 },
    uShadowTint: { value: new THREE.Vector3(-0.012, 0.0, 0.028) },
    uHighTint: { value: new THREE.Vector3(0.022, 0.012, -0.012) },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(1, 1, 1) },
    uPulse: { value: 0 },
    uPulseColor: { value: new THREE.Color(0.75, 0.05, 0.05) },
    uAberr: { value: 0 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast; uniform float uSaturation; uniform float uVignette; uniform float uVigRadius;
    uniform float uVigSoft; uniform float uAspect; uniform float uFlash; uniform float uPulse; uniform float uAberr;
    uniform float uTime;
    uniform vec3 uShadowTint; uniform vec3 uHighTint; uniform vec3 uFlashColor; uniform vec3 uPulseColor;
    varying vec2 vUv;
    ${GLSL_FINITE}
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 d = vUv - 0.5;
      vec3 col;
      // every read is sanitised: aberration samples neighbours, which must not pull a bad texel in
      if (uAberr > 0.0001) {
        vec2 o = d * uAberr;
        col.r = finite4(texture2D(tDiffuse, vUv + o)).r;
        col.g = finite4(texture2D(tDiffuse, vUv)).g;
        col.b = finite4(texture2D(tDiffuse, vUv - o)).b;
      } else {
        col = finite4(texture2D(tDiffuse, vUv)).rgb;
      }
      // gentle S-curve contrast around mid grey + saturation
      col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSaturation);
      // split toning: cool shadows, warm highlights
      col += uShadowTint * (1.0 - smoothstep(0.0, 0.5, l)) + uHighTint * smoothstep(0.5, 1.0, l);
      // vignette
      float r = length(d * vec2(uAspect, 1.0)) / max(1.0, uAspect * 0.62);
      float v = 1.0 - smoothstep(uVigRadius - uVigSoft, uVigRadius, r);
      col *= mix(1.0 - uVignette, 1.0, v);
      // damage pulse (tinted edges) and full-screen flash
      col = mix(col, uPulseColor, uPulse * (1.0 - v) * 0.9);
      col = mix(col, uFlashColor, uFlash);
      // dither against banding in the sky gradient / fog
      col += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
      gl_FragColor = finite4(vec4(clamp(col, 0.0, 1.0), 1.0));
    }`,
};
/** defaults used to repair a non-finite Grade uniform (render() checks them every frame) */
const GRADE_DEFAULTS = Object.fromEntries(
  Object.entries(GradeShader.uniforms)
    .filter(([k]) => k !== 'tDiffuse')
    .map(([k, u]) => [k, typeof u.value === 'number' ? u.value : u.value.clone()]),
);

/**
 * Bloom firefly limits (bright-pass only; the picture itself is untouched). They stop isolated hot texels: a sparse
 * field of large finite garbage values (each already clamped to HDR_CEIL) otherwise blurs into a white-out over the
 * whole frame. A bright-pass texel may feed the bloom with at most
 * - BLOOM_LUM_CEIL luminance, and
 * - the larger of BLOOM_PEAK x the luminance of its second-brightest direct neighbour (a line such as an fx ribbon has
 *   two bright neighbours, an isolated texel or pair does not) and a floor of BLOOM_FLOOR. The floor lets plausible
 *   scene values bloom whatever their neighbours, and fades out over BLOOM_FADE (the texel's own luminance): garbage
 *   reads far above it (one HDR_CEIL pixel is a quarter of its bright-pass texel: 16), real scene peaks below it
 *   (measured <= ~5.2).
 * The neighbour taps are one bright-pass texel apart: 2 scene pixels on High, 4 on Medium (quarter-resolution bright
 * target), so on Medium the neighbour test alone took about 15-35 % of the glow off thin emissives (rings, the Aether
 * Core, portals, trims, glints). With the floor, the glow on screen matches no limits on High and Medium (13 shots per
 * tier, worst 32 px tile 96.5 %), and the sky-poison / D3D-emulation tests brighten no more than with the neighbour test
 * alone (tools/bloom-check.mjs measures the glow kept and the garbage stopped). Residual: an isolated finite garbage value that reads between ~3 and 12
 * here (12-48 per scene pixel) can still bloom with up to BLOOM_FLOOR; no source of such values is known (a NaN becomes
 * 0, SwiftShader's resolve garbage ~3e4 is clamped to HDR_CEIL).
 * Tests can switch the limits off with the NO_BLOOM_LIMITS define on `bloom.materialHighPassFilter`.
 */
const BLOOM_LUM_CEIL = 8;
const BLOOM_PEAK = 2;
const BLOOM_FLOOR = 3;
const BLOOM_FADE = [6, 12];

/** UnrealBloom's bright-pass (LuminosityHighPassShader) with the firewall on its scene reads + the firefly limits */
const SAFE_HIGH_PASS_FS = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec3 defaultColor;
  uniform float defaultOpacity;
  uniform float luminosityThreshold;
  uniform float smoothWidth;
  varying vec2 vUv;
  ${GLSL_FINITE}
  // negative colour is garbage as well
  vec3 tap(vec2 uv) { return max(sane4(texture2D(tDiffuse, uv)).rgb, vec3(0.0)); }
  void main() {
    vec4 texel = vec4(tap(vUv), 1.0);
    #ifndef NO_BLOOM_LIMITS
    // one output texel in each direction (full-screen quad: the derivatives are constant)
    vec2 ox = vec2(dFdx(vUv.x), 0.0);
    vec2 oy = vec2(0.0, dFdy(vUv.y));
    float a = luminance(tap(vUv + ox)), b = luminance(tap(vUv - ox));
    float c = luminance(tap(vUv + oy)), d = luminance(tap(vUv - oy));
    // the second brightest neighbour: a line (fx ribbon, trim) has two, an isolated texel or pair of texels does not
    float n2 = max(min(max(a, b), max(c, d)), max(min(a, b), min(c, d)));
    float l = luminance(texel.rgb);
    float floorLim = ${BLOOM_FLOOR.toFixed(1)} * clamp((${BLOOM_FADE[1].toFixed(1)} - l) / ${(BLOOM_FADE[1] - BLOOM_FADE[0]).toFixed(1)}, 0.0, 1.0);
    float lim = min(${BLOOM_LUM_CEIL.toFixed(1)}, max(floorLim, ${BLOOM_PEAK.toFixed(1)} * n2));
    texel.rgb *= min(1.0, lim / max(l, 1e-4));
    #endif
    float v = luminance(texel.xyz);
    vec4 outputColor = vec4(defaultColor.rgb, defaultOpacity);
    float alpha = smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, v);
    gl_FragColor = mix(outputColor, texel, alpha);
  }`;

/** OutputPass shader (three's OutputShader) as GLSL ES 3.00, reading the scene per pixel through the firewall */
const SAFE_OUTPUT_VS = /* glsl */ `
  precision highp float;
  uniform mat4 modelViewMatrix;
  uniform mat4 projectionMatrix;
  in vec3 position;
  in vec2 uv;
  out vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const SAFE_OUTPUT_FS = /* glsl */ `
  precision highp float;
  precision highp int;
  uniform sampler2D tDiffuse;
  #include <tonemapping_pars_fragment>
  #include <colorspace_pars_fragment>
  in vec2 vUv;
  layout(location = 0) out highp vec4 outColor;
  ${GLSL_FINITE}
  void main() {
    // the scene target has the output's size: fetch exactly this pixel's texel (what a filtered read at
    // the pixel centre returns), so a NaN neighbour cannot leak in through bilinear weights
    ivec2 size = textureSize(tDiffuse, 0);
    vec4 c = sane4(texelFetch(tDiffuse, clamp(ivec2(vUv * vec2(size)), ivec2(0), size - ivec2(1)), 0));
    #ifdef LINEAR_TONE_MAPPING
      c.rgb = LinearToneMapping(c.rgb);
    #elif defined(REINHARD_TONE_MAPPING)
      c.rgb = ReinhardToneMapping(c.rgb);
    #elif defined(CINEON_TONE_MAPPING)
      c.rgb = CineonToneMapping(c.rgb);
    #elif defined(ACES_FILMIC_TONE_MAPPING)
      c.rgb = ACESFilmicToneMapping(c.rgb);
    #elif defined(AGX_TONE_MAPPING)
      c.rgb = AgXToneMapping(c.rgb);
    #elif defined(NEUTRAL_TONE_MAPPING)
      c.rgb = NeutralToneMapping(c.rgb);
    #elif defined(CUSTOM_TONE_MAPPING)
      c.rgb = CustomToneMapping(c.rgb);
    #endif
    #ifdef SRGB_TRANSFER
      c = sRGBTransferOETF(c);
    #endif
    outColor = c;
  }`;

class SafeOutputPass extends OutputPass {
  constructor() {
    super();
    // OutputPass rebuilds `material.defines` itself (tone mapping / colour space); only the sources change
    this.material.dispose();
    this.material = new THREE.RawShaderMaterial({
      name: 'SafeOutputShader',
      glslVersion: THREE.GLSL3,
      uniforms: this.uniforms,
      vertexShader: SAFE_OUTPUT_VS,
      fragmentShader: SAFE_OUTPUT_FS,
    });
    this._fsQuad.material = this.material;
  }
}

// ------------------------------------------------------------------ self-check probe
const PROBE_W = 16;
const PROBE_H = 9;
const PROBE_FS = /* glsl */ `
  uniform sampler2D tSrc;
  uniform float uScale;  // exposure for the HDR target, 1 for the tone-mapped one
  uniform float uDark;   // luminance under which a tap counts as black
  varying vec2 vUv;
  ${GLSL_FINITE}
  void main() {
    ivec2 size = textureSize(tSrc, 0);
    vec2 cells = vec2(${PROBE_W}.0, ${PROBE_H}.0);
    vec2 cell = floor(vUv * cells);
    float bad = 0.0, dark = 0.0, lum = 0.0;
    for (int j = 0; j < 4; j++) {
      for (int i = 0; i < 4; i++) {
        vec2 uv = (cell + (vec2(float(i), float(j)) + 0.5) * 0.25) / cells;
        vec4 c = texelFetch(tSrc, clamp(ivec2(uv * vec2(size)), ivec2(0), size - ivec2(1)), 0);
        if (any(nonFinite4(c).rgb)) {
          bad += 1.0;
        } else {
          float l = max(dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)) * uScale, 0.0);
          dark += l < uDark ? 1.0 : 0.0;
          lum += l / (1.0 + l);
        }
      }
    }
    gl_FragColor = vec4(bad, dark, lum, 16.0) / 16.0;
  }`;

function probeMaterial(scale, dark) {
  return new THREE.ShaderMaterial({
    name: 'HealthProbe',
    uniforms: { tSrc: { value: null }, uScale: { value: scale }, uDark: { value: dark } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: PROBE_FS,
    depthTest: false,
    depthWrite: false,
  });
}

/** composer pass (before OutputPass, only enabled on check frames): summarises the HDR scene target */
class HealthProbePass extends Pass {
  constructor(target, material) {
    super();
    this.needsSwap = false;
    this.enabled = false;
    this.target = target;
    this.material = material;
    this.fsQuad = new FullScreenQuad(material);
  }
  render(renderer, writeBuffer, readBuffer) {
    this.material.uniforms.tSrc.value = readBuffer.texture;
    this.material.uniforms.uScale.value = renderer.toneMappingExposure;
    renderer.setRenderTarget(this.target);
    this.fsQuad.render(renderer);
  }
  dispose() {
    this.fsQuad.dispose();
  }
}

/** a self-check is bad when this many taps are non-finite / black (absolute, conservative) */
const SELF_CHECK = {
  interval: 1500, // ms between checks
  grace: 2500, // ms after a scene / quality / context change before checking
  required: 3, // consecutive bad checks before 'selfCheckFailed'
  nonFinite: 0.02, // share of non-finite HDR taps
  black: 0.97, // share of black (or non-finite) taps, HDR scene or tone-mapped output
  hdrDark: 0.004, // linear luminance x exposure (ACES maps < ~0.002 to 0)
  ldrDark: 0.012, // sRGB-encoded luminance (~3/255)
  // ... and the mean tap luminance (l / (1 + l)) stays under this: a frame that is black everywhere reads ~0, while a
  // legitimately dark view with something lit in it (World 4 void views reach ~94 % black taps) reads several times more
  blackLum: 0.001,
  readFailLimit: 3, // probes in a row that could not be read / were not drawn before the self-check turns itself off
  stallMs: 10000, // a readback still pending after this long (and stallFrames drawn frames) counts as not read
  stallFrames: 60,
};

/**
 * dpr: max pixel ratio · msaa: render-target samples · bloomScale: bloom mip-chain resolution factor
 * shadowEvery: re-render the shadow map every N frames (moving shadows at 30Hz are indistinguishable)
 */
const QUALITY = {
  low: { dpr: 1, post: false, shadows: false, msaa: 0, fxaa: false, bloomScale: 0.5, shadowEvery: 1 },
  medium: { dpr: 1.25, post: true, shadows: true, msaa: 0, fxaa: true, bloomScale: 0.5, shadowEvery: 2 },
  high: { dpr: 1.5, post: true, shadows: true, msaa: 4, fxaa: false, bloomScale: 1, shadowEvery: 1 },
};

const finite = (v, def) => (typeof v === 'number' && Number.isFinite(v) ? v : def);

export class Renderer {
  constructor(canvas, { quality = 'high', onEvent = null } = {}) {
    this.canvas = canvas;
    this.onEvent = onEvent;
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    } catch (err) {
      throw new GraphicsUnavailableError(err);
    }
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = null;
    this.camera = null;
    this.composer = null;
    this.caps = this._detectCaps();
    this.qualityCap = 'high';
    this.capReason = null;
    if (!this.caps.floatColorBuffer) this._cap('low', 'no-float-color-buffer');
    this.requestedQuality = QUALITY[quality] ? quality : 'high';
    this.quality = minQuality(this.requestedQuality, this.qualityCap);
    this.width = 1;
    this.height = 1;
    this.bloomParams = { strength: 0.55, threshold: 0.85, radius: 0.45 };
    this.bloomBias = 0.17;
    this.exposure = 1.0;
    this.firewall = true;
    this.contextLost = false;
    this.stats = { contextLost: 0, contextRestored: 0, selfCheckFailures: 0, fboFallbacks: 0 };
    this.selfCheck = {
      enabled: true,
      ...SELF_CHECK,
      nextAt: 0,
      pending: false,
      pendingSince: 0,
      pendingFrames: 0,
      consecutive: 0,
      checks: 0,
      probeFailures: 0, // probes that could not be read or were not drawn (total)
      readFailures: 0, // ... in a row (reset by a probe that was read)
      lastReadFailure: null, // { t, quality, why }
      disabledReason: null, // why the self-check turned itself off (null: it did not)
      last: null,
    };
    this._gen = 0; // bumped on every change that invalidates an in-flight probe readback
    this._flash = 0;
    this._flashDecay = 4;
    this._pulse = 0;
    this._aberr = 0;
    this._last = performance.now();
    this._time = 0;
    this._probeHdr = new THREE.WebGLRenderTarget(PROBE_W, PROBE_H, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this._probeLdr = this._probeHdr.clone();
    this._probeHdrMat = probeMaterial(1, SELF_CHECK.hdrDark);
    this._probeLdrMat = probeMaterial(1, SELF_CHECK.ldrDark);
    this._probeQuad = new FullScreenQuad(this._probeLdrMat);
    this._bufHdr = new Uint8Array(PROBE_W * PROBE_H * 4);
    this._bufLdr = new Uint8Array(PROBE_W * PROBE_H * 4);
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this._watchDpr();
    this._onLost = (e) => this._contextLost(e);
    this._onRestored = (e) => this._contextRestored(e);
    // the main canvas only: the portrait renderer (src/ui/portraits.js) owns another canvas and context
    canvas.addEventListener('webglcontextlost', this._onLost, false);
    canvas.addEventListener('webglcontextrestored', this._onRestored, false);
    ScreenFx.renderer = this;
    this.setQuality(this.requestedQuality);
  }

  _emit(type, detail = {}) {
    try {
      this.onEvent?.(type, detail);
    } catch (err) {
      console.error('[Renderer] event handler failed', err);
    }
  }

  // ---------------------------------------------------------------- capabilities
  _detectCaps() {
    const gl = this.renderer.getContext();
    const caps = {
      webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext,
      vendor: '',
      renderer: '',
      unmaskedVendor: '',
      unmaskedRenderer: '',
      version: '',
      glsl: '',
      maxSamples: 0,
      maxTextureSize: 0,
      colorBufferFloat: false,
      colorBufferHalfFloat: false,
      floatColorBuffer: false,
      halfFloatSamples: [],
    };
    try {
      caps.vendor = String(gl.getParameter(gl.VENDOR) || '');
      caps.renderer = String(gl.getParameter(gl.RENDERER) || '');
      caps.version = String(gl.getParameter(gl.VERSION) || '');
      caps.glsl = String(gl.getParameter(gl.SHADING_LANGUAGE_VERSION) || '');
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        caps.unmaskedVendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || '');
        caps.unmaskedRenderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      }
      caps.maxSamples = gl.getParameter(gl.MAX_SAMPLES) | 0;
      caps.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) | 0;
      // three requests both at start-up; either one makes RGBA16F colour-renderable
      caps.colorBufferFloat = !!gl.getExtension('EXT_color_buffer_float');
      caps.colorBufferHalfFloat = !!gl.getExtension('EXT_color_buffer_half_float');
      caps.floatColorBuffer = caps.colorBufferFloat || caps.colorBufferHalfFloat;
      if (caps.floatColorBuffer) {
        const s = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES);
        caps.halfFloatSamples = s ? Array.from(s) : [];
      }
    } catch (err) {
      console.warn('[Renderer] capability query failed', err);
    }
    return caps;
  }

  /** MSAA sample count for the HalfFloat scene target: the largest supported count <= want (0 = none) */
  _msaaSamples(want) {
    if (!want) return 0;
    const ok = this.caps.halfFloatSamples.filter((s) => s <= want && s <= this.caps.maxSamples);
    return ok.length ? Math.max(...ok) : 0;
  }

  /**
   * Lower the cap. 'qualityCapped' is announced by the outermost setQuality() once `quality` holds the capped
   * value (listeners read renderer.quality), not here: a cap found while building the post chain re-enters
   * setQuality before the quality has moved.
   */
  _cap(q, reason, detail = {}) {
    this.qualityCap = minQuality(this.qualityCap, q);
    this.capReason = reason;
    this._capNotice = { reason, ...detail };
  }

  // ---------------------------------------------------------------- quality / scene
  setQuality(q) {
    this._qualityDepth = (this._qualityDepth || 0) + 1;
    try {
      if (!QUALITY[q]) q = 'high';
      this.requestedQuality = q;
      q = minQuality(q, this.qualityCap);
      this.quality = q;
      const Q = QUALITY[q];
      this.renderer.setPixelRatio(this._pixelRatio());
      if (this.renderer.shadowMap.enabled !== Q.shadows) {
        this.renderer.shadowMap.enabled = Q.shadows;
        // shadow-receiving programs differ: force a recompile of live materials
        this.scene?.traverse((o) => {
          if (!o.material) return;
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.needsUpdate = true;
        });
      }
      this.bloomEnabled = Q.post;
      this._rebuildComposer();
      this.resize();
    } finally {
      this._qualityDepth--;
    }
    if (!this._qualityDepth && this._capNotice) {
      const n = this._capNotice;
      this._capNotice = null;
      this._emit('qualityCapped', { ...n, quality: this.quality, requested: this.requestedQuality, cap: this.qualityCap });
    }
  }

  setScene(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    if (this.composer && this.renderPass) {
      this.renderPass.scene = scene;
      this.renderPass.camera = camera;
    } else this._rebuildComposer();
    this._invalidateChecks();
    this.resize();
  }

  /** debug / tests: run the post chain without the NaN firewall (the probe still runs) */
  setFirewall(on) {
    this.firewall = !!on;
    this._rebuildComposer();
    this.resize();
  }

  _disposeComposer() {
    if (!this.composer) return;
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
    for (const p of this.composer.passes) p.dispose?.();
    this.composer.dispose?.();
    this.composer = null;
    this.renderPass = null;
    this.bloom = null;
    this.probePass = null;
    this.grade = null;
    this.fxaa = null;
  }

  _rebuildComposer() {
    this._disposeComposer();
    this._invalidateChecks();
    const Q = QUALITY[this.quality];
    if (!this.scene || !this.camera || !Q.post) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: THREE.HalfFloatType,
      samples: this._msaaSamples(Q.msaa),
    });
    rt.texture.name = 'Aether.rt';
    const composer = new EffectComposer(this.renderer, rt);
    // The composer clones `rt` into renderTarget2. Only the scene (RenderPass, plus the bloom composite
    // on top of it) needs MSAA and a depth buffer, so that stays on renderTarget2, which render() pins
    // as the read buffer every frame; renderTarget1 only ever receives full-screen quads (OutputPass /
    // Grade), so it drops both (~260 MB less VRAM on high at 1080p, DPR 1.5, and no per-frame resolve).
    // Set before the first render, so nothing is allocated yet; setSize() keeps these settings.
    composer.renderTarget1.samples = 0;
    composer.renderTarget1.depthBuffer = false;
    this.renderPass = new RenderPass(this.scene, this.camera);
    composer.addPass(this.renderPass);
    const b = this.bloomParams;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), b.strength, b.radius, b.threshold + this.bloomBias);
    if (this.firewall) this.bloom.materialHighPassFilter.fragmentShader = SAFE_HIGH_PASS_FS;
    if (Q.bloomScale !== 1) {
      // cheaper bloom: run the bright-pass + blur mip chain at reduced resolution (it is a blur anyway)
      const setSize = this.bloom.setSize.bind(this.bloom);
      this.bloom.setSize = (w, h) => setSize(Math.max(2, Math.round(w * Q.bloomScale)), Math.max(2, Math.round(h * Q.bloomScale)));
    }
    composer.addPass(this.bloom);
    this.probePass = new HealthProbePass(this._probeHdr, this._probeHdrMat);
    composer.addPass(this.probePass);
    composer.addPass(this.firewall ? new SafeOutputPass() : new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    composer.addPass(this.grade);
    if (Q.fxaa) {
      this.fxaa = new FXAAPass();
      composer.addPass(this.fxaa);
    }
    this.composer = composer;
    this.setGrade({});
    const bad = this._verifyTargets();
    if (bad) {
      // the driver cannot complete these targets (format / sample count): run one quality step lower
      this.stats.fboFallbacks++;
      console.warn('[Renderer] post-processing targets incomplete at ' + this.quality + ': ' + bad);
      this._cap(lowerQuality(this.quality), 'framebuffer-incomplete', { status: bad });
      this.setQuality(this.requestedQuality);
    }
  }

  /** allocate the composer's targets now and check they are complete; returns a problem string or null */
  _verifyTargets() {
    if (this.contextLost) return null;
    const r = this.renderer;
    const gl = r.getContext();
    const prev = r.getRenderTarget();
    const targets = [
      ['scene', this.composer.renderTarget2],
      ['post', this.composer.renderTarget1],
      ['bloom', this.bloom.renderTargetBright],
    ];
    let problem = null;
    try {
      for (const [name, t] of targets) {
        r.initRenderTarget(t);
        const p = r.properties.get(t);
        for (const fb of [p.__webglMultisampledFramebuffer, p.__webglFramebuffer]) {
          if (!fb) continue;
          r.state.bindFramebuffer(gl.FRAMEBUFFER, fb);
          const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
          if (status !== gl.FRAMEBUFFER_COMPLETE) {
            problem = `${name} 0x${status.toString(16)}`;
            break;
          }
        }
        if (problem) break;
      }
    } catch (err) {
      problem = 'error ' + (err?.message || err);
    }
    r.state.bindFramebuffer(gl.FRAMEBUFFER, null);
    r.setRenderTarget(prev);
    // a lost context reports every framebuffer as incomplete: not a capability problem
    if (problem && gl.isContextLost()) return null;
    return problem;
  }

  /**
   * bloom tweak (e.g. per-biome: darker worlds glow more). Kept across quality changes.
   * The threshold is biased by `bloomBias` (luminance in linear HDR) so bright skies, fog and sunlit
   * terrain stay crisp and only emissive accents / hot fx (> ~1.0) bloom.
   */
  setBloom(strength = 0.55, threshold = 0.85, radius = 0.45) {
    const p = this.bloomParams;
    this.bloomParams = { strength: finite(strength, p.strength), threshold: finite(threshold, p.threshold), radius: finite(radius, p.radius) };
    if (!this.bloom) return;
    this.bloom.strength = this.bloomParams.strength;
    this.bloom.threshold = this.bloomParams.threshold + this.bloomBias;
    this.bloom.radius = this.bloomParams.radius;
  }

  setExposure(v = 1) {
    if (!(Number.isFinite(v) && v > 0)) return;
    this.exposure = v;
    this.renderer.toneMappingExposure = v;
  }

  /** colour grade overrides: { contrast, saturation, vignette, shadowTint:[r,g,b], highTint:[r,g,b] } */
  setGrade(g = {}) {
    const u = GradeShader.uniforms;
    if (Number.isFinite(g.contrast)) u.uContrast.value = g.contrast;
    if (Number.isFinite(g.saturation)) u.uSaturation.value = g.saturation;
    if (Number.isFinite(g.vignette)) u.uVignette.value = g.vignette;
    if (g.shadowTint?.every?.(Number.isFinite)) u.uShadowTint.value.set(...g.shadowTint);
    if (g.highTint?.every?.(Number.isFinite)) u.uHighTint.value.set(...g.highTint);
    if (this.grade) {
      const gu = this.grade.uniforms;
      for (const k of ['uContrast', 'uSaturation', 'uVignette']) gu[k].value = u[k].value;
      gu.uShadowTint.value.copy(u.uShadowTint.value);
      gu.uHighTint.value.copy(u.uHighTint.value);
    }
  }

  /** full-screen flash (amount 0..1, clamped low to stay comfortable); non-finite / <= 0 amounts are ignored */
  flash(color = '#ffffff', amount = 0.3) {
    if (!this.grade || !(Number.isFinite(amount) && amount > 0)) return;
    const a = Math.min(0.55, amount);
    if (a < this._flash) return;
    this._flash = a;
    this.grade.uniforms.uFlashColor.value.set(color);
  }

  /** tinted vignette pulse (e.g. lives lost) */
  pulse(color = '#c00d0d', amount = 0.5) {
    if (!this.grade || !(Number.isFinite(amount) && amount > 0)) return;
    this._pulse = Math.min(1, Math.max(this._pulse, amount));
    this.grade.uniforms.uPulseColor.value.set(color);
  }

  /** brief chromatic aberration kick (big impacts) */
  aberrate(amount = 0.006) {
    if (!(Number.isFinite(amount) && amount > 0)) return;
    this._aberr = Math.min(0.02, Math.max(this._aberr, amount));
  }

  // ---------------------------------------------------------------- size / pixel ratio
  _pixelRatio() {
    return Math.min(window.devicePixelRatio || 1, QUALITY[this.quality].dpr);
  }

  /** re-run resize() when devicePixelRatio changes (browser zoom, window moved to another monitor) */
  _watchDpr() {
    if (!window.matchMedia) return;
    this._dprMq?.removeEventListener?.('change', this._onDpr);
    this._onDpr = () => {
      this.resize();
      this._watchDpr();
    };
    try {
      this._dprMq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      this._dprMq.addEventListener?.('change', this._onDpr, { once: true });
    } catch {
      this._dprMq = null;
    }
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.width = w;
    this.height = h;
    const pr = this._pixelRatio();
    if (pr !== this.renderer.getPixelRatio()) this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
      if (this.grade) this.grade.uniforms.uAspect.value = w / Math.max(1, h);
      if (this.fxaa) this.fxaa.setSize(w * pr, h * pr);
    }
    if (this.camera) {
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();
    }
  }

  // ---------------------------------------------------------------- frame
  render() {
    if (!this.scene || !this.camera || this.contextLost) return;
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - this._last) / 1000));
    this._last = now;
    this._time += dt;
    const Q = QUALITY[this.quality];
    // exposure scales every pixel inside the tone mapper (after the firewall): a NaN there blacks out any quality
    const ex = this.renderer.toneMappingExposure;
    if (!(Number.isFinite(ex) && ex > 0)) this.renderer.toneMappingExposure = this.exposure;
    const sm = this.renderer.shadowMap;
    if (sm.enabled && Q.shadowEvery > 1) {
      sm.autoUpdate = false;
      this._frame = (this._frame || 0) + 1;
      if (this._frame % Q.shadowEvery === 0) sm.needsUpdate = true;
    } else sm.autoUpdate = true;
    if (this.composer) {
      // self-healing decay: a NaN that slipped in reads as 0 instead of latching (NaN > 0 is false)
      if (this._flash > 0) this._flash = Math.max(0, this._flash - dt * this._flashDecay * Math.max(0.35, this._flash));
      else this._flash = 0;
      if (this._pulse > 0) this._pulse = Math.max(0, this._pulse - dt * 0.9);
      else this._pulse = 0;
      if (this._aberr > 0) this._aberr = Math.max(0, this._aberr - dt * 0.04);
      else this._aberr = 0;
      const u = this.grade.uniforms;
      u.uFlash.value = this._flash;
      u.uPulse.value = this._pulse;
      u.uAberr.value = this._aberr;
      u.uTime.value = this._time % 3600;
      this._sanitizeGrade(u);
      const sc = this.selfCheck;
      if (sc.pending && ++sc.pendingFrames >= sc.stallFrames && now - sc.pendingSince > sc.stallMs) this._probeStalled();
      const probe = sc.enabled && !sc.pending && now >= sc.nextAt;
      this.probePass.enabled = probe;
      // pin the ping-pong order: the scene always lands in renderTarget2 (MSAA + depth), whatever the
      // number of swapping passes left behind last frame (medium's FXAA makes it odd)
      this.composer.readBuffer = this.composer.renderTarget2;
      this.composer.writeBuffer = this.composer.renderTarget1;
      this.composer.render(dt);
      if (probe) this._probeOutput(now);
    } else this.renderer.render(this.scene, this.camera);
  }

  /** repair any non-finite Grade uniform (a NaN there blacks out the whole frame) */
  _sanitizeGrade(u) {
    for (const k in GRADE_DEFAULTS) {
      const v = u[k].value;
      const d = GRADE_DEFAULTS[k];
      if (typeof d === 'number') {
        if (!Number.isFinite(v)) u[k].value = d;
      } else if (v.isColor) {
        if (!(Number.isFinite(v.r) && Number.isFinite(v.g) && Number.isFinite(v.b))) v.copy(d);
      } else if (!(Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z))) v.copy(d);
    }
  }

  // ---------------------------------------------------------------- self-check
  _invalidateChecks(delay = this.selfCheck?.grace ?? 0) {
    if (!this.selfCheck) return;
    this._gen++;
    this.selfCheck.pending = false;
    this.selfCheck.consecutive = 0;
    this.selfCheck.nextAt = performance.now() + delay;
  }

  /** after composer.render on a check frame: summarise the tone-mapped image, then read both probes back */
  _probeOutput(now) {
    const sc = this.selfCheck;
    sc.nextAt = now + sc.interval;
    this.probePass.enabled = false;
    const r = this.renderer;
    // OutputPass wrote renderTarget1 on both chains (Grade then renders to the screen or renderTarget2)
    this._probeLdrMat.uniforms.tSrc.value = this.composer.renderTarget1.texture;
    this._probeQuad.material = this._probeLdrMat;
    r.setRenderTarget(this._probeLdr);
    this._probeQuad.render(r);
    r.setRenderTarget(null);
    const gen = this._gen;
    sc.pending = true;
    sc.pendingSince = now;
    sc.pendingFrames = 0;
    // clear first (alpha 0): a readback that silently delivers nothing must not pass for a drawn probe
    this._bufHdr.fill(0);
    this._bufLdr.fill(0);
    Promise.all([
      r.readRenderTargetPixelsAsync(this._probeHdr, 0, 0, PROBE_W, PROBE_H, this._bufHdr),
      r.readRenderTargetPixelsAsync(this._probeLdr, 0, 0, PROBE_W, PROBE_H, this._bufLdr),
    ]).then(
      (res) => {
        if (gen !== this._gen) return;
        sc.pending = false;
        if (this.contextLost) return;
        if (res[0] && res[1]) this._evaluate();
        else this._readFailure('probe readback returned nothing');
      },
      (err) => {
        if (gen !== this._gen) return;
        sc.pending = false;
        if (!this.contextLost) this._readFailure('probe readback failed: ' + (err?.message || err || 'rejected'));
      },
    );
  }

  /** a readback still pending long after it was issued (a fence that never signals): drop it, count it as not read */
  _probeStalled() {
    this._gen++;
    this.selfCheck.pending = false;
    this._readFailure('probe readback stalled');
  }

  /**
   * A probe that could not be read back or was not drawn measures the instrument, not the picture: it is neither a
   * passed nor a failed check (`consecutive` is left alone) and never lowers the quality. After `readFailLimit` of
   * them in a row the self-check turns itself off for the session ('selfCheckDisabled', shown in Graphics info),
   * which also bounds the readbacks three cannot cancel (a stalled fence keeps polling, a failed one leaks its buffer).
   */
  _readFailure(why) {
    const sc = this.selfCheck;
    sc.probeFailures++;
    sc.readFailures++;
    sc.lastReadFailure = { t: Math.round(performance.now()), quality: this.quality, why };
    if (sc.readFailures >= sc.readFailLimit && sc.enabled) {
      sc.enabled = false;
      sc.disabledReason = why;
      this._emit('selfCheckDisabled', { reason: why, failures: sc.readFailures, quality: this.quality });
    }
  }

  /**
   * Judge one check. A probe target whose cells do not all carry alpha 255 (PROBE_FS always writes 1, and the buffers
   * are zeroed before each read) was not delivered; one that reads 0 in every channel was not drawn (the target was
   * cleared to opaque black, but a drawn cell always counts some taps as non-finite or dark, or has a luminance).
   * Either is a read failure, not a picture failure.
   */
  _evaluate() {
    const sc = this.selfCheck;
    const drawn = (buf) => {
      let sum = 0;
      for (let i = 0; i < buf.length; i += 4) {
        if (buf[i + 3] !== 255) return false;
        sum += buf[i] + buf[i + 1] + buf[i + 2];
      }
      return sum > 0;
    };
    const agg = (buf) => {
      let bad = 0;
      let dark = 0;
      let lum = 0;
      const n = PROBE_W * PROBE_H;
      for (let i = 0; i < n; i++) {
        bad += buf[i * 4];
        dark += buf[i * 4 + 1];
        lum += buf[i * 4 + 2];
      }
      const k = 1 / (255 * n);
      return { bad: +(bad * k).toFixed(4), dark: +(dark * k).toFixed(4), lum: +(lum * k).toFixed(4) };
    };
    if (!drawn(this._bufHdr) || !drawn(this._bufLdr)) return this._readFailure('probe not drawn');
    sc.readFailures = 0;
    const hdr = agg(this._bufHdr);
    const ldr = agg(this._bufLdr);
    const reasons = [];
    if (hdr.bad >= sc.nonFinite) reasons.push('non-finite scene');
    if (hdr.bad + hdr.dark >= sc.black && hdr.lum < sc.blackLum) reasons.push('black scene');
    if (ldr.bad >= sc.nonFinite || (ldr.bad + ldr.dark >= sc.black && ldr.lum < sc.blackLum)) reasons.push('black output');
    sc.checks++;
    sc.last = { t: Math.round(performance.now()), quality: this.quality, hdr, ldr, reasons };
    sc.consecutive = reasons.length ? sc.consecutive + 1 : 0;
    if (sc.consecutive >= sc.required) {
      sc.consecutive = 0;
      this.stats.selfCheckFailures++;
      this._emit('selfCheckFailed', { quality: this.quality, reasons, hdr, ldr });
    }
  }

  // ---------------------------------------------------------------- context loss
  _contextLost(e) {
    e?.preventDefault?.(); // three does too: keeps the browser willing to restore the context
    if (this.contextLost) return;
    this.contextLost = true;
    this.stats.contextLost++;
    // a readback that failed as the context went away does not count against the self-check
    this.selfCheck.readFailures = 0;
    // free the post chain now: deleting objects of a lost context is a silent no-op, while after the restore they
    // would be foreign to the new context (an INVALID_OPERATION warning each). _contextRestored() builds a new one.
    this._disposeComposer();
    this._invalidateChecks();
    this._emit('contextLost', { count: this.stats.contextLost });
  }

  /**
   * three re-creates its GL state on restore (WebGLRenderer.initGLContext): programs, buffers, textures and
   * render targets are re-made lazily from the CPU-side objects. We rebuild the post chain (and re-verify its
   * targets), force a shadow refresh and re-link the current scene's programs now instead of mid-frame.
   */
  _contextRestored() {
    if (!this.contextLost) return;
    this.contextLost = false;
    this.stats.contextRestored++;
    this.caps = { ...this._detectCaps(), restored: true };
    this._rebuildComposer();
    this.renderer.shadowMap.needsUpdate = true;
    this.resize();
    if (this.scene && this.camera) {
      const r = this.renderer;
      const prev = r.getRenderTarget();
      try {
        r.setRenderTarget(this.composer ? this.composer.renderTarget2 : null);
        r.compile(this.scene, this.camera);
      } catch (err) {
        console.warn('[Renderer] shader warm-up after context restore failed', err);
      }
      r.setRenderTarget(prev);
    }
    this._invalidateChecks();
    this._emit('contextRestored', { count: this.stats.contextRestored });
  }

  // ---------------------------------------------------------------- diagnostics
  /** everything Settings > Graphics info shows (plain data) */
  graphicsInfo() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const sc = this.selfCheck;
    return {
      caps: { ...this.caps },
      requestedQuality: this.requestedQuality,
      quality: this.quality,
      qualityCap: this.qualityCap,
      capReason: this.capReason,
      pixelRatio: this.renderer.getPixelRatio(),
      devicePixelRatio: window.devicePixelRatio || 1,
      css: { w: this.width, h: this.height },
      drawingBuffer: { w: size.x, h: size.y },
      msaa: this.composer ? this.composer.renderTarget2.samples : 0,
      post: !!this.composer,
      firewall: this.firewall,
      contextLost: this.contextLost,
      stats: { ...this.stats },
      selfCheck: {
        enabled: sc.enabled,
        disabledReason: sc.disabledReason,
        checks: sc.checks,
        consecutive: sc.consecutive,
        probeFailures: sc.probeFailures,
        lastReadFailure: sc.lastReadFailure || null,
        last: sc.last,
      },
    };
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this._dprMq?.removeEventListener?.('change', this._onDpr);
    this.canvas.removeEventListener('webglcontextlost', this._onLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onRestored);
    if (ScreenFx.renderer === this) ScreenFx.renderer = null;
    this._disposeComposer();
    this._probeHdr.dispose();
    this._probeLdr.dispose();
    this._probeHdrMat.dispose();
    this._probeLdrMat.dispose();
    this._probeQuad.dispose();
    this.renderer.dispose();
  }
}
