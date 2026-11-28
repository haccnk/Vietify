import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useGlassThemeStore } from './store/useGlassThemeStore';
import { usePlayerStore } from './store/usePlayerStore';
import { useKaraokeStore } from './store/useKaraokeStore';
import { cn } from './utils/format';
import { LiquidBackdrop } from './components/layout/LiquidBackdrop';
import { Titlebar } from './components/layout/Titlebar';
import { Sidebar } from './components/layout/Sidebar';
import { RightStudioPanel } from './components/layout/RightStudioPanel';
import { PlayerDock } from './components/layout/PlayerDock';
import { QueueDrawer } from './components/layout/QueueDrawer';
import { EqualizerModal } from './components/audio/EqualizerModal';
import { AddToPlaylistModal } from './components/audio/AddToPlaylistModal';
import { CreatePlaylistModal } from './components/audio/CreatePlaylistModal';
import { TrackContextMenu } from './components/ui/TrackContextMenu';
import { ToastHost } from './components/ui/ToastHost';
import { ImmersiveLyricsModal } from './components/lyrics/ImmersiveLyricsModal';
import { DesktopLyricsApp } from './components/lyrics/DesktopLyricsApp';
import { MvPlayerModal } from './components/video/MvPlayerModal';
import { KaraokeWorkspace } from './components/karaoke/KaraokeWorkspace';
import { DiscoverView } from './views/DiscoverView';
import { SearchView } from './views/SearchView';
import { AlbumDetailView } from './views/AlbumDetailView';
import { ArtistDetailView } from './views/ArtistDetailView';
import { UrlBatchView } from './views/UrlBatchView';
import { SavedAlbumsView } from './views/SavedAlbumsView';
import { FollowedArtistsView } from './views/FollowedArtistsView';
import { LibraryView } from './views/LibraryView';
import { DownloadsView } from './views/DownloadsView';
import { CollectionView } from './views/CollectionView';
import { SettingsView } from './views/SettingsView';

const MainAppShell: React.FC = () => {
  const initApp = usePlayerStore((s) => s.initApp);
  const activeView = usePlayerStore((s) => s.activeView);
  const streamError = usePlayerStore((s) => s.streamError);
  const isKaraokeMode = useKaraokeStore((s) => s.isOpen);
  const glassTheme = useGlassThemeStore((s) => s.glassTheme);
  const lowGpuGlass = useGlassThemeStore((s) => s.lowGpuGlass);

  useEffect(() => {
    void initApp();
    useKaraokeStore.getState().initKaraokeTrackWatcher();

    const onKeyShortcuts = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const inputType = tag === 'INPUT' ? (target as HTMLInputElement).type : '';
      if (tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && inputType !== 'range')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        void usePlayerStore.getState().togglePlayPause();
      } else if (e.code === 'KeyK' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        void useKaraokeStore.getState().toggleKaraoke();
      }
    };
    window.addEventListener('keydown', onKeyShortcuts);
    return () => window.removeEventListener('keydown', onKeyShortcuts);
  }, [initApp]);

  const renderView = () => {
    switch (activeView) {
      case 'discover':
        return <DiscoverView />;
      case 'search':
        return <SearchView />;
      case 'album':
        return <AlbumDetailView />;
      case 'artist':
        return <ArtistDetailView />;
      case 'batch-url':
        return <UrlBatchView />;
      case 'saved-albums':
        return <SavedAlbumsView />;
      case 'followed-artists':
        return <FollowedArtistsView />;
      case 'library':
        return <LibraryView />;
      case 'downloads':
        return <DownloadsView />;
      case 'favorites':
        return <CollectionView mode="favorites" />;
      case 'playlist':
        return <CollectionView mode="playlist" />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DiscoverView />;
    }
  };

  return (
    <div
      className={cn(
        'liquid-stage relative flex h-screen w-screen flex-col overflow-hidden',
        glassTheme === 'frost' && 'theme-frost',
        lowGpuGlass && 'low-gpu'
      )}
    >
      <LiquidBackdrop />

      <Titlebar />

      <AnimatePresence mode="wait" initial={false}>
        {isKaraokeMode ? (
          <motion.div
            key="karaoke-shell"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="relative z-10 flex flex-1 overflow-hidden"
          >
            <KaraokeWorkspace />
          </motion.div>
        ) : (
          <motion.div
            key="music-shell"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="relative z-10 flex flex-1 flex-col overflow-hidden"
          >
            <div className="flex flex-1 gap-3.5 overflow-hidden px-3.5 pb-3.5 pt-1.5">
              <Sidebar />
              <div className="relative flex flex-1 min-w-0 flex-col overflow-hidden rounded-b-[26px]">
                <main className="main-stage-container flex-1 min-w-0 overflow-y-auto px-1 lg:px-1.5 pt-1">
                  {streamError && (
                    <div className="liquid-panel mb-4 rounded-2xl border border-rose-400/40 px-4 py-2.5 text-[13px] text-rose-300">
                      {streamError}
                    </div>
                  )}
                  {renderView()}
                </main>
                <PlayerDock />
              </div>
              <RightStudioPanel />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!isKaraokeMode && (
        <>
          <QueueDrawer />
          <EqualizerModal />
          <AddToPlaylistModal />
          <CreatePlaylistModal />
          <TrackContextMenu />
          <ImmersiveLyricsModal />
        </>
      )}

      <ToastHost />
      <MvPlayerModal />
    </div>
  );
};

export const App: React.FC = () => {
  const isDesktopLyrics =
    typeof window !== 'undefined' &&
    (window.location.search.includes('window=desktop-lyrics') ||
      window.location.hash === '#desktop-lyrics');

  if (isDesktopLyrics) {
    return <DesktopLyricsApp />;
  }

  return <MainAppShell />;
};

export default App;
