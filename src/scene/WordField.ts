import * as THREE from 'three';
import { LANGUAGES } from '../data/languages';
import type { SampledField } from '../data/photoSample';

export interface AtlasResult {
  texture: THREE.CanvasTexture;
  cellUVs: Array<{ u0: number; v0: number; u1: number; v1: number; aspect: number }>;
  renderedCount: number;
  cols: number;
  rows: number;
}

export interface HoveredWordInfo {
  instanceIndex: number;
  langName: string;
  script: string;
  nativeText: string;
  worldX: number;
  worldY: number;
  worldZ: number;
  screenX: number;
  screenY: number;
}

const ATLAS_SIZE = 2048;
const ATLAS_COLS = 6;
const ATLAS_ROWS = 10;

function hasVisibleInk(ctx: CanvasRenderingContext2D, w: number, h: number): { ok: boolean; ink: number } {
  const data = ctx.getImageData(0, 0, w, h).data;
  let ink = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 24) ink++;
  }
  return { ok: ink > 20, ink };
}

function drawPhraseIntoCell(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontStack: string,
  cx: number,
  cy: number,
  cellW: number,
  cellH: number,
  rtl?: boolean
): { rendered: boolean; aspect: number } {
  const scratch = document.createElement('canvas');
  scratch.width = cellW;
  scratch.height = cellH;
  const sctx = scratch.getContext('2d', { willReadFrequently: true });
  if (!sctx) return { rendered: false, aspect: 2.5 };

  const maxW = cellW * 0.9;
  const fontSize = Math.round(cellH * 0.44);

  const tryRender = (stack: string): { ok: boolean; ink: number; aspect: number } => {
    sctx.clearRect(0, 0, cellW, cellH);
    sctx.direction = rtl ? 'rtl' : 'ltr';
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.fillStyle = '#ffffff';
    let sz = fontSize;
    sctx.font = `500 ${sz}px ${stack}`;
    let m = sctx.measureText(text);
    while (m.width > maxW && sz > 16) {
      sz -= 2;
      sctx.font = `500 ${sz}px ${stack}`;
      m = sctx.measureText(text);
    }
    if (m.width <= 0.5) return { ok: false, ink: 0, aspect: 2.4 };
    sctx.fillText(text, cellW * 0.5, cellH * 0.5);
    const check = hasVisibleInk(sctx, cellW, cellH);
    const asp = Math.max(1.5, Math.min(4.8, m.width / Math.max(16, sz * 1.05)));
    return { ok: check.ok, ink: check.ink, aspect: asp };
  };

  let res = tryRender(`${fontStack}, "Noto Sans", sans-serif`);
  if (!res.ok) {
    res = tryRender(`"Noto Sans", system-ui, sans-serif`);
  }
  if (!res.ok) {
    sctx.clearRect(0, 0, cellW, cellH);
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.fillStyle = '#ffffff';
    sctx.font = `500 ${Math.round(cellH * 0.36)}px "Noto Sans", sans-serif`;
    sctx.fillText('I love you', cellW * 0.5, cellH * 0.5);
    res = { ok: false, ink: 0, aspect: 3.1 };
  }

  ctx.drawImage(scratch, cx, cy);
  return { rendered: res.ok, aspect: res.aspect };
}

/**
 * Waits for Google Fonts, pre-renders all 60 language phrases into a single
 * 2048×2048 glyph atlas, checks for empty/tofu glyphs, and logs the render count.
 */
export async function buildGlyphAtlas(): Promise<AtlasResult> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => setTimeout(resolve, 4500)),
    ]);
  }

  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Failed to create glyph atlas canvas');
  ctx.clearRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

  const cellW = Math.floor(ATLAS_SIZE / ATLAS_COLS);
  const cellH = Math.floor(ATLAS_SIZE / ATLAS_ROWS);
  const cellUVs: AtlasResult['cellUVs'] = [];
  let renderedCount = 0;

  for (let i = 0; i < LANGUAGES.length; i++) {
    const lang = LANGUAGES[i];
    const col = i % ATLAS_COLS;
    const row = Math.floor(i / ATLAS_COLS);
    const x = col * cellW;
    const y = row * cellH;

    const { rendered, aspect } = drawPhraseIntoCell(
      ctx,
      lang.native,
      lang.font,
      x,
      y,
      cellW,
      cellH,
      lang.rtl
    );
    if (rendered) renderedCount++;

    const padX = 2 / ATLAS_SIZE;
    const padY = 2 / ATLAS_SIZE;
    const u0 = x / ATLAS_SIZE + padX;
    const u1 = (x + cellW) / ATLAS_SIZE - padX;
    const vTop = 1 - y / ATLAS_SIZE - padY;
    const vBot = 1 - (y + cellH) / ATLAS_SIZE + padY;

    cellUVs.push({ u0, v0: vBot, u1, v1: vTop, aspect });
  }

  console.info(`[for-her] Glyph atlas ready: ${renderedCount}/60 languages rendered cleanly.`);

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  return {
    texture,
    cellUVs,
    renderedCount,
    cols: ATLAS_COLS,
    rows: ATLAS_ROWS,
  };
}

const WORD_VERTEX_SHADER = /* glsl */ `
  attribute vec4 aUvRect;
  attribute vec2 aPhotoUv;
  attribute float aLum;
  attribute float aSeed;
  attribute float aAspect;
  attribute float aScale;
  attribute float aHighlight;

  uniform float uTime;
  uniform float uZoomDetail;
  uniform vec2 uWorldSize;
  uniform float uRowSpacing;

  varying vec2 vAtlasUv;
  varying vec2 vPhotoUv;
  varying float vLum;
  varying float vHighlight;
  varying vec2 vLocalUv;

  void main() {
    // Wide horizontal ribbon geometry matching dense engraved text lines;
    // slightly crisper separation when zoomed in so each phrase is legible
    float lumSize = mix(0.92, 1.32, smoothstep(0.0, 0.90, aLum));
    float quadH = uRowSpacing * mix(1.36, 1.02, uZoomDetail) * aScale * mix(0.92, 1.16, aLum);
    float quadW = quadH * aAspect * mix(0.76, 1.05, aLum) * mix(lumSize, 1.0, uZoomDetail * 0.45);

    // Selected/hovered word pops slightly forward and grows cleanly
    quadW *= (1.0 + aHighlight * mix(0.45, 0.95, uZoomDetail));
    quadH *= (1.0 + aHighlight * mix(0.45, 0.95, uZoomDetail));

    // Gentle living pulse
    float breath = 1.0 + sin(uTime * 1.45 + aSeed * 6.2831) * 0.012;
    vec3 localPos = vec3(position.x * quadW * breath, position.y * quadH * breath, 0.0);

    vec4 instanceWorld = instanceMatrix * vec4(localPos, 1.0);
    // Bring highlighted word slightly forward in Z so it reads unmistakably on top when zoomed
    instanceWorld.z += aHighlight * 0.09;

    gl_Position = projectionMatrix * viewMatrix * instanceWorld;

    vLocalUv = uv;
    vAtlasUv = mix(aUvRect.xy, aUvRect.zw, uv);
    vPhotoUv = vec2(
      instanceWorld.x / uWorldSize.x + 0.5,
      0.5 - instanceWorld.y / uWorldSize.y
    );
    vLum = aLum;
    vHighlight = aHighlight;
  }
`;

const WORD_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform sampler2D uPhotoTex;
  uniform float uZoomDetail;
  uniform float uHasSelection;

  varying vec2 vAtlasUv;
  varying vec2 vPhotoUv;
  varying float vLum;
  varying float vHighlight;
  varying vec2 vLocalUv;

  float samplePhotoLum(vec2 uv) {
    vec2 cUv = clamp(uv, 0.0, 1.0);
    vec3 col = texture2D(uPhotoTex, vec2(cUv.x, 1.0 - cUv.y)).rgb;
    return dot(col, vec3(0.2126, 0.7152, 0.0722));
  }

  void main() {
    float g = texture2D(uAtlas, vAtlasUv).a;
    // Crisp glyph strokes, even cleaner when zoomed in
    float lineShape = smoothstep(mix(0.08, 0.14, uZoomDetail), mix(0.66, 0.58, uZoomDetail), g);

    // Per-fragment photographic luminance gives razor-sharp chiaroscuro engraving in portrait view
    float pxLum = samplePhotoLum(vPhotoUv);
    float blendedLum = mix(vLum, pxLum, mix(0.84, 0.25, uZoomDetail));
    float tone = smoothstep(0.02, 0.86, blendedLum);
    tone = pow(tone, mix(0.88, 0.65, uZoomDetail));

    // When zoomed in to read words, ensure even mid/shadow phrases become readable warm sepia
    tone = max(tone, uZoomDetail * 0.34);

    // Warm sepia -> bone ivory -> amber-gold colour ramp matching the reference
    vec3 sepiaLow = vec3(0.32, 0.21, 0.13);
    vec3 bone = vec3(0.93, 0.91, 0.86);
    vec3 amber = vec3(1.0, 0.74, 0.42);
    vec3 ivory = vec3(1.16, 1.08, 0.96);

    vec3 midTone = mix(bone, amber, 0.34);
    vec3 baseCol = tone < 0.42
      ? mix(sepiaLow, bone * 0.88, tone / 0.42)
      : tone < 0.78
      ? mix(bone * 0.88, midTone, (tone - 0.42) / 0.36)
      : mix(midTone, ivory, (tone - 0.78) / 0.22);

    // Selected / hovered word glows unmistakably warm ivory-gold
    vec3 highlightCol = vec3(1.38, 1.15, 0.82);
    baseCol = mix(baseCol, highlightCol, vHighlight * 0.92);

    // Dim neighbors slightly when a specific word is selected and zoomed in so it pops cleanly
    float focusDim = mix(1.0, mix(0.42, 1.0, vHighlight), uHasSelection * uZoomDetail);

    float energy = mix(0.32, 1.32, pow(tone, 0.82)) * focusDim;
    energy += vHighlight * mix(0.6, 1.05, uZoomDetail);

    float alpha = lineShape * clamp(mix(0.28, 0.98, tone) * focusDim + vHighlight * 0.65, 0.0, 1.0);
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(baseCol * energy, alpha);
  }
`;

// Subtle sepia horizontal text bed behind the hero field so dark hair & background feel engraved on velvet paper
const BED_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BED_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform sampler2D uPhotoTex;
  uniform float uTime;
  uniform float uZoomDetail;

  varying vec2 vUv;

  void main() {
    vec2 tileUv = vec2(vUv.x * 28.0, vUv.y * 58.0);
    vec2 cellIdx = floor(tileUv);
    float rowShift = fract(sin(cellIdx.y * 127.1) * 43758.5453);
    vec2 shifted = vec2(fract(tileUv.x + rowShift), fract(tileUv.y));

    float pickCol = floor(fract(sin(dot(cellIdx, vec2(12.9898, 78.233))) * 43758.5453) * 6.0);
    float pickRow = floor(fract(sin(dot(cellIdx, vec2(39.346, 11.135))) * 43758.5453) * 10.0);
    vec2 aUv = vec2((pickCol + shifted.x) / 6.0, (pickRow + shifted.y) / 10.0);

    float glyph = texture2D(uAtlas, aUv).a;
    vec2 pUv = (vUv - 0.5) * vec2(2.15, 2.0) + 0.5;
    float inBounds = step(0.0, pUv.x) * step(pUv.x, 1.0) * step(0.0, pUv.y) * step(pUv.y, 1.0);
    vec3 pCol = texture2D(uPhotoTex, clamp(pUv, 0.0, 1.0)).rgb * inBounds;
    float pLum = dot(pCol, vec3(0.2126, 0.7152, 0.0722));

    float fiber = 0.80 + 0.20 * sin(vUv.y * 960.0 + uTime * 0.35);
    float rowLine = 0.72 + 0.28 * sin(shifted.y * 6.28318);
    float shadowInk = mix(0.18, 0.44, smoothstep(0.0, 0.52, pLum)) * mix(1.0, 0.35, uZoomDetail);

    vec3 sepiaPaper = mix(vec3(0.16, 0.11, 0.07), vec3(0.48, 0.33, 0.21), pLum * 0.9);
    vec3 col = sepiaPaper * (0.20 + glyph * shadowInk * 2.5) * fiber * rowLine;

    vec2 d = (vUv - vec2(0.5, 0.5)) * vec2(1.1, 0.92);
    col *= (1.0 - smoothstep(0.42, 1.05, length(d)) * 0.42);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export class WordField {
  readonly group = new THREE.Group();
  readonly mesh: THREE.InstancedMesh;
  readonly bedMesh: THREE.Mesh;
  readonly field: SampledField;
  private material: THREE.ShaderMaterial;
  private bedMaterial: THREE.ShaderMaterial;
  private highlightAttr: THREE.InstancedBufferAttribute;
  private highlights: Float32Array;
  private atlas: AtlasResult;
  private photoTexture: THREE.Texture;
  private scratchVec = new THREE.Vector3();

  constructor(field: SampledField, atlas: AtlasResult, photoTexture: THREE.Texture) {
    this.field = field;
    this.atlas = atlas;
    this.photoTexture = photoTexture;
    this.photoTexture.flipY = true;
    this.photoTexture.minFilter = THREE.LinearFilter;
    this.photoTexture.magFilter = THREE.LinearFilter;
    this.photoTexture.needsUpdate = true;

    this.bedMaterial = new THREE.ShaderMaterial({
      vertexShader: BED_VERTEX_SHADER,
      fragmentShader: BED_FRAGMENT_SHADER,
      transparent: false,
      depthWrite: false,
      uniforms: {
        uAtlas: { value: atlas.texture },
        uPhotoTex: { value: photoTexture },
        uTime: { value: 0 },
        uZoomDetail: { value: 0 },
      },
    });
    const bedGeo = new THREE.PlaneGeometry(field.worldWidth * 2.15, field.worldHeight * 2.0);
    this.bedMesh = new THREE.Mesh(bedGeo, this.bedMaterial);
    this.bedMesh.position.set(0, 0, -0.22);
    this.bedMesh.renderOrder = 0;
    this.group.add(this.bedMesh);

    const quadGeo = new THREE.PlaneGeometry(1, 1);
    const count = field.count;

    const uvRects = new Float32Array(count * 4);
    const photoUvs = new Float32Array(count * 2);
    const lums = new Float32Array(count);
    const seeds = new Float32Array(count);
    const aspects = new Float32Array(count);
    const scales = new Float32Array(count);
    this.highlights = new Float32Array(count);

    const dummy = new THREE.Object3D();

    this.material = new THREE.ShaderMaterial({
      vertexShader: WORD_VERTEX_SHADER,
      fragmentShader: WORD_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uAtlas: { value: atlas.texture },
        uPhotoTex: { value: photoTexture },
        uTime: { value: 0 },
        uZoomDetail: { value: 0 },
        uHasSelection: { value: 0 },
        uWorldSize: { value: new THREE.Vector2(field.worldWidth, field.worldHeight) },
        uRowSpacing: { value: field.rowSpacing },
      },
    });

    this.mesh = new THREE.InstancedMesh(quadGeo, this.material, count);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;

    for (let i = 0; i < count; i++) {
      const p = field.instances[i];
      const cell = atlas.cellUVs[p.langIndex];

      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);

      uvRects[i * 4 + 0] = cell.u0;
      uvRects[i * 4 + 1] = cell.v0;
      uvRects[i * 4 + 2] = cell.u1;
      uvRects[i * 4 + 3] = cell.v1;

      photoUvs[i * 2 + 0] = p.u;
      photoUvs[i * 2 + 1] = p.v;

      lums[i] = p.lum;
      seeds[i] = p.seed;
      aspects[i] = cell.aspect;
      scales[i] = p.scale;
      this.highlights[i] = 0;
    }

    this.mesh.instanceMatrix.needsUpdate = true;

    quadGeo.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(uvRects, 4));
    quadGeo.setAttribute('aPhotoUv', new THREE.InstancedBufferAttribute(photoUvs, 2));
    quadGeo.setAttribute('aLum', new THREE.InstancedBufferAttribute(lums, 1));
    quadGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    quadGeo.setAttribute('aAspect', new THREE.InstancedBufferAttribute(aspects, 1));
    quadGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(scales, 1));
    this.highlightAttr = new THREE.InstancedBufferAttribute(this.highlights, 1);
    quadGeo.setAttribute('aHighlight', this.highlightAttr);

    this.group.add(this.mesh);
  }

  update(
    t: number,
    zoomDetail: number,
    hoveredIndex: number,
    selectedIndex: number
  ): void {
    const u = this.material.uniforms;
    u.uTime.value = t;
    u.uZoomDetail.value = zoomDetail;
    u.uHasSelection.value = selectedIndex >= 0 ? 1.0 : 0.0;

    this.bedMaterial.uniforms.uTime.value = t;
    this.bedMaterial.uniforms.uZoomDetail.value = zoomDetail;

    let dirty = false;
    for (let i = 0; i < this.highlights.length; i++) {
      const target = i === selectedIndex ? 1.0 : i === hoveredIndex ? 0.8 : 0.0;
      if (this.highlights[i] !== target) {
        this.highlights[i] = target;
        dirty = true;
      }
    }
    if (dirty) {
      this.highlightAttr.needsUpdate = true;
    }
  }

  projectInstance(
    index: number,
    camera: THREE.PerspectiveCamera,
    viewportW: number,
    viewportH: number
  ): HoveredWordInfo | null {
    if (index < 0 || index >= this.field.count) return null;
    const p = this.field.instances[index];
    this.scratchVec.set(p.x, p.y, p.z).project(camera);
    if (this.scratchVec.z < -1 || this.scratchVec.z > 1) return null;
    const screenX = (this.scratchVec.x * 0.5 + 0.5) * viewportW;
    const screenY = (-this.scratchVec.y * 0.5 + 0.5) * viewportH;
    const lang = LANGUAGES[p.langIndex];
    return {
      instanceIndex: index,
      langName: lang.name,
      script: lang.script,
      nativeText: lang.native,
      worldX: p.x,
      worldY: p.y,
      worldZ: p.z,
      screenX,
      screenY,
    };
  }

  /** Find the nearest word instance to pointer CSS coords (x, y). */
  pickWordAtScreen(
    clientX: number,
    clientY: number,
    camera: THREE.PerspectiveCamera,
    viewportW: number,
    viewportH: number,
    searchScale = 1
  ): HoveredWordInfo | null {
    const ndcX = (clientX / Math.max(1, viewportW)) * 2 - 1;
    const ndcY = -(clientY / Math.max(1, viewportH)) * 2 + 1;

    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) return null;

    let bestIdx = -1;
    let bestDist = Infinity;
    const maxWorldRadius = this.field.rowSpacing * 5.2 * searchScale;
    const maxDistSq = maxWorldRadius * maxWorldRadius;

    for (let i = 0; i < this.field.count; i++) {
      const p = this.field.instances[i];
      if (Math.abs(p.y - hit.y) > maxWorldRadius) continue;
      if (Math.abs(p.x - hit.x) > maxWorldRadius * 2.4) continue;
      const dx = (p.x - hit.x) * 0.68;
      const dy = p.y - hit.y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestDist && d2 <= maxDistSq) {
        bestDist = d2;
        bestIdx = i;
      }
    }

    if (bestIdx < 0) return null;
    return this.projectInstance(bestIdx, camera, viewportW, viewportH);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.bedMesh.geometry.dispose();
    this.bedMaterial.dispose();
    this.atlas.texture.dispose();
    this.photoTexture.dispose();
  }
}
