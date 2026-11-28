import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  CaretDown,
  CaretUp,
  Play,
  Shuffle,
  SpinnerGap,
  UserCheck,
  UserPlus,
} from '@phosphor-icons/react';
import { useGlassThemeStore } from '../store/useGlassThemeStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { AlbumCard } from '../components/cards/AlbumCard';
import { ArtistCard } from '../components/cards/ArtistCard';
import { TrackRow } from '../components/cards/TrackRow';
import { CoverArt } from '../components/ui/CoverArt';
import { cn } from '../utils/format';

export const ArtistDetailView: React.FC = () => {
  const profile = usePlayerStore((s) => s.selectedArtist);
  const artistLoading = usePlayerStore((s) => s.artistLoading);
  const followedArtists = usePlayerStore((s) => s.followedArtists);
  const goBackFromArtist = usePlayerStore((s) => s.goBackFromArtist);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const openAlbum = usePlayerStore((s) => s.openAlbum);
  const openArtist = usePlayerStore((s) => s.openArtist);
  const toggleFollowedArtist = usePlayerStore((s) => s.toggleFollowedArtist);
  const glassTheme = useGlassThemeStore((s) => s.glassTheme);
  const t = usePlayerStore((s) => s.t());

  const [topExpanded, setTopExpanded] = useState(false);
  const [bioExpanded, setBioExpanded] = useState(false);
  const [busyFollow, setBusyFollow] = useState(false);

  const isFrost = glassTheme === 'frost';

  useEffect(() => {
    setTopExpanded(false);
    setBioExpanded(false);
  }, [profile?.id]);

  if (!profile) {
    return (
      <div className="animate-view-enter space-y-6 pb-36">
        <button
          type="button"
          onClick={goBackFromArtist}
          className="liquid-capsule inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13px] font-medium text-[var(--lg-text)]"
        >
          <ArrowLeft size={15} />
          {t.album.back}
        </button>

        {artistLoading ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 text-[var(--lg-text-muted)]">
            <SpinnerGap size={30} className="animate-spin" style={{ color: 'var(--accent)' }} />
            <p className="text-[14px]">{t.artist.loading}</p>
          </div>
        ) : (
          <div className="py-16 text-center text-[14.5px] text-[var(--lg-text-muted)]">
            {t.artist.notFound}
          </div>
        )}
      </div>
    );
  }

  const canFollow = Boolean(profile.browseId && profile.id !== 'resolving');
  const isFollowed = canFollow
    ? followedArtists.some(
        (a) => a.id === profile.id || (profile.browseId && a.browseId === profile.browseId)
      )
    : false;

  const topSongs = profile.topSongs ?? [];
  const visibleTopSongs = topExpanded ? topSongs : topSongs.slice(0, 5);
  const hasAnyContent =
    topSongs.length > 0 ||
    profile.albums.length > 0 ||
    profile.singles.length > 0 ||
    profile.relatedArtists.length > 0 ||
    Boolean(profile.description);

  const handlePlayTop = () => {
    if (topSongs.length === 0) return;
    if (usePlayerStore.getState().shuffle) {
      usePlayerStore.getState().toggleShuffle();
    }
    void playTrack(topSongs[0], topSongs, { contextName: profile.name });
  };

  const handleShuffleTop = () => {
    if (topSongs.length === 0) return;
    if (!usePlayerStore.getState().shuffle) {
      usePlayerStore.getState().toggleShuffle();
    }
    const randomPick = topSongs[Math.floor(Math.random() * topSongs.length)];
    void playTrack(randomPick, topSongs, { contextName: profile.name });
  };

  const handleFollowToggle = async () => {
    if (!canFollow || busyFollow) return;
    setBusyFollow(true);
    try {
      await toggleFollowedArtist(profile);
    } finally {
      setBusyFollow(false);
    }
  };

  return (
    <div className="animate-view-enter space-y-8 pb-36">
      <button
        type="button"
        onClick={goBackFromArtist}
        className="liquid-capsule inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13px] font-medium text-[var(--lg-text)]"
      >
        <ArrowLeft size={15} />
        {t.album.back}
      </button>

      {/* Atmospheric Artist Viewing Header */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.38, ease: [0.22, 1.15, 0.36, 1] }}
        className="liquid-panel glass-sheen relative overflow-hidden rounded-[28px]"
      >
        <div className="pointer-events-none absolute inset-0 opacity-35">
          <CoverArt
            src={profile.bannerUrl || profile.avatarUrl}
            title={profile.name}
            artist={profile.name}
            className="h-full w-full"
            imgClassName={profile.bannerUrl ? 'scale-105' : 'scale-125 blur-[64px]'}
            iconSize={0}
            loading="eager"
          />
        </div>
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: isFrost
              ? 'linear-gradient(to top, rgba(255,255,255,0.92) 0%, rgba(242,247,255,0.72) 55%, rgba(242,247,255,0.36) 100%)'
              : 'linear-gradient(to top, rgba(7,10,16,0.94) 0%, rgba(7,10,16,0.68) 55%, rgba(7,10,16,0.34) 100%)',
          }}
        />

        <div className="relative z-10 flex flex-col gap-5 p-5 lg:flex-row lg:items-end lg:gap-7 lg:p-8">
          <div className="h-28 w-28 shrink-0 overflow-hidden rounded-full ring-2 ring-[var(--lg-border)] shadow-xl lg:h-36 lg:w-36">
            <CoverArt
              src={profile.avatarUrl}
              title={profile.name}
              artist={profile.name}
              className="h-full w-full"
              iconSize={48}
              loading="eager"
            />
          </div>

          <div className="min-w-0 flex-1">
            <span className="liquid-capsule inline-block rounded-full px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-[var(--lg-text)]">
              {t.artist.badge}
            </span>

            <h1 className="mt-2.5 line-clamp-2 text-[26px] font-bold leading-[1.15] tracking-tight text-[var(--lg-text)] lg:text-[38px]">
              {profile.name}
            </h1>

            {(profile.subscribersText || profile.viewsText) && (
              <p className="mt-1.5 text-[14px] font-medium text-[var(--lg-text-2)]">
                {profile.subscribersText}
                {profile.subscribersText && profile.viewsText ? ' • ' : ''}
                {profile.viewsText}
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={topSongs.length === 0}
                onClick={handlePlayTop}
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                  boxShadow: '0 8px 22px var(--accent-glow)',
                }}
                className="group flex items-center gap-3 rounded-full py-2 pl-5 pr-2 text-[13.5px] font-bold transition-transform hover:scale-[1.02] active:scale-[0.98] disabled:opacity-45"
              >
                <span>{t.artist.playTop}</span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/15 transition-transform group-hover:translate-x-0.5">
                  <Play size={15} weight="fill" />
                </span>
              </button>

              <button
                type="button"
                disabled={topSongs.length === 0}
                onClick={handleShuffleTop}
                className="liquid-capsule flex items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold text-[var(--lg-text)] disabled:opacity-45"
              >
                <Shuffle size={15} />
                {t.artist.shufflePlay}
              </button>

              {canFollow && (
                <button
                  type="button"
                  disabled={busyFollow}
                  onClick={() => void handleFollowToggle()}
                  style={
                    isFollowed
                      ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                      : undefined
                  }
                  className="liquid-capsule flex items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold text-[var(--lg-text)]"
                >
                  {busyFollow ? (
                    <SpinnerGap size={16} className="animate-spin" />
                  ) : isFollowed ? (
                    <UserCheck size={16} weight="fill" />
                  ) : (
                    <UserPlus size={16} />
                  )}
                  {isFollowed ? t.artist.followingBtn : t.artist.followBtn}
                </button>
              )}
            </div>
          </div>
        </div>
      </motion.div>

      {artistLoading && !hasAnyContent && (
        <div className="liquid-panel flex h-44 flex-col items-center justify-center gap-3 rounded-[24px] text-[var(--lg-text-muted)]">
          <SpinnerGap size={26} className="animate-spin" style={{ color: 'var(--accent)' }} />
          <p className="text-[13.5px]">{t.artist.loading}</p>
        </div>
      )}

      {/* Top Songs */}
      {topSongs.length > 0 && (
        <section>
          <div className="mb-3.5 flex items-center justify-between gap-3">
            <h2 className="text-[19px] font-bold tracking-tight text-[var(--lg-text)]">
              {t.artist.topSongs}
            </h2>
            {topSongs.length > 5 && (
              <button
                type="button"
                onClick={() => setTopExpanded((v) => !v)}
                className="liquid-capsule flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold text-[var(--lg-text)]"
              >
                {topExpanded ? (
                  <>
                    <CaretUp size={14} weight="bold" />
                    {t.artist.showLess}
                  </>
                ) : (
                  <>
                    <CaretDown size={14} weight="bold" />
                    {t.artist.showMore.replace('{count}', String(topSongs.length))}
                  </>
                )}
              </button>
            )}
          </div>

          <div className="space-y-1 pt-0.5">
            {visibleTopSongs.map((tr, i) => (
              <TrackRow
                key={tr.id}
                track={tr}
                index={i}
                queueContext={topSongs}
                contextName={profile.name}
              />
            ))}
          </div>
        </section>
      )}

      {/* Official Albums */}
      {profile.albums.length > 0 && (
        <section>
          <h2 className="mb-3.5 text-[19px] font-bold tracking-tight text-[var(--lg-text)]">
            {t.artist.albums}
          </h2>
          <div className="cq-albums-grid">
            {profile.albums.map((al) => (
              <AlbumCard
                key={al.id}
                album={al}
                onOpen={(a) => void openAlbum(a.id, a)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Singles & EPs */}
      {profile.singles.length > 0 && (
        <section>
          <h2 className="mb-3.5 text-[19px] font-bold tracking-tight text-[var(--lg-text)]">
            {t.artist.singles}
          </h2>
          <div className="cq-albums-grid">
            {profile.singles.map((sg) => (
              <AlbumCard
                key={sg.id}
                album={sg}
                onOpen={(a) => void openAlbum(a.id, a)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Related Artists */}
      {profile.relatedArtists.length > 0 && (
        <section>
          <h2 className="mb-3.5 text-[19px] font-bold tracking-tight text-[var(--lg-text)]">
            {t.artist.relatedArtists}
          </h2>
          <div className="cq-albums-grid">
            {profile.relatedArtists.map((rel) => (
              <ArtistCard
                key={rel.id}
                artist={rel}
                onOpen={(a) => void openArtist(a.id, a)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Artist Biography */}
      {profile.description && (
        <section>
          <h2 className="mb-3.5 text-[19px] font-bold tracking-tight text-[var(--lg-text)]">
            {t.artist.about}
          </h2>
          <div className="liquid-panel rounded-[22px] p-5">
            <p
              className={cn(
                'whitespace-pre-line text-[13.5px] leading-relaxed text-[var(--lg-text-2)]',
                !bioExpanded && 'line-clamp-4'
              )}
            >
              {profile.description}
            </p>
            {profile.description.length > 240 && (
              <button
                type="button"
                onClick={() => setBioExpanded((v) => !v)}
                style={{ color: 'var(--accent)' }}
                className="mt-3 text-[12.5px] font-semibold hover:underline"
              >
                {bioExpanded
                  ? t.artist.showLess
                  : t.artist.showMore.replace(' ({count} bài)', '').replace(' ({count} songs)', '')}
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
