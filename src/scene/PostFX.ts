import * as THREE from 'three';

const FULLSCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const BRIGHT_PASS_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uThreshold;
  varying vec2 vUv;

  void main() {
    vec3 col = texture2D(tDiffuse, vUv).rgb;
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float soft = smoothstep(uThreshold - 0.14, uThreshold + 0.18, lum);
    gl_FragColor = vec4(col * soft, 1.0);
  }
`;

const BLUR_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uDirection;
  uniform vec2 uTexelSize;
  varying vec2 vUv;

  void main() {
    vec2 stepUv = uDirection * uTexelSize;
    vec3 sum = vec3(0.0);
    sum += texture2D(tDiffuse, vUv - 4.0 * stepUv).rgb * 0.051;
    sum += texture2D(tDiffuse, vUv - 3.0 * stepUv).rgb * 0.0918;
    sum += texture2D(tDiffuse, vUv - 2.0 * stepUv).rgb * 0.12245;
    sum += texture2D(tDiffuse, vUv - 1.0 * stepUv).rgb * 0.1531;
    sum += texture2D(tDiffuse, vUv).rgb * 0.1633;
    sum += texture2D(tDiffuse, vUv + 1.0 * stepUv).rgb * 0.1531;
    sum += texture2D(tDiffuse, vUv + 2.0 * stepUv).rgb * 0.12245;
    sum += texture2D(tDiffuse, vUv + 3.0 * stepUv).rgb * 0.0918;
    sum += texture2D(tDiffuse, vUv + 4.0 * stepUv).rgb * 0.051;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

/**
 * Final composite order:
 * 1. Additive two-pass Gaussian bloom (threshold 0.65, strength 0.8)
 * 2. Animated film grain (noise texture regenerated at 12fps, alpha 0.06)
 * 3. Vignette (0.35 at edges)
 * 4. Faint horizontal scanline shimmer (sin(y * 1.5 + t) * 0.02)
 * 5. Global warm tint shift (neutral at t=0, amber at 0.4, rose-amber at 0.75)
 */
const COMPOSITE_FRAGMENT = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform sampler2D tGrain;
  uniform float uBloomStrength;
  uniform float uGrainAlpha;
  uniform float uScanlineAlpha;
  uniform float uWarmTint;
  uniform float uTime;
  uniform vec2 uResolution;

  varying vec2 vUv;

  void main() {
    vec3 sceneCol = texture2D(tScene, vUv).rgb;
    vec3 bloomCol = texture2D(tBloom, vUv).rgb;

    // 1. Additive bloom
    vec3 col = sceneCol + bloomCol * uBloomStrength;

    // Global warm sepia-to-amber-to-rose-amber tint
    vec3 neutral = vec3(1.00, 0.98, 0.95);
    vec3 amberTint = vec3(1.06, 0.95, 0.82);
    vec3 roseAmber = vec3(1.07, 0.91, 0.86);
    vec3 tint = uWarmTint < 0.4
      ? mix(neutral, amberTint, uWarmTint / 0.4)
      : mix(amberTint, roseAmber, clamp((uWarmTint - 0.4) / 0.35, 0.0, 1.0));
    col *= tint;

    // Soft shoulder tone curve so bright highlights stay creamy ivory (never harsh clip)
    col = col / (1.0 + col * 0.28);

    // 2. Animated film grain (12fps texture)
    vec2 grainUv = vUv * (uResolution / 256.0);
    float n = texture2D(tGrain, grainUv).r * 2.0 - 1.0;
    col += n * uGrainAlpha;

    // 3. Vignette (0.35 at edges)
    vec2 centered = (vUv - 0.5) * 2.0;
    float edge = dot(centered * vec2(0.95, 0.82), centered * vec2(0.95, 0.82));
    float vig = 1.0 - smoothstep(0.32, 1.38, edge) * 0.35;
    col *= vig;

    // 4. Faint horizontal scanline shimmer for printed-on-paper texture
    float yPx = vUv.y * uResolution.y;
    float scan = sin(yPx * 1.5 + uTime * 2.4) * uScanlineAlpha;
    col *= (1.0 + scan);

    gl_FragColor = vec4(max(col, vec3(0.008, 0.005, 0.004)), 1.0);
  }
`;

export class PostFX {
  private renderer: THREE.WebGLRenderer;
  private quadScene = new THREE.Scene();
  private quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quadGeo = new THREE.PlaneGeometry(2, 2);
  private quadMesh: THREE.Mesh;

  private rtScene!: THREE.WebGLRenderTarget;
  private rtBright!: THREE.WebGLRenderTarget;
  private rtBlurA!: THREE.WebGLRenderTarget;
  private rtBlurB!: THREE.WebGLRenderTarget;

  private brightMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private compositeMat: THREE.ShaderMaterial;

  private grainCanvas: HTMLCanvasElement;
  private grainCtx: CanvasRenderingContext2D;
  private grainTexture: THREE.CanvasTexture;
  private grainImgData: ImageData;
  private lastGrainFrame = -1;

  private width = 405;
  private height = 720;

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number) {
    this.renderer = renderer;

    this.grainCanvas = document.createElement('canvas');
    this.grainCanvas.width = 256;
    this.grainCanvas.height = 256;
    const gctx = this.grainCanvas.getContext('2d');
    if (!gctx) throw new Error('Could not create grain canvas');
    this.grainCtx = gctx;
    this.grainImgData = gctx.createImageData(256, 256);
    this.grainTexture = new THREE.CanvasTexture(this.grainCanvas);
    this.grainTexture.wrapS = THREE.RepeatWrapping;
    this.grainTexture.wrapT = THREE.RepeatWrapping;
    this.grainTexture.minFilter = THREE.LinearFilter;
    this.grainTexture.magFilter = THREE.LinearFilter;
    this.updateGrain(0);

    this.brightMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: BRIGHT_PASS_FRAGMENT,
      uniforms: {
        tDiffuse: { value: null },
        uThreshold: { value: 0.65 },
      },
      depthWrite: false,
      depthTest: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: BLUR_FRAGMENT,
      uniforms: {
        tDiffuse: { value: null },
        uDirection: { value: new THREE.Vector2(1, 0) },
        uTexelSize: { value: new THREE.Vector2(1 / 256, 1 / 256) },
      },
      depthWrite: false,
      depthTest: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: COMPOSITE_FRAGMENT,
      uniforms: {
        tScene: { value: null },
        tBloom: { value: null },
        tGrain: { value: this.grainTexture },
        uBloomStrength: { value: 0.8 },
        uGrainAlpha: { value: 0.06 },
        uScanlineAlpha: { value: 0.02 },
        uWarmTint: { value: 0 },
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(width, height) },
      },
      depthWrite: false,
      depthTest: false,
    });

    this.quadMesh = new THREE.Mesh(this.quadGeo, this.compositeMat);
    this.quadScene.add(this.quadMesh);
    this.createTargets(width, height);
  }

  private createTargets(w: number, h: number): void {
    this.width = Math.max(2, Math.floor(w));
    this.height = Math.max(2, Math.floor(h));
    const halfW = Math.max(2, Math.floor(this.width * 0.5));
    const halfH = Math.max(2, Math.floor(this.height * 0.5));

    const opts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
    };

    this.rtScene?.dispose();
    this.rtBright?.dispose();
    this.rtBlurA?.dispose();
    this.rtBlurB?.dispose();

    this.rtScene = new THREE.WebGLRenderTarget(this.width, this.height, opts);
    this.rtBright = new THREE.WebGLRenderTarget(halfW, halfH, opts);
    this.rtBlurA = new THREE.WebGLRenderTarget(halfW, halfH, opts);
    this.rtBlurB = new THREE.WebGLRenderTarget(halfW, halfH, opts);
    this.compositeMat.uniforms.uResolution.value.set(this.width, this.height);
    this.blurMat.uniforms.uTexelSize.value.set(1 / halfW, 1 / halfH);
  }

  resize(width: number, height: number): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rw = Math.max(2, Math.floor(width * dpr));
    const rh = Math.max(2, Math.floor(height * dpr));
    if (rw === this.width && rh === this.height) return;
    this.createTargets(rw, rh);
  }

  /** Deterministic 12fps film grain regeneration keyed to `t`. */
  private updateGrain(t: number): void {
    const frame = Math.floor(t * 12);
    if (frame === this.lastGrainFrame) return;
    this.lastGrainFrame = frame;

    let seed = (frame * 2654435761 + 1013904223) >>> 0;
    const data = this.grainImgData.data;
    for (let i = 0; i < data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const v = (seed >>> 24) & 0xff;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
    this.grainCtx.putImageData(this.grainImgData, 0, 0);
    this.grainTexture.needsUpdate = true;
  }

  render(
    scene: THREE.Scene,
    camera: THREE.Camera,
    opts: {
      t: number;
      bloomStrength: number;
      grainAlpha: number;
      scanlineAlpha: number;
      warmTint: number;
    }
  ): void {
    this.updateGrain(opts.t);

    // 1. Render scene to offscreen buffer
    this.renderer.setRenderTarget(this.rtScene);
    this.renderer.clear();
    this.renderer.render(scene, camera);

    // 2. Threshold extract (luminance > 0.65)
    this.quadMesh.material = this.brightMat;
    this.brightMat.uniforms.tDiffuse.value = this.rtScene.texture;
    this.renderer.setRenderTarget(this.rtBright);
    this.renderer.render(this.quadScene, this.quadCamera);

    // 3. Two-pass separable Gaussian bloom (twice for silky halation)
    this.quadMesh.material = this.blurMat;
    // Pass 1 H -> BlurA
    this.blurMat.uniforms.tDiffuse.value = this.rtBright.texture;
    this.blurMat.uniforms.uDirection.value.set(1.2, 0.0);
    this.renderer.setRenderTarget(this.rtBlurA);
    this.renderer.render(this.quadScene, this.quadCamera);
    // Pass 1 V -> BlurB
    this.blurMat.uniforms.tDiffuse.value = this.rtBlurA.texture;
    this.blurMat.uniforms.uDirection.value.set(0.0, 1.2);
    this.renderer.setRenderTarget(this.rtBlurB);
    this.renderer.render(this.quadScene, this.quadCamera);
    // Pass 2 H -> BlurA (wider soft glow)
    this.blurMat.uniforms.tDiffuse.value = this.rtBlurB.texture;
    this.blurMat.uniforms.uDirection.value.set(2.4, 0.0);
    this.renderer.setRenderTarget(this.rtBlurA);
    this.renderer.render(this.quadScene, this.quadCamera);
    // Pass 2 V -> BlurB
    this.blurMat.uniforms.tDiffuse.value = this.rtBlurA.texture;
    this.blurMat.uniforms.uDirection.value.set(0.0, 2.4);
    this.renderer.setRenderTarget(this.rtBlurB);
    this.renderer.render(this.quadScene, this.quadCamera);

    // 4. Composite to screen
    this.quadMesh.material = this.compositeMat;
    const cu = this.compositeMat.uniforms;
    cu.tScene.value = this.rtScene.texture;
    cu.tBloom.value = this.rtBlurB.texture;
    cu.uBloomStrength.value = opts.bloomStrength;
    cu.uGrainAlpha.value = opts.grainAlpha;
    cu.uScanlineAlpha.value = opts.scanlineAlpha;
    cu.uWarmTint.value = opts.warmTint;
    cu.uTime.value = opts.t;

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);
  }

  dispose(): void {
    this.rtScene?.dispose();
    this.rtBright?.dispose();
    this.rtBlurA?.dispose();
    this.rtBlurB?.dispose();
    this.quadGeo.dispose();
    this.brightMat.dispose();
    this.blurMat.dispose();
    this.compositeMat.dispose();
    this.grainTexture.dispose();
  }
}
