import React from 'react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { cn } from '../../utils/format';

interface ArtistLinksProps {
  artist: string;
  className?: string;
  linkClassName?: string;
}

const GENERIC_LABELS = new Set([
  'youtube music',
  'youtube charts',
  'various artists',
  'unknown artist',
  'nghệ sĩ',
]);

const SPLIT_PATTERN = /(\s*,\s*|\s+&\s+|\s+và\s+|\s+×\s+|\s+[x]\s+|\s+(?:feat|ft)\.?\s+)/i;

export const ArtistLinks: React.FC<ArtistLinksProps> = ({
  artist,
  className,
  linkClassName,
}) => {
  const openArtistByName = usePlayerStore((s) => s.openArtistByName);
  const parts = artist.split(SPLIT_PATTERN);

  return (
    <span className={cn('inline', className)}>
      {parts.map((part, idx) => {
        if (!part) return null;
        // Odd indices are captured delimiters; keep them non-interactive
        if (idx % 2 === 1) {
          return <span key={idx}>{part}</span>;
        }
        const clean = part.trim();
        if (!clean || GENERIC_LABELS.has(clean.toLowerCase())) {
          return <span key={idx}>{part}</span>;
        }
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void openArtistByName(clean);
            }}
            className={cn(
              'inline text-left transition-colors hover:text-white hover:underline',
              linkClassName
            )}
          >
            {part}
          </button>
        );
      })}
    </span>
  );
};
