import React from 'react';
import { LANGUAGES } from '../data/languages';
import type { HoveredWordInfo } from '../scene/WordField';

interface OverlaysProps {
  hoveredWord: HoveredWordInfo | null;
  selectedWord: HoveredWordInfo | null;
  isZoomed: boolean;
  hasInteracted: boolean;
  pointer: { x: number; y: number; active: boolean };
  isMuted: boolean;
  audioBlocked: boolean;
  stageW: number;
  stageH: number;
  onZoomOut: () => void;
  onToggleMute: () => void;
  onUnlockAudio: () => void;
}

export const Overlays: React.FC<OverlaysProps> = ({
  hoveredWord,
  selectedWord,
  isZoomed,
  hasInteracted,
  pointer,
  isMuted,
  audioBlocked,
  stageW,
  stageH,
  onZoomOut,
  onToggleMute,
  onUnlockAudio,
}) => {
  // Subtle hover pill (only when not showing the full card and not over top HUD buttons)
  const showHoverPill =
    hoveredWord &&
    hoveredWord.screenY > 56 &&
    (!selectedWord || hoveredWord.instanceIndex !== selectedWord.instanceIndex);

  const hoverX = hoveredWord
    ? Math.max(58, Math.min(Math.max(60, stageW - 58), hoveredWord.screenX))
    : 0;
  const hoverY = hoveredWord
    ? Math.max(54, Math.min(Math.max(80, stageH - 60), hoveredWord.screenY))
    : 0;

  const selectedLang = selectedWord ? LANGUAGES[
    LANGUAGES.findIndex((l) => l.name === selectedWord.langName && l.native === selectedWord.nativeText)
  ] : null;

  return (
    <>
      {/* Live 22px ring cursor */}
      <div
        className={`ring-cursor ${pointer.active ? 'is-active' : ''} ${isZoomed ? 'is-zoomed' : ''}`}
        style={{
          transform: `translate3d(${pointer.x}px, ${pointer.y}px, 0)`,
        }}
        aria-hidden="true"
      />

      {/* Lightweight italic pill while hovering any word */}
      {showHoverPill && hoveredWord ? (
        <div
          className="lang-pill is-visible"
          style={{
            left: `${hoverX}px`,
            top: `${hoverY}px`,
          }}
        >
          <span className="lang-pill-dot" aria-hidden="true" />
          {hoveredWord.langName}
        </div>
      ) : null}

      {/* Minimal top-right controls: Zoom out (when zoomed) + Sound toggle */}
      <div className="hud-controls">
        {isZoomed ? (
          <button
            type="button"
            className="hud-btn hud-btn-accent"
            onClick={(e) => {
              e.stopPropagation();
              onZoomOut();
            }}
            aria-label="Zoom out to full portrait"
          >
            Zoom out
          </button>
        ) : null}
        <button
          type="button"
          className="hud-btn"
          onClick={(e) => {
            e.stopPropagation();
            onToggleMute();
          }}
          aria-label={isMuted ? 'Unmute music' : 'Mute music'}
        >
          {isMuted ? 'Muted' : 'Sound'}
        </button>
      </div>

      {/* Tap-to-unmute pill when browser blocks autoplay with sound */}
      {audioBlocked && !isMuted ? (
        <button
          type="button"
          className="audio-hint"
          onClick={(e) => {
            e.stopPropagation();
            onUnlockAudio();
          }}
          aria-label="Enable background music"
        >
          ♪ tap for sound
        </button>
      ) : null}

      {/* Selected word floating reveal card when zoomed in */}
      {selectedWord && isZoomed ? (
        <div
          className="word-card-dock"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="word-card">
            <p
              className="word-card-native"
              dir={selectedLang?.rtl ? 'rtl' : 'ltr'}
              style={selectedLang ? { fontFamily: `${selectedLang.font}, "Noto Sans", sans-serif` } : undefined}
            >
              {selectedWord.nativeText}
            </p>
            <div className="word-card-meta">
              <span className="word-card-lang">{selectedWord.langName}</span>
              <span className="word-card-sep" aria-hidden="true">·</span>
              <span className="word-card-script">{selectedWord.script} script</span>
            </div>
            <button
              type="button"
              className="word-card-close"
              onClick={onZoomOut}
              aria-label="Zoom out to full portrait"
            >
              Tap to zoom out
            </button>
          </div>
        </div>
      ) : null}

      {/* Whisper-quiet bottom prompt before first interaction */}
      {!isZoomed && !hasInteracted ? (
        <div className="explore-hint" aria-hidden="true">
          tap any part of her to zoom in
        </div>
      ) : null}
    </>
  );
};
