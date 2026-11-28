import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowClockwise,
  ArrowSquareOut,
  CheckCircle,
  FileText,
  FolderOpen,
  FolderPlus,
  Globe,
  LockOpen,
  Microphone,
  MoonStars,
  PlugsConnected,
  SignIn,
  SignOut,
  SpinnerGap,
  SpotifyLogo,
  Sun,
  Trash,
  WarningCircle,
  Waveform,
  YoutubeLogo,
} from '@phosphor-icons/react';
import { micStudioEngine } from '../audio/MicStudioEngine';
import { useGlassThemeStore } from '../store/useGlassThemeStore';
import { useKaraokeStore } from '../store/useKaraokeStore';
import { usePlayerStore } from '../store/usePlayerStore';
import { YouTubeBrowserId, YouTubeVerifyResult } from '../types/music';
import { cn } from '../utils/format';

const YT_BROWSER_CHOICES: Array<{ id: YouTubeBrowserId; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'chrome', label: 'Chrome' },
  { id: 'edge', label: 'Edge' },
  { id: 'firefox', label: 'Firefox' },
  { id: 'brave', label: 'Brave' },
  { id: 'opera', label: 'Opera' },
];

export const SettingsView: React.FC = () => {
  const settings = usePlayerStore((s) => s.settings);
  const updateSettings = usePlayerStore((s) => s.updateSettings);
  const pickDownloadDir = usePlayerStore((s) => s.pickDownloadDir);
  const addLocalFolder = usePlayerStore((s) => s.addLocalFolder);
  const removeLocalFolder = usePlayerStore((s) => s.removeLocalFolder);
  const t = usePlayerStore((s) => s.t());

  const glassTheme = useGlassThemeStore((s) => s.glassTheme);
  const setGlassTheme = useGlassThemeStore((s) => s.setGlassTheme);
  const bassReactive = useGlassThemeStore((s) => s.bassReactive);
  const setBassReactive = useGlassThemeStore((s) => s.setBassReactive);
  const lowGpuGlass = useGlassThemeStore((s) => s.lowGpuGlass);
  const setLowGpuGlass = useGlassThemeStore((s) => s.setLowGpuGlass);
  const islandDockMode = useGlassThemeStore((s) => s.islandDockMode);
  const setIslandDockMode = useGlassThemeStore((s) => s.setIslandDockMode);

  const karaokeActive = useKaraokeStore((s) => s.isOpen);
  const aiStatus = useKaraokeStore((s) => s.aiStatus);
  const checkAiStatus = useKaraokeStore((s) => s.checkAiStatus);
  const micDevices = useKaraokeStore((s) => s.micDevices);
  const selectedMicId = useKaraokeStore((s) => s.selectedMicId);
  const micEnabled = useKaraokeStore((s) => s.micEnabled);
  const micStarting = useKaraokeStore((s) => s.micStarting);
  const micError = useKaraokeStore((s) => s.micError);
  const activeMicLabel = useKaraokeStore((s) => s.activeMicLabel);
  const refreshMicDevices = useKaraokeStore((s) => s.refreshMicDevices);
  const probeMicDevices = useKaraokeStore((s) => s.probeMicDevices);
  const selectMicDevice = useKaraokeStore((s) => s.selectMicDevice);
  const enableMic = useKaraokeStore((s) => s.enableMic);
  const disableMic = useKaraokeStore((s) => s.disableMic);

  const [probingMics, setProbingMics] = useState(false);
  const [checkingAi, setCheckingAi] = useState(false);
  const [testingMicHere, setTestingMicHere] = useState(false);
  const [testVu, setTestVu] = useState(0);
  const [testNote, setTestNote] = useState('—');
  const [testClip, setTestClip] = useState(false);

  useEffect(() => {
    void checkAiStatus();
    void refreshMicDevices();
    const onDeviceChange = () => {
      void refreshMicDevices();
    };
    navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
    };
  }, [checkAiStatus, refreshMicDevices]);

  useEffect(() => {
    if (!testingMicHere) {
      setTestVu(0);
      setTestNote('—');
      setTestClip(false);
      return;
    }
    const id = window.setInterval(() => {
      const sample = micStudioEngine.getLastRmsState();
      setTestVu(Math.min(1, sample.rms * 6.5));
      setTestNote(sample.voiced && sample.noteName ? sample.noteName : '—');
      setTestClip(sample.clipping);
    }, 65);
    return () => window.clearInterval(id);
  }, [testingMicHere]);

  useEffect(() => {
    return () => {
      if (testingMicHere && !useKaraokeStore.getState().isOpen) {
        useKaraokeStore.getState().disableMic();
      }
    };
  }, [testingMicHere]);

  const handleToggleMicTest = async () => {
    if (testingMicHere) {
      setTestingMicHere(false);
      if (!karaokeActive) disableMic();
      return;
    }
    const targetId = selectedMicId || settings.karaokeMicDeviceId || 'default';
    await enableMic(targetId);
    if (useKaraokeStore.getState().micEnabled) {
      setTestingMicHere(true);
    }
  };

  const handleProbeMics = async () => {
    setProbingMics(true);
    try {
      await probeMicDevices();
    } finally {
      setProbingMics(false);
    }
  };

  const handleRefreshAi = async () => {
    setCheckingAi(true);
    try {
      await checkAiStatus();
    } finally {
      setCheckingAi(false);
    }
  };

  const [ytBusy, setYtBusy] = useState(false);
  const [ytVerifying, setYtVerifying] = useState(false);
  const [ytVerifyResult, setYtVerifyResult] = useState<YouTubeVerifyResult | null>(null);
  const [defaultBrowserLabel, setDefaultBrowserLabel] = useState<string>('Chrome');
  const [spBusy, setSpBusy] = useState(false);

  const selectedBrowser: YouTubeBrowserId = settings.youtubeBrowser || 'auto';

  useEffect(() => {
    void window.aetherAPI?.detectDefaultBrowser?.().then((res) => {
      if (res?.label) setDefaultBrowserLabel(res.label);
    });
  }, []);

  const handleSelectBrowser = async (browser: YouTubeBrowserId) => {
    setYtVerifyResult(null);
    await updateSettings({ youtubeBrowser: browser });
  };

  const handleYouTubeLogin = async () => {
    setYtBusy(true);
    setYtVerifyResult(null);
    try {
      const updated = await window.aetherAPI.loginYouTube(selectedBrowser);
      usePlayerStore.setState({ settings: updated });
    } finally {
      setYtBusy(false);
    }
  };

  const handleVerifyYouTube = async () => {
    setYtVerifying(true);
    try {
      const res = await window.aetherAPI.verifyYouTubeAuth();
      setYtVerifyResult(res);
    } finally {
      setYtVerifying(false);
    }
  };

  const handlePickYouTubeCookies = async () => {
    setYtBusy(true);
    setYtVerifyResult(null);
    try {
      const updated = await window.aetherAPI.pickYouTubeCookieFile();
      usePlayerStore.setState({ settings: updated });
    } finally {
      setYtBusy(false);
    }
  };

  const handleYouTubeLogout = async () => {
    setYtBusy(true);
    setYtVerifyResult(null);
    try {
      const updated = await window.aetherAPI.logoutYouTube();
      usePlayerStore.setState({ settings: updated });
    } finally {
      setYtBusy(false);
    }
  };

  const handleSpotifyLogin = async () => {
    setSpBusy(true);
    try {
      const updated = await window.aetherAPI.loginSpotify();
      usePlayerStore.setState({ settings: updated });
    } finally {
      setSpBusy(false);
    }
  };

  const handleSpotifyLogout = async () => {
    setSpBusy(true);
    try {
      const updated = await window.aetherAPI.logoutSpotify();
      usePlayerStore.setState({ settings: updated });
    } finally {
      setSpBusy(false);
    }
  };

  return (
    <div className="animate-view-enter mx-auto max-w-3xl space-y-6 pb-36">
      <h1 className="text-[28px] font-bold tracking-tight text-[var(--lg-text)]">
        {t.settings.title}
      </h1>

      {/* Appearance & Music-Reactive Color */}
      <div className="liquid-panel glass-sheen space-y-5 rounded-[26px] p-6">
        <div>
          <h2 className="flex items-center gap-2 text-[16px] font-bold tracking-tight text-[var(--lg-text)]">
            <Sun size={18} weight="fill" style={{ color: 'var(--accent)' }} />
            {t.glass.sectionTitle}
          </h2>
          <p className="mt-1 text-[12.5px] text-[var(--lg-text-muted)]">{t.glass.sectionDesc}</p>
        </div>

        {/* Midnight Crystal vs Daylight Frost */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <span className="text-[14px] font-semibold text-[var(--lg-text)]">
            {t.glass.modeLabel}
          </span>
          <div className="liquid-capsule flex items-center gap-1 rounded-full p-1">
            <button
              type="button"
              onClick={() => setGlassTheme('dark')}
              className={cn(
                'relative flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-semibold transition-colors',
                glassTheme === 'dark'
                  ? 'text-[var(--accent-contrast)]'
                  : 'text-[var(--lg-text-2)] hover:text-[var(--lg-text)]'
              )}
            >
              {glassTheme === 'dark' && (
                <motion.span
                  layoutId="settings-glass-mode"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-0 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              )}
              <MoonStars size={14} weight="fill" className="relative z-10" />
              <span className="relative z-10">{t.glass.darkMode}</span>
            </button>
            <button
              type="button"
              onClick={() => setGlassTheme('frost')}
              className={cn(
                'relative flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12.5px] font-semibold transition-colors',
                glassTheme === 'frost'
                  ? 'text-[var(--accent-contrast)]'
                  : 'text-[var(--lg-text-2)] hover:text-[var(--lg-text)]'
              )}
            >
              {glassTheme === 'frost' && (
                <motion.span
                  layoutId="settings-glass-mode"
                  transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-0 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              )}
              <Sun size={14} weight="fill" className="relative z-10" />
              <span className="relative z-10">{t.glass.frostMode}</span>
            </button>
          </div>
        </div>

        <div className="h-px" style={{ backgroundColor: 'var(--lg-border-soft)' }} />

        {/* Bass-Reactive Glow Toggle */}
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-[14px] font-semibold text-[var(--lg-text)]">
              {t.glass.bassReactive}
            </div>
            <p className="text-[12px] text-[var(--lg-text-muted)]">{t.glass.bassReactiveDesc}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={bassReactive}
            onClick={() => setBassReactive(!bassReactive)}
            style={
              bassReactive
                ? { backgroundColor: 'var(--accent)', borderColor: 'transparent' }
                : { backgroundColor: 'var(--lg-well)', borderColor: 'var(--lg-border-soft)' }
            }
            className="relative h-6 w-11 shrink-0 rounded-full border transition-colors"
          >
            <span
              className={cn(
                'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                bassReactive ? 'translate-x-5' : 'translate-x-1'
              )}
            />
          </button>
        </div>

        <div className="h-px" style={{ backgroundColor: 'var(--lg-border-soft)' }} />

        {/* Low-GPU Glass Saver Toggle */}
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-[14px] font-semibold text-[var(--lg-text)]">
              {t.glass.lowGpu}
            </div>
            <p className="text-[12px] text-[var(--lg-text-muted)]">{t.glass.lowGpuDesc}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={lowGpuGlass}
            onClick={() => setLowGpuGlass(!lowGpuGlass)}
            style={
              lowGpuGlass
                ? { backgroundColor: 'var(--accent)', borderColor: 'transparent' }
                : { backgroundColor: 'var(--lg-well)', borderColor: 'var(--lg-border-soft)' }
            }
            className="relative h-6 w-11 shrink-0 rounded-full border transition-colors"
          >
            <span
              className={cn(
                'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                lowGpuGlass ? 'translate-x-5' : 'translate-x-1'
              )}
            />
          </button>
        </div>
      </div>

      {/* Connected Accounts: YouTube & Spotify */}
      <div className="liquid-panel space-y-5 rounded-[26px] p-6">
        <h2 className="text-[15.5px] font-bold tracking-tight text-[var(--lg-text)]">
          {t.settings.accountsHeading}
        </h2>

        {/* YouTube / YouTube Music Auth */}
        <div
          className="flex flex-col gap-3.5 rounded-2xl border p-4"
          style={{
            backgroundColor: 'var(--lg-glass-subtle)',
            borderColor: 'var(--lg-border-soft)',
          }}
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/15 text-rose-400">
              <YoutubeLogo size={22} weight="fill" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[14.5px] font-semibold text-[var(--lg-text)]">
                  {t.settings.youtubeAccountTitle}
                </p>
                {settings.youtubeConnected ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    <CheckCircle size={12} weight="fill" />
                    {t.settings.youtubeConnectedBadge}
                  </span>
                ) : (
                  <span className="liquid-capsule rounded-full px-2.5 py-0.5 text-[11px] font-medium text-[var(--lg-text-muted)]">
                    {t.settings.youtubeDisconnectedBadge}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--lg-text-2)]">
                {t.settings.youtubeAccountDesc}
              </p>
              {settings.youtubeConnected && settings.youtubeCookieFile && (
                <p
                  className="mt-1.5 truncate font-mono text-[11.5px]"
                  style={{ color: 'var(--accent)' }}
                >
                  {settings.youtubeCookieFile}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={ytBusy}
              onClick={() => void handleYouTubeLogin()}
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-1.5 text-[12.5px] font-bold transition-transform hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50"
            >
              {ytBusy ? (
                <SpinnerGap size={14} className="animate-spin" />
              ) : (
                <ArrowSquareOut size={14} weight="bold" />
              )}
              {t.settings.youtubeLoginBtn}
            </button>

            {settings.youtubeConnected && (
              <button
                type="button"
                disabled={ytBusy || ytVerifying}
                onClick={() => void handleVerifyYouTube()}
                className="liquid-capsule flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold text-[var(--lg-text)] disabled:opacity-50"
              >
                {ytVerifying ? (
                  <SpinnerGap size={14} className="animate-spin" />
                ) : (
                  <PlugsConnected size={14} weight="bold" style={{ color: 'var(--accent)' }} />
                )}
                {t.settings.youtubeVerifyBtn}
              </button>
            )}

            <button
              type="button"
              disabled={ytBusy}
              onClick={() => void handlePickYouTubeCookies()}
              className="liquid-capsule flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold text-[var(--lg-text)] disabled:opacity-50"
            >
              <FileText size={14} />
              {t.settings.youtubeCookieBtn}
            </button>

            {settings.youtubeConnected && (
              <button
                type="button"
                disabled={ytBusy}
                onClick={() => void handleYouTubeLogout()}
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-rose-400/35 bg-rose-500/15 px-3.5 py-1.5 text-[12.5px] font-semibold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
              >
                <SignOut size={14} />
                {t.settings.logoutBtn}
              </button>
            )}
          </div>

          <div
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
            style={{ borderColor: 'var(--lg-border-soft)' }}
          >
            <span className="text-[12px] text-[var(--lg-text-muted)]">
              {t.settings.youtubeBrowserLabel}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {YT_BROWSER_CHOICES.map((b) => {
                const isActive = selectedBrowser === b.id;
                const label =
                  b.id === 'auto'
                    ? t.settings.youtubeBrowserAuto.replace('{name}', defaultBrowserLabel)
                    : b.label;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => void handleSelectBrowser(b.id)}
                    style={
                      isActive
                        ? {
                            backgroundColor: 'var(--accent)',
                            color: 'var(--accent-contrast)',
                            borderColor: 'transparent',
                          }
                        : undefined
                    }
                    className={cn(
                      'liquid-capsule whitespace-nowrap rounded-full px-3 py-1 text-[11.5px] font-semibold',
                      !isActive && 'text-[var(--lg-text-2)]'
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {ytVerifyResult && (
            <div
              className={cn(
                'flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[12px] leading-relaxed',
                ytVerifyResult.ok
                  ? 'border-emerald-400/35 bg-emerald-400/10 text-emerald-300'
                  : 'border-amber-400/35 bg-amber-400/10 text-amber-300'
              )}
            >
              {ytVerifyResult.ok ? (
                <CheckCircle size={16} weight="fill" className="mt-0.5 shrink-0 text-emerald-400" />
              ) : (
                <WarningCircle size={16} weight="fill" className="mt-0.5 shrink-0 text-amber-400" />
              )}
              <span>{ytVerifyResult.message}</span>
            </div>
          )}
        </div>

        {/* Spotify Auth */}
        <div
          className="flex flex-col gap-3.5 rounded-2xl border p-4"
          style={{
            backgroundColor: 'var(--lg-glass-subtle)',
            borderColor: 'var(--lg-border-soft)',
          }}
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/15 text-emerald-400">
              <SpotifyLogo size={22} weight="fill" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[14.5px] font-semibold text-[var(--lg-text)]">
                  {t.settings.spotifyAccountTitle}
                </p>
                {settings.spotifyConnected ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    <CheckCircle size={12} weight="fill" />
                    {t.settings.spotifyConnectedBadge}
                  </span>
                ) : (
                  <span className="liquid-capsule rounded-full px-2.5 py-0.5 text-[11px] font-medium text-[var(--lg-text-muted)]">
                    {t.settings.spotifyDisconnectedBadge}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--lg-text-2)]">
                {t.settings.spotifyAccountDesc}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={spBusy}
              onClick={() => void handleSpotifyLogin()}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-400/35 bg-emerald-500/15 px-4 py-1.5 text-[12.5px] font-bold text-emerald-300 transition-colors hover:bg-emerald-500/25 disabled:opacity-50"
            >
              {spBusy ? (
                <SpinnerGap size={14} className="animate-spin" />
              ) : (
                <SignIn size={14} weight="bold" />
              )}
              {t.settings.spotifyLoginBtn}
            </button>

            {settings.spotifyConnected && (
              <button
                type="button"
                disabled={spBusy}
                onClick={() => void handleSpotifyLogout()}
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-rose-400/35 bg-rose-500/15 px-3.5 py-1.5 text-[12.5px] font-semibold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
              >
                <SignOut size={14} />
                {t.settings.logoutBtn}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Language & Audio */}
      <div className="liquid-panel space-y-5 rounded-[26px] p-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Globe size={20} style={{ color: 'var(--accent)' }} />
            <span className="text-[14.5px] font-semibold text-[var(--lg-text)]">
              {t.settings.language}
            </span>
          </div>
          <div className="liquid-capsule flex items-center gap-1 rounded-full p-1">
            {(['vi', 'en'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => void updateSettings({ language: lang })}
                style={
                  settings.language === lang
                    ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                    : undefined
                }
                className={cn(
                  'rounded-full px-4 py-1.5 text-[12.5px] font-semibold transition-all',
                  settings.language !== lang && 'text-[var(--lg-text-2)] hover:text-[var(--lg-text)]'
                )}
              >
                {lang === 'vi' ? 'Tiếng Việt' : 'English'}
              </button>
            ))}
          </div>
        </div>

        <div className="h-px" style={{ backgroundColor: 'var(--lg-border-soft)' }} />

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[14.5px] font-semibold text-[var(--lg-text)]">
              {t.settings.crossfade}
            </p>
            <p className="font-mono text-[12px] font-semibold" style={{ color: 'var(--accent)' }}>
              {settings.crossfadeSeconds === 0
                ? t.eq.crossfadeOff
                : t.eq.crossfadeSec.replace('{s}', String(settings.crossfadeSeconds))}
            </p>
          </div>
          <input
            type="range"
            min={0}
            max={12}
            step={1}
            value={settings.crossfadeSeconds}
            onChange={(e) =>
              void updateSettings({ crossfadeSeconds: parseInt(e.target.value, 10) })
            }
            style={
              {
                '--range-pct': `${Math.round((settings.crossfadeSeconds / 12) * 100)}%`,
              } as React.CSSProperties
            }
            className="aether-range w-48 shrink-0"
          />
        </div>

        <div className="h-px" style={{ backgroundColor: 'var(--lg-border-soft)' }} />

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[14.5px] font-semibold text-[var(--lg-text)]">
              {t.settings.concurrent}
            </p>
            <p className="font-mono text-[12px] text-[var(--lg-text-muted)]">
              {settings.maxConcurrentDownloads} threads
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => void updateSettings({ maxConcurrentDownloads: n })}
                style={
                  settings.maxConcurrentDownloads === n
                    ? {
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                        borderColor: 'transparent',
                      }
                    : undefined
                }
                className={cn(
                  'liquid-capsule h-8 w-8 rounded-xl font-mono text-[12.5px] font-bold',
                  settings.maxConcurrentDownloads !== n && 'text-[var(--lg-text-2)]'
                )}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="h-px" style={{ backgroundColor: 'var(--lg-border-soft)' }} />

        <div className="flex items-center justify-between gap-4">
          <span className="text-[14px] font-medium text-[var(--lg-text)]">
            {t.settings.minimizeToTray}
          </span>
          <button
            type="button"
            onClick={() =>
              void updateSettings({ minimizeToTray: !settings.minimizeToTray })
            }
            style={
              settings.minimizeToTray
                ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                : undefined
            }
            className="liquid-capsule rounded-full px-4 py-1.5 text-[12px] font-bold text-[var(--lg-text)]"
          >
            {settings.minimizeToTray ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="h-px" style={{ backgroundColor: 'var(--lg-border-soft)' }} />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <span className="text-[14px] font-medium text-[var(--lg-text)]">
            {t.settings.desktopLyricsDock}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'taskbar' as const, label: t.settings.dockTaskbar },
                { id: 'top' as const, label: t.settings.dockTop },
              ] as const
            ).map((opt) => {
              const active = islandDockMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIslandDockMode(opt.id)}
                  style={
                    active
                      ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                      : undefined
                  }
                  className={cn(
                    'liquid-capsule rounded-full px-3.5 py-1.5 text-[12px] font-bold transition-colors',
                    !active && 'text-[var(--lg-text-2)]'
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="h-px" style={{ backgroundColor: 'var(--lg-border-soft)' }} />

        <div className="flex items-center justify-between gap-4">
          <span className="text-[14px] font-medium text-[var(--lg-text)]">
            {t.settings.desktopLyricsLock}
          </span>
          {settings.desktopLyricsLocked ? (
            <button
              type="button"
              onClick={() => void window.aetherAPI?.setDesktopLyricsLock(false)}
              className="flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3.5 py-1.5 text-[12px] font-semibold text-amber-300"
            >
              <LockOpen size={14} />
              {t.settings.unlockNow}
            </button>
          ) : (
            <span className="text-[12.5px] text-[var(--lg-text-muted)]">
              {t.settings.unlockedState}
            </span>
          )}
        </div>
      </div>

      {/* Karaoke AI Studio & Microphone Setup */}
      <div className="liquid-panel space-y-5 rounded-[26px] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-[var(--lg-text)]">
              <Microphone size={18} weight="fill" style={{ color: 'var(--accent)' }} />
              {t.karaoke.settingsHeading}
            </h2>
            <p className="mt-1 text-xs text-[var(--lg-text-muted)]">{t.karaoke.settingsDesc}</p>
          </div>

          <button
            type="button"
            onClick={() => void handleRefreshAi()}
            disabled={checkingAi}
            className="liquid-capsule flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[var(--lg-text)] disabled:opacity-50"
          >
            <ArrowClockwise size={13} className={checkingAi ? 'animate-spin' : ''} />
            <span>{t.karaoke.aiEngineLabel}</span>
          </button>
        </div>

        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3"
          style={{
            backgroundColor: 'var(--lg-glass-subtle)',
            borderColor: 'var(--lg-border-soft)',
          }}
        >
          <div className="space-y-0.5">
            <div className="text-xs font-medium text-[var(--lg-text)]">
              {t.karaoke.aiEngineLabel}
            </div>
            <div className="text-[11px] font-mono text-[var(--lg-text-muted)]">
              {aiStatus
                ? `${aiStatus.modelLabel || aiStatus.device} · ${aiStatus.hasFcpe ? 'TorchFCPE ✓' : 'TorchFCPE ✕'}`
                : '...'}
            </div>
          </div>
          <div
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium',
              aiStatus?.available && aiStatus?.cuda
                ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                : aiStatus?.available
                  ? 'border-sky-400/35 bg-sky-500/15 text-sky-300'
                  : 'border-amber-400/35 bg-amber-500/15 text-amber-300'
            )}
          >
            <CheckCircle size={13} weight="fill" />
            <span>
              {!aiStatus
                ? '...'
                : aiStatus.available && aiStatus.cuda
                  ? t.karaoke.aiCudaReady.replace('{gpu}', aiStatus.device || 'CUDA GPU')
                  : aiStatus.available
                    ? t.karaoke.aiCpuReady.replace('{py}', aiStatus.device || 'CPU')
                    : t.karaoke.aiUnavailable}
            </span>
          </div>
        </div>

        {/* Auto AI Separation Toggle */}
        <div
          className="flex items-center justify-between gap-4 border-t pt-4"
          style={{ borderColor: 'var(--lg-border-soft)' }}
        >
          <div className="space-y-0.5">
            <div className="text-sm font-medium text-[var(--lg-text)]">
              {t.karaoke.aiAutoToggle}
            </div>
            <p className="text-xs text-[var(--lg-text-muted)]">{t.karaoke.aiAutoToggleDesc}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.karaokeAutoAiSeparate ?? true}
            onClick={() =>
              void updateSettings({
                karaokeAutoAiSeparate: !(settings.karaokeAutoAiSeparate ?? true),
              })
            }
            style={
              (settings.karaokeAutoAiSeparate ?? true)
                ? { backgroundColor: 'var(--accent)', borderColor: 'transparent' }
                : { backgroundColor: 'var(--lg-well)', borderColor: 'var(--lg-border-soft)' }
            }
            className="relative h-6 w-11 shrink-0 rounded-full border transition-colors"
          >
            <span
              className={cn(
                'block h-4 w-4 rounded-full bg-white shadow transition-transform',
                (settings.karaokeAutoAiSeparate ?? true) ? 'translate-x-5' : 'translate-x-1'
              )}
            />
          </button>
        </div>

        {/* Default Microphone Selector + Live VU */}
        <div
          className="space-y-3 border-t pt-4"
          style={{ borderColor: 'var(--lg-border-soft)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-medium text-[var(--lg-text)]">
                <Microphone size={15} weight="duotone" style={{ color: 'var(--accent)' }} />
                <span>{t.karaoke.micDeviceLabel}</span>
              </div>
              {(activeMicLabel || settings.karaokeMicLabel) && (
                <p className="mt-0.5 text-[11px] font-mono" style={{ color: 'var(--accent)' }}>
                  {activeMicLabel || settings.karaokeMicLabel}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleProbeMics()}
                disabled={probingMics}
                className="liquid-capsule flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[var(--lg-text)] disabled:opacity-50"
              >
                {probingMics ? (
                  <SpinnerGap size={13} className="animate-spin" />
                ) : (
                  <ArrowClockwise size={13} />
                )}
                <span>{t.karaoke.micProbeBtn}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleToggleMicTest()}
                disabled={micStarting}
                style={
                  !testingMicHere
                    ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                    : undefined
                }
                className={cn(
                  'liquid-capsule flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold',
                  testingMicHere && 'border-rose-400/45 bg-rose-500/20 text-rose-300'
                )}
              >
                {micStarting ? (
                  <SpinnerGap size={13} className="animate-spin" />
                ) : (
                  <Waveform size={13} />
                )}
                <span>
                  {testingMicHere ? t.karaoke.micStopTestLabel : t.karaoke.micTestLabel}
                </span>
              </button>
            </div>
          </div>

          <select
            value={selectedMicId || settings.karaokeMicDeviceId || 'default'}
            onChange={(e) => void selectMicDevice(e.target.value)}
            style={{
              backgroundColor: 'var(--lg-chart-bg)',
              borderColor: 'var(--lg-border-soft)',
              color: 'var(--lg-text)',
            }}
            className="w-full rounded-xl border px-3 py-2.5 text-xs outline-none focus:border-[var(--accent)]"
          >
            <option
              value="default"
              style={{ backgroundColor: glassTheme === 'frost' ? '#F8FAFC' : '#0D101B' }}
            >
              {t.karaoke.micDefaultOption}
            </option>
            {micDevices.map((d, idx) => (
              <option
                key={d.deviceId}
                value={d.deviceId}
                style={{ backgroundColor: glassTheme === 'frost' ? '#F8FAFC' : '#0D101B' }}
              >
                {d.label || `${t.karaoke.micUnknownDevice} ${idx + 1} (${d.deviceId.slice(0, 6)})`}
              </option>
            ))}
          </select>

          {(testingMicHere || micEnabled) && (
            <div
              className="flex items-center gap-3 rounded-xl border px-3.5 py-2.5"
              style={{
                backgroundColor: 'var(--lg-chart-bg)',
                borderColor: 'var(--lg-border-soft)',
              }}
            >
              <div className="flex-1 space-y-1">
                <div
                  className="h-2 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--lg-well)' }}
                >
                  <div
                    className={cn(
                      'h-full rounded-full transition-all duration-75',
                      testClip
                        ? 'bg-rose-400'
                        : testVu > 0.72
                          ? 'bg-amber-300'
                          : 'bg-emerald-400'
                    )}
                    style={{ width: `${Math.round(testVu * 100)}%` }}
                  />
                </div>
                <p className="text-[11px] text-[var(--lg-text-muted)]">
                  {t.karaoke.micSpeakHint}
                </p>
              </div>
              <div className="flex flex-col items-end">
                <span className="text-[10px] uppercase tracking-wider text-[var(--lg-text-muted)]">
                  Pitch
                </span>
                <span
                  className="font-mono text-sm font-bold"
                  style={{ color: 'var(--accent)' }}
                >
                  {testNote}
                </span>
              </div>
            </div>
          )}

          {micError && (
            <div className="rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
              {micError}
            </div>
          )}
        </div>
      </div>

      {/* Download Destination Folder */}
      <div className="liquid-panel space-y-4 rounded-[26px] p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[14.5px] font-semibold text-[var(--lg-text)]">
              {t.settings.downloadDir}
            </p>
            <p
              className="mt-1 truncate font-mono text-[12.5px]"
              style={{ color: 'var(--accent)' }}
            >
              {settings.downloadDir}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void window.aetherAPI?.openFolder(settings.downloadDir)}
              className="liquid-capsule flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--lg-text)]"
            >
              <FolderOpen size={14} />
              {t.settings.openDir}
            </button>
            <button
              type="button"
              onClick={() => void pickDownloadDir()}
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
              className="rounded-full px-4 py-1.5 text-[12.5px] font-bold"
            >
              {t.settings.changeDir}
            </button>
          </div>
        </div>

        <div className="h-px" style={{ backgroundColor: 'var(--lg-border-soft)' }} />

        {/* Local Scanned Folders */}
        <div>
          <div className="flex items-center justify-between">
            <p className="text-[14.5px] font-semibold text-[var(--lg-text)]">
              {t.settings.localFolders}
            </p>
            <button
              type="button"
              onClick={() => void addLocalFolder()}
              className="liquid-capsule flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-semibold text-[var(--lg-text)]"
            >
              <FolderPlus size={14} />
              {t.settings.addLocalFolder}
            </button>
          </div>

          {settings.localFolders.length > 0 && (
            <div className="mt-3 space-y-2">
              {settings.localFolders.map((folder) => (
                <div
                  key={folder}
                  className="flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2"
                  style={{
                    backgroundColor: 'var(--lg-glass-subtle)',
                    borderColor: 'var(--lg-border-soft)',
                  }}
                >
                  <span className="truncate font-mono text-[12px] text-[var(--lg-text-2)]">
                    {folder}
                  </span>
                  <button
                    type="button"
                    onClick={() => void removeLocalFolder(folder)}
                    className="text-[var(--lg-text-muted)] hover:text-rose-400"
                  >
                    <Trash size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
