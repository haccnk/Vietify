import React from 'react';
import { Reorder } from 'framer-motion';
import {
  ArrowUp,
  DotsSixVertical,
  Shuffle,
  Trash,
  X,
} from '@phosphor-icons/react';
import { Track } from '../../types/music';
import { usePlayerStore } from '../../store/usePlayerStore';
import { CoverArt } from '../ui/CoverArt';
import { formatDuration } from '../../utils/format';

const itemKeyMap = new WeakMap<Track, string>();
let keyCounter = 0;

function getTrackKey(track: Track): string {
  let k = itemKeyMap.get(track);
  if (!k) {
    keyCounter++;
    k = `${track.id}_${keyCounter}`;
    itemKeyMap.set(track, k);
  }
  return k;
}

export const QueueEditorList: React.FC = () => {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const priorityQueue = usePlayerStore((s) => s.priorityQueue);
  const contextQueue = usePlayerStore((s) => s.contextQueue);
  const contextIndex = usePlayerStore((s) => s.contextIndex);
  const contextName = usePlayerStore((s) => s.contextName);
  const shuffle = usePlayerStore((s) => s.shuffle);
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  const reorderPriorityQueue = usePlayerStore((s) => s.reorderPriorityQueue);
  const removeFromPriorityQueue = usePlayerStore((s) => s.removeFromPriorityQueue);
  const clearPriorityQueue = usePlayerStore((s) => s.clearPriorityQueue);
  const reorderUpcomingContext = usePlayerStore((s) => s.reorderUpcomingContext);
  const removeFromUpcomingContext = usePlayerStore((s) => s.removeFromUpcomingContext);
  const jumpToQueueItem = usePlayerStore((s) => s.jumpToQueueItem);
  const playNextInQueue = usePlayerStore((s) => s.playNextInQueue);
  const t = usePlayerStore((s) => s.t());

  const upcomingContext = contextIndex >= 0 ? contextQueue.slice(contextIndex + 1) : contextQueue;

  return (
    <div className="space-y-5">
      {/* Now Playing */}
      {currentTrack && (
        <div>
          <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--lg-text-muted)]">
            {t.queue.nowPlaying}
          </p>
          <div
            className="flex items-center gap-3 rounded-2xl border p-2.5"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent-glow)',
            }}
          >
            <CoverArt
              src={currentTrack.coverUrl}
              title={currentTrack.title}
              artist={currentTrack.artist}
              className="h-10 w-10 shrink-0 rounded-xl"
              iconSize={16}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-[var(--lg-text)]">
                {currentTrack.title}
              </p>
              <p className="truncate text-[11.5px] text-[var(--lg-text-2)]">{currentTrack.artist}</p>
            </div>
            <div className={`mr-1 flex h-3.5 items-end gap-[2.5px] ${!isPlaying ? 'eq-paused' : ''}`}>
              <span className="eq-bar eq-bar-1 h-3 w-[2.5px] rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
              <span className="eq-bar eq-bar-2 h-2.5 w-[2.5px] rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
              <span className="eq-bar eq-bar-3 h-3.5 w-[2.5px] rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
            </div>
          </div>
        </div>
      )}

      {/* Priority Queue */}
      {priorityQueue.length > 0 && (
        <div>
          <div className="mb-2 flex items-center justify-between px-1">
            <span
              className="text-[11px] font-semibold uppercase tracking-[0.14em]"
              style={{ color: 'var(--accent)' }}
            >
              {t.queue.nextInQueue} ({priorityQueue.length})
            </span>
            <button
              type="button"
              onClick={clearPriorityQueue}
              className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--lg-text-muted)] hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)]"
            >
              <Trash size={11} />
              {t.queue.clearQueue}
            </button>
          </div>

          <Reorder.Group
            axis="y"
            values={priorityQueue}
            onReorder={reorderPriorityQueue}
            className="space-y-1"
          >
            {priorityQueue.map((tr, i) => (
              <Reorder.Item
                key={getTrackKey(tr)}
                value={tr}
                className="group flex items-center gap-2 rounded-xl border border-[var(--lg-border-soft)] bg-[var(--lg-glass-subtle)] px-2 py-1.5 hover:bg-[var(--lg-well)]"
              >
                <span className="cursor-grab text-[var(--lg-text-muted)] hover:text-[var(--lg-text)] active:cursor-grabbing">
                  <DotsSixVertical size={14} />
                </span>
                <button
                  type="button"
                  onClick={() => void jumpToQueueItem('priority', i)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <CoverArt
                    src={tr.coverUrl}
                    title={tr.title}
                    artist={tr.artist}
                    className="h-8 w-8 shrink-0 rounded-lg"
                    iconSize={13}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-semibold text-[var(--lg-text)]">
                      {tr.title}
                    </p>
                    <p className="truncate text-[11px] text-[var(--lg-text-muted)]">{tr.artist}</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => removeFromPriorityQueue(i)}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--lg-text-muted)] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)]"
                >
                  <X size={12} />
                </button>
              </Reorder.Item>
            ))}
          </Reorder.Group>
        </div>
      )}

      {/* Context Queue */}
      <div>
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <span className="truncate text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-text-muted)]">
            {t.queue.nextFrom.replace('{name}', contextName || t.nav.discover)}
          </span>
          {shuffle && (
            <span
              className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <Shuffle size={10} />
              {t.queue.shuffleOn}
            </span>
          )}
        </div>

        {upcomingContext.length === 0 ? (
          <p className="px-1 text-[12.5px] text-[var(--lg-text-muted)]">{t.queue.empty}</p>
        ) : (
          <Reorder.Group
            axis="y"
            values={upcomingContext}
            onReorder={reorderUpcomingContext}
            className="space-y-1"
          >
            {upcomingContext.map((tr, i) => (
              <Reorder.Item
                key={getTrackKey(tr)}
                value={tr}
                className="group flex items-center gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-[var(--lg-glass-subtle)]"
              >
                <span className="cursor-grab text-[var(--lg-text-muted)] active:cursor-grabbing">
                  <DotsSixVertical size={14} />
                </span>
                <button
                  type="button"
                  onClick={() => void jumpToQueueItem('context', i)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <CoverArt
                    src={tr.coverUrl}
                    title={tr.title}
                    artist={tr.artist}
                    className="h-8 w-8 shrink-0 rounded-lg"
                    iconSize={13}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12.5px] font-medium text-[var(--lg-text)]">
                      {tr.title}
                    </p>
                    <p className="truncate text-[11px] text-[var(--lg-text-muted)]">{tr.artist}</p>
                  </div>
                </button>
                <div className="relative flex h-6 w-12 shrink-0 items-center justify-end gap-0.5">
                  <span className="font-mono text-[10.5px] text-[var(--lg-text-muted)] tabular-nums transition-opacity group-hover:opacity-0">
                    {formatDuration(tr.duration)}
                  </span>
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => playNextInQueue(tr)}
                      title={t.album.playNext}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--lg-text-muted)] hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)]"
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromUpcomingContext(i)}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--lg-text-muted)] hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)]"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
              </Reorder.Item>
            ))}
          </Reorder.Group>
        )}
      </div>
    </div>
  );
};
