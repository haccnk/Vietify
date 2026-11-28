export type SourceType = 'catalog' | 'spotify' | 'youtube' | 'local';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumId?: string;
  duration: number; // seconds
  coverUrl: string;
  trackNumber?: number;
  year?: string;
  youtubeId?: string;
  sourceUrl?: string;
  localPath?: string;
  lrcPath?: string;
  sourceType: SourceType;
  bitrate?: number;
  addedAt?: number;
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  year?: string;
  trackCount?: number;
  tracks?: Track[];
  source: SourceType;
  genre?: string;
  sourceUrl?: string;
  savedAt?: number;
}

export interface LyricWord {
  timeMs: number;
  endTimeMs: number;
  text: string;
}

export interface LyricLine {
  timeMs: number;
  endTimeMs: number;
  text: string;
  words?: LyricWord[];
}

export interface LyricCandidate {
  id: number;
  label: string;
  duration: number;
  lines: LyricLine[];
}

export interface LyricsPayload {
  trackId: string;
  synced: boolean;
  lines: LyricLine[];
  plainText?: string;
  source: 'local' | 'lrclib' | 'none';
  candidates?: LyricCandidate[];
  selectedCandidateId?: number;
}

export type DownloadStatus =
  | 'queued'
  | 'resolving'
  | 'downloading'
  | 'tagging'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface DownloadTask {
  id: string;
  track: Track;
  albumBatchId?: string;
  albumTitle?: string;
  status: DownloadStatus;
  progress: number;
  speed?: string;
  outputPath?: string;
  error?: string;
  createdAt: number;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  coverUrl?: string;
  trackIds: string[];
  tracks: Track[];
  createdAt: number;
}

export interface PlaylistPatch {
  name?: string;
  description?: string;
}

export type YouTubeBrowserId =
  | 'auto'
  | 'chrome'
  | 'edge'
  | 'firefox'
  | 'brave'
  | 'opera'
  | 'vivaldi';

export interface YouTubeVerifyResult {
  ok: boolean;
  browser?: string;
  errorCode?:
    | 'cookie-locked'
    | 'dpapi-encrypted'
    | 'not-signed-in'
    | 'missing-browser'
    | 'unknown';
  message: string;
}

export interface AppSettings {
  language: 'vi' | 'en';
  downloadDir: string;
  localFolders: string[];
  crossfadeSeconds: number;
  eqEnabled: boolean;
  eqPreset: string;
  eqBands: number[];
  minimizeToTray: boolean;
  maxConcurrentDownloads: number;
  lyricOffsets: Record<string, number>;
  desktopLyricsLocked: boolean;
  youtubeConnected?: boolean;
  youtubeAuthMode?: 'none' | 'browser-cookies' | 'browser-login' | 'cookie-file';
  youtubeBrowser?: YouTubeBrowserId;
  youtubeCookieFile?: string;
  spotifyConnected?: boolean;
  karaokeMicDeviceId?: string;
  karaokeMicLabel?: string;
  karaokeAutoAiSeparate?: boolean;
}

export interface DiscoverFeed {
  featuredAlbum: Album | null;
  vnAlbums: Album[];
  intlAlbums: Album[];
  trendingTracks: Track[];
}

export interface ArtistSummary {
  id: string;
  browseId: string;
  name: string;
  avatarUrl: string;
  subscribersText?: string;
  followedAt?: number;
}

export interface ArtistProfile extends ArtistSummary {
  bannerUrl?: string;
  description?: string;
  viewsText?: string;
  topSongs: Track[];
  albums: Album[];
  singles: Album[];
  relatedArtists: ArtistSummary[];
}

export interface SearchResult {
  artists: ArtistSummary[];
  albums: Album[];
  tracks: Track[];
}

export interface UrlBatchParseResult {
  title: string;
  artist: string;
  coverUrl: string;
  sourceUrl: string;
  tracks: Track[];
  provider?: 'spotify' | 'youtube' | 'other';
}

export interface DesktopIslandBounds {
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
}

export interface DesktopLyricsSyncPayload {
  trackTitle: string;
  artist: string;
  coverUrl: string;
  currentLine: string;
  nextLine: string;
  lineProgress: number;
  isPlaying: boolean;
  accentColor: string;
  locked: boolean;
  language: 'vi' | 'en';
  spectrum?: number[];
}

export type GlassThemeMode = 'dark' | 'frost';
export type DesktopIslandDockMode = 'top' | 'taskbar';

export interface GlassThemeSyncPayload {
  glassTheme: GlassThemeMode;
  accentDark: string;
  accentFrost: string;
  accentSecondary: string;
  lowGpuGlass: boolean;
  islandDockMode?: DesktopIslandDockMode;
}

export interface LibrarySnapshot {
  downloadedTracks: Record<string, Track>;
  localTracks: Track[];
  favorites: Track[];
  savedAlbums: Album[];
  followedArtists: ArtistSummary[];
  playlists: Playlist[];
  recentlyPlayed: Track[];
  karaokeRecordings: KaraokeRecordingItem[];
  settings: AppSettings;
}

export type KaraokeBeatTag =
  | 'original-key'
  | 'male-key'
  | 'female-key'
  | 'acoustic'
  | 'instrumental';

export interface KaraokeBeatCandidate {
  youtubeId: string;
  title: string;
  channel: string;
  duration: number;
  thumbnailUrl: string;
  tag: KaraokeBeatTag;
  score: number;
}

export interface KaraokePitchPoint {
  timeMs: number;
  midi: number;
  confidence: number;
  voiced: boolean;
}

export interface KaraokePitchContour {
  trackId: string;
  version?: number;
  hopMs: number;
  medianMidi: number;
  points: KaraokePitchPoint[];
}

export type KaraokePitchLaneMode = 'relative' | 'melody';
export type KaraokeReverbPreset = 'studio' | 'karaoke' | 'concert';
export type KaraokeGrade = 'S+' | 'S' | 'A' | 'B' | 'C';
export type KaraokeLineJudgement = 'perfect' | 'great' | 'good' | 'miss';

export interface KaraokeScoreSummary {
  trackId: string;
  trackTitle: string;
  artist: string;
  totalScore: number;
  grade: KaraokeGrade;
  pitchAccuracyPct: number;
  rhythmCoveragePct: number;
  maxCombo: number;
  avgDeltaSemitones: number;
  perfectCount: number;
  greatCount: number;
  goodCount: number;
  missCount: number;
  suggestedKeyShift: number;
  scoredFrames: number;
}

export interface KaraokeRecordingItem {
  id: string;
  trackId: string;
  title: string;
  artist: string;
  filePath: string;
  duration: number;
  score?: number;
  grade?: KaraokeGrade;
  createdAt: number;
}

export interface KaraokeSaveRecordingPayload {
  audioBytes: Uint8Array;
  trackId: string;
  title: string;
  artist: string;
  coverUrl?: string;
  durationSec: number;
  score?: number;
  grade?: KaraokeGrade;
}

export interface KaraokeAiStatus {
  available: boolean;
  pythonPath?: string;
  device: string;
  cuda: boolean;
  hasDemucs: boolean;
  hasFcpe: boolean;
  modelLabel: string;
  reason?: string;
}

export interface KaraokeAiProgressEvent {
  trackId: string;
  stage:
    | 'starting'
    | 'loading-model'
    | 'decoding'
    | 'separating'
    | 'pitch'
    | 'encoding'
    | 'done'
    | 'error';
  progress: number;
  message: string;
}

export interface KaraokeAiSeparationResult {
  trackId: string;
  instrumentalUrl: string;
  vocalsUrl: string;
  instrumentalPath: string;
  vocalsPath: string;
  pitchContour: KaraokePitchContour;
  deviceUsed: string;
  cached: boolean;
  elapsedSec: number;
}

export interface StreamResolution {
  url: string;
  isLocal: boolean;
  youtubeId?: string;
  actualDuration?: number;
}

export interface MusicVideoInfo {
  youtubeId: string;
  title: string;
  channel: string;
  duration: number;
  thumbnailUrl: string;
  viewCountText?: string;
}

export interface MvStreamPayload {
  videoUrl: string;
  audioUrl?: string;
  resolution?: string;
  duration?: number;
}

export type ActiveView =
  | 'discover'
  | 'search'
  | 'album'
  | 'artist'
  | 'batch-url'
  | 'saved-albums'
  | 'followed-artists'
  | 'library'
  | 'downloads'
  | 'favorites'
  | 'playlist'
  | 'settings';
