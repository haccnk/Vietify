import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../../audio/AudioEngine';
import { micStudioEngine } from '../../audio/MicStudioEngine';
import {
  computePitchDeltaSemitones,
  detectPitchYin,
  midiToNoteName,
} from '../../audio/pitchDetector';
import { useGlassThemeStore } from '../../store/useGlassThemeStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { karaokeScoringSession, useKaraokeStore } from '../../store/useKaraokeStore';
import { KaraokePitchContour } from '../../types/music';
import { deriveCrystalThemeFromPalette } from '../../utils/colorExtractor';

interface PitchHighwayCanvasProps {
  activeLineIndex: number;
  lyricOffsetMs: number;
}

interface TrailSample {
  timeMs: number;
  voiced: boolean;
  userMidi: number;
  refVoiced: boolean;
  refMidi: number;
  delta: number;
}

const PAST_MS = 2200;
const FUTURE_MS = 4800;
const RELATIVE_MAX_SEMITONES = 5.5;
const MELODY_MAX_SEMITONES = 10.5;

function sampleContourAtTime(
  contour: KaraokePitchContour | null,
  timeMs: number,
  pitchSemitones: number
): { voiced: boolean; midi: number } {
  if (!contour || contour.points.length === 0 || timeMs < 0) {
    return { voiced: false, midi: 0 };
  }
  const exactIdx = timeMs / contour.hopMs;
  const i0 = Math.floor(exactIdx);
  const i1 = Math.ceil(exactIdx);
  const frac = exactIdx - i0;

  if (i0 < 0 || i0 >= contour.points.length) {
    return { voiced: false, midi: 0 };
  }

  const p0 = contour.points[i0];
  const p1 = i1 < contour.points.length ? contour.points[i1] : null;
  if (p0?.voiced && p0.midi > 0 && p1?.voiced && p1.midi > 0 && Math.abs(p1.midi - p0.midi) <= 4.0) {
    return {
      voiced: true,
      midi: p0.midi + (p1.midi - p0.midi) * frac + pitchSemitones,
    };
  }

  const nearestIdx = Math.round(exactIdx);
  const pt =
    nearestIdx >= 0 && nearestIdx < contour.points.length ? contour.points[nearestIdx] : null;
  if (!pt || !pt.voiced || pt.midi <= 0) {
    return { voiced: false, midi: 0 };
  }
  return { voiced: true, midi: pt.midi + pitchSemitones };
}

function sampleRefWithTolerance(
  contour: KaraokePitchContour | null,
  timeMs: number,
  pitchSemitones: number,
  maxWindowMs = 130
): { voiced: boolean; midi: number } {
  const exact = sampleContourAtTime(contour, timeMs, pitchSemitones);
  if (exact.voiced || !contour || contour.points.length === 0 || timeMs < 0) {
    return exact;
  }
  const centerIdx = Math.round(timeMs / contour.hopMs);
  const offsetSteps = [1, -1, 2, -2, 3, -3];
  for (const step of offsetSteps) {
    if (Math.abs(step * contour.hopMs) > maxWindowMs) continue;
    const idx = centerIdx + step;
    if (idx < 0 || idx >= contour.points.length) continue;
    const pt = contour.points[idx];
    if (pt?.voiced && pt.midi > 0) {
      return { voiced: true, midi: pt.midi + pitchSemitones };
    }
  }
  return { voiced: false, midi: 0 };
}

function drawRoundedSegment(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  height: number,
  radius: number
): void {
  const w = Math.max(2, x2 - x1);
  const h = height;
  const r = Math.min(radius, h / 2, w / 2);
  const top = y - h / 2;
  ctx.beginPath();
  ctx.roundRect(x1, top, w, h, r);
  ctx.fill();
}

function hexAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(56, 189, 248, ${alpha})`;
  const v = parseInt(m[1], 16);
  return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${alpha})`;
}

export const PitchHighwayCanvas: React.FC<PitchHighwayCanvasProps> = ({
  activeLineIndex,
  lyricOffsetMs,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeLineRef = useRef(activeLineIndex);
  const lyricOffsetRef = useRef(lyricOffsetMs);
  activeLineRef.current = activeLineIndex;
  lyricOffsetRef.current = lyricOffsetMs;

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = container.clientWidth || 720;
    let height = container.clientHeight || 136;

    const resize = () => {
      width = Math.max(320, container.clientWidth || 720);
      height = Math.max(110, container.clientHeight || 136);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const trail: TrailSample[] = [];
    const fallbackRefBuf = new Float32Array(new ArrayBuffer(2048 * 4));
    let smoothedDelta = 0;
    let smoothedUserMidi = 0;
    let lastUiPushAt = 0;
    let lastRecordedTimeMs = -9999;
    let lastCurMs = 0;
    let unvoicedSincePerfMs = 0;
    let lastTrackId = '';
    let rafId = 0;

    const draw = () => {
      const kState = useKaraokeStore.getState();
      const pState = usePlayerStore.getState();
      const gState = useGlassThemeStore.getState();
      const isFrost = gState.glassTheme === 'frost';
      const crystal = deriveCrystalThemeFromPalette(pState.ambientPalette);
      const accentHex = isFrost ? crystal.accentFrostHex : crystal.accentDarkHex;

      const deltaColor = (absDelta: number, delta: number): string => {
        if (absDelta <= 0.65) return isFrost ? '#059669' : '#34D399';
        if (delta > 0) return isFrost ? '#E11D48' : '#FB7185';
        return isFrost ? '#0284C7' : '#60A5FA';
      };

      const trackId = pState.currentTrack?.id || '';
      const lang = pState.settings.language;

      if (trackId !== lastTrackId) {
        trail.length = 0;
        smoothedDelta = 0;
        smoothedUserMidi = 0;
        lastRecordedTimeMs = -9999;
        lastCurMs = 0;
        unvoicedSincePerfMs = 0;
        lastTrackId = trackId;
      }

      const timeSnap = audioEngine.getCurrentSnapshot();
      const curMs = timeSnap.currentTimeMs;

      if (curMs < lastCurMs - 150 || Math.abs(curMs - lastCurMs) > 1500) {
        for (let i = trail.length - 1; i >= 0; i--) {
          if (trail[i].timeMs > curMs) {
            trail.splice(i, 1);
          }
        }
        if (Math.abs(curMs - lastCurMs) > 1500) {
          trail.length = 0;
        }
        smoothedDelta = 0;
        smoothedUserMidi = 0;
        lastRecordedTimeMs = curMs - 50;
        karaokeScoringSession.notifySeek();
      }
      lastCurMs = curMs;
      const playheadX = Math.round(width * 0.28);
      const pxPerMs = width / (PAST_MS + FUTURE_MS);
      const yCenter = Math.round(height * 0.5);

      const contour =
        kState.pitchContour && kState.pitchContour.trackId === trackId
          ? kState.pitchContour
          : null;

      const refNow = sampleContourAtTime(contour, curMs, kState.pitchSemitones);
      let refFallback = refNow;
      if (!contour && !kState.aiSeparating && kState.activeBeat === null) {
        const refTd = audioEngine.getReferenceVocalTimeDomain(fallbackRefBuf);
        if (refTd.ok) {
          const det = detectPitchYin(fallbackRefBuf, refTd.sampleRate, {
            minFreq: 110,
            maxFreq: 950,
            threshold: 0.17,
            rmsThreshold: 0.014,
          });
          if (det.voiced && det.midi > 0) {
            refFallback = { voiced: true, midi: det.midi + kState.pitchSemitones };
          }
        }
      }
      const refForUser = contour
        ? sampleRefWithTolerance(contour, curMs, kState.pitchSemitones, 130)
        : refFallback;

      const micState = kState.micEnabled ? micStudioEngine.sampleMicState() : null;
      const userVoiced = Boolean(micState?.voiced && micState.midi > 0);
      const userMidi = micState?.midi ?? 0;

      const shouldSample =
        Math.abs(curMs - lastRecordedTimeMs) >= 18 &&
        (pState.isPlaying || userVoiced);

      const rawDelta =
        userVoiced && refForUser.voiced
          ? computePitchDeltaSemitones(userMidi, refForUser.midi, kState.octaveSmart)
          : 0;

      if (shouldSample) {
        lastRecordedTimeMs = curMs;
        trail.push({
          timeMs: curMs,
          voiced: userVoiced,
          userMidi,
          refVoiced: refForUser.voiced,
          refMidi: refForUser.midi,
          delta: rawDelta,
        });
        while (trail.length > 0 && curMs - trail[0].timeMs > PAST_MS + 600) {
          trail.shift();
        }

        if (kState.micEnabled && pState.isPlaying) {
          const live = karaokeScoringSession.recordFrame({
            timeMs: curMs + lyricOffsetRef.current,
            lineIndex: activeLineRef.current,
            refVoiced: refForUser.voiced,
            refMidi: refForUser.midi,
            userVoiced,
            userMidi,
            octaveSmart: kState.octaveSmart,
          });

          const now = performance.now();
          if (now - lastUiPushAt >= 140 || live.emittedLineJudgement) {
            lastUiPushAt = now;
            kState.pushLiveScoreSnapshot(live);
          }
        }
      }

      if (userVoiced) {
        unvoicedSincePerfMs = 0;
        if (refForUser.voiced) {
          smoothedDelta =
            smoothedDelta === 0 ? rawDelta : smoothedDelta + (rawDelta - smoothedDelta) * 0.35;
        } else {
          smoothedDelta *= 0.82;
          if (Math.abs(smoothedDelta) < 0.05) smoothedDelta = 0;
        }
        smoothedUserMidi =
          smoothedUserMidi === 0
            ? userMidi
            : smoothedUserMidi + (userMidi - smoothedUserMidi) * 0.35;
      } else {
        const nowPerf = performance.now();
        if (unvoicedSincePerfMs === 0) {
          unvoicedSincePerfMs = nowPerf;
        } else if (nowPerf - unvoicedSincePerfMs > 180) {
          smoothedDelta = 0;
          smoothedUserMidi = 0;
        }
      }

      // Clear & Adaptive Crystal Grid
      ctx.clearRect(0, 0, width, height);

      const bgGrad = ctx.createLinearGradient(0, 0, width, 0);
      bgGrad.addColorStop(0, isFrost ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.02)');
      bgGrad.addColorStop(0.28, hexAlpha(accentHex, isFrost ? 0.1 : 0.09));
      bgGrad.addColorStop(1, isFrost ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.015)');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      const isRelative = kState.pitchLaneMode === 'relative';
      const maxSpan = isRelative ? RELATIVE_MAX_SEMITONES : MELODY_MAX_SEMITONES;
      const halfHeightSpan = height * 0.41;
      const yForOffset = (semiOffset: number) => {
        const clamped = Math.max(-maxSpan, Math.min(maxSpan, semiOffset));
        return yCenter - (clamped / maxSpan) * halfHeightSpan;
      };

      if (isRelative) {
        const bandTop = yForOffset(0.65);
        const bandBot = yForOffset(-0.65);
        ctx.fillStyle = isFrost ? 'rgba(5, 150, 105, 0.08)' : 'rgba(52, 211, 153, 0.08)';
        ctx.fillRect(0, bandTop, width, bandBot - bandTop);
      }

      ctx.lineWidth = 1;
      for (const semi of [-4, -2, 2, 4]) {
        const yGuide = yForOffset(semi);
        ctx.strokeStyle = isFrost ? 'rgba(15, 23, 42, 0.09)' : 'rgba(255, 255, 255, 0.06)';
        ctx.beginPath();
        ctx.moveTo(0, yGuide);
        ctx.lineTo(width, yGuide);
        ctx.stroke();
      }

      // Render Reference Vocal Ribbon (Synced to song's adaptive crystal accent!)
      if (isRelative) {
        ctx.strokeStyle = isFrost ? 'rgba(15, 23, 42, 0.18)' : 'rgba(255, 255, 255, 0.18)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(0, yCenter);
        ctx.lineTo(width, yCenter);
        ctx.stroke();
        ctx.setLineDash([]);

        if (contour && contour.points.length > 0) {
          const hop = contour.hopMs;
          const startIdx = Math.max(0, Math.floor((curMs - PAST_MS) / hop));
          const endIdx = Math.min(
            contour.points.length - 1,
            Math.ceil((curMs + FUTURE_MS) / hop)
          );

          let runStartX: number | null = null;
          let lastX = 0;
          ctx.fillStyle = hexAlpha(accentHex, 0.8);

          for (let i = startIdx; i <= endIdx; i++) {
            const pt = contour.points[i];
            const x = playheadX + (pt.timeMs - curMs) * pxPerMs;
            if (pt.voiced) {
              if (runStartX === null) runStartX = x;
              lastX = x + hop * pxPerMs;
            } else if (runStartX !== null) {
              drawRoundedSegment(ctx, runStartX, lastX, yCenter, 6, 3);
              runStartX = null;
            }
          }
          if (runStartX !== null) {
            drawRoundedSegment(ctx, runStartX, lastX, yCenter, 6, 3);
          }
        } else {
          ctx.fillStyle = hexAlpha(accentHex, 0.6);
          for (const sample of trail) {
            if (!sample.refVoiced) continue;
            const x = playheadX + (sample.timeMs - curMs) * pxPerMs;
            ctx.beginPath();
            ctx.arc(x, yCenter, 3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        const baseMidi = (contour?.medianMidi ?? 60) + kState.pitchSemitones;
        if (contour && contour.points.length > 0) {
          const hop = contour.hopMs;
          const startIdx = Math.max(0, Math.floor((curMs - PAST_MS) / hop));
          const endIdx = Math.min(
            contour.points.length - 1,
            Math.ceil((curMs + FUTURE_MS) / hop)
          );

          ctx.strokeStyle = hexAlpha(accentHex, 0.85);
          ctx.lineWidth = 6;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          let inStroke = false;

          for (let i = startIdx; i <= endIdx; i++) {
            const pt = contour.points[i];
            const x = playheadX + (pt.timeMs - curMs) * pxPerMs;
            if (pt.voiced && pt.midi > 0) {
              const y = yForOffset(pt.midi + kState.pitchSemitones - baseMidi);
              if (!inStroke) {
                ctx.beginPath();
                ctx.moveTo(x, y);
                inStroke = true;
              } else {
                ctx.lineTo(x, y);
              }
            } else if (inStroke) {
              ctx.stroke();
              inStroke = false;
            }
          }
          if (inStroke) ctx.stroke();
        }
      }

      // Render User Voice Scrolling Trail
      if (kState.micEnabled && trail.length > 1) {
        const baseMidi = (contour?.medianMidi ?? 60) + kState.pitchSemitones;

        for (let i = 1; i < trail.length; i++) {
          const a = trail[i - 1];
          const b = trail[i];
          if (!a.voiced || !b.voiced || b.timeMs - a.timeMs > 180) continue;

          const x1 = playheadX + (a.timeMs - curMs) * pxPerMs;
          const x2 = playheadX + (b.timeMs - curMs) * pxPerMs;
          if (x2 < 0 || x1 > playheadX + 4) continue;

          const y1 = isRelative
            ? yForOffset(a.delta)
            : yForOffset(
                a.refVoiced
                  ? a.refMidi + a.delta - baseMidi
                  : computePitchDeltaSemitones(a.userMidi, baseMidi, kState.octaveSmart)
              );
          const y2 = isRelative
            ? yForOffset(b.delta)
            : yForOffset(
                b.refVoiced
                  ? b.refMidi + b.delta - baseMidi
                  : computePitchDeltaSemitones(b.userMidi, baseMidi, kState.octaveSmart)
              );

          const absD = Math.abs(b.delta);
          const col = b.refVoiced ? deltaColor(absD, b.delta) : accentHex;
          const alpha = Math.max(0.18, Math.min(1, 1 - (curMs - b.timeMs) / PAST_MS));

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = col;
          ctx.lineWidth = absD <= 0.65 ? 4.5 : 3.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Playhead Vertical Beam
      ctx.strokeStyle = isFrost ? 'rgba(15, 23, 42, 0.28)' : 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(playheadX, 10);
      ctx.lineTo(playheadX, height - 10);
      ctx.stroke();

      // Target Note Orb
      if (refFallback.voiced) {
        const yTarget = isRelative
          ? yCenter
          : yForOffset(refFallback.midi - ((contour?.medianMidi ?? 60) + kState.pitchSemitones));
        ctx.fillStyle = accentHex;
        ctx.beginPath();
        ctx.arc(playheadX, yTarget, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // User Pitch Cursor + Feedback Tag
      if (kState.micEnabled) {
        const activeOrbColor = userVoiced
          ? refForUser.voiced
            ? deltaColor(Math.abs(smoothedDelta), smoothedDelta)
            : accentHex
          : isFrost
            ? 'rgba(15, 23, 42, 0.28)'
            : 'rgba(255,255,255,0.28)';

        const baseMidi = (contour?.medianMidi ?? 60) + kState.pitchSemitones;
        const yUser = userVoiced
          ? isRelative
            ? yForOffset(smoothedDelta)
            : yForOffset(
                refForUser.voiced
                  ? refForUser.midi + smoothedDelta - baseMidi
                  : computePitchDeltaSemitones(smoothedUserMidi, baseMidi, kState.octaveSmart)
              )
          : yCenter;

        if (userVoiced) {
          ctx.save();
          ctx.shadowBlur = 16;
          ctx.shadowColor = activeOrbColor;
          ctx.fillStyle = activeOrbColor;
          ctx.beginPath();
          ctx.arc(playheadX, yUser, Math.abs(smoothedDelta) <= 0.65 ? 8.5 : 7.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(playheadX, yUser, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          let labelText = `♪ ${midiToNoteName(userMidi)}`;
          if (refForUser.voiced) {
            if (Math.abs(smoothedDelta) <= 0.65) {
              labelText =
                lang === 'vi'
                  ? `★ CHUẨN TONE (${midiToNoteName(userMidi)})`
                  : `★ ON PITCH (${midiToNoteName(userMidi)})`;
            } else if (smoothedDelta > 0) {
              labelText =
                lang === 'vi'
                  ? `▲ CAO +${smoothedDelta.toFixed(1)} cung`
                  : `▲ SHARP +${smoothedDelta.toFixed(1)} st`;
            } else {
              labelText =
                lang === 'vi'
                  ? `▼ THẤP ${smoothedDelta.toFixed(1)} cung`
                  : `▼ FLAT ${smoothedDelta.toFixed(1)} st`;
            }
          }

          ctx.font = '600 11.5px "Plus Jakarta Sans", system-ui, sans-serif';
          const padX = 9;
          const textW = ctx.measureText(labelText).width;
          const pillW = textW + padX * 2;
          const pillH = 22;
          const pillX = Math.min(width - pillW - 12, playheadX + 14);
          const pillY = Math.max(8, Math.min(height - pillH - 8, yUser - pillH / 2));

          ctx.fillStyle = isFrost ? 'rgba(255, 255, 255, 0.92)' : 'rgba(7, 10, 16, 0.88)';
          ctx.strokeStyle = activeOrbColor;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.roundRect(pillX, pillY, pillW, pillH, 11);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = activeOrbColor;
          ctx.textBaseline = 'middle';
          ctx.fillText(labelText, pillX + padX, pillY + pillH / 2 + 0.5);
        }
      }

      // Margin Zone Labels
      ctx.font = '600 10px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      if (isRelative) {
        ctx.fillStyle = isFrost ? 'rgba(225, 29, 72, 0.82)' : 'rgba(251, 113, 133, 0.82)';
        ctx.fillText(lang === 'vi' ? '▲ Cao quá' : '▲ Too High', 12, 16);

        ctx.fillStyle = isFrost ? 'rgba(5, 150, 105, 0.92)' : 'rgba(52, 211, 153, 0.92)';
        ctx.fillText(
          refFallback.voiced
            ? `● ${lang === 'vi' ? 'Gốc' : 'Key'} ${midiToNoteName(refFallback.midi)}`
            : lang === 'vi'
              ? '● Đường chuẩn'
              : '● Target Key',
          12,
          yCenter - 11
        );

        ctx.fillStyle = isFrost ? 'rgba(2, 132, 199, 0.82)' : 'rgba(96, 165, 250, 0.82)';
        ctx.fillText(lang === 'vi' ? '▼ Thấp quá' : '▼ Too Low', 12, height - 14);
      } else {
        ctx.fillStyle = accentHex;
        ctx.fillText(
          refFallback.voiced
            ? `♪ ${lang === 'vi' ? 'Gốc' : 'Ref'}: ${midiToNoteName(refFallback.midi)}`
            : lang === 'vi'
              ? '♪ Giai điệu gốc'
              : '♪ Original Melody',
          12,
          16
        );
      }

      if (kState.aiSeparating && !contour) {
        const msg =
          lang === 'vi'
            ? `✨ AI đang tách giọng dựng Tone gốc... ${Math.round(kState.aiProgress)}%`
            : `✨ AI separating vocals for reference pitch... ${Math.round(kState.aiProgress)}%`;
        ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
        const mw = ctx.measureText(msg).width + 24;
        const mx = (width - mw) / 2;
        const my = 12;
        ctx.fillStyle = isFrost ? 'rgba(255, 255, 255, 0.92)' : 'rgba(12, 16, 26, 0.88)';
        ctx.strokeStyle = hexAlpha(accentHex, 0.55);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(mx, my, mw, 24, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = accentHex;
        ctx.textAlign = 'center';
        ctx.fillText(msg, width / 2, my + 12.5);
        ctx.textAlign = 'left';
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      style={{
        backgroundColor: 'var(--lg-chart-bg)',
        borderColor: 'var(--lg-border-soft)',
      }}
      className="relative h-[132px] w-full overflow-hidden rounded-[22px] border shadow-inner backdrop-blur-xl"
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
};
