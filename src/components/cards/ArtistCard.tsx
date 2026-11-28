import React, { useState } from 'react';
import { SpinnerGap, UserCheck, UserPlus } from '@phosphor-icons/react';
import { ArtistSummary } from '../../types/music';
import { usePlayerStore } from '../../store/usePlayerStore';
import { cn } from '../../utils/format';
import { CoverArt } from '../ui/CoverArt';

interface ArtistCardProps {
  artist: ArtistSummary;
  onOpen: (artist: ArtistSummary) => void;
}

export const ArtistCard: React.FC<ArtistCardProps> = ({ artist, onOpen }) => {
  const isFollowed = usePlayerStore((s) =>
    s.followedArtists.some(
      (a) => a.id === artist.id || (artist.browseId && a.browseId === artist.browseId)
    )
  );
  const toggleFollowedArtist = usePlayerStore((s) => s.toggleFollowedArtist);
  const t = usePlayerStore((s) => s.t());
  const [busyFollow, setBusyFollow] = useState(false);

  const handleToggleFollow = async (e: React.MouseEvent): Promise<void> => {
    e.stopPropagation();
    if (busyFollow) return;
    setBusyFollow(true);
    try {
      await toggleFollowedArtist(artist);
    } finally {
      setBusyFollow(false);
    }
  };

  return (
    <div
      onClick={() => onOpen(artist)}
      className="liquid-card group relative cursor-pointer rounded-[22px] p-3.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1.15,0.36,1)] hover:-translate-y-1"
    >
      <button
        type="button"
        onClick={(e) => void handleToggleFollow(e)}
        title={isFollowed ? t.artist.unfollowBtn : t.artist.followBtn}
        style={
          isFollowed
            ? {
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
                borderColor: 'transparent',
              }
            : undefined
        }
        className={cn(
          'on-media-white absolute top-3 right-3 z-20 flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-md transition-all duration-200 hover:scale-105 active:scale-95',
          isFollowed
            ? 'opacity-100 shadow-lg'
            : 'opacity-0 group-hover:opacity-100 border-white/25 bg-black/65 text-white hover:bg-black/80'
        )}
      >
        {busyFollow ? (
          <SpinnerGap size={15} className="animate-spin" />
        ) : isFollowed ? (
          <UserCheck size={15} weight="fill" />
        ) : (
          <UserPlus size={15} weight="bold" />
        )}
      </button>

      <div className="relative mx-auto aspect-square w-full overflow-hidden rounded-full ring-1 ring-[var(--lg-border)]">
        <CoverArt
          src={artist.avatarUrl}
          title={artist.name}
          artist={artist.name}
          className="h-full w-full"
          imgClassName="transition-transform duration-700 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:scale-105"
          iconSize={40}
          loading="eager"
        />
      </div>

      <div className="mt-3 px-1 text-center">
        <h3 className="truncate text-[14px] font-semibold tracking-tight text-[var(--lg-text)]">
          {artist.name}
        </h3>
        <p className="mt-0.5 truncate text-[12px] text-[var(--lg-text-muted)]">
          {artist.subscribersText || t.search.artistsHeading}
        </p>
      </div>
    </div>
  );
};
