import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { loadImage, resolvePhotoUrl, samplePhotoField } from './data/photoSample';
import { SceneCamera } from './scene/Camera';
import { PostFX } from './scene/PostFX';
import { buildGlyphAtlas, type HoveredWordInfo, WordField } from './scene/WordField';
import { Overlays } from './ui/Overlays';

const FULL_VIEW_Z = 4.35;
const ZOOM_VIEW_Z = 0.72;
const MIN_ZOOM_Z = 0.48;
const MAX_ZOOM_Z = 5.4;

declare global {
  interface Window {
    __forHer?: {
      zoomToIndex: (index: number) => void;
      zoomOut: () => void;
      getInfo: () => {
        ready: boolean;
        wordCount: number;
        gridCols: number;
        gridRows: number;
        threshold: number;
        renderedLanguages: number;
        isZoomed: boolean;
        selectedWord: string | null;
      };
    };
  }
}

export const App: React.FC = () => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [ready, setReady] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [stageSize, setStageSize] = useState({ w: 405, h: 720 });
  const [pointer, setPointer] = useState({ x: -100, y: -100, active: false });
  const [hoveredWord, setHoveredWord] = useState<HoveredWordInfo | null>(null);
  const [selectedWord, setSelectedWord] = useState<HoveredWordInfo | null>(null);
  const [isZoomed, setIsZoomed] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);

  // Engine refs
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const camRef = useRef<SceneCamera | null>(null);
  const fxRef = useRef<PostFX | null>(null);
  const fieldRef = useRef<WordField | null>(null);
  const stageSizeRef = useRef(stageSize);
  const renderedLangsRef = useRef(0);

  // Smooth camera spring targets & current state
  const camCurrRef = useRef({ x: 0, y: 0.08, z: FULL_VIEW_Z });
  const camGoalRef = useRef({ x: 0, y: 0.08, z: FULL_VIEW_Z });
  const homeRef = useRef({ x: 0, y: 0.08, z: FULL_VIEW_Z });

  // Pointer & drag interaction state
  const hoveredIdxRef = useRef<number>(-1);
  const selectedIdxRef = useRef<number>(-1);
  const isZoomedRef = useRef(false);
  const pointerDownRef = useRef<{ x: number; y: number; camX: number; camY: number; moved: boolean } | null>(null);
  const reducedMotionRef = useRef(
    typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false
  );

  useEffect(() => {
    stageSizeRef.current = stageSize;
  }, [stageSize]);

  const zoomOut = useCallback(() => {
    selectedIdxRef.current = -1;
    hoveredIdxRef.current = -1;
    isZoomedRef.current = false;
    setSelectedWord(null);
    setHoveredWord(null);
    setIsZoomed(false);
    camGoalRef.current = { ...homeRef.current };
  }, []);

  const zoomToWord = useCallback((word: HoveredWordInfo) => {
    selectedIdxRef.current = word.instanceIndex;
    isZoomedRef.current = true;
    setHasInteracted(true);
    setSelectedWord(word);
    setIsZoomed(true);
    camGoalRef.current = {
      x: word.worldX,
      y: word.worldY,
      z: ZOOM_VIEW_Z,
    };
  }, []);

  // Init WebGL scene, glyph atlas, and portrait word field
  useEffect(() => {
    let disposed = false;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    const init = async () => {
      const rect = stage.getBoundingClientRect();
      const w = Math.max(2, Math.round(rect.width));
      const h = Math.max(2, Math.round(rect.height));
      setStageSize({ w, h });
      stageSizeRef.current = { w, h };

      const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setSize(w, h, false);
      renderer.setClearColor(0x060403, 1);
      rendererRef.current = renderer;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x060403);
      sceneRef.current = scene;

      const sceneCam = new SceneCamera(w / h);
      camRef.current = sceneCam;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const fx = new PostFX(renderer, w * dpr, h * dpr);
      fxRef.current = fx;

      const photoUrl = resolvePhotoUrl();
      const [atlas, sampled, imgEl] = await Promise.all([
        buildGlyphAtlas(),
        samplePhotoField(photoUrl, 0),
        loadImage(photoUrl),
      ]);

      if (disposed) {
        atlas.texture.dispose();
        fx.dispose();
        renderer.dispose();
        return;
      }

      renderedLangsRef.current = atlas.renderedCount;
      const photoTex = new THREE.Texture(imgEl);
      photoTex.needsUpdate = true;

      const wordField = new WordField(sampled, atlas, photoTex);
      scene.add(wordField.group);
      fieldRef.current = wordField;

      // Center cleanly on her face filling the full 9:16 canvas
      const home = {
        x: sampled.landmarks.centroidX,
        y: sampled.landmarks.centroidY,
        z: FULL_VIEW_Z,
      };
      homeRef.current = home;
      camCurrRef.current = { ...home };
      camGoalRef.current = { ...home };

      sceneCam.update({ ...home, driftYaw: 0, driftPitch: 0 });
      wordField.update(0, 0, -1, -1);
      fx.render(scene, sceneCam.camera, {
        t: 0,
        bloomStrength: 0.78,
        grainAlpha: 0.055,
        scanlineAlpha: 0.02,
        warmTint: 0.28,
      });

      window.__forHer = {
        zoomToIndex: (idx: number) => {
          const safeIdx = Math.max(0, Math.min(sampled.count - 1, idx));
          const info = wordField.projectInstance(
            safeIdx,
            sceneCam.camera,
            stageSizeRef.current.w,
            stageSizeRef.current.h
          );
          if (info) {
            zoomToWord(info);
            // Snap immediately for deterministic inspection if requested
            camCurrRef.current = { ...camGoalRef.current };
          }
        },
        zoomOut: () => {
          zoomOut();
          camCurrRef.current = { ...homeRef.current };
        },
        getInfo: () => ({
          ready: true,
          wordCount: sampled.count,
          gridCols: sampled.gridCols,
          gridRows: sampled.gridRows,
          threshold: Number(sampled.threshold.toFixed(4)),
          renderedLanguages: atlas.renderedCount,
          isZoomed: isZoomedRef.current,
          selectedWord:
            selectedIdxRef.current >= 0
              ? wordField.projectInstance(
                  selectedIdxRef.current,
                  sceneCam.camera,
                  stageSizeRef.current.w,
                  stageSizeRef.current.h
                )?.langName ?? null
              : null,
        }),
      };

      console.info(
        `[for-her] Ready: ${sampled.count} words (${sampled.gridCols}x${sampled.gridRows}), ${atlas.renderedCount}/60 languages.`
      );
      setReady(true);
    };

    init().catch((err) => console.error('[for-her] Init failed:', err));

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nw = Math.max(2, Math.round(entry.contentRect.width));
      const nh = Math.max(2, Math.round(entry.contentRect.height));
      setStageSize({ w: nw, h: nh });
      stageSizeRef.current = { w: nw, h: nh };
      if (rendererRef.current && camRef.current && fxRef.current) {
        rendererRef.current.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
        rendererRef.current.setSize(nw, nh, false);
        camRef.current.resize(nw, nh);
        fxRef.current.resize(nw, nh);
      }
    });
    ro.observe(stage);

    return () => {
      disposed = true;
      ro.disconnect();
      fieldRef.current?.dispose();
      fxRef.current?.dispose();
      rendererRef.current?.dispose();
    };
  }, [zoomOut, zoomToWord]);

  // Escape key zooms back out
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isZoomedRef.current) {
        zoomOut();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomOut]);

  // Soft background music synced on load (with tap-to-enable fallback)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = 0.68;
    audio.loop = true;
    if (!isMuted) {
      void audio.play().then(() => setAudioBlocked(false)).catch(() => setAudioBlocked(true));
    }
  }, [isMuted]);

  // Smooth render loop with exponential camera damping
  useEffect(() => {
    if (!ready) return;
    let rafId = 0;
    let lastNow = performance.now();
    const startNow = lastNow;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const elapsed = (now - startNow) / 1000;

      const wordField = fieldRef.current;
      const sceneCam = camRef.current;
      const fx = fxRef.current;
      const scene = sceneRef.current;
      if (!wordField || !sceneCam || !fx || !scene) return;

      const curr = camCurrRef.current;
      const goal = camGoalRef.current;
      const ease = reducedMotionRef.current ? 1 : 1 - Math.exp(-dt * 5.8);
      curr.x += (goal.x - curr.x) * ease;
      curr.y += (goal.y - curr.y) * ease;
      curr.z += (goal.z - curr.z) * ease;

      // Normalized zoom detail: 0 = full portrait, 1 = zoomed in reading words
      const zoomDetail = Math.min(1, Math.max(0, (2.5 - curr.z) / (2.5 - 0.85)));

      // Subtle living drift only when viewing full portrait (steady when inspecting a word!)
      const driftAmp = reducedMotionRef.current ? 0 : 1 - zoomDetail;
      const driftYaw = Math.sin(elapsed * 0.36) * 0.018 * driftAmp;
      const driftPitch = Math.cos(elapsed * 0.27) * 0.012 * driftAmp;

      sceneCam.update({
        x: curr.x,
        y: curr.y,
        z: curr.z,
        driftYaw,
        driftPitch,
      });

      wordField.update(elapsed, zoomDetail, hoveredIdxRef.current, selectedIdxRef.current);

      fx.render(scene, sceneCam.camera, {
        t: elapsed,
        bloomStrength: 0.78 - zoomDetail * 0.22,
        grainAlpha: 0.052 - zoomDetail * 0.018,
        scanlineAlpha: 0.018 - zoomDetail * 0.008,
        warmTint: 0.32 + zoomDetail * 0.08,
      });
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [ready]);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    // Allow user gesture to unlock background music automatically
    if (audioBlocked && !isMuted && audioRef.current) {
      void audioRef.current.play().then(() => setAudioBlocked(false)).catch(() => undefined);
    }
    pointerDownRef.current = {
      x: e.clientX,
      y: e.clientY,
      camX: camGoalRef.current.x,
      camY: camGoalRef.current.y,
      moved: false,
    };
  }, [audioBlocked, isMuted]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setPointer({ x, y, active: true });

    const down = pointerDownRef.current;
    if (down && isZoomedRef.current) {
      const dx = e.clientX - down.x;
      const dy = e.clientY - down.y;
      if (Math.hypot(dx, dy) > 6) {
        down.moved = true;
        const field = fieldRef.current?.field;
        const visibleH = 2 * camGoalRef.current.z * Math.tan((22.5 * Math.PI) / 180);
        const worldPerPx = visibleH / Math.max(1, rect.height);
        const halfW = field ? field.worldWidth * 0.48 : 1.3;
        const halfH = field ? field.worldHeight * 0.48 : 2.0;
        camGoalRef.current.x = Math.max(-halfW, Math.min(halfW, down.camX - dx * worldPerPx));
        camGoalRef.current.y = Math.max(-halfH, Math.min(halfH, down.camY + dy * worldPerPx));
      }
      return;
    }

    // Hover word preview
    const wordField = fieldRef.current;
    const sceneCam = camRef.current;
    if (wordField && sceneCam) {
      const searchScale = camCurrRef.current.z > 2.2 ? 1.6 : 1.0;
      const picked = wordField.pickWordAtScreen(x, y, sceneCam.camera, rect.width, rect.height, searchScale);
      hoveredIdxRef.current = picked ? picked.instanceIndex : -1;
      setHoveredWord(picked);
    }
  }, []);

  const handlePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const down = pointerDownRef.current;
    pointerDownRef.current = null;
    if (!down || down.moved) return;

    const rect = stageRef.current?.getBoundingClientRect();
    const wordField = fieldRef.current;
    const sceneCam = camRef.current;
    if (!rect || !wordField || !sceneCam) return;

    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const searchScale = camCurrRef.current.z > 2.2 ? 2.4 : 1.3;
    const picked = wordField.pickWordAtScreen(x, y, sceneCam.camera, rect.width, rect.height, searchScale);

    if (picked) {
      // Clicking the same selected word again zooms smoothly back out
      if (isZoomedRef.current && selectedIdxRef.current === picked.instanceIndex) {
        zoomOut();
      } else {
        zoomToWord(picked);
      }
    } else if (isZoomedRef.current) {
      zoomOut();
    }
  }, [zoomOut, zoomToWord]);

  const handlePointerLeave = useCallback(() => {
    pointerDownRef.current = null;
    hoveredIdxRef.current = -1;
    setHoveredWord(null);
    setPointer((prev) => ({ ...prev, active: false }));
  }, []);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    const wordField = fieldRef.current;
    const sceneCam = camRef.current;
    if (!rect || !wordField || !sceneCam) return;

    const nextZ = Math.max(MIN_ZOOM_Z, Math.min(MAX_ZOOM_Z, camGoalRef.current.z + e.deltaY * 0.0028));
    camGoalRef.current.z = nextZ;

    if (nextZ < 2.2) {
      isZoomedRef.current = true;
      setIsZoomed(true);
      setHasInteracted(true);
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const picked = wordField.pickWordAtScreen(x, y, sceneCam.camera, rect.width, rect.height, 1.4);
      if (picked && e.deltaY < 0 && selectedIdxRef.current < 0) {
        selectedIdxRef.current = picked.instanceIndex;
        setSelectedWord(picked);
        camGoalRef.current.x = picked.worldX;
        camGoalRef.current.y = picked.worldY;
      }
    } else if (nextZ >= 3.2) {
      zoomOut();
    }
  }, [zoomOut]);

  const handleToggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    const audio = audioRef.current;
    if (audio) {
      audio.muted = nextMuted;
      if (!nextMuted) {
        void audio.play().then(() => setAudioBlocked(false)).catch(() => setAudioBlocked(true));
      }
    }
  }, [isMuted]);

  const handleUnlockAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = false;
    setIsMuted(false);
    void audio.play().then(() => setAudioBlocked(false)).catch(() => undefined);
  }, []);

  return (
    <main className="app-shell">
      <div
        ref={stageRef}
        className={`stage ${isZoomed ? 'is-zoomed' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onWheel={handleWheel}
      >
        <canvas
          ref={canvasRef}
          className="webgl-canvas"
          aria-label="Portrait composed of I love you in 60 languages. Click any spot to zoom in and see the language."
        />

        <Overlays
          hoveredWord={hoveredWord}
          selectedWord={selectedWord}
          isZoomed={isZoomed}
          hasInteracted={hasInteracted}
          pointer={pointer}
          isMuted={isMuted}
          audioBlocked={audioBlocked}
          stageW={stageSize.w}
          stageH={stageSize.h}
          onZoomOut={zoomOut}
          onToggleMute={handleToggleMute}
          onUnlockAudio={handleUnlockAudio}
        />

        <div className={`loading-veil ${ready ? 'is-done' : ''}`} aria-hidden={ready} />

        <audio ref={audioRef} src="./assets/bgm.mp3" preload="auto" playsInline loop />
      </div>
    </main>
  );
};
