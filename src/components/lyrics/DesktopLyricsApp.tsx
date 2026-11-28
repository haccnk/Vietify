import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLineDown,
  ArrowLineUp,
  CaretDown,
  CaretUp,
  Lock,
  LockOpen,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  TextAa,
  X,
} from '@phosphor-icons/react';
import {
  DesktopIslandBounds,
  DesktopIslandDockMode,
  DesktopLyricsSyncPayload,
  GlassThemeSyncPayload,
} from '../../types/music';
import { translations } from '../../i18n/translations';
import { usePlayerStore } from '../../store/usePlayerStore';
import { CoverArt } from '../ui/CoverArt';
import { cn } from '../../utils/format';

const TOP_COLLAPSED_BOUNDS: DesktopIslandBounds = {
  x: 153,
  y: 36,
  width: 454,
  height: 62,
  radius: 20,
};
const TASKBAR_COLLAPSED_BOUNDS: DesktopIslandBounds = {
  x: 10,
  y: 156,
  width: 408,
  height: 56,
  radius: 20,
};
const TOP_EXPANDED_BOUNDS: DesktopIslandBounds = {
  x: 42,
  y: 34,
  width: 676,
  height: 180,
  radius: 22,
};
const TASKBAR_EXPANDED_BOUNDS: DesktopIslandBounds = {
  x: 8,
  y: 34,
  width: 676,
  height: 180,
  radius: 22,
};

function colorWithAlpha(color: string, alpha: number): string {
  const hex = color.trim();
  const hexMatch = /^#([0-9a-f]{6})$/i.exec(hex);
  if (hexMatch) {
    const val = parseInt(hexMatch[1], 16);
    const r = (val >> 16) & 255;
    const g = (val >> 8) & 255;
    const b = val & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  const rgbMatch = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(color);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${alpha})`;
  }
  return `rgba(56, 189, 248, ${alpha})`;
}

const COLLAPSED_BAR_BINS = [2, 4, 6, 9, 12, 15] as const;
const COLLAPSED_BAR_PROFILE = [0.76, 0.92, 1.0, 0.96, 0.86, 0.74] as const;

function sanitizeBrandText(text: string): string {
  if (!text) return text;
  const trimmed = text.trim();
  if (trimmed === 'Aether Music' || trimmed === 'Aether Glass') return 'Vietify';
  if (trimmed === '♪ Aether Music' || trimmed === '♪ Aether Glass') return '♪ Vietify';
  return text;
}

function sanitizeDesktopPayload(
  raw: DesktopLyricsSyncPayload
): DesktopLyricsSyncPayload {
  return {
    ...raw,
    trackTitle: sanitizeBrandText(raw.trackTitle),
    currentLine: sanitizeBrandText(raw.currentLine),
    nextLine: sanitizeBrandText(raw.nextLine),
  };
}

export interface DynamicSpectrumTracker {
  initialized: boolean;
  perBinMean: Float32Array;
  perBinDev: Float32Array;
  prevLinear: Float32Array;
  fluxDecay: Float32Array;
  phase: number;
  lastSpectrumRef: number[] | null;
}

export function createDynamicSpectrumTracker(size = 28): DynamicSpectrumTracker {
  return {
    initialized: false,
    perBinMean: new Float32Array(size),
    perBinDev: new Float32Array(size),
    prevLinear: new Float32Array(size),
    fluxDecay: new Float32Array(size),
    phase: 0,
    lastSpectrumRef: null,
  };
}

/**
 * Expands peak-compressed IPC spectrum using an AC-coupled per-bin Mean/Deviation
 * follower so saturated low bins (e.g. bin 0 pinned at 1.0) settle smoothly
 * instead of locking any visualizer bar at maximum height.
 */
export function processDynamicSpectrum(
  raw: number[],
  isPlaying: boolean,
  tracker: DynamicSpectrumTracker
): { levels: number[]; bassPulse: number } {
  const size = tracker.prevLinear.length;
  if (!isPlaying || !raw || raw.length === 0) {
    tracker.initialized = false;
    tracker.perBinMean.fill(0);
    tracker.perBinDev.fill(0);
    tracker.fluxDecay.fill(0);
    tracker.prevLinear.fill(0);
    tracker.phase = 0;
    tracker.lastSpectrumRef = null;
    return { levels: new Array<number>(size).fill(0), bassPulse: 0 };
  }

  const count = Math.min(size, raw.length);
  const lin = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const v = Math.max(0, Math.min(1, raw[i] ?? 0));
    lin[i] = v * v;
  }

  if (!tracker.initialized) {
    for (let i = 0; i < count; i++) {
      tracker.perBinMean[i] = lin[i];
      tracker.perBinDev[i] = 0.035;
      tracker.prevLinear[i] = lin[i];
    }
    tracker.fluxDecay.fill(0);
    tracker.initialized = true;
    tracker.lastSpectrumRef = raw;
  } else if (raw !== tracker.lastSpectrumRef) {
    for (let i = 0; i < count; i++) {
      const dev = Math.abs(lin[i] - tracker.perBinMean[i]);
      tracker.perBinMean[i] += (lin[i] - tracker.perBinMean[i]) * 0.14;
      const devRate = dev > tracker.perBinDev[i] ? 0.28 : 0.06;
      tracker.perBinDev[i] += (Math.max(0.012, dev) - tracker.perBinDev[i]) * devRate;

      const delta = Math.max(0, lin[i] - tracker.prevLinear[i]);
      tracker.fluxDecay[i] = Math.min(
        0.58,
        Math.max(tracker.fluxDecay[i] * 0.72, delta * 4.5)
      );
      tracker.prevLinear[i] = lin[i];
    }
    tracker.lastSpectrumRef = raw;
  } else {
    for (let i = 0; i < count; i++) {
      tracker.fluxDecay[i] *= 0.9;
    }
  }

  tracker.phase += 0.075;

  const activeBins = Math.min(16, count);
  let maxRawActive = 0;
  let midEnergySum = 0;
  let midEnergyCount = 0;
  for (let i = 0; i < activeBins; i++) {
    const rv = Math.max(0, Math.min(1, raw[i] ?? 0));
    if (rv > maxRawActive) maxRawActive = rv;
    if (i >= 2 && i <= 4) {
      const spanM = Math.max(0.022, tracker.perBinDev[i] * 1.85);
      const acM = lin[i] - tracker.perBinMean[i];
      const normM = Math.max(0, Math.min(1, 0.45 + (acM / spanM) * 0.55));
      midEnergySum += Math.min(1, normM + tracker.fluxDecay[i]);
      midEnergyCount++;
    }
  }
  const energyPresence = Math.max(0, Math.min(1, (maxRawActive - 0.02) / 0.14));
  const midDrive = midEnergyCount > 0 ? midEnergySum / midEnergyCount : 0;

  const levels = new Array<number>(size).fill(0);
  for (let i = 0; i < count; i++) {
    const rv = Math.max(0, Math.min(1, raw[i] ?? 0));
    const binGate = Math.max(0, Math.min(1, (rv - 0.015) / 0.08));
    const span = Math.max(0.022, tracker.perBinDev[i] * 1.85);
    const ac = lin[i] - tracker.perBinMean[i];
    const norm = Math.max(0, Math.min(1, 0.45 + (ac / span) * 0.55));
    const effectiveNorm = i <= 1 ? norm * 0.65 + midDrive * 0.35 : norm;
    const travelWave =
      0.5 +
      0.5 *
        Math.sin(tracker.phase * 1.45 + i * 0.65) *
        Math.cos(tracker.phase * 0.62 - i * 0.31);
    const modulated =
      Math.pow(effectiveNorm, 1.35) * 0.72 +
      tracker.fluxDecay[i] +
      travelWave * (0.24 * Math.max(binGate, energyPresence * 0.65));
    levels[i] = Math.max(
      0,
      Math.min(1, modulated * Math.max(binGate, energyPresence * 0.25))
    );
  }

  const bassBins = Math.min(4, count);
  let bassSum = 0;
  let bassFluxMax = 0;
  for (let i = 0; i < bassBins; i++) {
    bassSum += levels[i];
    if (tracker.fluxDecay[i] > bassFluxMax) bassFluxMax = tracker.fluxDecay[i];
  }
  const bassAvg = bassBins > 0 ? bassSum / bassBins : 0;
  const bassPulse = Math.max(0, Math.min(1, bassAvg * 0.65 + bassFluxMax * 0.9));

  return { levels, bassPulse };
}

interface SingleCleanRingWaveProps {
  spectrum: number[];
  isPlaying: boolean;
  accentColor: string;
  secondaryColor?: string;
  active: boolean;
  isFrost: boolean;
}

/**
 * Dual-layer radial sound wave + harmonic spline ring orbiting the spinning vinyl disc.
 * Runs 60fps rAF strictly while expanded AND playing; halts rAF immediately
 * when paused or collapsed to keep idle GPU/CPU usage at 0%.
 */
const SingleCleanRingWave: React.FC<SingleCleanRingWaveProps> = ({
  spectrum,
  isPlaying,
  accentColor,
  secondaryColor,
  active,
  isFrost,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const specRef = useRef<number[]>(spectrum);
  const playingRef = useRef<boolean>(isPlaying);
  const accentRef = useRef<string>(accentColor);
  const secondaryRef = useRef<string>(secondaryColor || accentColor);
  const frostRef = useRef<boolean>(isFrost);
  const smoothedRef = useRef<Float32Array>(new Float32Array(40));
  const trackerRef = useRef<DynamicSpectrumTracker>(createDynamicSpectrumTracker(28));
  const renderFrameRef = useRef<((animate: boolean) => void) | null>(null);

  specRef.current = spectrum;
  playingRef.current = isPlaying;
  accentRef.current = accentColor;
  secondaryRef.current = secondaryColor || accentColor;
  frostRef.current = isFrost;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 134;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;

    let rafId = 0;
    let phase = 0;

    const renderFrame = (animate: boolean) => {
      if (animate) phase += 0.055;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const baseR = 42;
      const pts = 40;
      const smooth = smoothedRef.current;
      const raw = specRef.current;
      const accent = accentRef.current;
      const secondary = secondaryRef.current;

      const { levels } = processDynamicSpectrum(
        raw,
        playingRef.current,
        trackerRef.current
      );

      // Subtle anchor halo around the vinyl sleeve
      ctx.beginPath();
      ctx.arc(cx, cy, baseR - 1, 0, Math.PI * 2);
      ctx.strokeStyle = colorWithAlpha(
        accent,
        playingRef.current ? (frostRef.current ? 0.34 : 0.42) : 0.16
      );
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Map symmetrical 40-bar orbital wave onto live musical bins 1..15 (skip saturated bin 0)
      const points: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < pts; i++) {
        const mirrorIdx = i <= pts / 2 ? i : pts - i;
        const pos = 1 + (mirrorIdx / (pts / 2)) * 14;
        const lo = Math.min(15, Math.floor(pos));
        const hi = Math.min(15, lo + 1);
        const frac = pos - lo;
        const level = (levels[lo] ?? 0) * (1 - frac) + (levels[hi] ?? 0) * frac;
        const angularWave = playingRef.current
          ? 0.08 + 0.08 * Math.sin(phase * 1.9 + i * 0.55)
          : 0;
        const target = playingRef.current
          ? Math.max(0.08, Math.min(1, level * 0.9 + angularWave))
          : 0;
        const coeff = target > smooth[i] ? 0.52 : 0.22;
        smooth[i] = animate ? smooth[i] + (target - smooth[i]) * coeff : 0;

        const angle = (i / pts) * Math.PI * 2 - Math.PI / 2;
        const radius = baseR + 2 + smooth[i] * 15;
        points.push({
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(angle) * radius,
        });
      }

      // Luminous continuous circular harmonic spline ring
      if (points.length > 2) {
        ctx.beginPath();
        const firstMidX = (points[pts - 1].x + points[0].x) / 2;
        const firstMidY = (points[pts - 1].y + points[0].y) / 2;
        ctx.moveTo(firstMidX, firstMidY);
        for (let i = 0; i < pts; i++) {
          const curr = points[i];
          const next = points[(i + 1) % pts];
          ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) / 2, (curr.y + next.y) / 2);
        }
        ctx.closePath();
        ctx.strokeStyle = colorWithAlpha(secondary, playingRef.current ? 0.52 : 0.2);
        ctx.lineWidth = playingRef.current ? 1.5 : 1.2;
        ctx.stroke();
      }

      // 40 rounded radial sound-wave bars orbiting the vinyl disc
      ctx.lineCap = 'round';
      ctx.lineWidth = 2.2;
      for (let i = 0; i < pts; i++) {
        const angle = (i / pts) * Math.PI * 2 - Math.PI / 2;
        const energy = smooth[i];
        const barLen = 2.5 + energy * 19.5;
        const x1 = cx + Math.cos(angle) * baseR;
        const y1 = cy + Math.sin(angle) * baseR;
        const x2 = cx + Math.cos(angle) * (baseR + barLen);
        const y2 = cy + Math.sin(angle) * (baseR + barLen);

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = colorWithAlpha(
          i % 4 === 0 ? secondary : accent,
          playingRef.current ? Math.min(1, 0.38 + energy * 0.62) : 0.18
        );
        ctx.stroke();
      }
    };

    renderFrameRef.current = renderFrame;

    if (!active || !isPlaying) {
      // Paint clean resting ring and keep GPU idle
      renderFrame(false);
      return;
    }

    const tick = () => {
      renderFrame(true);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [active, isPlaying]);

  useEffect(() => {
    if (!active || !isPlaying) {
      renderFrameRef.current?.(false);
    }
  }, [active, isPlaying, accentColor, secondaryColor, isFrost]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: 134, height: 134 }}
      className="pointer-events-none block"
    />
  );
};

export const DesktopLyricsApp: React.FC = () => {
  const [payload, setPayload] = useState<DesktopLyricsSyncPayload>({
    trackTitle: 'Vietify',
    artist: 'Dynamic Island',
    coverUrl: '',
    currentLine: '♪ Vietify',
    nextLine: '',
    lineProgress: 0,
    isPlaying: false,
    accentColor: '#FABE18',
    locked: false,
    language: 'vi',
    spectrum: [],
  });
  const [themeSync, setThemeSync] = useState<GlassThemeSyncPayload>({
    glassTheme: 'dark',
    accentDark: '#FABE18',
    accentFrost: '#C2590A',
    accentSecondary: '#EF3A3A',
    lowGpuGlass: false,
    islandDockMode: 'taskbar',
  });
  const [expanded, setExpanded] = useState(false);
  const [fontScale, setFontScale] = useState(1);

  const draggingRef = useRef<{
    startX: number;
    startY: number;
    latestX: number;
    latestY: number;
    moved: boolean;
    rafId: number;
  } | null>(null);
  const collapseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevExpandedRef = useRef(false);
  const collapsedTrackerRef = useRef<DynamicSpectrumTracker>(
    createDynamicSpectrumTracker(28)
  );
  const miniRingRef = useRef<HTMLSpanElement | null>(null);
  const miniDiscWrapRef = useRef<HTMLDivElement | null>(null);
  const miniBarsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniSmoothedRef = useRef<Float32Array>(new Float32Array(6));
  const spectrumRef = useRef<number[]>(payload.spectrum ?? []);
  spectrumRef.current = payload.spectrum ?? [];

  const isFrost = themeSync.glassTheme === 'frost';
  const activeAccent = isFrost ? themeSync.accentFrost : themeSync.accentDark;
  const isTaskbarDock = (themeSync.islandDockMode ?? 'taskbar') === 'taskbar';
  const activeCollapsedBounds = isTaskbarDock
    ? TASKBAR_COLLAPSED_BOUNDS
    : TOP_COLLAPSED_BOUNDS;
  const activeExpandedBounds = isTaskbarDock
    ? TASKBAR_EXPANDED_BOUNDS
    : TOP_EXPANDED_BOUNDS;

  useEffect(() => {
    document.documentElement.classList.add('desktop-lyrics-win');
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    document.title = '';

    void window.aetherAPI?.getMediaPort().then((port) => {
      if (port) usePlayerStore.setState({ mediaPort: port });
    });
    void window.aetherAPI?.getInitialDesktopLyrics().then((initial) => {
      if (initial) setPayload(sanitizeDesktopPayload(initial));
    });
    void window.aetherAPI?.getInitialGlassTheme().then((initialTheme) => {
      if (initialTheme) setThemeSync(initialTheme);
    });

    const offSync = window.aetherAPI?.onDesktopLyricsSync((next) => {
      setPayload(sanitizeDesktopPayload(next));
    });
    const offLock = window.aetherAPI?.onDesktopLyricsLockState((locked) => {
      setPayload((prev) => ({ ...prev, locked }));
    });
    const offTheme = window.aetherAPI?.onGlassThemeSync((nextTheme) => {
      setThemeSync(nextTheme);
    });

    return () => {
      offSync?.();
      offLock?.();
      offTheme?.();
      if (collapseTimerRef.current) clearTimeout(collapseTimerRef.current);
      if (draggingRef.current?.rafId) {
        cancelAnimationFrame(draggingRef.current.rafId);
      }
      if (draggingRef.current?.moved) {
        window.aetherAPI?.endDesktopLyricsDrag();
      }
      draggingRef.current = null;
    };
  }, []);

  useEffect(() => {
    const wasExpanded = prevExpandedRef.current;
    prevExpandedRef.current = expanded;

    if (collapseTimerRef.current) {
      clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
    if (expanded) {
      window.aetherAPI?.setDesktopIslandBounds(activeExpandedBounds);
    } else if (wasExpanded) {
      collapseTimerRef.current = setTimeout(() => {
        window.aetherAPI?.setDesktopIslandBounds(activeCollapsedBounds);
      }, 360);
    } else {
      window.aetherAPI?.setDesktopIslandBounds(activeCollapsedBounds);
    }
  }, [expanded, activeCollapsedBounds, activeExpandedBounds]);

  // 60fps Collapsed Pill live waveform (HiDPI canvas) & reactive mini vinyl halo
  useEffect(() => {
    const cw = 34;
    const ch = 18;
    const barW = 2.5;
    const gap = 3;
    const startX = (cw - (COLLAPSED_BAR_BINS.length * barW + (COLLAPSED_BAR_BINS.length - 1) * gap)) / 2;
    const neutralBarColor = isFrost
      ? 'rgba(15, 23, 42, 0.72)'
      : 'rgba(248, 250, 252, 0.85)';

    const drawMiniBars = (heightsNorm: ArrayLike<number>) => {
      const canvas = miniBarsCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      const targetW = Math.round(cw * dpr);
      const targetH = Math.round(ch * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      for (let idx = 0; idx < COLLAPSED_BAR_BINS.length; idx++) {
        const norm = Math.max(0, Math.min(1, heightsNorm[idx] ?? 0));
        const barH = 3.5 + norm * 11.5;
        const x = startX + idx * (barW + gap);
        const y = (ch - barH) / 2;
        ctx.fillStyle = idx % 2 === 0 ? activeAccent : neutralBarColor;
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, barW / 2);
        ctx.fill();
      }
    };

    const applyResting = () => {
      miniSmoothedRef.current.fill(0);
      drawMiniBars(miniSmoothedRef.current);
      if (miniRingRef.current) {
        miniRingRef.current.style.borderColor = colorWithAlpha(activeAccent, 0.2);
        miniRingRef.current.style.boxShadow = 'none';
        miniRingRef.current.style.transform = 'scale(1)';
        miniRingRef.current.style.opacity = '0.25';
      }
      if (miniDiscWrapRef.current) {
        miniDiscWrapRef.current.style.transform = 'scale(1)';
      }
    };

    if (expanded || !payload.isPlaying) {
      processDynamicSpectrum([], false, collapsedTrackerRef.current);
      applyResting();
      return;
    }

    let rafId = 0;
    const tick = () => {
      const { levels, bassPulse } = processDynamicSpectrum(
        spectrumRef.current,
        true,
        collapsedTrackerRef.current
      );
      const smoothed = miniSmoothedRef.current;
      for (let idx = 0; idx < COLLAPSED_BAR_BINS.length; idx++) {
        const bin = COLLAPSED_BAR_BINS[idx];
        const target = Math.max(
          0,
          Math.min(1, (levels[bin] ?? 0) * COLLAPSED_BAR_PROFILE[idx])
        );
        const coeff = target > smoothed[idx] ? 0.52 : 0.22;
        smoothed[idx] = smoothed[idx] + (target - smoothed[idx]) * coeff;
      }
      drawMiniBars(smoothed);

      if (miniRingRef.current) {
        miniRingRef.current.style.borderColor = colorWithAlpha(
          activeAccent,
          0.35 + bassPulse * 0.6
        );
        miniRingRef.current.style.boxShadow = `0 0 ${Math.round(5 + bassPulse * 12)}px ${colorWithAlpha(
          activeAccent,
          0.3 + bassPulse * 0.48
        )}`;
        miniRingRef.current.style.transform = `scale(${(1 + bassPulse * 0.16).toFixed(3)})`;
        miniRingRef.current.style.opacity = `${(0.45 + bassPulse * 0.55).toFixed(3)}`;
      }
      if (miniDiscWrapRef.current) {
        miniDiscWrapRef.current.style.transform = `scale(${(1 + bassPulse * 0.06).toFixed(3)})`;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [expanded, payload.isPlaying, activeAccent, isFrost]);

  const t = translations[payload.language] ?? translations.vi;

  const sendCmd = (cmd: 'play-pause' | 'next' | 'prev' | 'unlock' | 'close') => {
    window.aetherAPI?.sendDesktopLyricsCommand(cmd);
  };

  const toggleDockMode = () => {
    const nextDock: DesktopIslandDockMode = isTaskbarDock ? 'top' : 'taskbar';
    setThemeSync((prev) => ({ ...prev, islandDockMode: nextDock }));
    window.aetherAPI?.syncGlassTheme({
      ...themeSync,
      islandDockMode: nextDock,
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (payload.locked || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = {
      startX: e.screenX,
      startY: e.screenY,
      latestX: e.screenX,
      latestY: e.screenY,
      moved: false,
      rafId: 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    if (!drag) return;
    drag.latestX = e.screenX;
    drag.latestY = e.screenY;

    if (!drag.moved) {
      if (Math.hypot(e.screenX - drag.startX, e.screenY - drag.startY) < 4) {
        return;
      }
      drag.moved = true;
      drag.startX = e.screenX;
      drag.startY = e.screenY;
      window.aetherAPI?.startDesktopLyricsDrag();
    }

    if (!drag.rafId) {
      drag.rafId = requestAnimationFrame(() => {
        const cur = draggingRef.current;
        if (!cur || !cur.moved) return;
        cur.rafId = 0;
        window.aetherAPI?.dragDesktopLyricsTo(
          cur.latestX - cur.startX,
          cur.latestY - cur.startY
        );
      });
    }
  };

  const finishIslandDrag = (e: React.PointerEvent<HTMLDivElement>, allowExpand: boolean) => {
    const drag = draggingRef.current;
    draggingRef.current = null;
    if (drag?.rafId) {
      cancelAnimationFrame(drag.rafId);
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release failure
    }
    if (drag?.moved) {
      window.aetherAPI?.dragDesktopLyricsTo(
        e.screenX - drag.startX,
        e.screenY - drag.startY
      );
      window.aetherAPI?.endDesktopLyricsDrag();
      return;
    }
    if (allowExpand && drag && !drag.moved && !expanded && !payload.locked) {
      setExpanded(true);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    finishIslandDrag(e, true);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    finishIslandDrag(e, false);
  };

  const spectrum = payload.spectrum ?? [];

  const shellBackground = isFrost
    ? expanded
      ? `radial-gradient(280px circle at 96px 82px, ${colorWithAlpha(activeAccent, 0.24)}, ${colorWithAlpha(themeSync.accentSecondary, 0.08)} 56%, rgba(244, 248, 255, 0.96) 84%), linear-gradient(155deg, rgba(255,255,255,0.97), rgba(235,243,253,0.95))`
      : `radial-gradient(220px circle at 52px 25px, ${colorWithAlpha(activeAccent, 0.22)}, ${colorWithAlpha(themeSync.accentSecondary, 0.06)} 54%, rgba(246, 250, 255, 0.96) 85%), linear-gradient(155deg, rgba(255,255,255,0.97), rgba(235,243,253,0.95))`
    : expanded
      ? `radial-gradient(300px circle at 96px 82px, ${colorWithAlpha(activeAccent, 0.28)}, ${colorWithAlpha(themeSync.accentSecondary, 0.08)} 52%, rgba(9, 11, 17, 0.94) 85%), linear-gradient(145deg, rgba(16,19,28,0.96), rgba(8,10,16,0.96))`
      : `radial-gradient(240px circle at 52px 25px, ${colorWithAlpha(activeAccent, 0.26)}, ${colorWithAlpha(themeSync.accentSecondary, 0.08)} 52%, rgba(9, 11, 17, 0.94) 85%), linear-gradient(145deg, rgba(16,19,28,0.96), rgba(8,10,16,0.96))`;

  const shellShadow = isFrost
    ? `inset 0 0 0 1px ${colorWithAlpha(activeAccent, 0.22)}, inset 0 1px 0 rgba(255, 255, 255, 0.65)`
    : `inset 0 0 0 1px ${colorWithAlpha(activeAccent, 0.16)}`;

  const textPrimary = isFrost ? '#0F172A' : '#F8FAFC';
  const textSecondary = isFrost ? '#475569' : '#94A3B8';
  const capsuleStyle: React.CSSProperties = isFrost
    ? {
        backgroundColor: 'rgba(15, 23, 42, 0.06)',
        borderColor: 'rgba(15, 23, 42, 0.12)',
        color: '#334155',
      }
    : {
        backgroundColor: 'rgba(255, 255, 255, 0.1)',
        borderColor: 'rgba(255, 255, 255, 0.16)',
        color: '#E2E8F0',
      };

  return (
    <div
      className={cn(
        'flex h-screen w-screen select-none overflow-hidden',
        isTaskbarDock
          ? 'items-end justify-start pb-[24px] pl-4'
          : 'items-start justify-center pt-[42px]'
      )}
    >
      <motion.div
        initial={false}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        animate={{
          width: expanded ? 660 : isTaskbarDock ? 396 : 442,
          height: expanded ? 164 : isTaskbarDock ? 44 : 50,
          borderRadius: expanded ? 28 : isTaskbarDock ? 22 : 25,
        }}
        transition={{
          type: 'spring',
          stiffness: 420,
          damping: 36,
          mass: 0.9,
        }}
        style={{
          transformOrigin: isTaskbarDock ? 'bottom left' : 'top center',
          background: shellBackground,
          boxShadow: shellShadow,
        }}
        className={cn(
          'relative overflow-hidden',
          !payload.locked && (expanded ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer')
        )}
      >
        {/* Collapsed Pill Layer */}
        <div
          className={cn(
            'absolute z-10',
            isTaskbarDock ? 'bottom-0 left-0' : 'top-0 left-1/2 -translate-x-1/2',
            expanded && 'pointer-events-none'
          )}
        >
          <motion.div
            initial={false}
            animate={{
              opacity: expanded ? 0 : 1,
              scale: expanded ? 0.96 : 1,
            }}
            transition={{
              duration: expanded ? 0.14 : 0.2,
              delay: expanded ? 0 : 0.08,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{
              transformOrigin: isTaskbarDock ? 'bottom left' : 'top center',
            }}
            className={cn(
              'flex shrink-0 items-center justify-between gap-2.5 px-2.5',
              isTaskbarDock ? 'h-[44px] w-[396px]' : 'h-[50px] w-[442px]'
            )}
          >
            {/* Left Mini Vinyl with 60fps Audio-Reactive Ring */}
            <div className="relative flex h-[36px] w-[36px] shrink-0 items-center justify-center">
              <span
                ref={miniRingRef}
                className="pointer-events-none absolute -inset-[2px] rounded-full"
                style={{
                  borderWidth: '1.5px',
                  borderStyle: 'solid',
                }}
              />
              <div
                ref={miniDiscWrapRef}
                className="relative flex h-full w-full items-center justify-center rounded-full p-[2.5px] shadow-md"
                style={{
                  backgroundColor: isFrost ? '#1E293B' : '#0F141E',
                  boxShadow: `0 0 0 1px ${colorWithAlpha(activeAccent, 0.35)}`,
                }}
              >
                <div
                  style={{ animationPlayState: payload.isPlaying ? 'running' : 'paused' }}
                  className="vinyl-disc-spin relative h-full w-full overflow-hidden rounded-full"
                >
                  <CoverArt
                    src={payload.coverUrl}
                    title={payload.trackTitle}
                    artist={payload.artist}
                    className="h-full w-full rounded-full"
                    iconSize={15}
                    loading="eager"
                  />
                  <span className="pointer-events-none absolute left-1/2 top-1/2 z-20 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/55 bg-[#06070C]" />
                </div>
              </div>
            </div>

            {/* Center Vertical Lyric Ticker */}
            <div className="min-w-0 flex-1 overflow-hidden text-center">
              <motion.p
                key={payload.currentLine}
                initial={{ opacity: 0.35, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                style={{ color: textPrimary }}
                className="truncate text-[13.5px] font-semibold tracking-tight"
              >
                {payload.currentLine || payload.trackTitle}
              </motion.p>
            </div>

            {/* Right 6-Bar 60fps Live Spectrum Waveform (HiDPI Canvas, Bins 2..15) */}
            <div className="flex h-[18px] shrink-0 items-center pr-1.5">
              <canvas
                ref={miniBarsCanvasRef}
                style={{ width: 34, height: 18 }}
                className="pointer-events-none block"
              />
              {payload.locked && <Lock size={11} style={{ color: textSecondary }} className="ml-1" />}
            </div>
          </motion.div>
        </div>

        {/* Expanded Now Bar Crystal Panel */}
        <div
          className={cn(
            'absolute z-10',
            isTaskbarDock ? 'bottom-0 left-0' : 'top-0 left-1/2 -translate-x-1/2',
            !expanded && 'pointer-events-none'
          )}
        >
          <motion.div
            initial={false}
            animate={{
              opacity: expanded ? 1 : 0,
              scale: expanded ? 1 : 0.97,
            }}
            transition={{
              duration: expanded ? 0.22 : 0.14,
              delay: expanded ? 0.06 : 0,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{
              transformOrigin: isTaskbarDock ? 'bottom left' : 'top center',
            }}
            className="grid h-[164px] w-[660px] shrink-0 grid-cols-[136px_minmax(0,1fr)] items-center gap-3.5 px-4 py-3 overflow-hidden"
          >
            {/* Column 1: Spinning Vinyl Disc inside SingleCleanRingWave */}
            <div className="relative flex h-[134px] w-[134px] shrink-0 items-center justify-center overflow-hidden">
              <SingleCleanRingWave
                spectrum={spectrum}
                isPlaying={payload.isPlaying}
                accentColor={activeAccent}
                secondaryColor={themeSync.accentSecondary}
                active={expanded}
                isFrost={isFrost}
              />

              <div
                className="pointer-events-none absolute flex h-[80px] w-[80px] items-center justify-center rounded-full p-[6px] shadow-[0_8px_22px_rgba(0,0,0,0.65)]"
                style={{
                  background: 'linear-gradient(145deg, #1E2536, #0A0D15)',
                  boxShadow: `0 8px 22px rgba(0,0,0,0.45), inset 0 0 0 1px ${colorWithAlpha(activeAccent, 0.4)}`,
                }}
              >
                <div
                  style={{ animationPlayState: payload.isPlaying ? 'running' : 'paused' }}
                  className="vinyl-disc-spin relative h-full w-full overflow-hidden rounded-full ring-1 ring-black/50"
                >
                  <CoverArt
                    src={payload.coverUrl}
                    title={payload.trackTitle}
                    artist={payload.artist}
                    className="h-full w-full rounded-full"
                    iconSize={24}
                    loading="eager"
                  />
                </div>
                <span className="pointer-events-none absolute left-1/2 top-1/2 z-20 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/55 bg-[#06070C]" />
              </div>
            </div>

            {/* Column 2: Track Header + Separated Capsules, Lyrics & Adaptive Progress Bar */}
            <div className="flex h-full min-w-0 flex-col justify-between overflow-hidden py-0.5">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0 flex-1">
                  <p
                    style={{ color: textPrimary }}
                    className="truncate text-[13.5px] font-bold leading-tight"
                  >
                    {payload.trackTitle}
                  </p>
                  <p
                    style={{ color: textSecondary }}
                    className="mt-0.5 truncate text-[11.5px] font-medium leading-tight"
                  >
                    {payload.artist}
                  </p>
                </div>

                {/* Transport Capsule + 4 Cleanly Separated 30x30px Utility Capsules */}
                <div className="flex shrink-0 items-center gap-1.5">
                  <div
                    className="flex items-center gap-0.5 rounded-full border px-1 py-0.5"
                    style={capsuleStyle}
                  >
                    <button
                      type="button"
                      onClick={() => sendCmd('prev')}
                      className="flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-white/15"
                    >
                      <SkipBack size={12} weight="fill" />
                    </button>
                    <button
                      type="button"
                      onClick={() => sendCmd('play-pause')}
                      style={{
                        backgroundColor: activeAccent,
                        color: isFrost ? '#FFFFFF' : '#06131F',
                      }}
                      className="flex h-[26px] w-[26px] items-center justify-center rounded-full shadow-sm transition-transform hover:scale-105 active:scale-95"
                    >
                      {payload.isPlaying ? (
                        <Pause size={11} weight="fill" />
                      ) : (
                        <Play size={11} weight="fill" className="ml-0.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => sendCmd('next')}
                      className="flex h-6 w-6 items-center justify-center rounded-full transition-colors hover:bg-white/15"
                    >
                      <SkipForward size={12} weight="fill" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setFontScale((s) => (s >= 1.2 ? 0.88 : Number((s + 0.1).toFixed(2))))
                    }
                    title="Font size"
                    style={capsuleStyle}
                    className="flex h-[30px] w-[30px] items-center justify-center rounded-full border transition-transform hover:scale-105 active:scale-95"
                  >
                    <TextAa size={13} />
                  </button>

                  <button
                    type="button"
                    title={t.lyrics.lockClickThrough}
                    onClick={() => void window.aetherAPI?.setDesktopLyricsLock(true)}
                    style={capsuleStyle}
                    className="flex h-[30px] w-[30px] items-center justify-center rounded-full border transition-transform hover:scale-105 active:scale-95"
                  >
                    <LockOpen size={13} />
                  </button>

                  <button
                    type="button"
                    title={
                      payload.language === 'vi'
                        ? isTaskbarDock
                          ? 'Chuyển lên đỉnh màn hình'
                          : 'Chuyển xuống trên Taskbar'
                        : isTaskbarDock
                          ? 'Move to top of screen'
                          : 'Move to Taskbar'
                    }
                    onClick={toggleDockMode}
                    style={capsuleStyle}
                    className="flex h-[30px] w-[30px] items-center justify-center rounded-full border transition-transform hover:scale-105 active:scale-95"
                  >
                    {isTaskbarDock ? (
                      <ArrowLineUp size={13} weight="bold" />
                    ) : (
                      <ArrowLineDown size={13} weight="bold" />
                    )}
                  </button>

                  <button
                    type="button"
                    title={payload.language === 'vi' ? 'Thu gọn đảo' : 'Collapse island'}
                    onClick={() => setExpanded(false)}
                    style={capsuleStyle}
                    className="flex h-[30px] w-[30px] items-center justify-center rounded-full border transition-transform hover:scale-105 active:scale-95"
                  >
                    {isTaskbarDock ? (
                      <CaretDown size={13} weight="bold" />
                    ) : (
                      <CaretUp size={13} weight="bold" />
                    )}
                  </button>

                  <button
                    type="button"
                    title={t.lyrics.closeOverlay}
                    onClick={() => sendCmd('close')}
                    style={capsuleStyle}
                    className="flex h-[30px] w-[30px] items-center justify-center rounded-full border transition-transform hover:scale-105 hover:text-rose-400 active:scale-95"
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>

              {/* Synced Lyrics Display */}
              <div className="my-auto flex min-w-0 flex-col justify-center gap-0.5 overflow-hidden">
                <motion.p
                  key={payload.currentLine}
                  initial={{ opacity: 0.35, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  style={{
                    color: textPrimary,
                    fontSize: `${Math.round(18 * fontScale)}px`,
                    textShadow: isFrost
                      ? 'none'
                      : `0 0 18px ${colorWithAlpha(activeAccent, 0.4)}`,
                  }}
                  className="line-clamp-2 font-bold leading-[1.3] tracking-tight"
                >
                  {payload.currentLine || payload.trackTitle}
                </motion.p>

                <p
                  style={{
                    color: textSecondary,
                    fontSize: `${Math.round(12.5 * fontScale)}px`,
                  }}
                  className="truncate font-medium"
                >
                  {payload.nextLine || `${payload.trackTitle} — ${payload.artist}`}
                </p>
              </div>

              {/* Adaptive Pill Progress Bar */}
              <div
                className="h-1.5 w-full overflow-hidden rounded-full"
                style={{
                  backgroundColor: isFrost
                    ? 'rgba(15, 23, 42, 0.1)'
                    : 'rgba(255, 255, 255, 0.12)',
                }}
              >
                <div
                  className="h-full rounded-full transition-[width] duration-150"
                  style={{
                    width: `${Math.round(payload.lineProgress * 100)}%`,
                    background: `linear-gradient(90deg, ${activeAccent}, ${themeSync.accentSecondary})`,
                  }}
                />
              </div>
            </div>
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
};
