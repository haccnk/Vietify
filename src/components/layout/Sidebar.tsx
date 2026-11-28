import React from 'react';
import { motion } from 'framer-motion';
import {
  Compass,
  Disc,
  DownloadSimple,
  FolderSimple,
  GearSix,
  MicrophoneStage,
  Plus,
} from '@phosphor-icons/react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { ActiveView } from '../../types/music';
import { cn } from '../../utils/format';
import { PlaylistCoverMosaic } from '../ui/PlaylistCoverMosaic';

export const Sidebar: React.FC = () => {
  const activeView = usePlayerStore((s) => s.activeView);
  const setView = usePlayerStore((s) => s.setView);
  const playlists = usePlayerStore((s) => s.playlists);
  const selectedPlaylistId = usePlayerStore((s) => s.selectedPlaylistId);
  const openPlaylist = usePlayerStore((s) => s.openPlaylist);
  const openCreatePlaylistModal = usePlayerStore((s) => s.openCreatePlaylistModal);
  const downloads = usePlayerStore((s) => s.downloads);
  const favorites = usePlayerStore((s) => s.favorites);
  const savedAlbums = usePlayerStore((s) => s.savedAlbums);
  const followedArtists = usePlayerStore((s) => s.followedArtists);
  const downloadedTracks = usePlayerStore((s) => s.downloadedTracks);
  const localTracks = usePlayerStore((s) => s.localTracks);
  const t = usePlayerStore((s) => s.t());

  const activeDownloadsCount = downloads.filter(
    (d) =>
      d.status === 'queued' ||
      d.status === 'resolving' ||
      d.status === 'downloading' ||
      d.status === 'tagging'
  ).length;

  const offlineCount = Object.keys(downloadedTracks).length + localTracks.length;

  type NavItem = {
    id: ActiveView;
    label: string;
    icon: React.ReactNode;
    badge?: number | string;
  };

  const primaryNav: NavItem[] = [
    { id: 'discover', label: t.nav.discover, icon: <Compass size={17} /> },
  ];

  const libraryNav: NavItem[] = [
    {
      id: 'saved-albums',
      label: t.nav.savedAlbums,
      icon: <Disc size={17} />,
      badge: savedAlbums.length > 0 ? savedAlbums.length : undefined,
    },
    {
      id: 'followed-artists',
      label: t.nav.followedArtists,
      icon: <MicrophoneStage size={17} />,
      badge: followedArtists.length > 0 ? followedArtists.length : undefined,
    },
    {
      id: 'library',
      label: t.nav.library,
      icon: <FolderSimple size={17} />,
      badge: offlineCount > 0 ? offlineCount : undefined,
    },
  ];

  const utilityNav: NavItem[] = [
    {
      id: 'downloads',
      label: t.nav.downloads,
      icon: <DownloadSimple size={17} />,
      badge: activeDownloadsCount > 0 ? activeDownloadsCount : undefined,
    },
    { id: 'settings', label: t.nav.settings, icon: <GearSix size={17} /> },
  ];

  const renderNavItem = (item: NavItem) => {
    const isActive = activeView === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => setView(item.id)}
        className={cn(
          'relative flex w-full items-center justify-between rounded-[14px] px-3 py-2 text-left text-[13px] font-medium transition-colors duration-200',
          isActive
            ? 'text-[var(--lg-text)] font-semibold'
            : 'text-[var(--lg-text-2)] hover:text-[var(--lg-text)]'
        )}
      >
        {isActive && (
          <motion.span
            layoutId="sidebar-nav-pill"
            transition={{ type: 'spring', stiffness: 450, damping: 34 }}
            className="pointer-events-none absolute inset-0 rounded-[14px]"
            style={{
              backgroundColor: 'var(--accent-soft)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
              border: '1px solid var(--accent-glow)',
            }}
          />
        )}

        <span className="relative z-10 flex items-center gap-2.5 min-w-0">
          <span style={isActive ? { color: 'var(--accent)' } : undefined}>{item.icon}</span>
          <span className="truncate">{item.label}</span>
        </span>

        {item.badge !== undefined && (
          <span
            className="relative z-10 rounded-full px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums"
            style={
              item.id === 'downloads'
                ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                : { backgroundColor: 'var(--lg-well)', color: 'var(--lg-text-2)' }
            }
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  return (
    <aside className="liquid-panel glass-sheen relative z-10 flex w-[206px] lg:w-[238px] shrink-0 flex-col overflow-hidden rounded-[26px] px-3 py-3.5">
      <nav className="space-y-3">
        <div className="space-y-0.5">{primaryNav.map(renderNavItem)}</div>

        <div>
          <p className="mb-1 px-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[var(--lg-text-muted)]">
            {t.nav.groupLibrary}
          </p>
          <div className="space-y-0.5">{libraryNav.map(renderNavItem)}</div>
        </div>
      </nav>

      {/* Playlists & Liked Songs Section */}
      <div
        className="mt-3.5 flex flex-1 min-h-0 flex-col overflow-hidden border-t pt-3"
        style={{ borderColor: 'var(--lg-border-soft)' }}
      >
        <div className="flex items-center justify-between px-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--lg-text-muted)]">
            {t.nav.playlists}
          </span>
          <button
            type="button"
            onClick={() => openCreatePlaylistModal()}
            title={t.nav.newPlaylist}
            className="liquid-capsule flex h-6 w-6 items-center justify-center rounded-lg text-[var(--lg-text)]"
          >
            <Plus size={13} weight="bold" />
          </button>
        </div>

        <div className="glass-scroll mt-2.5 flex-1 space-y-1 overflow-y-auto pr-1 pb-2">
          {/* Pinned Automatic Liked Songs Playlist */}
          <button
            type="button"
            onClick={() => setView('favorites')}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-[14px] border border-transparent px-2.5 py-2 text-left transition-colors',
              activeView === 'favorites'
                ? 'font-semibold text-[var(--lg-text)]'
                : 'text-[var(--lg-text-2)] hover:bg-[var(--lg-glass-subtle)] hover:text-[var(--lg-text)]'
            )}
            style={
              activeView === 'favorites'
                ? {
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-glow)',
                  }
                : undefined
            }
          >
            <PlaylistCoverMosaic
              variant="liked"
              title={t.playlist.likedSongsTitle}
              className="h-8 w-8 shrink-0 rounded-xl"
              iconSize={14}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold">{t.playlist.likedSongsTitle}</p>
              <p className="font-mono text-[10.5px] text-[var(--lg-text-muted)]">
                {favorites.length} {t.library.tracksUnit}
              </p>
            </div>
          </button>

          {/* User-created Playlists */}
          {playlists.map((pl) => {
            const isSelected = activeView === 'playlist' && selectedPlaylistId === pl.id;
            return (
              <button
                key={pl.id}
                type="button"
                onClick={() => openPlaylist(pl.id)}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-[14px] border border-transparent px-2.5 py-2 text-left transition-colors',
                  isSelected
                    ? 'font-semibold text-[var(--lg-text)]'
                    : 'text-[var(--lg-text-2)] hover:bg-[var(--lg-glass-subtle)] hover:text-[var(--lg-text)]'
                )}
                style={
                  isSelected
                    ? {
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent-glow)',
                      }
                    : undefined
                }
              >
                <PlaylistCoverMosaic
                  title={pl.name}
                  coverUrl={pl.coverUrl}
                  tracks={pl.tracks}
                  className="h-8 w-8 shrink-0 rounded-xl ring-1 ring-[var(--lg-border-soft)]"
                  iconSize={14}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{pl.name}</p>
                  <p className="font-mono text-[10.5px] text-[var(--lg-text-muted)]">
                    {pl.tracks.length} {t.library.tracksUnit}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pinned Bottom Utility Navigation */}
      <div
        className="mt-2 space-y-0.5 border-t pt-2.5"
        style={{ borderColor: 'var(--lg-border-soft)' }}
      >
        {utilityNav.map(renderNavItem)}
      </div>
    </aside>
  );
};
