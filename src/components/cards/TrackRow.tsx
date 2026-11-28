import React, { useState } from 'react';
import {
  ArrowBendRightUp,
  CheckCircle,
  DotsThree,
  DownloadSimple,
  Heart,
  Play,
  Plus,
  SpinnerGap,
} from '@phosphor-icons/react';
import { Track } from '../../types/music';
import { usePlayerStore } from '../../store/usePlayerStore';
import { cn, formatDuration } from '../../utils/format';
import { ArtistLinks } from '../ui/ArtistLinks';
import { CoverArt } from '../ui/CoverArt';

interface TrackRowProps {
  track: Track;
  index: number;
  queueContext?: Track[];
  contextName?: string;
  showCover?: boolean;
  showAlbum?: boolean;
  useTrackNumber?: boolean;
  indexPrefix?: string;
}

export const TrackRow: React.FC<TrackRowProps> = ({
  track,
  index,
  queueContext,
  contextName,
  showCover = true,
  showAlbum = true,
  useTrackNumber = false,
  indexPrefix = '',
}) => {
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isLoadingStream = usePlayerStore((s) => s.isLoadingStream);
  const favorites = usePlayerStore((s) => s.favorites);
  const downloadedTracks = usePlayerStore((s) => s.downloadedTracks);
  const downloads = usePlayerStore((s) => s.downloads);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const toggleFavorite = usePlayerStore((s) => s.toggleFavorite);
  const enqueueDownloads = usePlayerStore((s) => s.enqueueDownloads);
  const playNextInQueue = usePlayerStore((s) => s.playNextInQueue);
  const openAddToPlaylistModal = usePlayerStore((s) => s.openAddToPlaylistModal);
  const openTrackContextMenu = usePlayerStore((s) => s.openTrackContextMenu);
  const t = usePlayerStore((s) => s.t());

  const [heartBurstKey, setHeartBurstKey] = useState(0);

  const isActive = currentTrack?.id === track.id;
  const isFav = favorites.some((f) => f.id === track.id);
  const isOffline = Boolean(track.localPath || downloadedTracks[track.id]?.localPath);
  const activeTask = downloads.find(
    (d) =>
      d.track.id === track.id &&
      (d.status === 'queued' ||
        d.status === 'resolving' ||
        d.status === 'downloading' ||
        d.status === 'tagging')
  );

  const handlePlay = () => {
    if (isActive) {
      void togglePlayPause();
    } else {
      void playTrack(track, queueContext, { contextName });
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    openTrackContextMenu(e.clientX, e.clientY, track, queueContext);
  };

  return (
    <div
      onDoubleClick={handlePlay}
      onContextMenu={handleContextMenu}
      style={
        isActive
          ? {
              backgroundColor: 'var(--accent-soft)',
              boxShadow: 'inset 0 0 0 1px var(--accent-glow)',
            }
          : undefined
      }
      className={cn(
        'group relative flex h-[60px] items-center gap-3 rounded-[16px] px-3 transition-colors duration-200',
        !isActive && 'hover:bg-[var(--lg-glass-subtle)]'
      )}
    >
      {/* Index / Play / GPU EQ */}
      <button
        type="button"
        onClick={handlePlay}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--lg-text-muted)] transition-colors hover:text-[var(--lg-text)]"
      >
        {isActive && isLoadingStream ? (
          <SpinnerGap size={15} className="animate-spin" style={{ color: 'var(--accent)' }} />
        ) : isActive && isPlaying ? (
          <div className="flex h-3.5 items-end gap-[2.5px]">
            <span className="eq-bar eq-bar-1 h-3 w-[2.5px] rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
            <span className="eq-bar eq-bar-2 h-2 w-[2.5px] rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
            <span className="eq-bar eq-bar-3 h-3.5 w-[2.5px] rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
          </div>
        ) : (
          <>
            <span className="font-mono text-[12px] tabular-nums group-hover:hidden">
              {indexPrefix}
              {String(useTrackNumber ? track.trackNumber ?? index + 1 : index + 1).padStart(
                indexPrefix ? 1 : 2,
                '0'
              )}
            </span>
            <Play
              size={15}
              weight="fill"
              className="hidden group-hover:block"
              style={{ color: isActive ? 'var(--accent)' : 'var(--lg-text)' }}
            />
          </>
        )}
      </button>

      {/* Cover + Title + Artist (Zero horizontal jitter on hover) */}
      <div className="flex min-w-0 flex-1 items-center gap-3 cursor-pointer" onClick={handlePlay}>
        {showCover && (
          <CoverArt
            src={track.coverUrl}
            title={track.title}
            artist={track.artist}
            className="h-10 w-10 shrink-0 rounded-[11px] ring-1 ring-[var(--lg-border-soft)]"
            iconSize={18}
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p
              className={cn(
                'truncate text-[13.5px]',
                isActive ? 'font-bold' : 'font-semibold'
              )}
              style={{ color: isActive ? 'var(--accent)' : 'var(--lg-text)' }}
            >
              {track.title}
            </p>
            {isOffline && (
              <span className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-300">
                {track.bitrate ? `${track.bitrate}k` : 'OFFLINE'}
              </span>
            )}
            {!isOffline && track.sourceType === 'spotify' && (
              <span className="shrink-0 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-emerald-300">
                SPOTIFY
              </span>
            )}
          </div>
          <div className="truncate text-[12px] text-[var(--lg-text-muted)]">
            <ArtistLinks artist={track.artist} />
          </div>
        </div>
      </div>

      {/* Album Column */}
      {showAlbum && (
        <div className="hidden md:block w-[22%] min-w-0">
          <p className="truncate text-[13px] text-[var(--lg-text-muted)]">{track.album}</p>
        </div>
      )}

      {/* Compact Trailing Action / Status Cluster + Duration (8px gap, zero reflow) */}
      <div className="relative flex shrink-0 items-center gap-2">
        <div className="relative flex h-8 w-6 shrink-0 items-center justify-center">
          {/* Resting Status Indicator fades cleanly beneath hover pill */}
          <div className="flex items-center justify-center transition-opacity duration-150 group-hover:opacity-0 group-focus-within:opacity-0">
            {activeTask ? (
              <span className="font-mono text-[10.5px] font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                {activeTask.progress}%
              </span>
            ) : isOffline ? (
              <span title={t.album.offlineBadge} className="inline-flex">
                <CheckCircle size={15} weight="fill" className="text-emerald-400" />
              </span>
            ) : isFav ? (
              <Heart size={14} weight="fill" className="text-rose-500" />
            ) : null}
          </div>

          {/* Hover Action Capsule anchored flush right beside duration */}
          <div
            onDoubleClick={(e) => e.stopPropagation()}
            className="liquid-dock pointer-events-none absolute right-0 top-1/2 z-20 flex -translate-y-1/2 items-center gap-0.5 rounded-full px-1.5 py-0.5 opacity-0 shadow-lg transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100"
          >
            <button
              type="button"
              onClick={() => {
                setHeartBurstKey((k) => k + 1);
                void toggleFavorite(track);
              }}
              title={isFav ? t.playlist.likedToggleRemove : t.playlist.likedToggleAdd}
              className={cn(
                'relative flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-[var(--lg-well)]',
                isFav ? 'text-rose-500' : 'text-[var(--lg-text-muted)] hover:text-[var(--lg-text)]'
              )}
            >
              {heartBurstKey > 0 && isFav && (
                <span
                  key={`ring-${heartBurstKey}`}
                  className="animate-heart-ring pointer-events-none absolute inset-0.5 rounded-full border border-rose-400"
                />
              )}
              <Heart
                key={`icon-${heartBurstKey}`}
                size={14}
                weight={isFav ? 'fill' : 'regular'}
                className={heartBurstKey > 0 ? 'animate-heart-pop' : undefined}
              />
            </button>

            <button
              type="button"
              onClick={() => playNextInQueue(track)}
              title={t.album.playNext}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--lg-text-muted)] transition-colors hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)]"
            >
              <ArrowBendRightUp size={13} />
            </button>

            <button
              type="button"
              onClick={() => openAddToPlaylistModal(track)}
              title={t.album.addToPlaylist}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--lg-text-muted)] transition-colors hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)]"
            >
              <Plus size={14} />
            </button>

            {!activeTask && !isOffline && (
              <button
                type="button"
                onClick={() => void enqueueDownloads([track], track.album)}
                title={t.album.downloadTrack}
                className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--lg-text-muted)] transition-colors hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)]"
              >
                <DownloadSimple size={14} />
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                openTrackContextMenu(rect.right - 220, rect.bottom + 6, track, queueContext);
              }}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--lg-text-muted)] transition-colors hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)]"
            >
              <DotsThree size={16} weight="bold" />
            </button>
          </div>
        </div>

        {/* Duration */}
        <span className="w-10 shrink-0 text-right font-mono text-[11.5px] text-[var(--lg-text-muted)] tabular-nums">
          {formatDuration(track.duration)}
        </span>
      </div>
    </div>
  );
};
