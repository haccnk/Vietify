import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  BookmarkSimple,
  DotsThree,
  DownloadSimple,
  Play,
  SpinnerGap,
  SpotifyLogo,
  WifiSlash,
} from '@phosphor-icons/react';
import { useGlassThemeStore } from '../store/useGlassThemeStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { AlbumCard } from '../components/cards/AlbumCard';
import { TrackRow } from '../components/cards/TrackRow';
import { ArtistLinks } from '../components/ui/ArtistLinks';
import { CoverArt } from '../components/ui/CoverArt';
import { formatTotalAlbumDuration } from '../utils/format';

export const DiscoverView: React.FC = () => {
  const feed = usePlayerStore((s) => s.discoverFeed);
  const loading = usePlayerStore((s) => s.discoverLoading);
  const recentlyPlayed = usePlayerStore((s) => s.recentlyPlayed);
  const savedAlbums = usePlayerStore((s) => s.savedAlbums);
  const settings = usePlayerStore((s) => s.settings);
  const openAlbum = usePlayerStore((s) => s.openAlbum);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const enqueueDownloads = usePlayerStore((s) => s.enqueueDownloads);
  const toggleSavedAlbum = usePlayerStore((s) => s.toggleSavedAlbum);
  const setView = usePlayerStore((s) => s.setView);
  const glassTheme = useGlassThemeStore((s) => s.glassTheme);
  const t = usePlayerStore((s) => s.t());
  const [savingFeatured, setSavingFeatured] = useState(false);
  const [heroMenuOpen, setHeroMenuOpen] = useState(false);
  const heroMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!heroMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHeroMenuOpen(false);
    };
    const onPointer = (e: MouseEvent) => {
      const node = e.target as Node | null;
      if (node && heroMenuRef.current && !heroMenuRef.current.contains(node)) {
        setHeroMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointer);
    };
  }, [heroMenuOpen]);

  const recentUnique = useMemo(() => {
    const seen = new Set<string>();
    const out: typeof recentlyPlayed = [];
    for (const tr of recentlyPlayed) {
      const key = `${tr.title.trim().toLowerCase()}::${tr.artist.trim().toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(tr);
      if (out.length >= 6) break;
    }
    return out;
  }, [recentlyPlayed]);

  const isFrost = glassTheme === 'frost';

  if (loading && !feed) {
    return (
      <div className="flex h-[65vh] flex-col items-center justify-center gap-3 text-[var(--lg-text-muted)]">
        <SpinnerGap size={32} className="animate-spin" style={{ color: 'var(--accent)' }} />
        <p className="text-[14px]">{t.discover.loadingFeed}</p>
      </div>
    );
  }

  const featured = feed?.featuredAlbum;
  const featuredSaved = Boolean(featured && savedAlbums.some((a) => a.id === featured.id));
  const hasOnlineFeed = Boolean(
    featured || (feed?.vnAlbums.length ?? 0) > 0 || (feed?.intlAlbums.length ?? 0) > 0
  );

  return (
    <div className="animate-view-enter space-y-9 pb-36">
      {!hasOnlineFeed && (
        <div className="liquid-panel flex items-center justify-between rounded-[22px] border border-amber-400/35 px-5 py-3.5">
          <div className="flex items-center gap-3 text-amber-300">
            <WifiSlash size={20} />
            <span className="text-[13.5px] font-medium">{t.discover.offlineBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setView('library')}
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
            className="rounded-full px-4 py-1.5 text-[12.5px] font-semibold"
          >
            {t.nav.library}
          </button>
        </div>
      )}

      {/* One UI Viewing Hero Card */}
      {featured && (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, ease: [0.22, 1.15, 0.36, 1] }}
          className="liquid-panel glass-sheen relative rounded-[28px]"
        >
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[28px]">
            <div className="absolute inset-0 opacity-30">
              <CoverArt
                src={featured.coverUrl}
                title={featured.title}
                artist={featured.artist}
                className="h-full w-full scale-125 blur-[64px]"
                iconSize={0}
              />
            </div>
            <div
              className="absolute inset-0"
              style={{
                background: isFrost
                  ? 'linear-gradient(100deg, rgba(255,255,255,0.88) 0%, rgba(241,247,255,0.68) 55%, rgba(241,247,255,0.28) 100%)'
                  : 'linear-gradient(100deg, rgba(8,11,18,0.84) 0%, rgba(8,11,18,0.52) 58%, transparent 100%)',
              }}
            />
          </div>

          <div className="relative z-10 flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:gap-7 lg:p-7">
            <div
              onClick={() => void openAlbum(featured.id, featured)}
              className="group relative h-40 w-40 shrink-0 cursor-pointer overflow-hidden rounded-[22px] ring-1 ring-[var(--lg-border)] shadow-xl lg:h-52 lg:w-52"
            >
              <CoverArt
                src={featured.coverUrl}
                title={featured.title}
                artist={featured.artist}
                className="h-full w-full"
                imgClassName="transition-transform duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-105"
                iconSize={56}
                loading="eager"
              />
            </div>

            <div className="relative z-10 flex-1 min-w-0">
              <span
                className="liquid-capsule inline-flex items-center gap-2 rounded-full px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[var(--lg-text)]"
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
                {t.discover.featuredBadge}
              </span>

              <h1
                onClick={() => void openAlbum(featured.id, featured)}
                className="mt-3 cursor-pointer line-clamp-2 text-[24px] font-bold leading-[1.18] tracking-tight text-[var(--lg-text)] lg:text-[34px]"
              >
                {featured.title}
              </h1>

              <div className="mt-1.5 text-[14.5px] font-medium text-[var(--lg-text-2)] lg:text-[15.5px]">
                <ArtistLinks artist={featured.artist} />
                {featured.year ? ` • ${featured.year}` : ''}
                {featured.tracks?.length
                  ? ` • ${featured.tracks.length} ${t.discover.tracksCount} (${formatTotalAlbumDuration(
                      featured.tracks.map((tr) => tr.duration),
                      settings.language
                    )})`
                  : ''}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (featured.tracks && featured.tracks.length > 0) {
                      void playTrack(featured.tracks[0], featured.tracks);
                    } else {
                      void openAlbum(featured.id, featured);
                    }
                  }}
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--accent-contrast)',
                    boxShadow: '0 8px 22px var(--accent-glow)',
                  }}
                  className="group flex items-center gap-3 rounded-full py-2 pl-5 pr-2 text-[13.5px] font-bold transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98]"
                >
                  <span>{t.discover.playNow}</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/15 transition-transform duration-200 group-hover:translate-x-0.5">
                    <Play size={15} weight="fill" />
                  </span>
                </button>

                <button
                  type="button"
                  disabled={savingFeatured}
                  title={featuredSaved ? t.savedAlbums.savedBtn : t.savedAlbums.saveBtn}
                  onClick={async () => {
                    if (savingFeatured) return;
                    setSavingFeatured(true);
                    try {
                      await toggleSavedAlbum(featured);
                    } finally {
                      setSavingFeatured(false);
                    }
                  }}
                  style={
                    featuredSaved
                      ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                      : undefined
                  }
                  className="liquid-capsule flex h-10 w-10 items-center justify-center rounded-full text-[var(--lg-text)] transition-transform hover:scale-105 active:scale-95"
                >
                  {savingFeatured ? (
                    <SpinnerGap size={16} className="animate-spin" />
                  ) : (
                    <BookmarkSimple size={16} weight={featuredSaved ? 'fill' : 'regular'} />
                  )}
                </button>

                <button
                  type="button"
                  title={t.discover.downloadAlbum}
                  onClick={async () => {
                    const tracks =
                      featured.tracks && featured.tracks.length > 0
                        ? featured.tracks
                        : (await window.aetherAPI.getAlbumDetails(featured.id))?.tracks ?? [];
                    if (tracks.length > 0) {
                      await enqueueDownloads(tracks, featured.title);
                      setView('downloads');
                    }
                  }}
                  className="liquid-capsule flex h-10 w-10 items-center justify-center rounded-full text-[var(--lg-text)] transition-transform hover:scale-105 active:scale-95"
                >
                  <DownloadSimple size={16} weight="bold" />
                </button>

                <div ref={heroMenuRef} className="relative">
                  <button
                    type="button"
                    title={t.discover.moreActions}
                    onClick={() => setHeroMenuOpen((v) => !v)}
                    className="liquid-capsule flex h-10 w-10 items-center justify-center rounded-full text-[var(--lg-text)] transition-transform hover:scale-105 active:scale-95"
                  >
                    <DotsThree size={18} weight="bold" />
                  </button>

                  {heroMenuOpen && (
                    <div className="liquid-dock absolute left-0 top-12 z-30 min-w-[215px] rounded-2xl p-1.5 shadow-2xl">
                      <button
                        type="button"
                        onClick={() => {
                          setHeroMenuOpen(false);
                          void openAlbum(featured.id, featured);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12.5px] font-semibold text-[var(--lg-text)] transition-colors hover:bg-[var(--lg-glass-subtle)]"
                      >
                        <ArrowRight size={15} />
                        <span>{t.discover.openAlbumDetails}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setHeroMenuOpen(false);
                          setView('batch-url');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12.5px] font-semibold text-emerald-300 transition-colors hover:bg-[var(--lg-glass-subtle)]"
                      >
                        <SpotifyLogo size={15} weight="fill" />
                        <span>{t.discover.spotifyImportShortcut}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </motion.section>
      )}

      {/* Recently Played */}
      {recentUnique.length > 0 && (
        <section>
          <div className="mb-3.5 flex items-baseline justify-between gap-2">
            <h2 className="text-[20px] font-bold tracking-tight text-[var(--lg-text)]">
              {t.discover.recentSection}
            </h2>
            <span className="text-[11.5px] font-medium text-[var(--lg-text-muted)]">
              {t.discover.recentOrderHint}
            </span>
          </div>
          <div className="pt-0.5">
            <div className="cq-recent-grid">
              {recentUnique.map((tr, i) => (
                <TrackRow
                  key={tr.id}
                  track={tr}
                  index={i}
                  queueContext={recentUnique}
                  showAlbum={false}
                  indexPrefix="#"
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* V-Pop & Indie Albums */}
      {feed && feed.vnAlbums.length > 0 && (
        <section>
          <h2 className="mb-4 text-[20px] font-bold tracking-tight text-[var(--lg-text)]">
            {t.discover.vnSection}
          </h2>
          <div className="cq-albums-grid">
            {feed.vnAlbums.map((album) => (
              <AlbumCard
                key={album.id}
                album={album}
                onOpen={(a) => void openAlbum(a.id, a)}
              />
            ))}
          </div>
        </section>
      )}

      {/* International Masterpieces */}
      {feed && feed.intlAlbums.length > 0 && (
        <section>
          <h2 className="mb-4 text-[20px] font-bold tracking-tight text-[var(--lg-text)]">
            {t.discover.intlSection}
          </h2>
          <div className="cq-albums-grid">
            {feed.intlAlbums.map((album) => (
              <AlbumCard
                key={album.id}
                album={album}
                onOpen={(a) => void openAlbum(a.id, a)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Trending Songs */}
      {feed && feed.trendingTracks.length > 0 && (
        <section>
          <h2 className="mb-4 text-[20px] font-bold tracking-tight text-[var(--lg-text)]">
            {t.discover.trendingSongs}
          </h2>
          <div className="liquid-card rounded-[24px] space-y-1 p-2.5">
            {feed.trendingTracks.map((tr, i) => (
              <TrackRow
                key={tr.id}
                track={tr}
                index={i}
                queueContext={feed.trendingTracks}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
