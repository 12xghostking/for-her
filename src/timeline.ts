export const TOTAL_DURATION = 15.5;
export const DISPLAY_WORD_COUNT = 14442;

export interface BeatDef {
  id: string;
  start: number;
  end: number;
  overlayText: string | null;
  overlaySubtle?: boolean;
}

export const BEATS: BeatDef[] = [
  {
    id: 'opening',
    start: 0.0,
    end: 1.3,
    overlayText: 'before 2026 ends, he sent me this',
    overlaySubtle: false,
  },
  {
    id: 'macro',
    start: 1.3,
    end: 2.7,
    overlayText: 'one love',
    overlaySubtle: true,
  },
  {
    id: 'dolly-out',
    start: 2.7,
    end: 4.1,
    overlayText: 'one love, every language',
    overlaySubtle: false,
  },
  {
    id: 'lock',
    start: 4.1,
    end: 5.5,
    overlayText: 'until it became you',
    overlaySubtle: false,
  },
  {
    id: 'hold',
    start: 5.5,
    end: 8.3,
    overlayText: null,
  },
  {
    id: 'glow',
    start: 8.3,
    end: 11.3,
    overlayText: null,
  },
  {
    id: 'finale',
    start: 11.3,
    end: 15.5,
    overlayText: null,
  },
];

export interface CodeLineDef {
  number: number;
  text: string;
  segments: Array<{ start: number; end: number; fromChar: number; toChar: number }>;
}

export const CODE_LINES: CodeLineDef[] = [
  {
    number: 1,
    text: 'const love = light("I love you")',
    segments: [{ start: 0.15, end: 1.25, fromChar: 0, toChar: 32 }],
  },
  {
    number: 2,
    text: 'const wall = repeat(love, 60)',
    segments: [{ start: 1.38, end: 2.55, fromChar: 0, toChar: 29 }],
  },
  {
    number: 3,
    text: 'const words = sample(photo, 14084)',
    segments: [{ start: 2.78, end: 3.98, fromChar: 0, toChar: 34 }],
  },
  {
    number: 4,
    text: 'face.render(words).lock()',
    segments: [{ start: 4.18, end: 5.36, fromChar: 0, toChar: 25 }],
  },
  {
    number: 5,
    text: 'touch(eyes, smile, pearl).glow()',
    segments: [
      { start: 5.75, end: 7.95, fromChar: 0, toChar: 11 }, // "touch(eyes,"
      { start: 8.45, end: 10.65, fromChar: 11, toChar: 32 }, // " smile, pearl).glow()"
    ],
  },
  {
    number: 6,
    text: 'send(herLink)',
    segments: [{ start: 11.55, end: 13.05, fromChar: 0, toChar: 13 }],
  },
];

export interface TimelineState {
  t: number;
  progress: number;
  beat: BeatDef;
  overlayText: string | null;
  overlaySubtle: boolean;
  overlayOpacity: number;
  /** Center glowing "I love you" word during 0.0-1.3s */
  openingWordOpacity: number;
  openingWordScale: number;
  /** Black fade curtain for seamless loop start/end */
  blackCurtainOpacity: number;
  /** Word field visibility 0..1 */
  fieldOpacity: number;
  /** Field reveal progress 0..1 (grows from bright center out) */
  revealProgress: number;
  /** Camera dolly z between 1.2 and 6.0 */
  cameraZ: number;
  /** Camera drift angles in radians (1-2 deg max) */
  driftYaw: number;
  driftPitch: number;
  /** Shallow DOF softness during macro close-up */
  dofAmount: number;
  /** Global warm tint 0 = neutral, 0.4 = amber, 0.75 = rose-amber */
  warmTint: number;
  /** Extra rose blush on eyes, cheeks, smile, pearl */
  roseGlow: number;
  /** Additive bloom strength multiplier */
  bloomStrength: number;
  /** Film grain alpha (base 0.06, heavier during hold 5.5-8.3s) */
  grainAlpha: number;
  /** Scanline shimmer intensity */
  scanlineAlpha: number;
  /** Gentle breathing pulse in finale */
  pulse: number;
  /** Live counter shown in editor */
  counterValue: number;
  /** Currently typed slices for each of the 6 lines */
  typedLines: string[];
  activeLineIndex: number;
  /** Auto-cycled showcase pill index (0..3) every 2.2s, or -1 if hidden */
  showcaseSlot: number;
}

export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const u = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return u * u * (3 - 2 * u);
}

export function easeInOutCubic(x: number): number {
  const u = clamp01(x);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

export function easeOutCubic(x: number): number {
  const u = clamp01(x);
  return 1 - Math.pow(1 - u, 3);
}

export function lerp(a: number, b: number, f: number): number {
  return a + (b - a) * f;
}

export function evaluateTimeline(rawT: number, actualWordCount = DISPLAY_WORD_COUNT): TimelineState {
  const t = ((rawT % TOTAL_DURATION) + TOTAL_DURATION) % TOTAL_DURATION;
  const progress = t / TOTAL_DURATION;

  let beat = BEATS[BEATS.length - 1];
  for (let i = 0; i < BEATS.length; i++) {
    if (t >= BEATS[i].start && t < BEATS[i].end) {
      beat = BEATS[i];
      break;
    }
  }

  // Overlay card crossfade envelope (300ms edges)
  let overlayOpacity = 0;
  if (beat.overlayText) {
    const fadeIn = smoothstep(beat.start + 0.04, beat.start + 0.34, t);
    const fadeOut = 1 - smoothstep(beat.end - 0.3, beat.end, t);
    overlayOpacity = fadeIn * fadeOut;
  }

  // Opening "I love you" glowing light-turn-on (0.0 - 1.3s)
  const openingIn = smoothstep(0.18, 0.72, t);
  const openingOut = 1 - smoothstep(1.16, 1.3, t);
  const openingWordOpacity = t < 1.34 ? openingIn * openingOut : 0;
  const openingWordScale = lerp(0.92, 1.02, easeOutCubic(clamp01((t - 0.1) / 1.2)));

  // Seamless black curtain at start & tail end
  const startBlack = 1 - smoothstep(0.0, 0.22, t);
  const endBlack = smoothstep(14.65, 15.5, t);
  const blackCurtainOpacity = Math.max(startBlack * 0.92, endBlack);

  // Field visibility: cuts in sharply at 1.3s right inside the wall
  const fieldOpacity = t < 1.28 ? 0 : smoothstep(1.28, 1.46, t);

  // Word density reveal across beats 2-4
  let revealProgress = 1;
  if (t < 1.3) {
    revealProgress = 0.01;
  } else if (t < 2.7) {
    revealProgress = lerp(0.08, 0.42, easeOutCubic((t - 1.3) / 1.4));
  } else if (t < 4.1) {
    revealProgress = lerp(0.42, 0.94, easeInOutCubic((t - 2.7) / 1.4));
  } else if (t < 5.5) {
    revealProgress = lerp(0.94, 1.0, easeOutCubic((t - 4.1) / 1.4));
  }

  // Camera dolly z ∈ [1.2, 6.0] — NEVER orbits
  let cameraZ = 5.4;
  if (t < 1.3) {
    cameraZ = 1.22;
  } else if (t < 2.7) {
    // Full-bleed close-up inside the word wall
    cameraZ = lerp(1.22, 1.42, easeOutCubic((t - 1.3) / 1.4));
  } else if (t < 4.1) {
    // Slow dolly out, cubic ease-in-out
    cameraZ = lerp(1.42, 5.88, easeInOutCubic((t - 2.7) / 1.4));
  } else if (t < 5.5) {
    // Lock into portrait framing
    cameraZ = lerp(5.88, 4.95, easeInOutCubic((t - 4.1) / 1.4));
  } else if (t < 8.3) {
    // Hold on face, gentle breath forward
    cameraZ = lerp(4.95, 4.48, easeInOutCubic((t - 5.5) / 2.8));
  } else if (t < 11.3) {
    // Pull out into glowing mass, then push slowly back in
    const u = (t - 8.3) / 3.0;
    if (u < 0.46) {
      cameraZ = lerp(4.48, 5.72, easeInOutCubic(u / 0.46));
    } else {
      cameraZ = lerp(5.72, 3.65, easeInOutCubic((u - 0.46) / 0.54));
    }
  } else {
    // Close push-in on face made of words, comfortably framed above the code editor
    cameraZ = lerp(3.75, 3.12, easeInOutCubic((t - 11.3) / 4.2));
  }

  // Gentle 1-2 degree drift (max ±0.032 rad ≈ 1.8 deg)
  const driftYaw = Math.sin(t * 0.42 + 0.3) * 0.022;
  const driftPitch = Math.cos(t * 0.31 - 0.2) * 0.015;

  // Shallow depth softness during 1.3 - 2.7s macro wall cut
  const dofAmount =
    t >= 1.3 && t < 3.4
      ? (1 - smoothstep(2.45, 3.35, t)) * smoothstep(1.25, 1.45, t)
      : 0;

  // Warm tint shifts neutral (0) -> amber (0.4) -> rose-amber (0.75)
  let warmTint = 0;
  if (t < 2.7) {
    warmTint = lerp(0.0, 0.16, smoothstep(0.5, 2.7, t));
  } else if (t < 6.2) {
    warmTint = lerp(0.16, 0.4, smoothstep(2.7, 6.2, t));
  } else if (t < 11.3) {
    warmTint = lerp(0.4, 0.75, smoothstep(6.2, 10.8, t));
  } else {
    warmTint = lerp(0.75, 0.62, smoothstep(11.3, 15.0, t));
  }

  // Rose cheek/lips/pearl bloom during line 5 completion (8.3 - 11.3s) and lingering into finale
  const roseGlow =
    smoothstep(8.2, 9.8, t) * (1 - 0.28 * smoothstep(12.6, 15.2, t));

  // Additive bloom strength (stronger during glow mass and finale pulse)
  const pulse =
    t >= 11.0 ? 0.5 + 0.5 * Math.sin((t - 11.0) * 2.1) : 0.25 + 0.1 * Math.sin(t * 1.4);
  const bloomStrength =
    t < 1.3
      ? 0.9
      : t < 5.5
      ? 0.72
      : t < 8.3
      ? 0.68
      : t < 11.3
      ? lerp(0.75, 1.02, smoothstep(8.3, 9.7, t))
      : 0.8 + 0.14 * pulse;

  // Heavy grain during 5.5-8.3s hold
  const holdGrain = smoothstep(5.2, 5.7, t) * (1 - smoothstep(8.0, 8.6, t));
  const grainAlpha = 0.055 + 0.05 * holdGrain;
  const scanlineAlpha = 0.02 + 0.008 * holdGrain;

  // Counter animation: 70 -> 4,241 -> 14,084 -> 14,442 (scaled proportionally only if dramatically lower)
  const targetScale =
    actualWordCount >= 11000 ? 1 : actualWordCount / DISPLAY_WORD_COUNT;
  let counterValue = 0;
  if (t < 1.3) {
    counterValue = Math.round(lerp(1, 70, easeOutCubic(t / 1.3)));
  } else if (t < 2.7) {
    counterValue = Math.round(lerp(70, 4241, easeOutCubic((t - 1.3) / 1.4)));
  } else if (t < 4.1) {
    counterValue = Math.round(lerp(4241, 14084, easeInOutCubic((t - 2.7) / 1.4)));
  } else if (t < 5.5) {
    counterValue = Math.round(lerp(14084, 14442, easeOutCubic((t - 4.1) / 1.4)));
  } else {
    counterValue = 14442;
  }
  counterValue = Math.max(1, Math.round(counterValue * targetScale));

  // Typing progress for each code line
  let activeLineIndex = 0;
  const typedLines = CODE_LINES.map((line, idx) => {
    let chars = 0;
    for (const seg of line.segments) {
      if (t >= seg.end) {
        chars = seg.toChar;
        activeLineIndex = idx;
      } else if (t >= seg.start) {
        const u = clamp01((t - seg.start) / Math.max(0.01, seg.end - seg.start));
        chars = Math.max(chars, Math.round(lerp(seg.fromChar, seg.toChar, u)));
        activeLineIndex = idx;
      }
    }
    return line.text.slice(0, chars);
  });

  // Auto-cycle 4 seeded words every 2.2s (visible from 7.8s onward in live view, or always during capture after 1.6s)
  const showcaseSlot = t >= 1.6 ? Math.floor((t - 1.6) / 2.2) % 4 : -1;

  return {
    t,
    progress,
    beat,
    overlayText: beat.overlayText,
    overlaySubtle: Boolean(beat.overlaySubtle),
    overlayOpacity,
    openingWordOpacity,
    openingWordScale,
    blackCurtainOpacity,
    fieldOpacity,
    revealProgress,
    cameraZ,
    driftYaw,
    driftPitch,
    dofAmount,
    warmTint,
    roseGlow,
    bloomStrength,
    grainAlpha,
    scanlineAlpha,
    pulse,
    counterValue,
    typedLines,
    activeLineIndex,
    showcaseSlot,
  };
}
