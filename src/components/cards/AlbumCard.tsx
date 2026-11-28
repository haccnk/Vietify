import React, { useState } from 'react';
import { BookmarkSimple, DownloadSimple, Play, SpinnerGap } from '@phosphor-icons/react';
import { Album } from '../../types/music';
import { usePlayerStore } from '../../store/usePlayerStore';
import { CoverArt } from '../ui/CoverArt';
import { cn } from '../../utils/format';

interface AlbumCardProps {
  album: Album;
  onOpen: (album: Album) => void;
}

export const AlbumCard: React.FC<AlbumCardProps> = ({ album, onOpen }) => {
  const playTrack = usePlayerStore((s) => s.playTrack);
  const enqueueDownloads = usePlayerStore((s) => s.enqueueDownloads);
  const setView = usePlayerStore((s) => s.setView);
  const isSaved = usePlayerStore((s) => s.savedAlbums.some((a) => a.id === album.id));
  const toggleSavedAlbum = usePlayerStore((s) => s.toggleSavedAlbum);
  const t = usePlayerStore((s) => s.t());
  const [busyAction, setBusyAction] = useState<'play' | 'dl' | 'save' | null>(null);

  const handleToggleSave = async (e: React.MouseEvent): Promise<void> => {
    e.stopPropagation();
    if (busyAction === 'save') return;
    setBusyAction('save');
    try {
      await toggleSavedAlbum(album);
    } finally {
      setBusyAction(null);
    }
  };

  const handleQuickAction = async (
    e: React.MouseEvent,
    action: 'play' | 'dl'
  ): Promise<void> => {
    e.stopPropagation();
    setBusyAction(action);
    try {
      const tracks =
        album.tracks && album.tracks.length > 0
          ? album.tracks
          : (await window.aetherAPI.getAlbumDetails(album.id))?.tracks ?? [];
      if (tracks.length === 0) return;

      if (action === 'play') {
        await playTrack(tracks[0], tracks);
      } else {
        await enqueueDownloads(tracks, album.title);
        setView('downloads');
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      onClick={() => onOpen(album)}
      className="liquid-card group cursor-pointer rounded-[22px] p-3 transition-transform duration-300 ease-[cubic-bezier(0.22,1.15,0.36,1)] hover:-translate-y-1"
    >
      <div className="relative aspect-square w-full overflow-hidden rounded-[16px] ring-1 ring-[var(--lg-border-soft)]">
        <CoverArt
          src={album.coverUrl}
          title={album.title}
          artist={album.artist}
          className="h-full w-full"
          imgClassName="transition-transform duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-105"
          iconSize={40}
        />

        <div className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-black/75 via-transparent to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />

        <button
          type="button"
          onClick={(e) => void handleToggleSave(e)}
          title={isSaved ? t.savedAlbums.unsaveBtn : t.savedAlbums.saveBtn}
          style={
            isSaved
              ? {
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                  borderColor: 'transparent',
                }
              : undefined
          }
          className={cn(
            'on-media-white absolute top-2.5 right-2.5 z-20 flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md transition-all duration-200 hover:scale-105 active:scale-95',
            isSaved
              ? 'opacity-100 shadow-lg'
              : 'opacity-0 group-hover:opacity-100 border-white/25 bg-black/65 text-white hover:bg-black/80'
          )}
        >
          {busyAction === 'save' ? (
            <SpinnerGap size={15} className="animate-spin" />
          ) : (
            <BookmarkSimple size={15} weight={isSaved ? 'fill' : 'bold'} />
          )}
        </button>

        <div className="on-media-white absolute bottom-2.5 right-2.5 z-20 flex items-center gap-2 opacity-0 translate-y-2 transition-all duration-300 ease-[cubic-bezier(0.22,1.15,0.36,1)] group-hover:opacity-100 group-hover:translate-y-0">
          <button
            type="button"
            onClick={(e) => void handleQuickAction(e, 'dl')}
            title={t.discover.downloadAlbum}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-black/75 text-white backdrop-blur-md transition-transform duration-200 hover:scale-105 hover:bg-black/90 active:scale-95"
          >
            {busyAction === 'dl' ? (
              <SpinnerGap size={16} className="animate-spin" />
            ) : (
              <DownloadSimple size={16} weight="bold" />
            )}
          </button>
          <button
            type="button"
            onClick={(e) => void handleQuickAction(e, 'play')}
            title={t.discover.playNow}
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
              boxShadow: '0 8px 20px var(--accent-glow)',
            }}
            className="flex h-10 w-10 items-center justify-center rounded-full transition-transform duration-200 hover:scale-105 active:scale-95"
          >
            {busyAction === 'play' ? (
              <SpinnerGap size={18} className="animate-spin" />
            ) : (
              <Play size={18} weight="fill" className="ml-0.5" />
            )}
          </button>
        </div>
      </div>

      <div className="mt-3 px-0.5">
        <h3 className="truncate text-[14px] font-semibold tracking-tight text-[var(--lg-text)]">
          {album.title}
        </h3>
        <p className="mt-0.5 truncate text-[12.5px] text-[var(--lg-text-muted)]">
          {album.artist}
          {album.year ? ` • ${album.year}` : ''}
        </p>
      </div>
    </div>
  );
};
