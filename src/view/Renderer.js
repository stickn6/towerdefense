import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';

/**
 * Owns the single WebGLRenderer + post-processing chain. Scenes are swapped in/out
 * (menu backdrop, level scene) via setScene().
 *
 * Quality:
 *   low    — no post-processing (direct render with the canvas' native MSAA), no shadows, DPR 1
 *   medium — half-res bloom + colour grade/vignette + FXAA, shadows (map refreshed at 30Hz), DPR <= 1.25
 *   high   — bloom + colour grade/vignette, 4x MSAA scene target, shadows, DPR <= 1.5
 *
 * Chain: RenderPass (linear HDR) -> UnrealBloom -> OutputPass (ACES tone map + sRGB)
 *        -> Grade (contrast, saturation, split-tone, vignette, screen flash, damage pulse, aberration, dither)
 *        -> FXAA (medium)
 *
 * API: setQuality(q) setScene(scene, camera) setBloom(strength, threshold, radius) setExposure(v)
 *      setGrade({contrast, saturation, vignette, shadowTint, highTint}) flash(color, amount)
 *      pulse(color, amount) aberrate(amount) resize() render() dispose()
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
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 d = vUv - 0.5;
      vec3 col;
      if (uAberr > 0.0001) {
        vec2 o = d * uAberr;
        col.r = texture2D(tDiffuse, vUv + o).r;
        col.g = texture2D(tDiffuse, vUv).g;
        col.b = texture2D(tDiffuse, vUv - o).b;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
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
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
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

export class Renderer {
  constructor(canvas, { quality = 'high' } = {}) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = null;
    this.camera = null;
    this.composer = null;
    this.quality = QUALITY[quality] ? quality : 'high';
    this.width = 1;
    this.height = 1;
    this.bloomParams = { strength: 0.55, threshold: 0.85, radius: 0.45 };
    this.bloomBias = 0.17;
    this.exposure = 1.0;
    this._flash = 0;
    this._flashDecay = 4;
    this._pulse = 0;
    this._aberr = 0;
    this._last = performance.now();
    this._time = 0;
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    ScreenFx.renderer = this;
    this.setQuality(this.quality);
  }

  setQuality(q) {
    if (!QUALITY[q]) q = 'high';
    this.quality = q;
    const Q = QUALITY[q];
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(Math.min(dpr, Q.dpr));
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
  }

  setScene(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    if (this.composer && this.renderPass) {
      this.renderPass.scene = scene;
      this.renderPass.camera = camera;
    } else this._rebuildComposer();
    this.resize();
  }

  _rebuildComposer() {
    if (this.composer) {
      this.composer.renderTarget1.dispose();
      this.composer.renderTarget2.dispose();
      for (const p of this.composer.passes) p.dispose?.();
      this.composer.dispose?.();
      this.composer = null;
      this.renderPass = null;
      this.bloom = null;
      this.grade = null;
      this.fxaa = null;
    }
    const Q = QUALITY[this.quality];
    if (!this.scene || !this.camera || !Q.post) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: THREE.HalfFloatType,
      samples: Q.msaa,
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
    if (Q.bloomScale !== 1) {
      // cheaper bloom: run the bright-pass + blur mip chain at reduced resolution (it is a blur anyway)
      const setSize = this.bloom.setSize.bind(this.bloom);
      this.bloom.setSize = (w, h) => setSize(Math.max(2, Math.round(w * Q.bloomScale)), Math.max(2, Math.round(h * Q.bloomScale)));
    }
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    composer.addPass(this.grade);
    if (Q.fxaa) {
      this.fxaa = new FXAAPass();
      composer.addPass(this.fxaa);
    }
    this.composer = composer;
  }

  /**
   * bloom tweak (e.g. per-biome: darker worlds glow more). Kept across quality changes.
   * The threshold is biased by `bloomBias` (luminance in linear HDR) so bright skies, fog and sunlit
   * terrain stay crisp and only emissive accents / hot fx (> ~1.0) bloom.
   */
  setBloom(strength = 0.55, threshold = 0.85, radius = 0.45) {
    this.bloomParams = { strength, threshold, radius };
    if (!this.bloom) return;
    this.bloom.strength = strength;
    this.bloom.threshold = threshold + this.bloomBias;
    this.bloom.radius = radius;
  }

  setExposure(v = 1) {
    this.exposure = v;
    this.renderer.toneMappingExposure = v;
  }

  /** colour grade overrides: { contrast, saturation, vignette, shadowTint:[r,g,b], highTint:[r,g,b] } */
  setGrade(g = {}) {
    const u = GradeShader.uniforms;
    if (g.contrast != null) u.uContrast.value = g.contrast;
    if (g.saturation != null) u.uSaturation.value = g.saturation;
    if (g.vignette != null) u.uVignette.value = g.vignette;
    if (g.shadowTint) u.uShadowTint.value.set(...g.shadowTint);
    if (g.highTint) u.uHighTint.value.set(...g.highTint);
    if (this.grade) {
      const gu = this.grade.uniforms;
      for (const k of ['uContrast', 'uSaturation', 'uVignette']) gu[k].value = u[k].value;
      gu.uShadowTint.value.copy(u.uShadowTint.value);
      gu.uHighTint.value.copy(u.uHighTint.value);
    }
  }

  /** full-screen flash (amount 0..1, clamped low to stay comfortable) */
  flash(color = '#ffffff', amount = 0.3) {
    if (!this.grade) return;
    const a = Math.min(0.55, amount);
    if (a < this._flash) return;
    this._flash = a;
    this.grade.uniforms.uFlashColor.value.set(color);
  }

  /** tinted vignette pulse (e.g. lives lost) */
  pulse(color = '#c00d0d', amount = 0.5) {
    if (!this.grade) return;
    this._pulse = Math.min(1, Math.max(this._pulse, amount));
    this.grade.uniforms.uPulseColor.value.set(color);
  }

  /** brief chromatic aberration kick (big impacts) */
  aberrate(amount = 0.006) {
    this._aberr = Math.min(0.02, Math.max(this._aberr, amount));
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
      if (this.grade) this.grade.uniforms.uAspect.value = w / Math.max(1, h);
      if (this.fxaa) {
        const pr = this.renderer.getPixelRatio();
        this.fxaa.setSize(w * pr, h * pr);
      }
    }
    if (this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  render() {
    if (!this.scene || !this.camera) return;
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0, (now - this._last) / 1000));
    this._last = now;
    this._time += dt;
    const Q = QUALITY[this.quality];
    const sm = this.renderer.shadowMap;
    if (sm.enabled && Q.shadowEvery > 1) {
      sm.autoUpdate = false;
      this._frame = (this._frame || 0) + 1;
      if (this._frame % Q.shadowEvery === 0) sm.needsUpdate = true;
    } else sm.autoUpdate = true;
    if (this.composer) {
      const u = this.grade.uniforms;
      if (this._flash > 0) this._flash = Math.max(0, this._flash - dt * this._flashDecay * Math.max(0.35, this._flash));
      if (this._pulse > 0) this._pulse = Math.max(0, this._pulse - dt * 0.9);
      if (this._aberr > 0) this._aberr = Math.max(0, this._aberr - dt * 0.04);
      u.uFlash.value = this._flash;
      u.uPulse.value = this._pulse;
      u.uAberr.value = this._aberr;
      u.uTime.value = this._time;
      // pin the ping-pong order: the scene always lands in renderTarget2 (MSAA + depth), whatever the
      // number of swapping passes left behind last frame (medium's FXAA makes it odd)
      this.composer.readBuffer = this.composer.renderTarget2;
      this.composer.writeBuffer = this.composer.renderTarget1;
      this.composer.render(dt);
    } else this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    if (ScreenFx.renderer === this) ScreenFx.renderer = null;
    if (this.composer) {
      this.composer.renderTarget1.dispose();
      this.composer.renderTarget2.dispose();
      for (const p of this.composer.passes) p.dispose?.();
    }
    this.renderer.dispose();
  }
}
