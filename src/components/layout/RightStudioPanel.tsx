import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowsOut,
  FilmSlate,
  MusicNotes,
  Queue as QueueIcon,
  SpinnerGap,
  TextAlignLeft,
  X,
} from '@phosphor-icons/react';
import { audioEngine, usePlaybackTime } from '../../audio/AudioEngine';
import { usePlayerStore } from '../../store/usePlayerStore';
import { rgbToCss } from '../../utils/colorExtractor';
import { cn } from '../../utils/format';
import { CoverArt } from '../ui/CoverArt';
import { QueueEditorList } from '../audio/QueueEditorList';

const BASE_VOCAL_LEAD_MS = 55;

export const RightStudioPanel: React.FC = () => {
  const isOpen = usePlayerStore((s) => s.isRightPanelOpen);
  const toggleRightPanel = usePlayerStore((s) => s.toggleRightPanel);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const priorityQueue = usePlayerStore((s) => s.priorityQueue);
  const lyricsPayload = usePlayerStore((s) => s.lyricsPayload);
  const lyricsLoading = usePlayerStore((s) => s.lyricsLoading);
  const palette = usePlayerStore((s) => s.ambientPalette);
  const settings = usePlayerStore((s) => s.settings);
  const setImmersiveLyricsOpen = usePlayerStore((s) => s.setImmersiveLyricsOpen);
  const currentMv = usePlayerStore((s) => s.currentMv);
  const openMvModal = usePlayerStore((s) => s.openMvModal);
  const t = usePlayerStore((s) => s.t());

  const [tab, setTab] = useState<'lyrics' | 'queue'>('lyrics');
  const { currentTimeMs } = usePlaybackTime();

  const listRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const trackOffsetMs = currentTrack ? settings.lyricOffsets[currentTrack.id] ?? 0 : 0;
  const effectiveTimeMs =
    currentTimeMs - audioEngine.getOutputLatencyMs() + BASE_VOCAL_LEAD_MS + trackOffsetMs;
  const lines = lyricsPayload?.lines ?? [];

  const activeIndex = useMemo(() => {
    if (!lyricsPayload?.synced || lines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (effectiveTimeMs >= lines[i].timeMs) idx = i;
      else break;
    }
    return idx;
  }, [effectiveTimeMs, lines, lyricsPayload?.synced]);

  useEffect(() => {
    if (tab !== 'lyrics' || activeIndex < 0) return;
    const container = listRef.current;
    const el = lineRefs.current[activeIndex];
    if (!container || !el) return;

    const cRect = container.getBoundingClientRect();
    const eRect = el.getBoundingClientRect();
    const topTarget =
      eRect.top - cRect.top + container.scrollTop - cRect.height * 0.38 + eRect.height * 0.5;
    container.scrollTo({
      top: Math.max(0, topTarget),
      behavior: 'smooth',
    });
  }, [activeIndex, tab]);

  if (!isOpen) return null;

  const accentGlow = rgbToCss(palette[0], 0.34);

  return (
    <aside className="liquid-panel glass-sheen fixed right-3.5 top-16 bottom-3.5 z-30 flex w-[332px] shrink-0 flex-col overflow-hidden rounded-[26px] xl:relative xl:inset-auto xl:z-10 xl:w-[316px] 2xl:w-[336px]">
      {/* Top Tabs */}
      <div
        className="flex items-center justify-between gap-2 border-b px-3 py-3"
        style={{ borderColor: 'var(--lg-border-soft)' }}
      >
        <div
          className="flex h-8 shrink-0 items-center gap-0.5 rounded-full p-0.5"
          style={{ backgroundColor: 'var(--lg-well)' }}
        >
          <button
            type="button"
            onClick={() => setTab('lyrics')}
            title={t.player.lyrics}
            className={cn(
              'relative flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[11.5px] font-semibold transition-colors',
              tab === 'lyrics' ? 'text-[var(--accent-contrast)]' : 'text-[var(--lg-text-muted)] hover:text-[var(--lg-text)]'
            )}
          >
            {tab === 'lyrics' && (
              <motion.span
                layoutId="studio-tab-pill"
                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                className="absolute inset-0 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            )}
            <TextAlignLeft size={13} className="relative z-10 shrink-0" />
            <span className="relative z-10">{t.player.lyricsShort}</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('queue')}
            title={t.queue.title}
            className={cn(
              'relative flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[11.5px] font-semibold transition-colors',
              tab === 'queue' ? 'text-[var(--accent-contrast)]' : 'text-[var(--lg-text-muted)] hover:text-[var(--lg-text)]'
            )}
          >
            {tab === 'queue' && (
              <motion.span
                layoutId="studio-tab-pill"
                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                className="absolute inset-0 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            )}
            <QueueIcon size={13} className="relative z-10 shrink-0" />
            <span className="relative z-10">{t.queue.shortTitle}</span>
            {priorityQueue.length > 0 && (
              <span
                className="relative z-10 rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none"
                style={
                  tab === 'queue'
                    ? { backgroundColor: 'rgba(0,0,0,0.16)', color: 'var(--accent-contrast)' }
                    : { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                }
              >
                {priorityQueue.length}
              </span>
            )}
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {currentMv && (
            <button
              type="button"
              onClick={() => void openMvModal()}
              title={t.mv.watchMv}
              className="liquid-capsule flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[11.5px] font-semibold text-[var(--lg-text)]"
            >
              <FilmSlate size={13} weight="fill" className="shrink-0" />
              <span>{t.mv.badge}</span>
            </button>
          )}
          {currentTrack && (
            <button
              type="button"
              onClick={() => setImmersiveLyricsOpen(true)}
              title={t.player.lyrics}
              className="liquid-capsule flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--lg-text-2)]"
            >
              <ArrowsOut size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={toggleRightPanel}
            className="liquid-capsule flex xl:hidden h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--lg-text-2)]"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {!currentTrack && tab === 'lyrics' ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center text-[var(--lg-text-muted)]">
          <MusicNotes size={36} weight="light" />
          <p className="mt-3 text-[13.5px] font-semibold text-[var(--lg-text)]">
            {t.player.nothingPlaying}
          </p>
          <p className="mt-1 text-[12px]">{t.player.chooseTrack}</p>
        </div>
      ) : tab === 'queue' ? (
        <div className="flex-1 overflow-y-auto px-3.5 py-4">
          <QueueEditorList />
        </div>
      ) : (
        <>
          {/* Compact Now Playing Hero Card */}
          <div className="p-4 pb-2.5">
            <div
              onClick={() => setImmersiveLyricsOpen(true)}
              className="group relative aspect-square w-full max-w-[220px] mx-auto xl:max-w-none cursor-pointer overflow-hidden rounded-[22px] ring-1 ring-[var(--lg-border)]"
              style={{ boxShadow: `0 20px 44px -14px ${accentGlow}` }}
            >
              <CoverArt
                src={currentTrack!.coverUrl}
                title={currentTrack!.title}
                artist={currentTrack!.artist}
                className="h-full w-full"
                imgClassName="transition-transform duration-700 group-hover:scale-105"
                iconSize={48}
                loading="eager"
              />
            </div>

            <div className="mt-3 px-0.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="truncate text-[15.5px] font-bold text-[var(--lg-text)]">
                  {currentTrack!.title}
                </h3>
                {currentTrack!.localPath ? (
                  <span className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                    320K
                  </span>
                ) : currentTrack!.sourceType === 'spotify' ? (
                  <span className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                    SPOTIFY
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 truncate text-[12.5px] text-[var(--lg-text-muted)]">
                {currentTrack!.artist}
              </p>
            </div>
          </div>

          <div className="flex-1 overflow-hidden px-3 pb-3.5">
            {lyricsLoading ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-[var(--lg-text-muted)]">
                <SpinnerGap size={22} className="animate-spin" />
                <p className="text-[12px]">{t.lyrics.searching}</p>
              </div>
            ) : lyricsPayload?.synced && lines.length > 0 ? (
              <div
                ref={listRef}
                style={{
                  maskImage:
                    'linear-gradient(to bottom, transparent 0%, black 12%, black 86%, transparent 100%)',
                  WebkitMaskImage:
                    'linear-gradient(to bottom, transparent 0%, black 12%, black 86%, transparent 100%)',
                }}
                className="h-full space-y-2 overflow-y-auto px-1.5 py-10"
              >
                {lines.map((line, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={`${line.timeMs}_${idx}`}
                      ref={(el) => {
                        lineRefs.current[idx] = el;
                      }}
                      type="button"
                      onClick={() => audioEngine.seek(Math.max(0, line.timeMs - trackOffsetMs))}
                      style={
                        isActive
                          ? {
                              backgroundColor: 'var(--accent-soft)',
                              borderColor: 'var(--accent-glow)',
                            }
                          : undefined
                      }
                      className={cn(
                        'block w-full rounded-[14px] border border-transparent px-3 py-2 text-left text-[13.5px] leading-[1.45] transition-all duration-300',
                        isActive
                          ? 'font-bold text-[var(--lg-text)] scale-[1.015]'
                          : 'font-medium text-[var(--lg-text-muted)] hover:bg-[var(--lg-glass-subtle)] hover:text-[var(--lg-text)]'
                      )}
                    >
                      {line.text}
                    </button>
                  );
                })}
              </div>
            ) : lyricsPayload?.plainText ? (
              <div className="h-full overflow-y-auto px-2 py-2 whitespace-pre-line text-[13px] leading-[1.7] text-[var(--lg-text-2)]">
                {lyricsPayload.plainText}
              </div>
            ) : (
              <div className="flex h-full items-center justify-center px-4 text-center text-[12.5px] text-[var(--lg-text-muted)]">
                {t.lyrics.instrumental}
              </div>
            )}
          </div>
        </>
      )}
    </aside>
  );
};
