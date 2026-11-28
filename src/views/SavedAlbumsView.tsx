import React, { useMemo, useState } from 'react';
import { Compass, Disc, LinkSimple, MagnifyingGlass } from '@phosphor-icons/react';
import { usePlayerStore } from '../store/usePlayerStore';
import { AlbumCard } from '../components/cards/AlbumCard';

export const SavedAlbumsView: React.FC = () => {
  const savedAlbums = usePlayerStore((s) => s.savedAlbums);
  const openAlbum = usePlayerStore((s) => s.openAlbum);
  const setView = usePlayerStore((s) => s.setView);
  const t = usePlayerStore((s) => s.t());

  const [filter, setFilter] = useState('');

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return savedAlbums;
    return savedAlbums.filter(
      (al) =>
        al.title.toLowerCase().includes(q) ||
        al.artist.toLowerCase().includes(q) ||
        (al.year && al.year.toLowerCase().includes(q))
    );
  }, [savedAlbums, filter]);

  return (
    <div className="animate-view-enter space-y-6 pb-36">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[28px] font-bold tracking-tight text-[var(--lg-text)]">
              {t.savedAlbums.title}
            </h1>
            <span
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              className="rounded-full px-3 py-0.5 font-mono text-[12px] font-semibold tabular-nums"
            >
              {t.savedAlbums.countLabel.replace('{count}', String(savedAlbums.length))}
            </span>
          </div>
          <p className="mt-1 text-[13.5px] text-[var(--lg-text-muted)]">{t.savedAlbums.subtitle}</p>
        </div>
      </div>

      {savedAlbums.length > 0 && (
        <div className="liquid-input flex items-center gap-3 rounded-2xl px-4 py-2.5">
          <MagnifyingGlass size={17} className="shrink-0 text-[var(--lg-text-muted)]" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={t.savedAlbums.filterPlaceholder}
            className="w-full bg-transparent text-[14px] text-[var(--lg-text)] placeholder-[var(--lg-text-muted)] outline-none"
          />
        </div>
      )}

      {savedAlbums.length === 0 ? (
        <div className="liquid-panel flex flex-col items-center justify-center gap-4 rounded-[26px] px-6 py-16 text-center">
          <div className="liquid-capsule flex h-16 w-16 items-center justify-center rounded-2xl">
            <Disc size={34} weight="light" style={{ color: 'var(--accent)' }} />
          </div>
          <p className="max-w-lg text-[14px] leading-relaxed text-[var(--lg-text-2)]">
            {t.savedAlbums.empty}
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setView('discover')}
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
                boxShadow: '0 8px 20px var(--accent-glow)',
              }}
              className="flex items-center gap-2 rounded-full px-5 py-2.5 text-[13px] font-bold transition-transform hover:scale-[1.02] active:scale-[0.98]"
            >
              <Compass size={16} weight="fill" />
              {t.savedAlbums.exploreBtn}
            </button>
            <button
              type="button"
              onClick={() => setView('batch-url')}
              className="liquid-capsule flex items-center gap-2 rounded-full px-5 py-2.5 text-[13px] font-semibold text-[var(--lg-text)]"
            >
              <LinkSimple size={16} />
              {t.savedAlbums.importUrlBtn}
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <p className="py-12 text-center text-[14px] text-[var(--lg-text-muted)]">
          {t.search.noResults}
        </p>
      ) : (
        <div className="cq-albums-grid">
          {filtered.map((al) => (
            <AlbumCard
              key={al.id}
              album={al}
              onOpen={(a) => void openAlbum(a.id, a)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
