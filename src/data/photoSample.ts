import { buildLanguageCDF, LANGUAGES, pickWeightedLanguage } from './languages';

export const FIXED_SEED = 20261224;
export const TARGET_MIN_POINTS = 12000;
export const TARGET_MAX_POINTS = 14950;
export const DEFAULT_THRESHOLD = 0.18;

/** Seeded PRNG (mulberry32) so every reload and export frame is identical. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface WordInstance {
  /** World-space position in the portrait plane (z ~ 0). */
  x: number;
  y: number;
  z: number;
  /** Normalized photo coordinates [0..1] (0,0 top-left; 1,1 bottom-right). */
  u: number;
  v: number;
  /** Greyscale luminance [0..1]. */
  lum: number;
  /** Scale multiplier (seeded 0.85..1.15). */
  scale: number;
  /** Seeded per-instance random [0..1]. */
  seed: number;
  /** Index into LANGUAGES. */
  langIndex: number;
}

export interface FaceLandmarks {
  centroidX: number;
  centroidY: number;
  /** Normalized coords (0..1) relative to portrait bounds for rose bloom. */
  eyesU: number;
  eyesV: number;
  smileU: number;
  smileV: number;
  cheekLeftU: number;
  cheekLeftV: number;
  cheekRightU: number;
  cheekRightV: number;
  pearlU: number;
  pearlV: number;
}

export interface SampledField {
  instances: WordInstance[];
  count: number;
  gridCols: number;
  gridRows: number;
  threshold: number;
  worldWidth: number;
  worldHeight: number;
  rowSpacing: number;
  landmarks: FaceLandmarks;
  featuredIndices: number[];
  photoUrl: string;
}

const GRID_TIERS: Array<[number, number]> = [
  [120, 180],
  [150, 225],
  [180, 270],
  [210, 315],
  [224, 336],
  [240, 360],
];

export function resolvePhotoUrl(): string {
  if (typeof window === 'undefined') return './assets/her.jpg';
  const params = new URLSearchParams(window.location.search);
  const custom = params.get('photo');
  if (custom && custom.trim().length > 0) {
    return custom.trim();
  }
  return './assets/her.jpg';
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load photo: ${url}`));
    img.src = url;
  });
}

function readLuminanceGrid(img: HTMLImageElement, cols: number, rows: number): Float32Array {
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not create 2D canvas for photo sampling');

  // Cover-fit image into cols x rows preserving natural aspect ratio
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const gridRatio = cols / rows;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (imgRatio > gridRatio) {
    sw = img.naturalHeight * gridRatio;
    sx = (img.naturalWidth - sw) * 0.5;
  } else {
    sh = img.naturalWidth / gridRatio;
    sy = (img.naturalHeight - sh) * 0.38; // bias slightly upward to preserve face/head
  }

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cols, rows);
  const data = ctx.getImageData(0, 0, cols, rows).data;
  const lum = new Float32Array(cols * rows);
  for (let i = 0; i < cols * rows; i++) {
    const o = i * 4;
    const r = data[o] / 255;
    const g = data[o + 1] / 255;
    const b = data[o + 2] / 255;
    lum[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return lum;
}

function countAboveThreshold(lum: Float32Array, threshold: number): number {
  let c = 0;
  for (let i = 0; i < lum.length; i++) {
    if (lum[i] > threshold) c++;
  }
  return c;
}

function findThresholdForMax(lum: Float32Array, startThreshold: number, targetMax: number): number {
  let lo = startThreshold;
  let hi = 0.96;
  if (countAboveThreshold(lum, hi) > targetMax) return hi;
  for (let iter = 0; iter < 14; iter++) {
    const mid = (lo + hi) * 0.5;
    if (countAboveThreshold(lum, mid) > targetMax) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return hi;
}

function findThresholdForMin(lum: Float32Array, startThreshold: number, targetMin: number): number {
  let lo = 0.04;
  let hi = startThreshold;
  if (countAboveThreshold(lum, lo) < targetMin) return lo;
  for (let iter = 0; iter < 14; iter++) {
    const mid = (lo + hi) * 0.5;
    if (countAboveThreshold(lum, mid) < targetMin) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return lo;
}

function estimateLandmarks(
  instances: WordInstance[],
  worldHeight: number
): FaceLandmarks {
  let wx = 0;
  let wy = 0;
  let wSum = 0;
  let upperSum = 0;
  let upperU = 0;
  let upperV = 0;

  for (let i = 0; i < instances.length; i++) {
    const p = instances[i];
    const w = p.lum * p.lum;
    // Favor the face zone (central portrait band) for centroid lock
    const centerBias =
      Math.exp(-Math.pow((p.u - 0.5) / 0.34, 2)) *
      Math.exp(-Math.pow((p.v - 0.42) / 0.28, 2));
    const weight = w * (0.25 + 2.2 * centerBias);
    wx += p.x * weight;
    wy += p.y * weight;
    wSum += weight;

    if (p.v > 0.22 && p.v < 0.58 && p.u > 0.25 && p.u < 0.75) {
      upperU += p.u * w;
      upperV += p.v * w;
      upperSum += w;
    }
  }

  const centroidX = wSum > 0 ? wx / wSum : 0;
  const centroidY = wSum > 0 ? wy / wSum : 0.16;
  const faceU = upperSum > 0 ? upperU / upperSum : 0.5;
  const faceV = upperSum > 0 ? upperV / upperSum : 0.39;

  // Center directly on her face since there is no bottom editor card
  return {
    centroidX,
    centroidY: centroidY + worldHeight * 0.02,
    eyesU: faceU + 0.02,
    eyesV: faceV - 0.055,
    smileU: faceU + 0.01,
    smileV: faceV + 0.055,
    cheekLeftU: faceU - 0.065,
    cheekLeftV: faceV - 0.005,
    cheekRightU: faceU + 0.08,
    cheekRightV: faceV + 0.005,
    pearlU: faceU - 0.175,
    pearlV: faceV - 0.015,
  };
}

/** Pick 4 distinct-script words around the outer cheek/hair/temple perimeter so the pill never covers her eyes or smile. */
function pickFeaturedIndices(instances: WordInstance[], landmarks: FaceLandmarks): number[] {
  const rng = mulberry32(FIXED_SEED ^ 0x51a7c);
  const targets: Array<[number, number, string]> = [
    [Math.max(0.08, landmarks.cheekLeftU - 0.19), landmarks.cheekLeftV - 0.02, 'mr'],
    [Math.min(0.92, landmarks.cheekRightU + 0.19), landmarks.eyesV + 0.03, 'is'],
    [Math.max(0.08, landmarks.pearlU - 0.06), landmarks.smileV + 0.03, 'hi'],
    [Math.min(0.92, landmarks.cheekRightU + 0.17), landmarks.smileV + 0.08, 'ja'],
  ];

  const chosen: number[] = [];
  const usedNames = new Set<string>();

  for (const [tu, tv, preferredId] of targets) {
    let bestIdx = -1;
    let bestScore = Infinity;
    for (let i = 0; i < instances.length; i++) {
      if (chosen.includes(i)) continue;
      const p = instances[i];
      if (p.lum < 0.14) continue;
      const lang = LANGUAGES[p.langIndex];
      if (usedNames.has(lang.name)) continue;
      const dist = Math.hypot(p.u - tu, p.v - tv);
      const idBonus = lang.id === preferredId ? -0.14 : 0;
      const jitter = rng() * 0.01;
      const score = dist + idBonus + jitter;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      chosen.push(bestIdx);
      usedNames.add(LANGUAGES[instances[bestIdx].langIndex].name);
    }
  }

  // Fallback if photo was very uniform
  while (chosen.length < 4 && instances.length > chosen.length) {
    const idx = Math.floor(rng() * instances.length);
    if (!chosen.includes(idx)) chosen.push(idx);
  }
  return chosen;
}

/**
 * Sample the photo into a seeded, horizontal-row word field.
 * `maxTierOffset` lets the runtime drop grid resolution if frame times spike.
 */
export async function samplePhotoField(
  photoUrl: string,
  maxTierOffset = 0
): Promise<SampledField> {
  const img = await loadImage(photoUrl);

  let gridCols = 120;
  let gridRows = 180;
  let threshold = DEFAULT_THRESHOLD;
  let lum = readLuminanceGrid(img, gridCols, gridRows);
  let kept = countAboveThreshold(lum, threshold);

  if (kept > TARGET_MAX_POINTS) {
    // Bright photo: raise threshold cleanly to keep under 15,000 points
    threshold = findThresholdForMax(lum, threshold, TARGET_MAX_POINTS - 250);
    kept = countAboveThreshold(lum, threshold);
  } else if (kept < TARGET_MIN_POINTS) {
    // Dark-ground portrait: step up the grid resolution to hit 12,000-15,000 points
    // while keeping facial features sharp and emerging cleanly from black.
    const maxIdx = Math.max(0, GRID_TIERS.length - 1 - maxTierOffset);
    for (let i = 1; i <= maxIdx; i++) {
      const [c, r] = GRID_TIERS[i];
      const nextLum = readLuminanceGrid(img, c, r);
      const nextKept = countAboveThreshold(nextLum, DEFAULT_THRESHOLD);
      gridCols = c;
      gridRows = r;
      lum = nextLum;
      kept = nextKept;
      if (nextKept >= TARGET_MIN_POINTS) {
        if (nextKept > TARGET_MAX_POINTS) {
          threshold = findThresholdForMax(lum, DEFAULT_THRESHOLD, TARGET_MAX_POINTS - 350);
        }
        break;
      }
    }
    if (countAboveThreshold(lum, threshold) < TARGET_MIN_POINTS) {
      threshold = findThresholdForMin(lum, threshold, TARGET_MIN_POINTS);
    }
  }

  // World dimensions designed for 9:16 framing at FOV 45° and dolly z ∈ [1.2, 6.0]
  const worldHeight = 4.2;
  const worldWidth = worldHeight * (gridCols / gridRows); // ~2.8
  const colSpacing = worldWidth / gridCols;
  const rowSpacing = worldHeight / gridRows;

  // Jitter equivalent to ±2px on a 1080×1920 frame
  const jitterX = (2.0 / 1080) * worldWidth;
  const jitterY = (2.0 / 1920) * worldHeight;

  const rng = mulberry32(FIXED_SEED);
  const cdf = buildLanguageCDF();
  const instances: WordInstance[] = [];

  for (let row = 0; row < gridRows; row++) {
    const v = (row + 0.5) / gridRows;
    const baseY = (0.5 - v) * worldHeight;
    for (let col = 0; col < gridCols; col++) {
      const l = lum[row * gridCols + col];
      if (l <= threshold) continue;

      const u = (col + 0.5) / gridCols;
      const baseX = (u - 0.5) * worldWidth;
      const jx = (rng() * 2 - 1) * jitterX;
      const jy = (rng() * 2 - 1) * jitterY;
      const seed = rng();
      const scale = 0.85 + rng() * 0.3;
      const langIndex = pickWeightedLanguage(cdf, rng());

      // Slight deterministic depth layering so close-up dolly feels three-dimensional
      const zLayer = (seed - 0.5) * 0.14 + (l - threshold) * 0.08;

      instances.push({
        x: baseX + jx - colSpacing * 0.08,
        y: baseY + jy,
        z: zLayer,
        u,
        v,
        lum: Math.min(1, Math.max(0, (l - threshold) / (1 - threshold))),
        scale,
        seed,
        langIndex,
      });
    }
  }

  // Enforce hard cap of 15,000 while remaining deterministic
  let finalInstances = instances;
  if (instances.length > 14950) {
    finalInstances = [...instances]
      .sort((a, b) => b.lum - a.lum || a.seed - b.seed)
      .slice(0, 14950);
  }

  const landmarks = estimateLandmarks(finalInstances, worldHeight);
  const featuredIndices = pickFeaturedIndices(finalInstances, landmarks);

  return {
    instances: finalInstances,
    count: finalInstances.length,
    gridCols,
    gridRows,
    threshold,
    worldWidth,
    worldHeight,
    rowSpacing,
    landmarks,
    featuredIndices,
    photoUrl,
  };
}
