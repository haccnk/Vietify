import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkSimple,
  CheckSquare,
  ClipboardText,
  DownloadSimple,
  LinkSimple,
  Play,
  SpinnerGap,
  SpotifyLogo,
  Square,
  YoutubeLogo,
} from '@phosphor-icons/react';
import { Album, Track, UrlBatchParseResult } from '../types/music';
import { usePlayerStore } from '../store/usePlayerStore';
import { CoverArt } from '../components/ui/CoverArt';
import { cn, formatDuration } from '../utils/format';

function buildUrlAlbumId(sourceUrl: string): string {
  const spotifyMatch = sourceUrl.match(/(?:spotify:|spotify\.com\/)(album|playlist|track)[:/]([A-Za-z0-9]+)/i);
  if (spotifyMatch) {
    return `sp_${spotifyMatch[1].toLowerCase()}_${spotifyMatch[2]}`;
  }
  const ytListMatch = sourceUrl.match(/[?&]list=([A-Za-z0-9_-]+)/);
  if (ytListMatch) {
    return `yt_list_${ytListMatch[1]}`;
  }
  let hash = 2166136261;
  for (let i = 0; i < sourceUrl.length; i++) {
    hash ^= sourceUrl.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `url_${(hash >>> 0).toString(16)}`;
}

export const UrlBatchView: React.FC = () => {
  const searchQuery = usePlayerStore((s) => s.searchQuery);
  const playTrack = usePlayerStore((s) => s.playTrack);
  const enqueueDownloads = usePlayerStore((s) => s.enqueueDownloads);
  const savedAlbums = usePlayerStore((s) => s.savedAlbums);
  const toggleSavedAlbum = usePlayerStore((s) => s.toggleSavedAlbum);
  const setView = usePlayerStore((s) => s.setView);
  const t = usePlayerStore((s) => s.t());

  const initialIsUrl =
    /^https?:\/\//i.test(searchQuery.trim()) || /^spotify:/i.test(searchQuery.trim());
  const [urlInput, setUrlInput] = useState(initialIsUrl ? searchQuery.trim() : '');
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<UrlBatchParseResult | null>(null);
  const [albumOverride, setAlbumOverride] = useState('');
  const [artistOverride, setArtistOverride] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [savingAlbum, setSavingAlbum] = useState(false);
  const reqSeqRef = useRef(0);
  const lastAutoUrlRef = useRef('');

  const inspectUrl = async (targetUrl: string) => {
    const clean = targetUrl.trim();
    if (!clean) return;
    const seq = ++reqSeqRef.current;
    setParsing(true);
    setError(null);
    try {
      const result = await window.aetherAPI.parseUrlBatch(clean);
      if (seq !== reqSeqRef.current) return;
      setParsed(result);
      setAlbumOverride(result.title);
      setArtistOverride(result.artist);
      setSelectedIds(new Set(result.tracks.map((tr) => tr.id)));
    } catch {
      if (seq !== reqSeqRef.current) return;
      setError(t.batchUrl.parseError);
      setParsed(null);
    } finally {
      if (seq === reqSeqRef.current) {
        setParsing(false);
      }
    }
  };

  useEffect(() => {
    const q = searchQuery.trim();
    if ((/^https?:\/\//i.test(q) || /^spotify:/i.test(q)) && q !== lastAutoUrlRef.current) {
      lastAutoUrlRef.current = q;
      setUrlInput(q);
      void inspectUrl(q);
    }
  }, [searchQuery]);

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setUrlInput(text.trim());
        void inspectUrl(text.trim());
      }
    } catch {
      // Clipboard permission ignored
    }
  };

  const toggleTrack = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const buildCustomizedTracks = (): Track[] => {
    if (!parsed) return [];
    const customAlbum = albumOverride.trim() || parsed.title;
    const customArtist = artistOverride.trim();
    return parsed.tracks
      .filter((tr) => selectedIds.has(tr.id))
      .map((tr, i) => ({
        ...tr,
        album: customAlbum,
        artist:
          parsed.provider === 'spotify' && customArtist === parsed.artist
            ? tr.artist
            : customArtist || tr.artist,
        trackNumber: tr.trackNumber ?? i + 1,
      }));
  };

  const handleBatchDownload = async () => {
    const list = buildCustomizedTracks();
    if (list.length === 0) return;
    await enqueueDownloads(list, albumOverride.trim() || parsed?.title);
    setView('downloads');
  };

  const handlePlayParsed = () => {
    if (!parsed || parsed.tracks.length === 0) return;
    const list = selectedIds.size > 0 ? buildCustomizedTracks() : parsed.tracks;
    if (list.length === 0) return;
    void playTrack(list[0], list);
  };

  const parsedAlbumId = parsed ? buildUrlAlbumId(parsed.sourceUrl) : '';
  const isParsedSaved = Boolean(parsedAlbumId && savedAlbums.some((a) => a.id === parsedAlbumId));

  const handleSaveParsedAlbum = async () => {
    if (!parsed || savingAlbum) return;
    setSavingAlbum(true);
    try {
      const customTitle = albumOverride.trim() || parsed.title;
      const customArtist = artistOverride.trim() || parsed.artist;
      const customized =
        selectedIds.size > 0
          ? buildCustomizedTracks()
          : parsed.tracks.map((tr, i) => ({
              ...tr,
              album: customTitle,
              artist:
                parsed.provider === 'spotify' && customArtist === parsed.artist
                  ? tr.artist
                  : customArtist || tr.artist,
              trackNumber: tr.trackNumber ?? i + 1,
            }));
      const albumPayload: Album = {
        id: parsedAlbumId,
        title: customTitle,
        artist: customArtist,
        coverUrl: parsed.coverUrl,
        trackCount: customized.length,
        tracks: customized,
        source: parsed.provider === 'spotify' ? 'spotify' : 'youtube',
        sourceUrl: parsed.sourceUrl,
      };
      await toggleSavedAlbum(albumPayload);
    } finally {
      setSavingAlbum(false);
    }
  };

  return (
    <div className="animate-view-enter space-y-6 pb-36">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-emerald-300">
            <SpotifyLogo size={13} weight="fill" />
            Spotify Album & Playlist
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/35 bg-rose-500/15 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-rose-300">
            <YoutubeLogo size={13} weight="fill" />
            YouTube Music
          </span>
        </div>

        <h1 className="mt-3 text-[28px] font-bold tracking-tight text-[var(--lg-text)]">
          {t.batchUrl.title}
        </h1>
        <p className="mt-1 max-w-2xl text-[14px] text-[var(--lg-text-2)]">{t.batchUrl.subtitle}</p>
      </div>

      {/* URL Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void inspectUrl(urlInput);
        }}
        className="liquid-panel flex flex-col gap-3 rounded-[24px] p-3 sm:flex-row sm:items-center"
      >
        <div className="flex flex-1 items-center gap-3 px-2">
          <LinkSimple size={20} className="shrink-0 text-emerald-400" />
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder={t.batchUrl.inputPlaceholder}
            className="w-full bg-transparent text-[14px] text-[var(--lg-text)] placeholder-[var(--lg-text-muted)] outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handlePasteClipboard()}
            className="liquid-capsule flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-[13px] font-semibold text-[var(--lg-text)]"
          >
            <ClipboardText size={15} />
            {t.batchUrl.pasteBtn}
          </button>

          <button
            type="submit"
            disabled={parsing || !urlInput.trim()}
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
              boxShadow: '0 6px 18px var(--accent-glow)',
            }}
            className="flex items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-[13.5px] font-bold transition-transform hover:scale-[1.02] active:scale-[0.98] disabled:opacity-45"
          >
            {parsing ? <SpinnerGap size={16} className="animate-spin" /> : null}
            {parsing ? t.batchUrl.analyzing : t.batchUrl.analyzeBtn}
          </button>
        </div>
      </form>

      {error && (
        <div className="liquid-panel rounded-2xl border border-rose-400/35 px-5 py-3.5 text-[13.5px] text-rose-300">
          {error}
        </div>
      )}

      {parsed && (
        <div className="space-y-5">
          <div className="liquid-panel glass-sheen relative overflow-hidden rounded-[26px] p-6">
            <div className="flex flex-col gap-6 md:flex-row md:items-center">
              <div className="h-36 w-36 shrink-0 overflow-hidden rounded-2xl ring-1 ring-[var(--lg-border)] shadow-xl">
                <CoverArt
                  src={parsed.coverUrl}
                  title={parsed.title}
                  artist={parsed.artist}
                  className="h-full w-full"
                  iconSize={42}
                  loading="eager"
                />
              </div>

              <div className="flex-1 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--lg-text-muted)]">
                    {t.batchUrl.albumOverride}
                  </label>
                  <input
                    type="text"
                    value={albumOverride}
                    onChange={(e) => setAlbumOverride(e.target.value)}
                    className="liquid-input mt-1.5 w-full rounded-xl px-3.5 py-2 text-[13.5px] outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--lg-text-muted)]">
                    {t.batchUrl.artistOverride}
                  </label>
                  <input
                    type="text"
                    value={artistOverride}
                    onChange={(e) => setArtistOverride(e.target.value)}
                    className="liquid-input mt-1.5 w-full rounded-xl px-3.5 py-2 text-[13.5px] outline-none"
                  />
                </div>

                <div className="sm:col-span-2 flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={selectedIds.size === 0}
                    onClick={() => void handleBatchDownload()}
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-contrast)',
                      boxShadow: '0 8px 20px var(--accent-glow)',
                    }}
                    className="flex items-center gap-2 rounded-full px-5 py-2.5 text-[13.5px] font-bold transition-transform hover:scale-[1.02] active:scale-[0.98] disabled:opacity-40"
                  >
                    <DownloadSimple size={16} weight="bold" />
                    {t.batchUrl.downloadSelected.replace('{count}', String(selectedIds.size))}
                  </button>

                  <button
                    type="button"
                    onClick={handlePlayParsed}
                    className="liquid-capsule flex items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold text-[var(--lg-text)]"
                  >
                    <Play size={15} weight="fill" />
                    {t.batchUrl.playList}
                  </button>

                  <button
                    type="button"
                    disabled={savingAlbum}
                    onClick={() => void handleSaveParsedAlbum()}
                    style={
                      isParsedSaved
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                        : undefined
                    }
                    className="liquid-capsule flex items-center gap-2 rounded-full px-4 py-2.5 text-[13px] font-semibold text-[var(--lg-text)]"
                  >
                    {savingAlbum ? (
                      <SpinnerGap size={15} className="animate-spin" />
                    ) : (
                      <BookmarkSimple size={15} weight={isParsedSaved ? 'fill' : 'regular'} />
                    )}
                    {isParsedSaved ? t.savedAlbums.savedBtn : t.savedAlbums.saveBtn}
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set(parsed.tracks.map((tr) => tr.id)))}
                    className="text-[12.5px] font-medium text-[var(--lg-text-2)] hover:text-[var(--lg-text)]"
                  >
                    {t.batchUrl.selectAll}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="text-[12.5px] font-medium text-[var(--lg-text-muted)] hover:text-[var(--lg-text)]"
                  >
                    {t.batchUrl.deselectAll}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="liquid-panel rounded-[24px] space-y-1 p-2.5">
            {parsed.tracks.map((tr, i) => {
              const checked = selectedIds.has(tr.id);
              return (
                <div
                  key={tr.id}
                  onClick={() => toggleTrack(tr.id)}
                  className={cn(
                    'flex cursor-pointer items-center gap-3.5 rounded-2xl px-3.5 py-2.5 transition-colors',
                    checked
                      ? 'bg-[var(--lg-glass-subtle)] hover:bg-[var(--lg-well)]'
                      : 'opacity-45 hover:opacity-75'
                  )}
                >
                  <span style={{ color: 'var(--accent)' }}>
                    {checked ? <CheckSquare size={18} weight="fill" /> : <Square size={18} />}
                  </span>
                  <span className="w-6 font-mono text-[12px] text-[var(--lg-text-muted)] tabular-nums">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <CoverArt
                    src={tr.coverUrl}
                    title={tr.title}
                    artist={tr.artist}
                    className="h-9 w-9 shrink-0 rounded-lg ring-1 ring-[var(--lg-border-soft)]"
                    iconSize={15}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-semibold text-[var(--lg-text)]">
                      {tr.title}
                    </p>
                    <p className="truncate text-[12px] text-[var(--lg-text-muted)]">{tr.artist}</p>
                  </div>
                  <span className="font-mono text-[12px] text-[var(--lg-text-muted)] tabular-nums">
                    {formatDuration(tr.duration)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
