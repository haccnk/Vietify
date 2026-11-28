import React, { useMemo, useState } from 'react';
import { Reorder } from 'framer-motion';
import {
  DotsSixVertical,
  DownloadSimple,
  MagnifyingGlass,
  MusicNotes,
  PencilSimple,
  Play,
  Shuffle,
  Trash,
} from '@phosphor-icons/react';
import { Track } from '../types/music';
import { usePlayerStore } from '../store/usePlayerStore';
import { TrackRow } from '../components/cards/TrackRow';
import { PlaylistCoverMosaic } from '../components/ui/PlaylistCoverMosaic';
import { formatTotalAlbumDuration } from '../utils/format';

interface CollectionViewProps {
  mode: 'favorites' | 'playlist';
}

export const CollectionView: React.FC<CollectionViewProps> = ({ mode }) => {
  const favorites = usePlayerStore((s) => s.favorites);
  const playlists = usePlayerStore((s) => s.playlists);
  const selectedPlaylistId = usePlayerStore((s) => s.selectedPlaylistId);
  const settings = usePlayerStore((s) => s.settings);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const deletePlaylist = usePlayerStore((s) => s.deletePlaylist);
  const removeTrackFromPlaylist = usePlayerStore((s) => s.removeTrackFromPlaylist);
  const reorderPlaylistTracks = usePlayerStore((s) => s.reorderPlaylistTracks);
  const openCreatePlaylistModal = usePlayerStore((s) => s.openCreatePlaylistModal);
  const enqueueDownloads = usePlayerStore((s) => s.enqueueDownloads);
  const setView = usePlayerStore((s) => s.setView);
  const t = usePlayerStore((s) => s.t());

  const [filter, setFilter] = useState('');

  const playlist =
    mode === 'playlist'
      ? playlists.find((p) => p.id === selectedPlaylistId) ?? null
      : null;

  const tracks = mode === 'favorites' ? favorites : playlist?.tracks ?? [];
  const title =
    mode === 'favorites' ? t.playlist.likedSongsTitle : playlist?.name ?? 'Playlist';
  const subtitle =
    mode === 'favorites'
      ? t.playlist.likedSongsSubtitle
      : playlist?.description || '';

  const filteredTracks = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (tr) =>
        tr.title.toLowerCase().includes(q) ||
        tr.artist.toLowerCase().includes(q) ||
        tr.album.toLowerCase().includes(q)
    );
  }, [tracks, filter]);

  const handlePlayAll = () => {
    if (tracks.length === 0) return;
    if (usePlayerStore.getState().shuffle) {
      usePlayerStore.getState().toggleShuffle();
    }
    void playTrack(tracks[0], tracks, { contextName: title });
  };

  const handleShufflePlay = () => {
    if (tracks.length === 0) return;
    if (!usePlayerStore.getState().shuffle) {
      usePlayerStore.getState().toggleShuffle();
    }
    const randomPick = tracks[Math.floor(Math.random() * tracks.length)];
    void playTrack(randomPick, tracks, { contextName: title });
  };

  const handleReorder = (newOrder: Track[]) => {
    if (!playlist || filter.trim()) return;
    void reorderPlaylistTracks(
      playlist.id,
      newOrder.map((tr) => tr.id)
    );
  };

  return (
    <div className="animate-view-enter space-y-6 pb-36">
      {/* One UI Hero Card */}
      <div className="liquid-panel glass-sheen relative overflow-hidden rounded-[28px] p-6 md:p-8">
        <div className="relative z-10 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end">
            <div className="h-36 w-36 shrink-0 overflow-hidden rounded-[22px] ring-1 ring-[var(--lg-border)] shadow-xl md:h-44 md:w-44">
              <PlaylistCoverMosaic
                variant={mode === 'favorites' ? 'liked' : 'playlist'}
                title={title}
                coverUrl={playlist?.coverUrl}
                tracks={tracks}
                className="h-full w-full"
                iconSize={56}
              />
            </div>

            <div className="min-w-0">
              <span className="liquid-capsule inline-block rounded-full px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[var(--lg-text)]">
                {mode === 'favorites' ? 'AUTO PLAYLIST' : 'PLAYLIST'}
              </span>
              <h1 className="mt-2.5 text-[28px] font-bold tracking-tight text-[var(--lg-text)] md:text-[36px] leading-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="mt-1 max-w-xl text-[14px] text-[var(--lg-text-2)]">{subtitle}</p>
              )}
              <p className="mt-2 font-mono text-[12.5px] text-[var(--lg-text-muted)]">
                {tracks.length} {t.library.tracksUnit}
                {tracks.length > 0
                  ? ` • ${formatTotalAlbumDuration(
                      tracks.map((tr) => tr.duration),
                      settings.language
                    )}`
                  : ''}
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                {tracks.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={handlePlayAll}
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                        boxShadow: '0 8px 22px var(--accent-glow)',
                      }}
                      className="flex items-center gap-2 rounded-full px-5 py-2.5 text-[13px] font-bold transition-transform hover:scale-[1.02] active:scale-[0.98]"
                    >
                      <Play size={15} weight="fill" />
                      {t.playlist.playAll}
                    </button>

                    <button
                      type="button"
                      onClick={handleShufflePlay}
                      className="liquid-capsule flex items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold text-[var(--lg-text)]"
                    >
                      <Shuffle size={15} />
                      {t.album.shufflePlay}
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        await enqueueDownloads(tracks, title);
                        setView('downloads');
                      }}
                      className="liquid-capsule flex items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold text-[var(--lg-text)]"
                    >
                      <DownloadSimple size={15} weight="bold" />
                      {t.discover.downloadAlbum}
                    </button>
                  </>
                )}

                {mode === 'playlist' && playlist && (
                  <>
                    <button
                      type="button"
                      onClick={() => openCreatePlaylistModal(playlist)}
                      title={t.playlist.editTitle}
                      className="liquid-capsule flex h-10 w-10 items-center justify-center rounded-full text-[var(--lg-text)]"
                    >
                      <PencilSimple size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deletePlaylist(playlist.id)}
                      className="liquid-capsule flex h-10 w-10 items-center justify-center rounded-full text-[var(--lg-text-muted)] hover:text-rose-400"
                    >
                      <Trash size={16} />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {tracks.length > 0 && (
            <div className="liquid-input flex items-center gap-2 rounded-full px-3.5 py-2 sm:w-64">
              <MagnifyingGlass size={14} className="text-[var(--lg-text-muted)]" />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={t.library.filterPlaceholder}
                className="w-full bg-transparent text-[13px] text-[var(--lg-text)] placeholder-[var(--lg-text-muted)] outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {tracks.length === 0 ? (
        <div className="liquid-panel flex h-52 flex-col items-center justify-center gap-3 rounded-[26px] px-6 text-center text-[var(--lg-text-muted)]">
          <MusicNotes size={36} weight="light" style={{ color: 'var(--accent)' }} />
          <p className="max-w-md text-[14px]">
            {mode === 'favorites' ? t.playlist.emptyLiked : t.playlist.empty}
          </p>
        </div>
      ) : mode === 'playlist' && playlist && !filter.trim() ? (
        <div className="pt-1">
          <Reorder.Group
            axis="y"
            values={tracks}
            onReorder={handleReorder}
            className="space-y-1"
          >
            {tracks.map((tr, i) => (
              <Reorder.Item
                key={tr.id}
                value={tr}
                className="flex items-center gap-1 rounded-[16px]"
              >
                <span
                  title={t.queue.dragHint}
                  className="ml-1.5 cursor-grab text-[var(--lg-text-muted)] hover:text-[var(--lg-text)] active:cursor-grabbing"
                >
                  <DotsSixVertical size={15} />
                </span>
                <div className="flex-1 min-w-0">
                  <TrackRow
                    track={tr}
                    index={i}
                    queueContext={tracks}
                    contextName={title}
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void removeTrackFromPlaylist(playlist.id, tr.id, playlist.name)
                  }
                  className="mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--lg-text-muted)] hover:bg-rose-500/20 hover:text-rose-400"
                >
                  <Trash size={14} />
                </button>
              </Reorder.Item>
            ))}
          </Reorder.Group>
        </div>
      ) : (
        <div className="space-y-1 pt-1">
          {filteredTracks.map((tr, i) => (
            <div key={tr.id} className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <TrackRow
                  track={tr}
                  index={i}
                  queueContext={tracks}
                  contextName={title}
                />
              </div>
              {mode === 'playlist' && playlist && (
                <button
                  type="button"
                  onClick={() =>
                    void removeTrackFromPlaylist(playlist.id, tr.id, playlist.name)
                  }
                  className="mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--lg-text-muted)] hover:bg-rose-500/20 hover:text-rose-400"
                >
                  <Trash size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
