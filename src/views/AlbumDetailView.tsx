import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  BookmarkSimple,
  CheckCircle,
  DownloadSimple,
  Play,
  Shuffle,
  SpinnerGap,
} from '@phosphor-icons/react';
import { useGlassThemeStore } from '../store/useGlassThemeStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { TrackRow } from '../components/cards/TrackRow';
import { ArtistLinks } from '../components/ui/ArtistLinks';
import { CoverArt } from '../components/ui/CoverArt';
import { formatTotalAlbumDuration } from '../utils/format';

export const AlbumDetailView: React.FC = () => {
  const album = usePlayerStore((s) => s.selectedAlbum);
  const albumLoading = usePlayerStore((s) => s.albumLoading);
  const albumReturnView = usePlayerStore((s) => s.albumReturnView);
  const downloadedTracks = usePlayerStore((s) => s.downloadedTracks);
  const savedAlbums = usePlayerStore((s) => s.savedAlbums);
  const settings = usePlayerStore((s) => s.settings);
  const setView = usePlayerStore((s) => s.setView);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const enqueueDownloads = usePlayerStore((s) => s.enqueueDownloads);
  const toggleSavedAlbum = usePlayerStore((s) => s.toggleSavedAlbum);
  const glassTheme = useGlassThemeStore((s) => s.glassTheme);
  const t = usePlayerStore((s) => s.t());
  const [savingAlbum, setSavingAlbum] = useState(false);

  const isFrost = glassTheme === 'frost';

  if (!album) {
    return (
      <div className="py-16 text-center text-[var(--lg-text-muted)]">
        <button
          type="button"
          onClick={() => setView(albumReturnView)}
          className="liquid-capsule rounded-full px-4 py-2 text-[var(--lg-text)]"
        >
          {t.album.back}
        </button>
      </div>
    );
  }

  const isSaved = savedAlbums.some((a) => a.id === album.id);
  const tracks = album.tracks ?? [];
  const offlineCount = tracks.filter((tr) =>
    Boolean(tr.localPath || downloadedTracks[tr.id]?.localPath)
  ).length;
  const allDownloaded = tracks.length > 0 && offlineCount === tracks.length;

  const handlePlayAll = () => {
    if (tracks.length === 0) return;
    if (usePlayerStore.getState().shuffle) {
      usePlayerStore.getState().toggleShuffle();
    }
    void playTrack(tracks[0], tracks, { contextName: album.title });
  };

  const handleShufflePlay = () => {
    if (tracks.length === 0) return;
    if (!usePlayerStore.getState().shuffle) {
      usePlayerStore.getState().toggleShuffle();
    }
    const randomPick = tracks[Math.floor(Math.random() * tracks.length)];
    void playTrack(randomPick, tracks, { contextName: album.title });
  };

  const handleDownloadWholeAlbum = async () => {
    if (tracks.length === 0) return;
    await enqueueDownloads(tracks, album.title);
    setView('downloads');
  };

  const handleToggleSaveAlbum = async () => {
    if (savingAlbum) return;
    setSavingAlbum(true);
    try {
      await toggleSavedAlbum(album);
    } finally {
      setSavingAlbum(false);
    }
  };

  return (
    <div className="animate-view-enter space-y-6 pb-36">
      <button
        type="button"
        onClick={() => setView(albumReturnView)}
        className="liquid-capsule inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13px] font-medium text-[var(--lg-text)]"
      >
        <ArrowLeft size={15} />
        {t.album.back}
      </button>

      {/* One UI Viewing Area Album Header */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.38, ease: [0.22, 1.15, 0.36, 1] }}
        className="liquid-panel glass-sheen relative overflow-hidden rounded-[28px]"
      >
        <div className="pointer-events-none absolute inset-0 opacity-28">
          <CoverArt
            src={album.coverUrl}
            title={album.title}
            artist={album.artist}
            className="h-full w-full scale-125 blur-[64px]"
            iconSize={0}
          />
        </div>
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: isFrost
              ? 'linear-gradient(to top, rgba(255,255,255,0.88) 0%, rgba(242,247,255,0.58) 65%, transparent 100%)'
              : 'linear-gradient(to top, rgba(8,11,18,0.86) 0%, rgba(8,11,18,0.45) 60%, transparent 100%)',
          }}
        />

        <div className="relative z-10 flex flex-col gap-6 p-5 lg:flex-row lg:items-end lg:gap-7 lg:p-7">
          <div className="h-40 w-40 shrink-0 overflow-hidden rounded-[22px] ring-1 ring-[var(--lg-border)] shadow-xl lg:h-56 lg:w-56">
            <CoverArt
              src={album.coverUrl}
              title={album.title}
              artist={album.artist}
              className="h-full w-full"
              iconSize={64}
              loading="eager"
            />
          </div>

          <div className="flex-1 min-w-0">
            <span className="liquid-capsule inline-block rounded-full px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[var(--lg-text)]">
              {album.source === 'spotify'
                ? 'SPOTIFY ALBUM'
                : album.source === 'youtube'
                  ? 'YOUTUBE MUSIC'
                  : t.album.officialAlbum}
            </span>

            <h1 className="mt-3 line-clamp-2 text-[24px] font-bold leading-[1.18] tracking-tight text-[var(--lg-text)] lg:text-[34px]">
              {album.title}
            </h1>

            <div className="mt-1.5 text-[15px] font-medium text-[var(--lg-text-2)]">
              <ArtistLinks artist={album.artist} />
              {album.year ? ` • ${album.year}` : ''}
              {tracks.length > 0
                ? ` • ${tracks.length} ${t.discover.tracksCount} • ${formatTotalAlbumDuration(
                    tracks.map((tr) => tr.duration),
                    settings.language
                  )}`
                : ''}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={handlePlayAll}
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                  boxShadow: '0 8px 22px var(--accent-glow)',
                }}
                className="group flex items-center gap-3 rounded-full py-2 pl-5 pr-2 text-[13.5px] font-bold transition-transform hover:scale-[1.02] active:scale-[0.98] disabled:opacity-45"
              >
                <span>{t.album.playAll}</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/15 transition-transform group-hover:translate-x-0.5">
                  <Play size={15} weight="fill" />
                </span>
              </button>

              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={handleShufflePlay}
                className="liquid-capsule flex items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold text-[var(--lg-text)] disabled:opacity-45"
              >
                <Shuffle size={15} />
                {t.album.shufflePlay}
              </button>

              <button
                type="button"
                disabled={savingAlbum}
                onClick={() => void handleToggleSaveAlbum()}
                style={
                  isSaved
                    ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                    : undefined
                }
                className="liquid-capsule flex items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold text-[var(--lg-text)]"
              >
                {savingAlbum ? (
                  <SpinnerGap size={16} className="animate-spin" />
                ) : (
                  <BookmarkSimple size={16} weight={isSaved ? 'fill' : 'regular'} />
                )}
                {isSaved ? t.savedAlbums.savedBtn : t.savedAlbums.saveBtn}
              </button>

              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={() => void handleDownloadWholeAlbum()}
                className="liquid-capsule group flex items-center gap-2.5 rounded-full py-2 pl-4 pr-2 text-[13px] font-semibold text-[var(--lg-text)] disabled:opacity-45"
              >
                <span>
                  {allDownloaded
                    ? t.album.downloadedCount
                        .replace('{done}', String(offlineCount))
                        .replace('{total}', String(tracks.length))
                    : t.album.downloadWholeAlbum}
                </span>
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-full"
                  style={{ backgroundColor: 'var(--lg-well)' }}
                >
                  {allDownloaded ? (
                    <CheckCircle size={16} weight="fill" className="text-emerald-400" />
                  ) : (
                    <DownloadSimple size={16} weight="bold" />
                  )}
                </span>
              </button>
            </div>
          </div>
        </div>
      </motion.div>

      {/* Tracklist inside Rounded One UI Liquid Container */}
      <div className="pt-1">
        {albumLoading && tracks.length === 0 ? (
          <div className="flex h-44 flex-col items-center justify-center gap-3 text-[var(--lg-text-muted)]">
            <SpinnerGap size={26} className="animate-spin" style={{ color: 'var(--accent)' }} />
            <p className="text-[13.5px]">{t.album.loadingAlbum}</p>
          </div>
        ) : (
          <div className="space-y-1">
            {tracks.map((tr, i) => (
              <TrackRow
                key={tr.id}
                track={tr}
                index={i}
                queueContext={tracks}
                contextName={album.title}
                showCover={true}
                showAlbum={false}
                useTrackNumber={true}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
