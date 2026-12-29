import React, { useEffect, useRef, useState } from 'react';
import {
  SUBTITLE_COLOR_PALETTES,
  SUBTITLE_FONT_OPTIONS,
  VideoExportConfig,
} from '../engine/VideoExportEngine';

import { findSyncedWordIndex, WordTiming } from '../engine/SubtitleSyncEngine';

interface ViralSubtitleOverlayProps {
  text: string;
  config: VideoExportConfig;
  wordTimings?: WordTiming[];
  audioStartPerfMs?: number;
  audioDurationSec?: number;
  audioSynced?: boolean;
}

export const ViralSubtitleOverlay: React.FC<ViralSubtitleOverlayProps> = ({
  text,
  config,
  wordTimings,
  audioStartPerfMs,
  audioDurationSec,
  audioSynced,
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);
  const startRef = useRef<number>(performance.now());
  const prevKeyRef = useRef<string>('');

  const useExactSync = Boolean(
    config.subtitleExactSync &&
      audioSynced &&
      wordTimings &&
      wordTimings.length > 0 &&
      typeof audioStartPerfMs === 'number',
  );

  useEffect(() => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const syncKey = `${trimmed}|${audioSynced ? audioStartPerfMs ?? 0 : 'free'}`;
    if (syncKey !== prevKeyRef.current) {
      prevKeyRef.current = syncKey;
      startRef.current = useExactSync && typeof audioStartPerfMs === 'number' ? audioStartPerfMs : performance.now();
      setElapsedSec(Math.max(0, (performance.now() - startRef.current) / 1000));
    }
    let rafId = 0;
    let lastTick = 0;
    const tickInterval = useExactSync ? 50 : 66;
    const tick = (now: number) => {
      const baseMs = useExactSync && typeof audioStartPerfMs === 'number' ? audioStartPerfMs : startRef.current;
      const nextElapsed = Math.max(0, (now - baseMs) / 1000);
      if (now - lastTick >= tickInterval) {
        lastTick = now;
        setElapsedSec(nextElapsed);
      }
      if (typeof audioDurationSec === 'number' && Number.isFinite(audioDurationSec) && nextElapsed > audioDurationSec + 0.2) {
        rafId = 0;
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [text, audioStartPerfMs, audioSynced, useExactSync, audioDurationSec]);

  const trimmed = text.trim();
  if (!trimmed) return null;

  const fontOpt =
    SUBTITLE_FONT_OPTIONS.find((f) => f.id === config.subtitleFont) ||
    SUBTITLE_FONT_OPTIONS[0];
  const paletteOpt =
    SUBTITLE_COLOR_PALETTES.find((p) => p.id === config.subtitleColorPalette) ||
    SUBTITLE_COLOR_PALETTES[0];
  const colors = paletteOpt.colors.length > 0 ? paletteOpt.colors : ['#FFE600'];

  const displayText = config.subtitleUppercase ? trimmed.toUpperCase() : trimmed;
  const words = displayText
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 0);
  if (words.length === 0) return null;

  let lineHash = 0;
  for (let i = 0; i < trimmed.length; i++) {
    lineHash = ((lineHash << 5) - lineHash + trimmed.charCodeAt(i)) | 0;
  }
  lineHash = Math.abs(lineHash);

  if (typeof audioDurationSec === 'number' && Number.isFinite(audioDurationSec) && elapsedSec > audioDurationSec + 0.14) {
    return null;
  }

  let wordIdx = 0;
  let wordPhase = 0;
  if (useExactSync && wordTimings && wordTimings.length === words.length) {
    const lookup = findSyncedWordIndex(wordTimings, elapsedSec);
    if (!lookup.active && elapsedSec > 0.25) {
      return null;
    }
    wordIdx = Math.max(0, Math.min(words.length - 1, lookup.idx));
    const activeStart = wordTimings[wordIdx].startSec;
    wordPhase = lookup.active ? Math.max(0, Math.min(1, (elapsedSec - activeStart) / 0.14)) * 0.4 : 0.35;
  } else {
    const speed = Math.max(1.2, Math.min(8.5, (config.subtitleWordSpeed || 2.8) * 1.6));
    const wordFloat = Math.max(0, elapsedSec) * speed;
    if (typeof audioDurationSec !== 'number' && wordFloat > words.length + 0.6) {
      return null;
    }
    wordIdx = Math.min(words.length - 1, Math.floor(wordFloat));
    wordPhase = wordFloat - Math.floor(wordFloat);
  }

  // Elastic viral pop-in bounce curve matching VideoExportEngine
  let popScale = 1.0;
  if (wordPhase < 0.16) {
    const t = wordPhase / 0.16;
    popScale = 0.58 + (1.18 - 0.58) * (1 - Math.pow(1 - t, 3));
  } else if (wordPhase < 0.34) {
    const t = (wordPhase - 0.16) / 0.18;
    popScale = 1.18 - 0.18 * (1 - Math.pow(1 - t, 2));
  }

  const baseSize = Math.max(28, Math.min(140, config.subtitleFontSize || 78));
  const strokePx = Math.max(2, Math.round((config.subtitleStrokeWidth || 10) * 0.9));

  // Responsive sizing scaled relative to viewport so it looks big & viral without overlapping HUD panels
  const responsiveFontSize = `clamp(28px, ${((baseSize / 1080) * 100).toFixed(2)}vh, ${Math.round(baseSize * 1.15)}px)`;
  const posClass =
    config.subtitlePosition === 'top'
      ? 'top-[22vh]'
      : config.subtitlePosition === 'bottom'
        ? 'bottom-[260px] max-md:bottom-[220px]'
        : 'top-[52%] -translate-y-1/2';

  if (config.subtitleDisplayStyle === 'single_word') {
    const activeWord = words[wordIdx];
    const activeColor = colors[(wordIdx + lineHash) % colors.length];
    const tiltDeg = (wordIdx + lineHash) % 3 === 0 ? -3.0 : (wordIdx + lineHash) % 3 === 1 ? 2.5 : 0;

    return (
      <div
        aria-live="off"
        className={`pointer-events-none fixed left-1/2 z-40 w-[92vw] -translate-x-1/2 flex items-center justify-center text-center select-none ${posClass}`}
      >
        <span
          style={{
            fontFamily: fontOpt.canvasFont,
            fontWeight: fontOpt.weight,
            fontSize: responsiveFontSize,
            color: activeColor,
            WebkitTextStroke: `${strokePx}px #050505`,
            paintOrder: 'stroke fill',
            transform: `rotate(${tiltDeg}deg) scale(${popScale.toFixed(3)})`,
            textShadow: `0 6px 20px rgba(0, 0, 0, 0.96), 0 0 14px ${activeColor}`,
            lineHeight: 1.05,
          }}
          className="inline-block tracking-wide break-words max-w-full"
        >
          {activeWord}
        </span>
      </div>
    );
  }

  if (config.subtitleDisplayStyle === 'word_pop_2_3') {
    const chunkSize = 3;
    const groupStart = Math.floor(wordIdx / chunkSize) * chunkSize;
    const group = words.slice(groupStart, groupStart + chunkSize);
    const groupFontSize = `clamp(22px, ${(((baseSize * 0.72) / 1080) * 100).toFixed(2)}vh, ${Math.round(baseSize * 0.85)}px)`;

    return (
      <div
        aria-live="off"
        className={`pointer-events-none fixed left-1/2 z-40 w-[92vw] -translate-x-1/2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-center select-none ${posClass}`}
      >
        {group.map((wTok, g) => {
          const globalIdx = groupStart + g;
          const isActive = globalIdx === wordIdx;
          const fillColor = isActive ? colors[(globalIdx + lineHash) % colors.length] : '#FFFFFF';
          return (
            <span
              key={`${globalIdx}-${wTok}`}
              style={{
                fontFamily: fontOpt.canvasFont,
                fontWeight: fontOpt.weight,
                fontSize: groupFontSize,
                color: fillColor,
                WebkitTextStroke: `${Math.max(2, Math.round(strokePx * 0.85))}px #050505`,
                paintOrder: 'stroke fill',
                transform: isActive ? `scale(${(popScale * 1.06).toFixed(3)})` : 'scale(1)',
                textShadow: isActive
                  ? `0 5px 16px rgba(0, 0, 0, 0.94), 0 0 10px ${fillColor}`
                  : '0 4px 12px rgba(0, 0, 0, 0.92)',
                lineHeight: 1.08,
              }}
              className="inline-block"
            >
              {wTok}
            </span>
          );
        })}
      </div>
    );
  }

  // classic_bar mode on live screen using selected font, size & palette accent
  const accentColor = colors[lineHash % colors.length];
  return (
    <div
      aria-live="off"
      className={`pointer-events-none fixed left-1/2 z-40 max-w-[90vw] -translate-x-1/2 rounded-xl border-2 px-5 py-2.5 text-center shadow-2xl select-none ${posClass}`}
      style={{
        backgroundColor: 'rgba(10, 8, 6, 0.84)',
        borderColor: accentColor,
      }}
    >
      <p
        style={{
          fontFamily: fontOpt.canvasFont,
          fontWeight: fontOpt.weight,
          fontSize: `clamp(16px, ${(((baseSize * 0.34) / 1080) * 100).toFixed(2)}vh, 42px)`,
          color: '#FFFFFF',
          lineHeight: 1.25,
        }}
      >
        {displayText}
      </p>
    </div>
  );
};
