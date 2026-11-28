import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Disc, MagnifyingGlass, SpinnerGap, X, YoutubeLogo } from '@phosphor-icons/react';
import { Album, ArtistSummary, Track } from '../types/music';
import { usePlayerStore } from '../store/usePlayerStore';
import { AlbumCard } from '../components/cards/AlbumCard';
import { ArtistCard } from '../components/cards/ArtistCard';
import { TrackRow } from '../components/cards/TrackRow';
import { cn } from '../utils/format';

export const SearchView: React.FC = () => {
  const searchQuery = usePlayerStore((s) => s.searchQuery);
  const setSearchQuery = usePlayerStore((s) => s.setSearchQuery);
  const openAlbum = usePlayerStore((s) => s.openAlbum);
  const openArtist = usePlayerStore((s) => s.openArtist);
  const setView = usePlayerStore((s) => s.setView);
  const t = usePlayerStore((s) => s.t());

  const [mode, setMode] = useState<'catalog' | 'youtube'>('catalog');
  const [loading, setLoading] = useState(false);
  const [artists, setArtists] = useState<ArtistSummary[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [ytTracks, setYtTracks] = useState<Track[]>([]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setArtists([]);
      setAlbums([]);
      setTracks([]);
      setYtTracks([]);
      return;
    }

    if (/^https?:\/\//i.test(q) || /^spotify:/i.test(q)) {
      setView('batch-url');
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        if (mode === 'catalog') {
          const res = await window.aetherAPI.searchCatalog(q);
          if (!cancelled) {
            setArtists(res.artists ?? []);
            setAlbums(res.albums);
            setTracks(res.tracks);
          }
        } else {
          const list = await window.aetherAPI.searchYouTubeMusic(q);
          if (!cancelled) {
            setYtTracks(list);
          }
        }
      } catch {
        // Ignore network errors cleanly
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 360);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, mode, setView]);

  const focusHeaderSearch = () => {
    const input = document.querySelector<HTMLInputElement>('header input');
    input?.focus();
  };

  return (
    <div className="animate-view-enter space-y-6 pb-36">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-[var(--lg-text)]">
            {t.search.title}
          </h1>
          <p className="mt-1 text-[13.5px] text-[var(--lg-text-muted)]">{t.search.ytHint}</p>
        </div>

        {/* Spring Mode Switcher (Catalog vs YouTube Music) */}
        <div className="liquid-capsule flex items-center gap-1 rounded-full p-1">
          <button
            type="button"
            onClick={() => setMode('catalog')}
            className={cn(
              'relative flex items-center gap-2 rounded-full px-4 py-1.5 text-[12.5px] font-semibold transition-colors',
              mode === 'catalog'
                ? 'text-[var(--accent-contrast)]'
                : 'text-[var(--lg-text-2)] hover:text-[var(--lg-text)]'
            )}
          >
            {mode === 'catalog' && (
              <motion.span
                layoutId="search-tab-pill"
                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                className="absolute inset-0 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            )}
            <Disc size={15} weight={mode === 'catalog' ? 'fill' : 'regular'} className="relative z-10" />
            <span className="relative z-10">{t.search.catalogTab}</span>
          </button>

          <button
            type="button"
            onClick={() => setMode('youtube')}
            className={cn(
              'relative flex items-center gap-2 rounded-full px-4 py-1.5 text-[12.5px] font-semibold transition-colors',
              mode === 'youtube'
                ? 'text-[var(--accent-contrast)]'
                : 'text-[var(--lg-text-2)] hover:text-[var(--lg-text)]'
            )}
          >
            {mode === 'youtube' && (
              <motion.span
                layoutId="search-tab-pill"
                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                className="absolute inset-0 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
            )}
            <YoutubeLogo size={15} weight={mode === 'youtube' ? 'fill' : 'regular'} className="relative z-10" />
            <span className="relative z-10">{t.search.ytTab}</span>
          </button>
        </div>
      </div>

      {/* Unified Query Chip (No Duplicate Search Input) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {searchQuery.trim() ? (
          <div className="liquid-capsule inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[12.5px] text-[var(--lg-text)]">
            <MagnifyingGlass size={14} style={{ color: 'var(--accent)' }} />
            <span className="font-semibold">“{searchQuery.trim()}”</span>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="rounded-full p-0.5 text-[var(--lg-text-muted)] hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)]"
            >
              <X size={13} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={focusHeaderSearch}
            className="liquid-capsule inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[12.5px] font-medium text-[var(--lg-text-2)]"
          >
            <MagnifyingGlass size={14} style={{ color: 'var(--accent)' }} />
            <span>{t.glass.focusSearch}</span>
          </button>
        )}
      </div>

      {!searchQuery.trim() ? (
        <div
          onClick={focusHeaderSearch}
          className="liquid-panel flex h-60 cursor-pointer flex-col items-center justify-center gap-3 rounded-[26px] px-6 text-center text-[var(--lg-text-muted)]"
        >
          <MagnifyingGlass size={36} weight="light" style={{ color: 'var(--accent)' }} />
          <p className="max-w-md text-[14px] text-[var(--lg-text)]">{t.search.emptyPrompt}</p>
        </div>
      ) : loading ? (
        <div className="flex h-56 flex-col items-center justify-center gap-3 text-[var(--lg-text-muted)]">
          <SpinnerGap size={28} className="animate-spin" style={{ color: 'var(--accent)' }} />
          <p className="text-[13.5px]">{t.search.searching}</p>
        </div>
      ) : mode === 'catalog' ? (
        artists.length === 0 && albums.length === 0 && tracks.length === 0 ? (
          <p className="py-12 text-center text-[14px] text-[var(--lg-text-muted)]">
            {t.search.noResults}
          </p>
        ) : (
          <div className="space-y-8">
            {artists.length > 0 && (
              <section>
                <h2 className="mb-3.5 text-[18px] font-bold text-[var(--lg-text)]">
                  {t.search.artistsHeading}
                </h2>
                <div className="cq-albums-grid">
                  {artists.map((ar) => (
                    <ArtistCard
                      key={ar.id}
                      artist={ar}
                      onOpen={(a) => void openArtist(a.id, a)}
                    />
                  ))}
                </div>
              </section>
            )}

            {albums.length > 0 && (
              <section>
                <h2 className="mb-3.5 text-[18px] font-bold text-[var(--lg-text)]">
                  {t.search.albumsHeading}
                </h2>
                <div className="cq-albums-grid">
                  {albums.map((al) => (
                    <AlbumCard
                      key={al.id}
                      album={al}
                      onOpen={(a) => void openAlbum(a.id, a)}
                    />
                  ))}
                </div>
              </section>
            )}

            {tracks.length > 0 && (
              <section>
                <h2 className="mb-3.5 text-[18px] font-bold text-[var(--lg-text)]">
                  {t.search.tracksHeading}
                </h2>
                <div className="space-y-1 pt-0.5">
                  {tracks.map((tr, i) => (
                    <TrackRow key={tr.id} track={tr} index={i} queueContext={tracks} />
                  ))}
                </div>
              </section>
            )}
          </div>
        )
      ) : ytTracks.length === 0 ? (
        <p className="py-12 text-center text-[14px] text-[var(--lg-text-muted)]">
          {t.search.noResults}
        </p>
      ) : (
        <div className="space-y-1 pt-0.5">
          {ytTracks.map((tr, i) => (
            <TrackRow key={tr.id} track={tr} index={i} queueContext={ytTracks} />
          ))}
        </div>
      )}
    </div>
  );
};
