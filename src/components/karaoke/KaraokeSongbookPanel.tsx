import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderOpen,
  Heart,
  ListPlus,
  MagnifyingGlass,
  MicrophoneStage,
  MusicNotes,
  Pause,
  Play,
  Queue,
  SpinnerGap,
  Trash,
  X,
} from '@phosphor-icons/react';
import { useKaraokeStore } from '../../store/useKaraokeStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { Track } from '../../types/music';
import { cn, formatDuration } from '../../utils/format';
import { CoverArt } from '../ui/CoverArt';

interface KaraokeSongbookPanelProps {
  playingRecId: string | null;
  onPreviewRecording: (recId: string, filePath: string) => void;
}

export const KaraokeSongbookPanel: React.FC<KaraokeSongbookPanelProps> = ({
  playingRecId,
  onPreviewRecording,
}) => {
  const songbookTab = useKaraokeStore((s) => s.songbookTab);
  const karaokeSearchQuery = useKaraokeStore((s) => s.karaokeSearchQuery);
  const recordings = useKaraokeStore((s) => s.recordings);
  const setSongbookTab = useKaraokeStore((s) => s.setSongbookTab);
  const setKaraokeSearchQuery = useKaraokeStore((s) => s.setKaraokeSearchQuery);
  const singTrackNow = useKaraokeStore((s) => s.singTrackNow);
  const queueTrackForKaraoke = useKaraokeStore((s) => s.queueTrackForKaraoke);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const discoverFeed = usePlayerStore((s) => s.discoverFeed);
  const favorites = usePlayerStore((s) => s.favorites);
  const recentlyPlayed = usePlayerStore((s) => s.recentlyPlayed);
  const downloadedTracks = usePlayerStore((s) => s.downloadedTracks);
  const localTracks = usePlayerStore((s) => s.localTracks);
  const playlists = usePlayerStore((s) => s.playlists);
  const priorityQueue = usePlayerStore((s) => s.priorityQueue);
  const contextQueue = usePlayerStore((s) => s.contextQueue);
  const contextIndex = usePlayerStore((s) => s.contextIndex);
  const jumpToQueueItem = usePlayerStore((s) => s.jumpToQueueItem);
  const removeFromPriorityQueue = usePlayerStore((s) => s.removeFromPriorityQueue);
  const clearPriorityQueue = usePlayerStore((s) => s.clearPriorityQueue);
  const t = usePlayerStore((s) => s.t());

  const [searching, setSearching] = useState(false);
  const [catalogTracks, setCatalogTracks] = useState<Track[]>([]);
  const [ytTracks, setYtTracks] = useState<Track[]>([]);
  const [libSection, setLibSection] = useState<'liked' | 'offline' | 'playlists'>('liked');
  const [selectedPlId, setSelectedPlId] = useState<string | null>(null);
  const [libFilter, setLibFilter] = useState('');
  const searchReqRef = useRef(0);

  useEffect(() => {
    const q = karaokeSearchQuery.trim();
    if (!q) {
      setSearching(false);
      setCatalogTracks([]);
      setYtTracks([]);
      return;
    }

    const reqId = ++searchReqRef.current;
    setSearching(true);

    const timer = setTimeout(() => {
      void Promise.allSettled([
        window.aetherAPI.searchCatalog(q),
        window.aetherAPI.searchYouTubeMusic(q),
      ]).then(([catRes, ytRes]) => {
        if (reqId !== searchReqRef.current) return;
        const catList =
          catRes.status === 'fulfilled' && Array.isArray(catRes.value?.tracks)
            ? catRes.value.tracks
            : [];
        const seenIds = new Set(catList.map((tr) => tr.id));
        const ytList =
          ytRes.status === 'fulfilled' && Array.isArray(ytRes.value)
            ? ytRes.value.filter((tr) => !seenIds.has(tr.id))
            : [];
        setCatalogTracks(catList);
        setYtTracks(ytList);
        setSearching(false);
      });
    }, 320);

    return () => clearTimeout(timer);
  }, [karaokeSearchQuery]);

  const offlineTracks = useMemo(() => {
    const map = new Map<string, Track>();
    for (const tr of Object.values(downloadedTracks)) {
      map.set(tr.id, tr);
    }
    for (const tr of localTracks) {
      if (!map.has(tr.id)) map.set(tr.id, tr);
    }
    return [...map.values()];
  }, [downloadedTracks, localTracks]);

  const filteredLibraryTracks = useMemo(() => {
    const base = libSection === 'liked' ? favorites : offlineTracks;
    const q = libFilter.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (tr) =>
        tr.title.toLowerCase().includes(q) ||
        tr.artist.toLowerCase().includes(q) ||
        tr.album.toLowerCase().includes(q)
    );
  }, [favorites, libFilter, libSection, offlineTracks]);

  const upcomingContext = useMemo(
    () => (contextIndex >= 0 ? contextQueue.slice(contextIndex + 1, contextIndex + 26) : []),
    [contextIndex, contextQueue]
  );

  const selectedPlaylist = useMemo(
    () => playlists.find((p) => p.id === selectedPlId) ?? playlists[0] ?? null,
    [playlists, selectedPlId]
  );

  const renderSongRow = (track: Track, listForContext?: Track[]) => {
    const isActive = currentTrack?.id === track.id;
    return (
      <div
        key={track.id}
        style={
          isActive
            ? {
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent-glow)',
              }
            : {
                backgroundColor: 'var(--lg-glass-subtle)',
                borderColor: 'var(--lg-border-soft)',
              }
        }
        className="group flex items-center gap-2.5 rounded-2xl border p-2 transition-colors hover:bg-[var(--lg-well)]"
      >
        <button
          type="button"
          onClick={() => void singTrackNow(track, listForContext)}
          className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl ring-1 ring-[var(--lg-border-soft)]"
        >
          <CoverArt
            src={track.coverUrl}
            title={track.title}
            artist={track.artist}
            className="h-full w-full"
            iconSize={16}
          />
          <div
            className={cn(
              'on-media-white absolute inset-0 flex items-center justify-center bg-black/55 transition-opacity',
              isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            )}
          >
            <MicrophoneStage size={15} weight="fill" style={{ color: 'var(--accent)' }} />
          </div>
        </button>

        <button
          type="button"
          onClick={() => void singTrackNow(track, listForContext)}
          className="min-w-0 flex-1 text-left"
        >
          <p
            className="truncate text-[12.5px] font-semibold"
            style={{ color: isActive ? 'var(--accent)' : 'var(--lg-text)' }}
          >
            {track.title}
          </p>
          <p className="truncate text-[11px] text-[var(--lg-text-muted)]">
            {track.artist}
            {track.duration > 0 ? ` • ${formatDuration(track.duration)}` : ''}
          </p>
        </button>

        <button
          type="button"
          onClick={() => queueTrackForKaraoke(track)}
          title={t.karaoke.addToSingQueue}
          className="liquid-capsule flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--lg-text-2)] opacity-85 transition-opacity group-hover:opacity-100"
        >
          <ListPlus size={14} weight="bold" />
        </button>
      </div>
    );
  };

  return (
    <aside className="liquid-panel glass-sheen flex w-[308px] lg:w-[344px] shrink-0 flex-col overflow-hidden rounded-[26px]">
      {/* Songbook Search Input */}
      <div className="border-b p-3" style={{ borderColor: 'var(--lg-border-soft)' }}>
        <div className="liquid-input flex items-center gap-2 rounded-xl px-3 py-2">
          <MagnifyingGlass size={14} className="shrink-0 text-[var(--lg-text-muted)]" />
          <input
            type="text"
            value={karaokeSearchQuery}
            onChange={(e) => {
              setKaraokeSearchQuery(e.target.value);
              if (songbookTab !== 'picker') setSongbookTab('picker');
            }}
            placeholder={t.karaoke.searchPlaceholder}
            className="w-full min-w-0 bg-transparent text-[12.5px] text-[var(--lg-text)] placeholder-[var(--lg-text-muted)] outline-none"
          />
          {karaokeSearchQuery && (
            <button
              type="button"
              onClick={() => setKaraokeSearchQuery('')}
              className="text-[var(--lg-text-muted)] hover:text-[var(--lg-text)]"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* 4 Songbook Tabs */}
        <div
          className="mt-2.5 grid grid-cols-4 gap-1 rounded-xl p-1"
          style={{ backgroundColor: 'var(--lg-well)' }}
        >
          {[
            { id: 'picker' as const, label: t.karaoke.tabPicker },
            {
              id: 'queue' as const,
              label: t.karaoke.tabQueue,
              badge: priorityQueue.length > 0 ? priorityQueue.length : undefined,
            },
            { id: 'library' as const, label: t.karaoke.tabLibrary },
            { id: 'recordings' as const, label: t.karaoke.tabRecordings },
          ].map((tab) => {
            const active = songbookTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSongbookTab(tab.id)}
                style={
                  active
                    ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                    : undefined
                }
                className={cn(
                  'flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition-colors',
                  !active && 'text-[var(--lg-text-2)] hover:text-[var(--lg-text)]'
                )}
              >
                <span className="truncate">{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className="rounded-full px-1 font-mono text-[9.5px] leading-tight"
                    style={
                      active
                        ? { backgroundColor: 'rgba(0,0,0,0.16)', color: 'var(--accent-contrast)' }
                        : { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                    }
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {songbookTab === 'picker' && (
          <>
            {karaokeSearchQuery.trim() ? (
              searching ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-[var(--lg-text-muted)]">
                  <SpinnerGap size={24} className="animate-spin" style={{ color: 'var(--accent)' }} />
                  <p className="text-[12px]">{t.search.searching}</p>
                </div>
              ) : catalogTracks.length === 0 && ytTracks.length === 0 ? (
                <p className="py-10 text-center text-[12.5px] text-[var(--lg-text-muted)]">
                  {t.search.noResults}
                </p>
              ) : (
                <>
                  {catalogTracks.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="px-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--lg-text-muted)]">
                        {t.karaoke.catalogResults}
                      </p>
                      {catalogTracks.map((tr) => renderSongRow(tr, catalogTracks))}
                    </div>
                  )}
                  {ytTracks.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="px-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--lg-text-muted)]">
                        {t.karaoke.youtubeResults}
                      </p>
                      {ytTracks.map((tr) => renderSongRow(tr, ytTracks))}
                    </div>
                  )}
                </>
              )
            ) : (
              <>
                {discoverFeed?.trendingTracks && discoverFeed.trendingTracks.length > 0 && (
                  <div className="space-y-1.5">
                    <p
                      className="px-1 text-[10.5px] font-bold uppercase tracking-wider"
                      style={{ color: 'var(--accent)' }}
                    >
                      {t.discover.trendingSongs}
                    </p>
                    {discoverFeed.trendingTracks
                      .slice(0, 12)
                      .map((tr) => renderSongRow(tr, discoverFeed.trendingTracks))}
                  </div>
                )}

                {favorites.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="px-1 text-[10.5px] font-bold uppercase tracking-wider text-rose-400">
                      {t.playlist.likedSongsTitle}
                    </p>
                    {favorites.slice(0, 8).map((tr) => renderSongRow(tr, favorites))}
                  </div>
                )}

                {recentlyPlayed.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="px-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--lg-text-muted)]">
                      {t.discover.recentSection}
                    </p>
                    {recentlyPlayed.slice(0, 8).map((tr) => renderSongRow(tr, recentlyPlayed))}
                  </div>
                )}
              </>
            )}
          </>
        )}

        {songbookTab === 'queue' && (
          <div className="space-y-4">
            {currentTrack && (
              <div className="space-y-1.5">
                <p
                  className="px-1 text-[10.5px] font-bold uppercase tracking-wider"
                  style={{ color: 'var(--accent)' }}
                >
                  {t.karaoke.nowSinging}
                </p>
                {renderSongRow(currentTrack)}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-1">
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--lg-text-muted)]">
                  {t.queue.nextInQueue} ({priorityQueue.length})
                </p>
                {priorityQueue.length > 0 && (
                  <button
                    type="button"
                    onClick={clearPriorityQueue}
                    className="text-[10.5px] text-rose-400 hover:underline"
                  >
                    {t.queue.clearQueue}
                  </button>
                )}
              </div>

              {priorityQueue.length === 0 ? (
                <div
                  className="rounded-xl border border-dashed px-3 py-5 text-center text-[12px] text-[var(--lg-text-muted)]"
                  style={{ borderColor: 'var(--lg-border-soft)' }}
                >
                  {t.karaoke.emptyQueue}
                </div>
              ) : (
                priorityQueue.map((tr, idx) => (
                  <div
                    key={`${tr.id}_${idx}`}
                    className="flex items-center gap-2 rounded-xl border p-2"
                    style={{
                      backgroundColor: 'var(--lg-glass-subtle)',
                      borderColor: 'var(--lg-border-soft)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => void jumpToQueueItem('priority', idx)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <CoverArt
                        src={tr.coverUrl}
                        title={tr.title}
                        artist={tr.artist}
                        className="h-9 w-9 shrink-0 rounded-lg"
                        iconSize={14}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-semibold text-[var(--lg-text)]">
                          {tr.title}
                        </p>
                        <p className="truncate text-[10.5px] text-[var(--lg-text-muted)]">
                          {tr.artist}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromPriorityQueue(idx)}
                      className="rounded-full p-1.5 text-[var(--lg-text-muted)] hover:text-rose-400"
                    >
                      <Trash size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>

            {upcomingContext.length > 0 && (
              <div className="space-y-1.5">
                <p className="px-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--lg-text-muted)]">
                  {t.karaoke.upNextQueue}
                </p>
                {upcomingContext.map((tr, idx) => (
                  <button
                    key={`${tr.id}_ctx_${idx}`}
                    type="button"
                    onClick={() => void jumpToQueueItem('context', idx)}
                    className="flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition-colors hover:bg-[var(--lg-well)]"
                    style={{
                      backgroundColor: 'var(--lg-glass-subtle)',
                      borderColor: 'var(--lg-border-soft)',
                    }}
                  >
                    <CoverArt
                      src={tr.coverUrl}
                      title={tr.title}
                      artist={tr.artist}
                      className="h-8 w-8 shrink-0 rounded-lg"
                      iconSize={13}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-medium text-[var(--lg-text)]">
                        {tr.title}
                      </p>
                      <p className="truncate text-[10.5px] text-[var(--lg-text-muted)]">
                        {tr.artist}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {songbookTab === 'library' && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1">
              {[
                { id: 'liked' as const, label: t.karaoke.likedTab, icon: <Heart size={12} /> },
                { id: 'offline' as const, label: t.karaoke.offlineTab, icon: <MusicNotes size={12} /> },
                { id: 'playlists' as const, label: t.karaoke.playlistsTab, icon: <Queue size={12} /> },
              ].map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setLibSection(sub.id)}
                  style={
                    libSection === sub.id
                      ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                      : undefined
                  }
                  className={cn(
                    'liquid-capsule flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold',
                    libSection !== sub.id && 'text-[var(--lg-text-2)]'
                  )}
                >
                  {sub.icon}
                  <span className="truncate">{sub.label}</span>
                </button>
              ))}
            </div>

            {libSection !== 'playlists' ? (
              <>
                <input
                  type="text"
                  value={libFilter}
                  onChange={(e) => setLibFilter(e.target.value)}
                  placeholder={t.library.filterPlaceholder}
                  className="liquid-input w-full rounded-xl px-3 py-1.5 text-[12px] outline-none"
                />
                {filteredLibraryTracks.length === 0 ? (
                  <p className="py-8 text-center text-[12px] text-[var(--lg-text-muted)]">
                    {t.playlist.empty}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {filteredLibraryTracks.map((tr) =>
                      renderSongRow(tr, filteredLibraryTracks)
                    )}
                  </div>
                )}
              </>
            ) : playlists.length === 0 ? (
              <p className="py-8 text-center text-[12px] text-[var(--lg-text-muted)]">
                {t.playlist.empty}
              </p>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {playlists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => setSelectedPlId(pl.id)}
                      style={
                        selectedPlaylist?.id === pl.id
                          ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                          : undefined
                      }
                      className={cn(
                        'liquid-capsule rounded-full px-2.5 py-1 text-[11px] font-semibold',
                        selectedPlaylist?.id !== pl.id && 'text-[var(--lg-text-2)]'
                      )}
                    >
                      {pl.name} ({pl.tracks.length})
                    </button>
                  ))}
                </div>
                {selectedPlaylist && selectedPlaylist.tracks.length > 0 && (
                  <div className="space-y-1.5">
                    {selectedPlaylist.tracks.map((tr) =>
                      renderSongRow(tr, selectedPlaylist.tracks)
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {songbookTab === 'recordings' && (
          <div className="space-y-2">
            {recordings.length === 0 ? (
              <p className="py-10 text-center text-[12px] text-[var(--lg-text-muted)]">
                {t.karaoke.noRecordings}
              </p>
            ) : (
              recordings.map((rec) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-2 rounded-xl border p-2.5"
                  style={{
                    backgroundColor: 'var(--lg-glass-subtle)',
                    borderColor: 'var(--lg-border-soft)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onPreviewRecording(rec.id, rec.filePath)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <div
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      {playingRecId === rec.id ? (
                        <Pause size={14} weight="fill" />
                      ) : (
                        <Play size={14} weight="fill" className="ml-0.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-semibold text-[var(--lg-text)]">
                        {rec.title}
                      </p>
                      <p className="truncate text-[10.5px] text-[var(--lg-text-muted)]">
                        {rec.artist} • {formatDuration(rec.duration)}
                        {rec.grade && rec.score !== undefined
                          ? ` • ${rec.grade} (${rec.score.toFixed(0)})`
                          : ''}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.aetherAPI.revealFile(rec.filePath)}
                    title={t.downloads.reveal}
                    className="rounded-lg p-1.5 text-[var(--lg-text-muted)] hover:bg-[var(--lg-well)] hover:text-[var(--lg-text)]"
                  >
                    <FolderOpen size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
