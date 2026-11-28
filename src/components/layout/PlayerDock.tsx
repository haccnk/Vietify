import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowsOut,
  Desktop,
  FilmSlate,
  Heart,
  ListPlus,
  MicrophoneStage,
  MoonStars,
  Pause,
  Play,
  Queue,
  Repeat,
  RepeatOnce,
  Shuffle,
  SidebarSimple,
  SkipBack,
  SkipForward,
  Sliders,
  SpeakerHigh,
  SpeakerX,
  SpinnerGap,
  TextAlignLeft,
} from '@phosphor-icons/react';
import { audioEngine, usePlaybackTime } from '../../audio/AudioEngine';
import { useKaraokeStore } from '../../store/useKaraokeStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { cn, formatDuration, formatMs } from '../../utils/format';
import { FrequencyVisualizer } from '../audio/FrequencyVisualizer';
import { ArtistLinks } from '../ui/ArtistLinks';
import { CoverArt } from '../ui/CoverArt';

export const PlayerDock: React.FC = () => {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isLoadingStream = usePlayerStore((s) => s.isLoadingStream);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const repeat = usePlayerStore((s) => s.repeat);
  const volume = usePlayerStore((s) => s.volume);
  const muted = usePlayerStore((s) => s.muted);
  const favorites = usePlayerStore((s) => s.favorites);
  const downloadedTracks = usePlayerStore((s) => s.downloadedTracks);
  const priorityQueue = usePlayerStore((s) => s.priorityQueue);
  const sleepTimer = usePlayerStore((s) => s.sleepTimer);
  const isImmersiveLyricsOpen = usePlayerStore((s) => s.isImmersiveLyricsOpen);
  const isDesktopLyricsOpen = usePlayerStore((s) => s.isDesktopLyricsOpen);
  const isEqOpen = usePlayerStore((s) => s.isEqOpen);
  const isQueueOpen = usePlayerStore((s) => s.isQueueOpen);
  const isRightPanelOpen = usePlayerStore((s) => s.isRightPanelOpen);

  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle);
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeat);
  const setVolume = usePlayerStore((s) => s.setVolume);
  const toggleFavorite = usePlayerStore((s) => s.toggleFavorite);
  const openAddToPlaylistModal = usePlayerStore((s) => s.openAddToPlaylistModal);
  const setImmersiveLyricsOpen = usePlayerStore((s) => s.setImmersiveLyricsOpen);
  const toggleDesktopLyrics = usePlayerStore((s) => s.toggleDesktopLyrics);
  const setEqOpen = usePlayerStore((s) => s.setEqOpen);
  const setQueueOpen = usePlayerStore((s) => s.setQueueOpen);
  const toggleRightPanel = usePlayerStore((s) => s.toggleRightPanel);
  const setSleepTimer = usePlayerStore((s) => s.setSleepTimer);
  const currentMv = usePlayerStore((s) => s.currentMv);
  const isMvOpen = usePlayerStore((s) => s.isMvOpen);
  const openMvModal = usePlayerStore((s) => s.openMvModal);
  const isKaraokeOpen = useKaraokeStore((s) => s.isOpen);
  const vocalLevel = useKaraokeStore((s) => s.vocalLevel);
  const activeBeat = useKaraokeStore((s) => s.activeBeat);
  const toggleKaraoke = useKaraokeStore((s) => s.toggleKaraoke);
  const t = usePlayerStore((s) => s.t());

  const { currentTimeMs, durationMs } = usePlaybackTime();
  const [sleepMenuOpen, setSleepMenuOpen] = useState(false);
  const [dragPct, setDragPct] = useState<number | null>(null);
  const [hoverPct, setHoverPct] = useState<number | null>(null);
  const [isDraggingVol, setIsDraggingVol] = useState(false);
  const [heartBurstKey, setHeartBurstKey] = useState(0);
  const seekBarRef = useRef<HTMLDivElement | null>(null);
  const volPillRef = useRef<HTMLDivElement | null>(null);
  const sleepMenuRef = useRef<HTMLDivElement | null>(null);
  const draggingVolRef = useRef(false);

  useEffect(() => {
    if (!sleepMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (sleepMenuRef.current && !sleepMenuRef.current.contains(e.target as Node)) {
        setSleepMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSleepMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [sleepMenuOpen]);

  const effectiveDurMs =
    durationMs > 0 ? durationMs : currentTrack ? currentTrack.duration * 1000 : 0;
  const progressPct =
    effectiveDurMs > 0
      ? Math.min(100, Math.max(0, (currentTimeMs / effectiveDurMs) * 100))
      : 0;
  const displayPct = dragPct ?? progressPct;
  const displayTimeMs =
    dragPct !== null ? Math.round((dragPct / 100) * effectiveDurMs) : currentTimeMs;
  const tooltipPct = dragPct ?? hoverPct;
  const tooltipTimeMs =
    tooltipPct !== null ? Math.round((tooltipPct / 100) * effectiveDurMs) : 0;

  const isFav = currentTrack ? favorites.some((f) => f.id === currentTrack.id) : false;
  const isOffline = currentTrack
    ? Boolean(currentTrack.localPath || downloadedTracks[currentTrack.id]?.localPath)
    : false;

  const calcRatioFromEl = (el: HTMLDivElement | null, clientX: number): number => {
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handleSeekPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!currentTrack || effectiveDurMs <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const ratio = calcRatioFromEl(seekBarRef.current, e.clientX);
    setDragPct(ratio * 100);
  };

  const handleSeekPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!currentTrack || effectiveDurMs <= 0) return;
    const ratio = calcRatioFromEl(seekBarRef.current, e.clientX);
    const nextHover = Math.round(ratio * 500) / 5;
    setHoverPct((prev) => (prev === nextHover ? prev : nextHover));
    if (dragPct !== null) {
      setDragPct(ratio * 100);
    }
  };

  const handleSeekPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPct === null) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const el = seekBarRef.current;
    const ratio = calcRatioFromEl(el, e.clientX);
    setDragPct(null);
    if (el) {
      const rect = el.getBoundingClientRect();
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      if (!inside) {
        setHoverPct(null);
      }
    }
    if (currentTrack && effectiveDurMs > 0) {
      audioEngine.seek(ratio * effectiveDurMs);
    }
  };

  const handleSeekPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragPct(null);
    setHoverPct(null);
  };

  const effectiveVol = muted ? 0 : volume;
  const volPct = Math.round(effectiveVol * 100);

  const updateVolumeFromClientX = (clientX: number) => {
    const ratio = calcRatioFromEl(volPillRef.current, clientX);
    setVolume(Number(ratio.toFixed(2)), false);
  };

  const handleHeartClick = () => {
    if (!currentTrack) return;
    setHeartBurstKey((k) => k + 1);
    void toggleFavorite(currentTrack);
  };

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center">
      <div className="liquid-dock glass-sheen pointer-events-auto relative grid h-[82px] w-full grid-cols-[minmax(170px,1fr)_minmax(230px,1.25fr)_auto] items-center gap-3 rounded-[26px] px-4">
        {/* Left: Cover + Track Metadata + Spring Heart + Add to Playlist */}
        <div className="flex min-w-0 items-center gap-3">
          <div
            onClick={() => currentTrack && setImmersiveLyricsOpen(!isImmersiveLyricsOpen)}
            className="group relative h-12 w-12 lg:h-14 lg:w-14 shrink-0 cursor-pointer overflow-hidden rounded-[14px] ring-1 ring-[var(--lg-border)]"
          >
            <CoverArt
              src={currentTrack?.coverUrl}
              title={currentTrack?.title || 'Vietify'}
              artist={currentTrack?.artist}
              className="h-full w-full"
              imgClassName="transition-transform duration-500 group-hover:scale-110"
              iconSize={22}
              loading="eager"
            />
            {currentTrack && (
              <div className="on-media-white absolute inset-0 z-20 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                <ArrowsOut size={16} weight="bold" className="text-white" />
              </div>
            )}
          </div>

          <div className="min-w-0">
            {currentTrack ? (
              <>
                <div className="flex min-w-0 items-center gap-1.5">
                  <p
                    onClick={() => setImmersiveLyricsOpen(true)}
                    className="min-w-0 cursor-pointer truncate text-[13.5px] font-semibold text-[var(--lg-text)] hover:underline"
                  >
                    {currentTrack.title}
                  </p>
                  {isOffline && (
                    <span className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-300">
                      320k
                    </span>
                  )}
                </div>
                <div className="truncate text-[12px] text-[var(--lg-text-muted)]">
                  {isLoadingStream ? (
                    t.player.streamLoading
                  ) : (
                    <ArtistLinks artist={currentTrack.artist} />
                  )}
                </div>
              </>
            ) : (
              <>
                <p className="truncate text-[13px] font-semibold text-[var(--lg-text)]">
                  {t.player.nothingPlaying}
                </p>
                <p className="truncate text-[11.5px] text-[var(--lg-text-muted)]">
                  {t.player.chooseTrack}
                </p>
              </>
            )}
          </div>

          {currentTrack && (
            <div className="ml-0.5 flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={handleHeartClick}
                title={isFav ? t.playlist.likedToggleRemove : t.playlist.likedToggleAdd}
                className={cn(
                  'relative flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--lg-well)]',
                  isFav ? 'text-rose-500' : 'text-[var(--lg-text-muted)] hover:text-[var(--lg-text)]'
                )}
              >
                {heartBurstKey > 0 && isFav && (
                  <span
                    key={`ring-${heartBurstKey}`}
                    className="animate-heart-ring pointer-events-none absolute inset-1 rounded-full border border-rose-400"
                  />
                )}
                <Heart
                  key={`icon-${heartBurstKey}`}
                  size={16}
                  weight={isFav ? 'fill' : 'regular'}
                  className={heartBurstKey > 0 ? 'animate-heart-pop' : undefined}
                />
              </button>
              <button
                type="button"
                onClick={() => openAddToPlaylistModal(currentTrack)}
                title={t.album.addToPlaylist}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--lg-text-muted)] transition-colors hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)]"
              >
                <ListPlus size={16} />
              </button>
            </div>
          )}
        </div>

        {/* Center: Transport & Interactive Expandable Pill Seekbar */}
        <div className="flex w-full max-w-[520px] mx-auto flex-col items-center gap-1.5">
          <div className="flex items-center gap-2.5 lg:gap-3.5">
            <button
              type="button"
              onClick={toggleShuffle}
              title={t.album.shufflePlay}
              className="flex h-8 w-8 items-center justify-center rounded-full transition-colors"
              style={
                shuffle
                  ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                  : { color: 'var(--lg-text-muted)' }
              }
            >
              <Shuffle size={15} weight={shuffle ? 'bold' : 'regular'} />
            </button>

            <button
              type="button"
              onClick={() => void prevTrack()}
              disabled={!currentTrack}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--lg-text)] transition-transform hover:bg-[var(--lg-well)] active:scale-90 disabled:opacity-35"
            >
              <SkipBack size={18} weight="fill" />
            </button>

            <button
              type="button"
              onClick={() => void togglePlayPause()}
              disabled={!currentTrack}
              className="flex h-9 w-9 lg:h-10 lg:w-10 items-center justify-center rounded-full shadow-lg transition-transform duration-150 hover:scale-105 active:scale-95 disabled:opacity-40"
              style={{
                backgroundColor: 'var(--lg-play-bg)',
                color: 'var(--lg-play-fg)',
              }}
            >
              {isLoadingStream ? (
                <SpinnerGap size={18} className="animate-spin" />
              ) : (
                <AnimatePresence mode="wait" initial={false}>
                  {isPlaying ? (
                    <motion.span
                      key="pause"
                      initial={{ scale: 0.7, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.7, opacity: 0 }}
                      transition={{ duration: 0.14 }}
                    >
                      <Pause size={17} weight="fill" />
                    </motion.span>
                  ) : (
                    <motion.span
                      key="play"
                      initial={{ scale: 0.7, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.7, opacity: 0 }}
                      transition={{ duration: 0.14 }}
                    >
                      <Play size={17} weight="fill" className="ml-0.5" />
                    </motion.span>
                  )}
                </AnimatePresence>
              )}
            </button>

            <button
              type="button"
              onClick={() => void nextTrack(false)}
              disabled={!currentTrack}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--lg-text)] transition-transform hover:bg-[var(--lg-well)] active:scale-90 disabled:opacity-35"
            >
              <SkipForward size={18} weight="fill" />
            </button>

            <button
              type="button"
              onClick={cycleRepeat}
              className="flex h-8 w-8 items-center justify-center rounded-full transition-colors"
              style={
                repeat !== 'off'
                  ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                  : { color: 'var(--lg-text-muted)' }
              }
            >
              {repeat === 'one' ? (
                <RepeatOnce size={15} weight="bold" />
              ) : (
                <Repeat size={15} weight={repeat !== 'off' ? 'bold' : 'regular'} />
              )}
            </button>
          </div>

          <div className="flex w-full items-center gap-2">
            <span className="w-9 shrink-0 text-right font-mono text-[11px] text-[var(--lg-text-muted)] tabular-nums">
              {formatMs(displayTimeMs)}
            </span>
            <div
              ref={seekBarRef}
              onPointerDown={handleSeekPointerDown}
              onPointerMove={handleSeekPointerMove}
              onPointerLeave={() => {
                if (dragPct === null) setHoverPct(null);
              }}
              onPointerUp={handleSeekPointerUp}
              onPointerCancel={handleSeekPointerCancel}
              className="group relative flex h-4 flex-1 cursor-pointer touch-none select-none items-center"
            >
              {/* Frosted hover/drag timestamp tooltip */}
              {currentTrack && effectiveDurMs > 0 && tooltipPct !== null && (
                <div
                  style={{ left: `${Math.max(4, Math.min(96, tooltipPct))}%` }}
                  className="liquid-capsule pointer-events-none absolute -top-7 -translate-x-1/2 rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[var(--lg-text)] shadow-md tabular-nums"
                >
                  {formatMs(tooltipTimeMs)}
                </div>
              )}

              <div
                className={cn(
                  'w-full overflow-hidden rounded-full transition-[height] duration-150',
                  dragPct !== null ? 'h-2.5' : 'h-1.5 group-hover:h-2.5'
                )}
                style={{ backgroundColor: 'var(--lg-well)' }}
              >
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${displayPct}%`,
                    background: 'linear-gradient(90deg, var(--accent), var(--accent-2))',
                  }}
                />
              </div>
            </div>
            <span className="w-9 shrink-0 font-mono text-[11px] text-[var(--lg-text-muted)] tabular-nums">
              {formatMs(effectiveDurMs)}
            </span>
          </div>
        </div>

        {/* Right: Visualizer, Feature Pills, One UI 7 Chunky Volume Pill Slider */}
        <div className="relative flex min-w-0 items-center justify-end gap-1">
          {!isRightPanelOpen && (
            <div className="hidden 2xl:block mr-1 shrink-0">
              <FrequencyVisualizer bars={14} width={58} height={22} />
            </div>
          )}

          {currentMv && (
            <button
              type="button"
              onClick={() => void openMvModal()}
              title={t.mv.watchMv}
              className="liquid-capsule flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 font-mono text-[10.5px] font-semibold transition-transform hover:scale-105"
              style={
                isMvOpen
                  ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                  : { color: 'var(--accent)' }
              }
            >
              <FilmSlate size={13} weight="fill" />
              <span>{t.mv.badge}</span>
            </button>
          )}

          <button
            type="button"
            disabled={!currentTrack}
            onClick={() => void toggleKaraoke()}
            title={`${t.karaoke.openBtn} (K)`}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-35"
            style={
              isKaraokeOpen || vocalLevel < 0.98 || Boolean(activeBeat)
                ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                : { color: 'var(--lg-text-muted)' }
            }
          >
            <MicrophoneStage size={16} weight={isKaraokeOpen ? 'fill' : 'regular'} />
          </button>

          <button
            type="button"
            disabled={!currentTrack}
            onClick={() => setImmersiveLyricsOpen(!isImmersiveLyricsOpen)}
            title={t.player.lyrics}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-35"
            style={
              isImmersiveLyricsOpen
                ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                : { color: 'var(--lg-text-muted)' }
            }
          >
            <TextAlignLeft size={16} />
          </button>

          <button
            type="button"
            onClick={() => void toggleDesktopLyrics()}
            title={t.player.desktopLyrics}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors"
            style={
              isDesktopLyricsOpen
                ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                : { color: 'var(--lg-text-muted)' }
            }
          >
            <Desktop size={16} />
          </button>

          <button
            type="button"
            onClick={() => setEqOpen(!isEqOpen)}
            title={t.player.equalizer}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors"
            style={
              isEqOpen
                ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                : { color: 'var(--lg-text-muted)' }
            }
          >
            <Sliders size={16} />
          </button>

          <div ref={sleepMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setSleepMenuOpen((v) => !v)}
              title={t.player.sleepTimer}
              className="flex h-8 w-8 items-center justify-center rounded-full transition-colors"
              style={
                sleepTimer.mode !== 'off'
                  ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                  : { color: 'var(--lg-text-muted)' }
              }
            >
              <MoonStars size={16} />
            </button>

            {sleepMenuOpen && (
              <div className="liquid-dock absolute bottom-11 right-0 z-30 w-48 rounded-[20px] p-2">
                {sleepTimer.mode !== 'off' && (
                  <p
                    className="px-2.5 py-1 font-mono text-[11px] font-semibold"
                    style={{ color: 'var(--accent)' }}
                  >
                    {sleepTimer.mode === 'end-of-track'
                      ? t.player.sleepEndTrack
                      : t.player.sleepActive.replace(
                          '{time}',
                          formatDuration(sleepTimer.remainingSec)
                        )}
                  </p>
                )}
                {[
                  { label: t.player.sleepOff, val: null },
                  { label: t.player.sleepEndTrack, val: 'end-of-track' as const },
                  { label: t.player.sleepMinutes.replace('{m}', '15'), val: 15 },
                  { label: t.player.sleepMinutes.replace('{m}', '30'), val: 30 },
                  { label: t.player.sleepMinutes.replace('{m}', '45'), val: 45 },
                  { label: t.player.sleepMinutes.replace('{m}', '60'), val: 60 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      setSleepTimer(opt.val);
                      setSleepMenuOpen(false);
                    }}
                    className="w-full rounded-xl px-2.5 py-1.5 text-left text-[12.5px] text-[var(--lg-text-2)] hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)]"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setQueueOpen(!isQueueOpen)}
            title={t.player.queue}
            className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors"
            style={
              isQueueOpen
                ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                : { color: 'var(--lg-text-muted)' }
            }
          >
            <Queue size={16} />
            {priorityQueue.length > 0 && (
              <span
                className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full px-1 font-mono text-[9px] font-bold"
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                {priorityQueue.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleRightPanel}
            title={t.player.studioPanel}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors"
            style={
              isRightPanelOpen
                ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                : { color: 'var(--lg-text-muted)' }
            }
          >
            <SidebarSimple size={16} />
          </button>

          {/* One UI 7 Chunky Horizontal Volume Pill Slider */}
          <div
            ref={volPillRef}
            role="slider"
            tabIndex={0}
            aria-label="Volume"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={volPct}
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY < 0 ? 0.05 : -0.05;
              const next = Math.max(0, Math.min(1, effectiveVol + delta));
              setVolume(Number(next.toFixed(2)), false);
            }}
            onPointerDown={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              draggingVolRef.current = true;
              setIsDraggingVol(true);
              e.currentTarget.setPointerCapture(e.pointerId);
              updateVolumeFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (!draggingVolRef.current) return;
              updateVolumeFromClientX(e.clientX);
            }}
            onPointerUp={(e) => {
              if (!draggingVolRef.current) return;
              draggingVolRef.current = false;
              setIsDraggingVol(false);
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }}
            onPointerCancel={(e) => {
              draggingVolRef.current = false;
              setIsDraggingVol(false);
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                e.preventDefault();
                setVolume(Number(Math.min(1, effectiveVol + 0.05).toFixed(2)), false);
              } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                e.preventDefault();
                setVolume(Number(Math.max(0, effectiveVol - 0.05).toFixed(2)), false);
              }
            }}
            className="liquid-capsule relative ml-1 flex h-8 w-[104px] shrink-0 cursor-ew-resize touch-none select-none items-center overflow-hidden rounded-full"
          >
            {/* Dynamic Song-Tinted Liquid Fill inside One UI Volume Pill */}
            <div
              className={cn(
                'pointer-events-none absolute inset-y-0 left-0 rounded-full',
                !isDraggingVol && 'transition-[width] duration-75'
              )}
              style={{
                width: `${volPct}%`,
                background: 'linear-gradient(90deg, var(--accent-soft), var(--accent))',
                opacity: muted ? 0.35 : 0.82,
              }}
            />

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setVolume(volume, !muted);
              }}
              className="relative z-10 ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--lg-text)] hover:bg-white/15"
            >
              {muted || volume === 0 ? <SpeakerX size={14} weight="bold" /> : <SpeakerHigh size={14} weight="bold" />}
            </button>

            <span
              className="pointer-events-none relative z-10 ml-auto pr-2.5 font-mono text-[10.5px] font-semibold tabular-nums transition-colors duration-150"
              style={{
                color: volPct > 70 && !muted ? 'var(--accent-contrast)' : 'var(--lg-text)',
              }}
            >
              {volPct}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
