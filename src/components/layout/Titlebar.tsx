import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Desktop,
  DownloadSimple,
  Globe,
  LinkSimple,
  LockOpen,
  MagnifyingGlass,
  MicrophoneStage,
  Minus,
  MoonStars,
  MusicNotes,
  Square,
  Sun,
  X,
} from '@phosphor-icons/react';
import { useGlassThemeStore } from '../../store/useGlassThemeStore';
import { useKaraokeStore } from '../../store/useKaraokeStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { cn } from '../../utils/format';
import { VietifyLogo } from '../ui/VietifyLogo';

export const Titlebar: React.FC = () => {
  const searchQuery = usePlayerStore((s) => s.searchQuery);
  const setSearchQuery = usePlayerStore((s) => s.setSearchQuery);
  const setView = usePlayerStore((s) => s.setView);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const settings = usePlayerStore((s) => s.settings);
  const updateSettings = usePlayerStore((s) => s.updateSettings);
  const downloads = usePlayerStore((s) => s.downloads);
  const isDesktopLyricsOpen = usePlayerStore((s) => s.isDesktopLyricsOpen);
  const toggleDesktopLyrics = usePlayerStore((s) => s.toggleDesktopLyrics);
  const isKaraokeMode = useKaraokeStore((s) => s.isOpen);
  const karaokeSearchQuery = useKaraokeStore((s) => s.karaokeSearchQuery);
  const openKaraoke = useKaraokeStore((s) => s.openKaraoke);
  const closeKaraoke = useKaraokeStore((s) => s.closeKaraoke);
  const setKaraokeSearchQuery = useKaraokeStore((s) => s.setKaraokeSearchQuery);
  const setSongbookOpen = useKaraokeStore((s) => s.setSongbookOpen);
  const setSongbookTab = useKaraokeStore((s) => s.setSongbookTab);
  const glassTheme = useGlassThemeStore((s) => s.glassTheme);
  const toggleGlassTheme = useGlassThemeStore((s) => s.toggleGlassTheme);
  const t = usePlayerStore((s) => s.t());

  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);

  const activeDownloads = downloads.filter(
    (d) =>
      d.status === 'queued' ||
      d.status === 'resolving' ||
      d.status === 'downloading' ||
      d.status === 'tagging'
  ).length;

  useEffect(() => {
    const off = window.aetherAPI?.onWindowMaximized((max) => setIsMaximized(max));
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      off?.();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const activeQuery = isKaraokeMode ? karaokeSearchQuery : searchQuery;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = activeQuery.trim();
    if (!val) return;
    if (isKaraokeMode) {
      setSongbookOpen(true);
      setSongbookTab('picker');
      return;
    }
    if (/^https?:\/\//i.test(val) || /^spotify:/i.test(val)) {
      setView('batch-url');
    } else {
      setView('search');
    }
  };

  return (
    <header className="app-drag relative z-20 flex h-14 shrink-0 items-center justify-between gap-2.5 px-4 pt-1">
      {/* Left Floating Brand Capsule + Spring Mode Switch */}
      <div className="app-no-drag flex shrink-0 items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            if (isKaraokeMode) void closeKaraoke(false);
            setView('discover');
          }}
          className="liquid-capsule glass-sheen flex h-9 items-center gap-2 rounded-full pl-1.5 pr-3.5 transition-transform active:scale-95"
        >
          <VietifyLogo
            size={26}
            adaptive={Boolean(currentTrack)}
            className="shrink-0 drop-shadow-sm"
          />
          <span className="hidden sm:inline text-[13.5px] font-bold tracking-tight text-[var(--lg-text)]">
            {t.appName}
          </span>
        </button>

        {/* Segmented Music <-> Karaoke Pill with layoutId Spring */}
        <div className="liquid-capsule flex h-9 items-center gap-0.5 rounded-full p-1">
          <button
            type="button"
            onClick={() => {
              if (isKaraokeMode) void closeKaraoke(false);
            }}
            className={cn(
              'relative flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold whitespace-nowrap transition-colors',
              !isKaraokeMode ? 'text-[var(--accent-contrast)]' : 'text-[var(--lg-text-muted)] hover:text-[var(--lg-text)]'
            )}
          >
            {!isKaraokeMode && (
              <motion.span
                layoutId="mode-switch-pill"
                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                className="absolute inset-0 rounded-full"
                style={{
                  background: 'var(--accent)',
                  boxShadow: '0 4px 16px var(--accent-glow)',
                }}
              />
            )}
            <MusicNotes size={13} weight={!isKaraokeMode ? 'fill' : 'regular'} className="relative z-10" />
            <span className="relative z-10">{t.karaoke.modeMusic}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!isKaraokeMode) void openKaraoke();
            }}
            title={`${t.karaoke.modeKaraoke} (K)`}
            className={cn(
              'relative flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold whitespace-nowrap transition-colors',
              isKaraokeMode ? 'text-[var(--accent-contrast)]' : 'text-[var(--lg-text-muted)] hover:text-[var(--lg-text)]'
            )}
          >
            {isKaraokeMode && (
              <motion.span
                layoutId="mode-switch-pill"
                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                className="absolute inset-0 rounded-full"
                style={{
                  background: 'var(--accent)',
                  boxShadow: '0 4px 16px var(--accent-glow)',
                }}
              />
            )}
            <MicrophoneStage size={13} weight="fill" className="relative z-10" />
            <span className="relative z-10">{t.karaoke.modeKaraoke}</span>
          </button>
        </div>
      </div>

      {/* Center Single Unified Search Capsule (Ctrl K) */}
      <form
        onSubmit={handleSubmit}
        className="app-no-drag liquid-capsule glass-sheen mx-2 flex h-9 min-w-0 flex-1 max-w-[440px] items-center gap-2 rounded-full px-3.5 focus-within:border-[var(--accent)]"
      >
        <MagnifyingGlass size={15} className="shrink-0 text-[var(--lg-text-muted)]" />
        <input
          ref={inputRef}
          type="text"
          value={activeQuery}
          onChange={(e) => {
            if (isKaraokeMode) {
              setKaraokeSearchQuery(e.target.value);
              setSongbookOpen(true);
              setSongbookTab('picker');
            } else {
              setSearchQuery(e.target.value);
            }
          }}
          placeholder={isKaraokeMode ? t.karaoke.searchPlaceholder : t.search.placeholder}
          className="w-full min-w-0 bg-transparent text-[12.5px] font-medium text-[var(--lg-text)] placeholder-[var(--lg-text-muted)] outline-none"
        />
        {activeQuery && (
          <button
            type="button"
            onClick={() => (isKaraokeMode ? setKaraokeSearchQuery('') : setSearchQuery(''))}
            className="text-[var(--lg-text-muted)] hover:text-[var(--lg-text)]"
          >
            <X size={13} />
          </button>
        )}
        {!isKaraokeMode && (
          <button
            type="button"
            onClick={() => setView('batch-url')}
            title={t.nav.batchUrl}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--lg-text-muted)] transition-colors hover:bg-[var(--lg-well)] hover:text-[var(--accent)]"
          >
            <LinkSimple size={14} />
          </button>
        )}
        <kbd
          className="hidden md:inline-block shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--lg-text-muted)]"
          style={{ backgroundColor: 'var(--lg-well)' }}
        >
          Ctrl K
        </kbd>
      </form>

      {/* Right Glass Utility Capsules & Window Controls */}
      <div className="app-no-drag flex shrink-0 items-center gap-1.5">
        {isDesktopLyricsOpen && settings.desktopLyricsLocked && (
          <button
            type="button"
            onClick={() => void window.aetherAPI?.setDesktopLyricsLock(false)}
            className="liquid-capsule flex h-8 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-semibold text-amber-300"
          >
            <LockOpen size={13} />
            {t.lyrics.unlockClickThrough}
          </button>
        )}

        {/* 1-Click Midnight Crystal <-> Daylight Frost Toggle */}
        <button
          type="button"
          onClick={toggleGlassTheme}
          title={t.glass.toggleTheme}
          className="liquid-capsule flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-semibold text-[var(--lg-text)] active:scale-95"
        >
          {glassTheme === 'frost' ? (
            <Sun size={14} weight="fill" style={{ color: 'var(--accent)' }} />
          ) : (
            <MoonStars size={14} weight="fill" style={{ color: 'var(--accent)' }} />
          )}
          <span className="hidden lg:inline">
            {glassTheme === 'frost' ? t.glass.frostMode : t.glass.darkMode}
          </span>
        </button>

        {/* Dynamic Island Toggle */}
        <button
          type="button"
          onClick={() => void toggleDesktopLyrics()}
          title={t.player.desktopLyrics}
          className="liquid-capsule flex h-8 w-8 items-center justify-center rounded-full transition-colors"
          style={
            isDesktopLyricsOpen
              ? {
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'var(--accent)',
                  color: 'var(--accent)',
                }
              : { color: 'var(--lg-text-2)' }
          }
        >
          <Desktop size={14} weight={isDesktopLyricsOpen ? 'fill' : 'regular'} />
        </button>

        {activeDownloads > 0 && (
          <button
            type="button"
            onClick={() => setView('downloads')}
            className="liquid-capsule flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-semibold"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent)',
            }}
          >
            <DownloadSimple size={14} weight="bold" className="animate-bounce" />
            <span className="font-mono tabular-nums">{activeDownloads}</span>
          </button>
        )}

        {/* Language Toggle */}
        <button
          type="button"
          onClick={() =>
            void updateSettings({ language: settings.language === 'vi' ? 'en' : 'vi' })
          }
          className="liquid-capsule flex h-8 items-center gap-1 rounded-full px-2.5 font-mono text-[11.5px] font-semibold text-[var(--lg-text)]"
        >
          <Globe size={13} />
          {settings.language.toUpperCase()}
        </button>

        {/* Window Controls Capsule */}
        <div className="liquid-capsule ml-0.5 flex h-8 items-center gap-0.5 rounded-full px-1">
          <button
            type="button"
            onClick={() => void window.aetherAPI?.minimizeWindow()}
            className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--lg-text-muted)] transition-colors hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)]"
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            onClick={async () => {
              const max = await window.aetherAPI?.maximizeWindow();
              if (typeof max === 'boolean') setIsMaximized(max);
            }}
            className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--lg-text-muted)] transition-colors hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)]"
          >
            <Square size={11} weight={isMaximized ? 'fill' : 'regular'} />
          </button>
          <button
            type="button"
            onClick={() => void window.aetherAPI?.closeWindow()}
            className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--lg-text-muted)] transition-colors hover:bg-rose-500/85 hover:text-white"
          >
            <X size={13} />
          </button>
        </div>
      </div>
    </header>
  );
};
