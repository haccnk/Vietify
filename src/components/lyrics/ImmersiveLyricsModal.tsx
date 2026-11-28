import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowsClockwise,
  CaretDown,
  Crosshair,
  Desktop,
  FilmSlate,
  LockSimple,
  MicrophoneStage,
  Minus,
  MusicNote,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  SpinnerGap,
} from '@phosphor-icons/react';
import { audioEngine, usePlaybackTime } from '../../audio/AudioEngine';
import { useGlassThemeStore } from '../../store/useGlassThemeStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { deriveCrystalThemeFromPalette, rgbToCss } from '../../utils/colorExtractor';
import { cn, formatMs } from '../../utils/format';
import { FrequencyVisualizer } from '../audio/FrequencyVisualizer';
import { CoverArt } from '../ui/CoverArt';

const BASE_VOCAL_LEAD_MS = 55;

export const ImmersiveLyricsModal: React.FC = () => {
  const isOpen = usePlayerStore((s) => s.isImmersiveLyricsOpen);
  const setOpen = usePlayerStore((s) => s.setImmersiveLyricsOpen);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const lyricsPayload = usePlayerStore((s) => s.lyricsPayload);
  const lyricsLoading = usePlayerStore((s) => s.lyricsLoading);
  const palette = usePlayerStore((s) => s.ambientPalette);
  const settings = usePlayerStore((s) => s.settings);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const adjustLyricOffset = usePlayerStore((s) => s.adjustLyricOffset);
  const setLyricOffsetExact = usePlayerStore((s) => s.setLyricOffsetExact);
  const toggleDesktopLyrics = usePlayerStore((s) => s.toggleDesktopLyrics);
  const isDesktopLyricsOpen = usePlayerStore((s) => s.isDesktopLyricsOpen);
  const currentMv = usePlayerStore((s) => s.currentMv);
  const openMvModal = usePlayerStore((s) => s.openMvModal);
  const glassTheme = useGlassThemeStore((s) => s.glassTheme);
  const t = usePlayerStore((s) => s.t());

  const { currentTimeMs, durationMs } = usePlaybackTime();
  const trackOffsetMs = currentTrack ? settings.lyricOffsets[currentTrack.id] ?? 0 : 0;
  const effectiveTimeMs =
    currentTimeMs - audioEngine.getOutputLatencyMs() + BASE_VOCAL_LEAD_MS + trackOffsetMs;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [manualScroll, setManualScroll] = useState(false);
  const manualTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const springPosRef = useRef(0);
  const springVelRef = useRef(0);
  const targetScrollRef = useRef(0);
  const springRafRef = useRef<number | null>(null);

  const lines = lyricsPayload?.lines ?? [];
  const isFrost = glassTheme === 'frost';

  const activeIndex = useMemo(() => {
    if (!lyricsPayload?.synced || lines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (effectiveTimeMs >= lines[i].timeMs) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [effectiveTimeMs, lines, lyricsPayload?.synced]);

  useEffect(() => {
    setManualScroll(false);
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
      springPosRef.current = 0;
      springVelRef.current = 0;
      targetScrollRef.current = 0;
    }
  }, [currentTrack?.id, isOpen, lyricsPayload?.selectedCandidateId]);

  useEffect(() => {
    if (!isOpen || manualScroll || activeIndex < 0) return;
    const container = containerRef.current;
    const el = lineRefs.current[activeIndex];
    if (!container || !el) return;

    const containerRect = container.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const relativeTop = elRect.top - containerRect.top + container.scrollTop;
    const target = Math.max(
      0,
      relativeTop - containerRect.height * 0.36 + elRect.height * 0.5
    );
    targetScrollRef.current = target;
  }, [activeIndex, isOpen, manualScroll]);

  useEffect(() => {
    if (!isOpen) return;

    const stiffness = 170;
    const damping = 26;
    const mass = 0.9;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      const container = containerRef.current;
      if (container && !manualScroll) {
        const diff = targetScrollRef.current - springPosRef.current;
        if (Math.abs(diff) > 0.35 || Math.abs(springVelRef.current) > 0.35) {
          const force = stiffness * diff - damping * springVelRef.current;
          const acc = force / mass;
          springVelRef.current += acc * dt;
          springPosRef.current += springVelRef.current * dt;
          container.scrollTop = springPosRef.current;
        }
      } else if (container && manualScroll) {
        springPosRef.current = container.scrollTop;
        springVelRef.current = 0;
      }

      springRafRef.current = requestAnimationFrame(step);
    };

    springRafRef.current = requestAnimationFrame(step);
    return () => {
      if (springRafRef.current !== null) cancelAnimationFrame(springRafRef.current);
    };
  }, [isOpen, manualScroll]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, setOpen]);

  const handleUserWheel = () => {
    setManualScroll(true);
    if (manualTimeoutRef.current) clearTimeout(manualTimeoutRef.current);
    manualTimeoutRef.current = setTimeout(() => {
      setManualScroll(false);
    }, 5500);
  };

  const handleResync = () => {
    setManualScroll(false);
    if (manualTimeoutRef.current) clearTimeout(manualTimeoutRef.current);
  };

  const handleSeekToLine = (timeMs: number) => {
    setManualScroll(false);
    audioEngine.seek(Math.max(0, timeMs - trackOffsetMs));
  };

  const handleSyncLineToNow = (lineTimeMs: number) => {
    if (!currentTrack) return;
    const exactOffset = Math.round(
      lineTimeMs - (currentTimeMs - audioEngine.getOutputLatencyMs() + BASE_VOCAL_LEAD_MS)
    );
    void setLyricOffsetExact(currentTrack.id, exactOffset);
    setManualScroll(false);
  };

  const crystal = deriveCrystalThemeFromPalette(palette);
  const accentGlow = rgbToCss(crystal.ribbonA, isFrost ? 0.36 : 0.58);
  const effectiveDurMs =
    durationMs > 0 ? durationMs : currentTrack ? currentTrack.duration * 1000 : 0;
  const progressPct =
    effectiveDurMs > 0 ? Math.min(100, Math.max(0, (currentTimeMs / effectiveDurMs) * 100)) : 0;

  return (
    <AnimatePresence>
      {isOpen && currentTrack && (
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.42, ease: [0.22, 1.15, 0.36, 1] }}
          style={{
            backgroundColor: isFrost
              ? rgbToCss(crystal.stageBgFrost, 0.88)
              : rgbToCss(crystal.stageBgDark, 0.82),
          }}
          className="fixed inset-0 z-30 flex flex-col overflow-hidden backdrop-blur-3xl"
        >
          {/* Layer 1: Blurred Cover Art Color Wash */}
          <div
            className="pointer-events-none absolute inset-0 overflow-hidden"
            style={{ opacity: isFrost ? 0.22 : 0.3 }}
          >
            <CoverArt
              src={currentTrack.coverUrl}
              title={currentTrack.title}
              artist={currentTrack.artist}
              className="h-full w-full scale-125 blur-[90px]"
              iconSize={0}
              loading="eager"
            />
          </div>

          {/* Layer 2: Adaptive Refractive Ambient Chambers */}
          <div
            className="pointer-events-none absolute -left-24 top-1/4 h-[520px] w-[520px] rounded-full blur-[125px] transition-colors duration-700"
            style={{
              backgroundColor: rgbToCss(crystal.ribbonA, 1),
              opacity: isFrost ? 0.3 : 0.4,
            }}
          />
          <div
            className="pointer-events-none absolute right-0 bottom-0 h-[480px] w-[480px] rounded-full blur-[135px] transition-colors duration-700"
            style={{
              backgroundColor: rgbToCss(crystal.ribbonB, 1),
              opacity: isFrost ? 0.24 : 0.34,
            }}
          />

          {/* Layer 3: Subtle Hue-Matched Reading Scrim */}
          <div
            className="pointer-events-none absolute inset-0 transition-colors duration-700"
            style={{
              background: isFrost
                ? `linear-gradient(135deg, ${rgbToCss(crystal.stageBgFrost, 0.42)}, ${rgbToCss(crystal.stageBgFrostEnd, 0.58)})`
                : `linear-gradient(135deg, ${rgbToCss(crystal.stageBgDark, 0.38)}, ${rgbToCss(crystal.stageBgDarkEnd, 0.58)})`,
            }}
          />

          {/* Top Bar */}
          <div className="app-drag relative z-10 flex flex-wrap items-center justify-between gap-3 px-5 lg:px-8 pt-5 lg:pt-8 pb-2">
            <div className="app-no-drag flex flex-wrap items-center gap-2.5">
              <span className="liquid-capsule rounded-full px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--lg-text)]">
                {t.lyrics.title}
              </span>
            </div>

            <div className="app-no-drag flex items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  usePlayerStore
                    .getState()
                    .showToast(
                      settings.language !== 'en'
                        ? 'Tính năng Karaoke hiện đang khóa để đảm bảo hiệu năng thiết bị'
                        : 'Karaoke mode is currently locked to protect device performance'
                    )
                }
                className="liquid-capsule flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold text-[var(--lg-text-muted)] opacity-55 hover:opacity-80"
              >
                <LockSimple size={13} weight="fill" />
                {t.karaoke.openBtn}
              </button>
              {currentMv && (
                <button
                  type="button"
                  onClick={() => void openMvModal()}
                  className="liquid-capsule flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold text-[var(--lg-text)]"
                >
                  <FilmSlate size={15} weight="fill" style={{ color: 'var(--accent)' }} />
                  {t.mv.watchMv}
                </button>
              )}

              {/* Fine 0.1s Offset Controls */}
              <div className="liquid-capsule flex items-center gap-1 rounded-full px-2.5 py-1">
                <span className="mr-1 text-[11.5px] text-[var(--lg-text-muted)]">
                  {t.lyrics.offsetLabel}
                </span>
                <button
                  type="button"
                  onClick={() => void adjustLyricOffset(currentTrack.id, -100)}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--lg-text-2)] hover:bg-[var(--lg-well)]"
                >
                  <Minus size={12} />
                </button>
                <span className="w-12 text-center font-mono text-[11.5px] font-semibold text-[var(--lg-text)] tabular-nums">
                  {trackOffsetMs >= 0
                    ? `+${(trackOffsetMs / 1000).toFixed(1)}s`
                    : `${(trackOffsetMs / 1000).toFixed(1)}s`}
                </span>
                <button
                  type="button"
                  onClick={() => void adjustLyricOffset(currentTrack.id, 100)}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--lg-text-2)] hover:bg-[var(--lg-well)]"
                >
                  <Plus size={12} />
                </button>
                {trackOffsetMs !== 0 && (
                  <button
                    type="button"
                    onClick={() => void setLyricOffsetExact(currentTrack.id, 0)}
                    title={t.lyrics.resetOffset}
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    className="ml-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                  >
                    0.0s
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => void toggleDesktopLyrics()}
                style={
                  isDesktopLyricsOpen
                    ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                    : undefined
                }
                className="liquid-capsule flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium text-[var(--lg-text)]"
              >
                <Desktop size={15} />
                {t.player.desktopLyrics}
              </button>

              <button
                type="button"
                onClick={() => setOpen(false)}
                className="liquid-capsule flex h-9 w-9 items-center justify-center rounded-full text-[var(--lg-text)] active:scale-95"
              >
                <CaretDown size={18} weight="bold" />
              </button>
            </div>
          </div>

          {/* Main Split Content */}
          <div className="relative z-10 grid flex-1 grid-cols-12 gap-5 lg:gap-8 overflow-hidden px-6 lg:px-10 pb-6 lg:pb-10 pt-2">
            {/* Left Artwork + Playback Column */}
            <div className="col-span-5 flex flex-col items-center justify-center pr-2 lg:pr-4">
              <motion.div
                key={currentTrack.id}
                initial={{ scale: 0.92, opacity: 0 }}
                animate={{ scale: isPlaying ? 1 : 0.94, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 280, damping: 26 }}
                className="aspect-square w-full max-w-[230px] lg:max-w-[340px] max-h-[34vh] lg:max-h-[45vh] overflow-hidden rounded-[28px] ring-1 ring-[var(--lg-border)]"
                style={{
                  boxShadow: `0 28px 80px -18px ${accentGlow}`,
                }}
              >
                <CoverArt
                  src={currentTrack.coverUrl}
                  title={currentTrack.title}
                  artist={currentTrack.artist}
                  className="aspect-square w-full h-full"
                  iconSize={64}
                  loading="eager"
                />
              </motion.div>

              <div className="mt-4 lg:mt-6 w-full max-w-[340px]">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="truncate text-[19px] lg:text-[22px] font-bold tracking-tight text-[var(--lg-text)]">
                      {currentTrack.title}
                    </h2>
                    <p className="mt-0.5 truncate text-[13.5px] lg:text-[15px] text-[var(--lg-text-2)]">
                      {currentTrack.artist}
                    </p>
                  </div>
                  <FrequencyVisualizer bars={18} width={86} height={26} />
                </div>

                <div className="mt-3.5 lg:mt-5">
                  <div
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                      if (effectiveDurMs > 0) {
                        audioEngine.seek(ratio * effectiveDurMs);
                      }
                    }}
                    className="group relative h-2 w-full cursor-pointer overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--lg-well)' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${progressPct}%`,
                        background: 'linear-gradient(90deg, var(--accent), var(--accent-2))',
                      }}
                    />
                  </div>
                  <div className="mt-2 flex justify-between font-mono text-[11.5px] text-[var(--lg-text-muted)] tabular-nums">
                    <span>{formatMs(currentTimeMs)}</span>
                    <span>{formatMs(durationMs || currentTrack.duration * 1000)}</span>
                  </div>
                </div>

                <div className="mt-3 lg:mt-4 flex items-center justify-center gap-6">
                  <button
                    type="button"
                    onClick={() => void prevTrack()}
                    className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--lg-text-2)] transition-all hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)] active:scale-90"
                  >
                    <SkipBack size={22} weight="fill" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void togglePlayPause()}
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-contrast)',
                      boxShadow: '0 10px 26px var(--accent-glow)',
                    }}
                    className="flex h-14 w-14 items-center justify-center rounded-full transition-transform duration-200 hover:scale-105 active:scale-95"
                  >
                    {isPlaying ? (
                      <Pause size={24} weight="fill" />
                    ) : (
                      <Play size={24} weight="fill" className="ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void nextTrack(false)}
                    className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--lg-text-2)] transition-all hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)] active:scale-90"
                  >
                    <SkipForward size={22} weight="fill" />
                  </button>
                </div>
              </div>
            </div>

            {/* Right Depth-of-Field Spring Lyrics Column */}
            <div className="relative col-span-7 flex flex-col overflow-hidden">
              {lyricsLoading ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 text-[var(--lg-text-muted)]">
                  <SpinnerGap size={30} className="animate-spin" style={{ color: 'var(--accent)' }} />
                  <p className="text-[14px]">{t.lyrics.searching}</p>
                </div>
              ) : lyricsPayload?.synced && lines.length > 0 ? (
                <>
                  <div
                    ref={containerRef}
                    onWheel={handleUserWheel}
                    onTouchStart={handleUserWheel}
                    style={{
                      maskImage:
                        'linear-gradient(to bottom, transparent 0%, black 14%, black 82%, transparent 100%)',
                      WebkitMaskImage:
                        'linear-gradient(to bottom, transparent 0%, black 14%, black 82%, transparent 100%)',
                    }}
                    className="relative flex-1 overflow-y-auto px-6 py-[24vh] scroll-auto"
                  >
                    <div className="space-y-6">
                      {lines.map((line, idx) => {
                        const isActive = idx === activeIndex;
                        const isIntroPreview = activeIndex < 0;
                        const dist = activeIndex >= 0 ? Math.abs(idx - activeIndex) : idx;
                        const blurPx = manualScroll
                          ? 0
                          : isIntroPreview
                            ? idx === 0
                              ? 0
                              : idx === 1
                                ? 0.6
                                : 1.5
                            : dist === 0
                              ? 0
                              : dist === 1
                                ? 0.7
                                : 1.8;
                        const opacity = manualScroll
                          ? isActive
                            ? 1
                            : 0.75
                          : isIntroPreview
                            ? idx === 0
                              ? 0.68
                              : idx === 1
                                ? 0.48
                                : 0.28
                            : isActive
                              ? 1
                              : dist === 1
                                ? 0.56
                                : 0.24;

                        const staggerDelay = manualScroll ? 0 : Math.min(dist * 0.015, 0.08);

                        return (
                          <motion.div
                            key={`${line.timeMs}_${idx}`}
                            animate={{
                              scale: isActive ? 1.03 : 0.985,
                              opacity,
                              filter: `blur(${blurPx}px)`,
                            }}
                            whileHover={{
                              opacity: 0.98,
                              filter: 'blur(0px)',
                              scale: isActive ? 1.035 : 1.01,
                            }}
                            transition={{
                              duration: 0.38,
                              delay: staggerDelay,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            className="group relative flex w-full origin-left items-center justify-between gap-3 rounded-2xl px-4 py-2 transition-colors hover:bg-[var(--lg-glass-subtle)]"
                          >
                            <button
                              ref={(el) => {
                                lineRefs.current[idx] = el;
                              }}
                              type="button"
                              onClick={() => handleSeekToLine(line.timeMs)}
                              className="flex-1 text-left"
                            >
                              <span
                                className={cn(
                                  'text-[21px] lg:text-[26px] xl:text-[30px] font-bold leading-[1.42] tracking-tight transition-colors duration-300',
                                  isActive ? 'text-[var(--lg-text)]' : 'text-[var(--lg-text-2)]'
                                )}
                                style={
                                  isActive && !isFrost
                                    ? { textShadow: `0 4px 28px ${accentGlow}` }
                                    : isActive && isFrost
                                      ? { color: 'var(--accent)' }
                                      : undefined
                                }
                              >
                                {line.text}
                              </span>
                            </button>

                            <div className="flex shrink-0 items-center gap-1.5 opacity-0 transition-opacity group-hover:opacity-100">
                              <button
                                type="button"
                                onClick={() => handleSyncLineToNow(line.timeMs)}
                                title={t.lyrics.syncHere}
                                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                                className="flex h-7 w-7 items-center justify-center rounded-full"
                              >
                                <Crosshair size={13} />
                              </button>
                              <span className="font-mono text-[11px] text-[var(--lg-text-muted)] tabular-nums">
                                {formatMs(line.timeMs)}
                              </span>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  </div>

                  <AnimatePresence>
                    {manualScroll && (
                      <motion.button
                        initial={{ opacity: 0, y: 12, scale: 0.94 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 12, scale: 0.94 }}
                        type="button"
                        onClick={handleResync}
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-contrast)',
                        }}
                        className="absolute bottom-6 right-8 flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold shadow-xl"
                      >
                        <ArrowsClockwise size={15} weight="bold" />
                        {t.lyrics.resync}
                      </motion.button>
                    )}
                  </AnimatePresence>
                </>
              ) : lyricsPayload?.plainText ? (
                <div className="flex-1 overflow-y-auto px-8 py-8">
                  <span className="liquid-capsule inline-block rounded-full px-3 py-1 text-[11.5px] text-[var(--lg-text-muted)]">
                    {t.lyrics.unsyncedTag}
                  </span>
                  <div className="mt-6 whitespace-pre-line text-[22px] font-semibold leading-[1.8] text-[var(--lg-text)]">
                    {lyricsPayload.plainText}
                  </div>
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 text-[var(--lg-text-muted)]">
                  <MusicNote size={44} weight="light" />
                  <p className="text-[16px] font-medium">{t.lyrics.instrumental}</p>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
