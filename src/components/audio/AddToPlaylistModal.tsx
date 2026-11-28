import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CheckCircle,
  Circle,
  ListPlus,
  MagnifyingGlass,
  Plus,
  X,
} from '@phosphor-icons/react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { CoverArt } from '../ui/CoverArt';
import { PlaylistCoverMosaic } from '../ui/PlaylistCoverMosaic';
import { cn } from '../../utils/format';

export const AddToPlaylistModal: React.FC = () => {
  const isOpen = usePlayerStore((s) => s.isPlaylistModalOpen);
  const track = usePlayerStore((s) => s.trackToAddToPlaylist);
  const playlists = usePlayerStore((s) => s.playlists);
  const favorites = usePlayerStore((s) => s.favorites);
  const close = usePlayerStore((s) => s.closeAddToPlaylistModal);
  const toggleFavorite = usePlayerStore((s) => s.toggleFavorite);
  const addTrackToPlaylist = usePlayerStore((s) => s.addTrackToPlaylist);
  const removeTrackFromPlaylist = usePlayerStore((s) => s.removeTrackFromPlaylist);
  const createPlaylist = usePlayerStore((s) => s.createPlaylist);
  const t = usePlayerStore((s) => s.t());

  const [newName, setNewName] = useState('');
  const [filter, setFilter] = useState('');

  const filteredPlaylists = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter((p) => p.name.toLowerCase().includes(q));
  }, [playlists, filter]);

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !track) return;
    const created = await createPlaylist(newName.trim());
    if (created) {
      await addTrackToPlaylist(created.id, track, created.name);
    }
    setNewName('');
  };

  const isLiked = track ? favorites.some((f) => f.id === track.id) : false;

  return (
    <AnimatePresence>
      {isOpen && track && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={close}
          style={{ backgroundColor: 'var(--lg-modal-scrim)' }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.28, ease: [0.22, 1.15, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="liquid-dock glass-sheen w-full max-w-md rounded-[26px] p-5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ListPlus size={20} style={{ color: 'var(--accent)' }} />
                <h3 className="text-[15.5px] font-bold text-[var(--lg-text)]">
                  {t.album.addToPlaylist}
                </h3>
              </div>
              <button
                type="button"
                onClick={close}
                className="liquid-capsule flex h-8 w-8 items-center justify-center rounded-full text-[var(--lg-text)]"
              >
                <X size={15} />
              </button>
            </div>

            <div
              className="mt-3 flex items-center gap-3 rounded-2xl border p-2.5"
              style={{
                backgroundColor: 'var(--lg-glass-subtle)',
                borderColor: 'var(--lg-border-soft)',
              }}
            >
              <CoverArt
                src={track.coverUrl}
                title={track.title}
                artist={track.artist}
                className="h-10 w-10 shrink-0 rounded-xl"
                iconSize={16}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold text-[var(--lg-text)]">
                  {track.title}
                </p>
                <p className="truncate text-[12px] text-[var(--lg-text-muted)]">{track.artist}</p>
              </div>
            </div>

            {/* Filter input */}
            {playlists.length > 3 && (
              <div className="liquid-input mt-3 flex items-center gap-2 rounded-xl px-3 py-1.5">
                <MagnifyingGlass size={14} className="text-[var(--lg-text-muted)]" />
                <input
                  type="text"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder={t.playlist.filterPlaylists}
                  className="w-full bg-transparent text-[12.5px] text-[var(--lg-text)] placeholder-[var(--lg-text-muted)] outline-none"
                />
              </div>
            )}

            <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
              {/* Pinned Liked Songs row */}
              <button
                type="button"
                onClick={() => void toggleFavorite(track)}
                style={
                  isLiked
                    ? {
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent-glow)',
                      }
                    : {
                        backgroundColor: 'var(--lg-glass-subtle)',
                        borderColor: 'var(--lg-border-soft)',
                      }
                }
                className="flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <PlaylistCoverMosaic
                    variant="liked"
                    title={t.playlist.likedSongsTitle}
                    className="h-9 w-9 shrink-0 rounded-lg"
                    iconSize={16}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-[var(--lg-text)]">
                      {t.playlist.likedSongsTitle}
                    </p>
                    <p className="font-mono text-[11px] text-[var(--lg-text-muted)]">
                      {favorites.length} {t.library.tracksUnit}
                    </p>
                  </div>
                </div>
                {isLiked ? (
                  <CheckCircle size={20} weight="fill" style={{ color: 'var(--accent)' }} className="shrink-0" />
                ) : (
                  <Circle size={20} className="shrink-0 text-[var(--lg-text-muted)]" />
                )}
              </button>

              {filteredPlaylists.map((pl) => {
                const inPlaylist = pl.tracks.some((tr) => tr.id === track.id);
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() =>
                      inPlaylist
                        ? void removeTrackFromPlaylist(pl.id, track.id, pl.name)
                        : void addTrackToPlaylist(pl.id, track, pl.name)
                    }
                    style={
                      inPlaylist
                        ? {
                            backgroundColor: 'var(--accent-soft)',
                            borderColor: 'var(--accent-glow)',
                          }
                        : {
                            backgroundColor: 'var(--lg-glass-subtle)',
                            borderColor: 'var(--lg-border-soft)',
                          }
                    }
                    className={cn(
                      'flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors'
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <PlaylistCoverMosaic
                        title={pl.name}
                        coverUrl={pl.coverUrl}
                        tracks={pl.tracks}
                        className="h-9 w-9 shrink-0 rounded-lg"
                        iconSize={16}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-medium text-[var(--lg-text)]">
                          {pl.name}
                        </p>
                        <p className="font-mono text-[11px] text-[var(--lg-text-muted)]">
                          {pl.tracks.length} {t.library.tracksUnit}
                        </p>
                      </div>
                    </div>
                    {inPlaylist ? (
                      <CheckCircle size={20} weight="fill" style={{ color: 'var(--accent)' }} className="shrink-0" />
                    ) : (
                      <Circle size={20} className="shrink-0 text-[var(--lg-text-muted)]" />
                    )}
                  </button>
                );
              })}
            </div>

            <form onSubmit={(e) => void handleCreateAndAdd(e)} className="mt-4 flex gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t.playlist.namePlaceholder}
                className="liquid-input flex-1 rounded-xl px-3.5 py-2 text-[13px] outline-none"
              />
              <button
                type="submit"
                disabled={!newName.trim()}
                style={{
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
                className="flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-semibold transition-transform active:scale-95 disabled:opacity-45"
              >
                <Plus size={15} weight="bold" />
                {t.playlist.createBtn}
              </button>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
