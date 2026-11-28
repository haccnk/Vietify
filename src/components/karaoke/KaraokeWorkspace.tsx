import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  CaretDown,
  CheckCircle,
  CornersIn,
  CornersOut,
  Crosshair,
  DownloadSimple,
  FilmSlate,
  FolderOpen,
  Gauge,
  Headphones,
  MagicWand,
  Microphone,
  MicrophoneSlash,
  MicrophoneStage,
  Minus,
  MusicNote,
  MusicNotes,
  Pause,
  Play,
  Plus,
  Record,
  SidebarSimple,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  SpinnerGap,
  Stop,
  TextAa,
  Trophy,
  Waveform,
  X,
} from '@phosphor-icons/react';
import { audioEngine, usePlaybackTime } from '../../audio/AudioEngine';
import { micStudioEngine } from '../../audio/MicStudioEngine';
import { useGlassThemeStore } from '../../store/useGlassThemeStore';
import { useKaraokeStore } from '../../store/useKaraokeStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { KaraokeBeatTag, KaraokeGrade, KaraokeReverbPreset, LyricLine } from '../../types/music';
import { deriveCrystalThemeFromPalette, rgbToCss } from '../../utils/colorExtractor';
import {
  buildLineWordTimings,
  computeLeadInCountdown,
  computeWordSweepRatio,
} from '../../utils/karaokeTiming';
import { cn, formatDuration, formatMs } from '../../utils/format';
import { FrequencyVisualizer } from '../audio/FrequencyVisualizer';
import { CoverArt } from '../ui/CoverArt';
import { KaraokeSongbookPanel } from './KaraokeSongbookPanel';
import { PitchHighwayCanvas } from './PitchHighwayCanvas';

const BASE_VOCAL_LEAD_MS = 55;

interface SweepingLyricLineProps {
  line: LyricLine;
  effectiveTimeMs: number;
  fontSizeClass: string;
  accentCss: string;
  isFrost: boolean;
  accentHex: string;
  accentSecondaryHex: string;
}

const SweepingLyricLine: React.FC<SweepingLyricLineProps> = ({
  line,
  effectiveTimeMs,
  fontSizeClass,
  accentCss,
  isFrost,
  accentHex,
  accentSecondaryHex,
}) => {
  const words = useMemo(() => buildLineWordTimings(line), [line]);

  if (words.length === 0) {
    return (
      <span className={cn('font-bold tracking-tight text-[var(--lg-text)]', fontSizeClass)}>
        {line.text}
      </span>
    );
  }

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-center gap-y-1 text-center font-bold leading-[1.32] tracking-tight',
        fontSizeClass
      )}
      style={isFrost ? undefined : { textShadow: `0 6px 28px ${accentCss}` }}
    >
      {words.map((word, idx) => {
        const pct = Math.round(computeWordSweepRatio(word, effectiveTimeMs) * 1000) / 10;
        const activeWord = pct > 0 && pct < 100;
        const grad = isFrost
          ? `linear-gradient(90deg, ${accentHex} 0%, ${accentSecondaryHex} ${pct}%, rgba(15,23,42,0.28) ${Math.min(100, pct + 1.5)}%)`
          : `linear-gradient(90deg, #FFFFFF 0%, ${accentHex} ${pct}%, rgba(255,255,255,0.34) ${Math.min(100, pct + 1.5)}%)`;
        return (
          <span
            key={`${word.timeMs}_${idx}`}
            className="inline-block whitespace-pre"
            style={{
              backgroundImage: grad,
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              color: 'transparent',
              transform: activeWord ? 'translateY(-1.5px) scale(1.03)' : 'none',
              transition: 'transform 90ms ease-out',
            }}
          >
            {word.text}
          </span>
        );
      })}
    </div>
  );
};

export const KaraokeWorkspace: React.FC = () => {
  const songbookOpen = useKaraokeStore((s) => s.songbookOpen);
  const vocalLevel = useKaraokeStore((s) => s.vocalLevel);
  const activeBeat = useKaraokeStore((s) => s.activeBeat);
  const beatCandidates = useKaraokeStore((s) => s.beatCandidates);
  const beatsLoading = useKaraokeStore((s) => s.beatsLoading);
  const beatsError = useKaraokeStore((s) => s.beatsError);
  const beatSwitching = useKaraokeStore((s) => s.beatSwitching);

  const pitchSemitones = useKaraokeStore((s) => s.pitchSemitones);
  const hdPitchRendering = useKaraokeStore((s) => s.hdPitchRendering);
  const hdPitchActiveForKey = useKaraokeStore((s) => s.hdPitchActiveForKey);
  const tempoRate = useKaraokeStore((s) => s.tempoRate);

  const pitchContourLoading = useKaraokeStore((s) => s.pitchContourLoading);
  const pitchContour = useKaraokeStore((s) => s.pitchContour);
  const pitchLaneMode = useKaraokeStore((s) => s.pitchLaneMode);
  const octaveSmart = useKaraokeStore((s) => s.octaveSmart);
  const fontScale = useKaraokeStore((s) => s.fontScale);
  const mvBackdropEnabled = useKaraokeStore((s) => s.mvBackdropEnabled);
  const mvBackdropStream = useKaraokeStore((s) => s.mvBackdropStream);
  const mvBackdropLoading = useKaraokeStore((s) => s.mvBackdropLoading);

  const micEnabled = useKaraokeStore((s) => s.micEnabled);
  const micStarting = useKaraokeStore((s) => s.micStarting);
  const micError = useKaraokeStore((s) => s.micError);
  const micDevices = useKaraokeStore((s) => s.micDevices);
  const selectedMicId = useKaraokeStore((s) => s.selectedMicId);
  const micGain = useKaraokeStore((s) => s.micGain);
  const monitorEnabled = useKaraokeStore((s) => s.monitorEnabled);
  const echoLevel = useKaraokeStore((s) => s.echoLevel);
  const reverbLevel = useKaraokeStore((s) => s.reverbLevel);
  const reverbPreset = useKaraokeStore((s) => s.reverbPreset);
  const isRecording = useKaraokeStore((s) => s.isRecording);
  const recordingSec = useKaraokeStore((s) => s.recordingSec);
  const savingRecording = useKaraokeStore((s) => s.savingRecording);
  const recordings = useKaraokeStore((s) => s.recordings);

  const liveScore = useKaraokeStore((s) => s.liveScore);
  const liveGrade = useKaraokeStore((s) => s.liveGrade);
  const liveCombo = useKaraokeStore((s) => s.liveCombo);
  const livePitchPct = useKaraokeStore((s) => s.livePitchPct);
  const liveScoredFrames = useKaraokeStore((s) => s.liveScoredFrames);
  const lastLineJudgement = useKaraokeStore((s) => s.lastLineJudgement);
  const completedScore = useKaraokeStore((s) => s.completedScore);
  const showScorecard = useKaraokeStore((s) => s.showScorecard);

  const toggleSongbook = useKaraokeStore((s) => s.toggleSongbook);
  const setSongbookTab = useKaraokeStore((s) => s.setSongbookTab);
  const closeKaraoke = useKaraokeStore((s) => s.closeKaraoke);
  const singTrackNow = useKaraokeStore((s) => s.singTrackNow);
  const setVocalLevel = useKaraokeStore((s) => s.setVocalLevel);
  const setPitchSemitones = useKaraokeStore((s) => s.setPitchSemitones);
  const applyHdPitch = useKaraokeStore((s) => s.applyHdPitch);
  const setTempoRate = useKaraokeStore((s) => s.setTempoRate);
  const setPitchLaneMode = useKaraokeStore((s) => s.setPitchLaneMode);
  const setOctaveSmart = useKaraokeStore((s) => s.setOctaveSmart);
  const cycleFontScale = useKaraokeStore((s) => s.cycleFontScale);
  const toggleMvBackdrop = useKaraokeStore((s) => s.toggleMvBackdrop);
  const loadBeatsForCurrentTrack = useKaraokeStore((s) => s.loadBeatsForCurrentTrack);
  const selectBeat = useKaraokeStore((s) => s.selectBeat);
  const downloadBeatCandidate = useKaraokeStore((s) => s.downloadBeatCandidate);
  const enableMic = useKaraokeStore((s) => s.enableMic);
  const disableMic = useKaraokeStore((s) => s.disableMic);
  const selectMicDevice = useKaraokeStore((s) => s.selectMicDevice);
  const setMicGain = useKaraokeStore((s) => s.setMicGain);
  const setMonitorEnabled = useKaraokeStore((s) => s.setMonitorEnabled);
  const setEchoLevel = useKaraokeStore((s) => s.setEchoLevel);
  const setReverbLevel = useKaraokeStore((s) => s.setReverbLevel);
  const setReverbPreset = useKaraokeStore((s) => s.setReverbPreset);
  const toggleRecording = useKaraokeStore((s) => s.toggleRecording);
  const openScorecard = useKaraokeStore((s) => s.openScorecard);
  const dismissScorecard = useKaraokeStore((s) => s.dismissScorecard);
  const replayCurrentTrackKaraoke = useKaraokeStore((s) => s.replayCurrentTrackKaraoke);
  const aiStatus = useKaraokeStore((s) => s.aiStatus);
  const aiSeparating = useKaraokeStore((s) => s.aiSeparating);
  const aiProgress = useKaraokeStore((s) => s.aiProgress);
  const aiStageMessage = useKaraokeStore((s) => s.aiStageMessage);
  const aiError = useKaraokeStore((s) => s.aiError);
  const aiStemsActive = useKaraokeStore((s) => s.aiStemsActive);
  const activeMicLabel = useKaraokeStore((s) => s.activeMicLabel);
  const checkAiStatus = useKaraokeStore((s) => s.checkAiStatus);
  const runAiSeparationForCurrentTrack = useKaraokeStore((s) => s.runAiSeparationForCurrentTrack);
  const probeMicDevices = useKaraokeStore((s) => s.probeMicDevices);
  const refreshMicDevices = useKaraokeStore((s) => s.refreshMicDevices);

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isLoadingStream = usePlayerStore((s) => s.isLoadingStream);
  const lyricsPayload = usePlayerStore((s) => s.lyricsPayload);
  const lyricsLoading = usePlayerStore((s) => s.lyricsLoading);
  const currentMv = usePlayerStore((s) => s.currentMv);
  const discoverFeed = usePlayerStore((s) => s.discoverFeed);
  const favorites = usePlayerStore((s) => s.favorites);
  const recentlyPlayed = usePlayerStore((s) => s.recentlyPlayed);
  const palette = usePlayerStore((s) => s.ambientPalette);
  const settings = usePlayerStore((s) => s.settings);
  const glassTheme = useGlassThemeStore((s) => s.glassTheme);
  const mediaPort = usePlayerStore((s) => s.mediaPort);
  const togglePlayPause = usePlayerStore((s) => s.togglePlayPause);
  const nextTrack = usePlayerStore((s) => s.nextTrack);
  const prevTrack = usePlayerStore((s) => s.prevTrack);
  const adjustLyricOffset = usePlayerStore((s) => s.adjustLyricOffset);
  const setLyricOffsetExact = usePlayerStore((s) => s.setLyricOffsetExact);
  const selectLyricCandidate = usePlayerStore((s) => s.selectLyricCandidate);
  const t = usePlayerStore((s) => s.t());

  const { currentTimeMs, durationMs } = usePlaybackTime();

  const stageRef = useRef<HTMLDivElement | null>(null);
  const mvVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const seekBarRef = useRef<HTMLDivElement | null>(null);
  const candidateMenuRef = useRef<HTMLDivElement | null>(null);
  const micMenuRef = useRef<HTMLDivElement | null>(null);
  const beatMenuRef = useRef<HTMLDivElement | null>(null);
  const mixerMenuRef = useRef<HTMLDivElement | null>(null);

  const [dragPct, setDragPct] = useState<number | null>(null);
  const [beatMenuOpen, setBeatMenuOpen] = useState(false);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [micMenuOpen, setMicMenuOpen] = useState(false);
  const [candidateMenuOpen, setCandidateMenuOpen] = useState(false);
  const [probingMics, setProbingMics] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [vuLevel, setVuLevel] = useState(0);
  const [vuClip, setVuClip] = useState(false);
  const [micTestNote, setMicTestNote] = useState('—');
  const [playingRecId, setPlayingRecId] = useState<string | null>(null);
  const [displayFinalScore, setDisplayFinalScore] = useState(0);

  useEffect(() => {
    void checkAiStatus();
    const onDeviceChange = () => {
      void refreshMicDevices();
    };
    navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
    };
  }, [checkAiStatus, refreshMicDevices]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        if (showScorecard) dismissScorecard();
        else if (micMenuOpen) setMicMenuOpen(false);
        else if (beatMenuOpen) setBeatMenuOpen(false);
        else if (mixerOpen) setMixerOpen(false);
        else if (candidateMenuOpen) setCandidateMenuOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (candidateMenuOpen && candidateMenuRef.current && !candidateMenuRef.current.contains(target)) {
        setCandidateMenuOpen(false);
      }
      if (micMenuOpen && micMenuRef.current && !micMenuRef.current.contains(target)) {
        setMicMenuOpen(false);
      }
      if (beatMenuOpen && beatMenuRef.current && !beatMenuRef.current.contains(target)) {
        setBeatMenuOpen(false);
      }
      if (mixerOpen && mixerMenuRef.current && !mixerMenuRef.current.contains(target)) {
        setMixerOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [beatMenuOpen, candidateMenuOpen, dismissScorecard, micMenuOpen, mixerOpen, showScorecard]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  useEffect(() => {
    if (!micEnabled) {
      setVuLevel(0);
      setVuClip(false);
      setMicTestNote('—');
      return;
    }
    let lastNote = '—';
    let lastVoicedAt = 0;
    const id = setInterval(() => {
      const sample = micStudioEngine.getLastRmsState();
      setVuLevel(Math.min(1, sample.rms * 6.5));
      setVuClip(sample.clipping);
      const now = performance.now();
      if (sample.voiced && sample.noteName) {
        lastNote = sample.noteName;
        lastVoicedAt = now;
        setMicTestNote((prev) => (prev === lastNote ? prev : lastNote));
      } else if (now - lastVoicedAt > 320 && lastNote !== '—') {
        lastNote = '—';
        setMicTestNote('—');
      }
    }, 85);
    return () => clearInterval(id);
  }, [micEnabled]);

  useEffect(() => {
    if (!showScorecard || !completedScore) {
      setDisplayFinalScore(0);
      return;
    }
    const target = completedScore.scoredFrames > 0 ? completedScore.totalScore : 0;
    const reduced = useGlassThemeStore.getState().lowGpuGlass;
    if (reduced || target <= 0) {
      setDisplayFinalScore(target);
      return;
    }

    let rafId = 0;
    const startAt = performance.now();
    const duration = 650;
    const step = (now: number) => {
      const p = Math.min(1, (now - startAt) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplayFinalScore(target * eased);
      if (p < 1) {
        rafId = requestAnimationFrame(step);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [showScorecard, completedScore]);

  const handleProbeMics = async () => {
    setProbingMics(true);
    try {
      await probeMicDevices();
    } finally {
      setProbingMics(false);
    }
  };

  useEffect(() => {
    const v = mvVideoRef.current;
    if (!mvBackdropEnabled || !mvBackdropStream || !v) return;
    if (isPlaying && v.paused) {
      void v.play().catch(() => {});
    } else if (!isPlaying && !v.paused) {
      v.pause();
    }
    const diff = Math.abs(v.currentTime - currentTimeMs / 1000);
    if (diff > 0.6) {
      try {
        v.currentTime = currentTimeMs / 1000;
      } catch {
        // Ignore before loadedmetadata
      }
    }
  }, [currentTimeMs, isPlaying, mvBackdropEnabled, mvBackdropStream]);

  const trackOffsetMs = currentTrack ? settings.lyricOffsets[currentTrack.id] ?? 0 : 0;
  const effectiveTimeMs =
    currentTimeMs - audioEngine.getOutputLatencyMs() + BASE_VOCAL_LEAD_MS + trackOffsetMs;
  const matchedLyrics =
    currentTrack && lyricsPayload?.trackId === currentTrack.id ? lyricsPayload : null;
  const lines = matchedLyrics?.lines ?? [];

  const activeIndex = useMemo(() => {
    if (!matchedLyrics?.synced || lines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (effectiveTimeMs >= lines[i].timeMs) idx = i;
      else break;
    }
    return idx;
  }, [effectiveTimeMs, lines, matchedLyrics?.synced]);

  const leadIn = useMemo(
    () =>
      matchedLyrics?.synced ? computeLeadInCountdown(lines, activeIndex, effectiveTimeMs) : null,
    [activeIndex, effectiveTimeMs, lines, matchedLyrics?.synced]
  );

  const quickPickTracks = useMemo(() => {
    const combined = [
      ...(discoverFeed?.trendingTracks ?? []),
      ...favorites,
      ...recentlyPlayed,
    ];
    const seen = new Set<string>();
    return combined
      .filter((tr) => {
        if (seen.has(tr.id)) return false;
        seen.add(tr.id);
        return true;
      })
      .slice(0, 6);
  }, [discoverFeed?.trendingTracks, favorites, recentlyPlayed]);

  const effectiveDurMs =
    durationMs > 0 ? durationMs : currentTrack ? currentTrack.duration * 1000 : 0;
  const progressPct =
    effectiveDurMs > 0
      ? Math.min(100, Math.max(0, (currentTimeMs / effectiveDurMs) * 100))
      : 0;
  const displayPct = dragPct ?? progressPct;
  const displayTimeMs =
    dragPct !== null ? Math.round((dragPct / 100) * effectiveDurMs) : currentTimeMs;

  const calcRatio = (clientX: number): number => {
    const el = seekBarRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  };

  const handleSeekDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!currentTrack || effectiveDurMs <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragPct(calcRatio(e.clientX) * 100);
  };
  const handleSeekMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPct === null || !currentTrack || effectiveDurMs <= 0) return;
    setDragPct(calcRatio(e.clientX) * 100);
  };
  const handleSeekUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPct === null) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const ratio = calcRatio(e.clientX);
    setDragPct(null);
    if (currentTrack && effectiveDurMs > 0) {
      audioEngine.seek(ratio * effectiveDurMs);
    }
  };

  const handleSyncLineToNow = (lineTimeMs: number) => {
    if (!currentTrack) return;
    const exactOffset = Math.round(
      lineTimeMs - (currentTimeMs - audioEngine.getOutputLatencyMs() + BASE_VOCAL_LEAD_MS)
    );
    void setLyricOffsetExact(currentTrack.id, exactOffset);
  };

  const toggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) await document.exitFullscreen();
    else await el.requestFullscreen();
  };

  const toggleRecordingPreview = (recId: string, filePath: string) => {
    const audio = previewAudioRef.current;
    if (!audio) return;
    if (playingRecId === recId && !audio.paused) {
      audio.pause();
      setPlayingRecId(null);
      return;
    }
    if (isPlaying) {
      void togglePlayPause();
    }
    audio.src = `http://127.0.0.1:${mediaPort}/local?path=${encodeURIComponent(filePath)}`;
    void audio.play();
    setPlayingRecId(recId);
  };

  const formatBeatTag = (tag: KaraokeBeatTag): string => {
    switch (tag) {
      case 'original-key':
        return t.karaoke.tagOriginal;
      case 'male-key':
        return t.karaoke.tagMale;
      case 'female-key':
        return t.karaoke.tagFemale;
      case 'acoustic':
        return t.karaoke.tagAcoustic;
      default:
        return t.karaoke.tagInstrumental;
    }
  };

  const gradeColorClass = (grade: KaraokeGrade): string => {
    if (grade === 'S+') return 'text-amber-300 border-amber-300/50 bg-amber-400/20';
    if (grade === 'S') return 'text-emerald-300 border-emerald-400/50 bg-emerald-400/20';
    if (grade === 'A') return 'text-cyan-300 border-cyan-400/50 bg-cyan-400/20';
    if (grade === 'B') return 'text-violet-300 border-violet-400/50 bg-violet-400/20';
    return 'text-white/75 border-white/25 bg-white/10';
  };

  const isFrost = glassTheme === 'frost';
  const crystal = deriveCrystalThemeFromPalette(palette);
  const activeAccentHex = isFrost ? crystal.accentFrostHex : crystal.accentDarkHex;
  const activeSecondaryHex = isFrost
    ? crystal.accentSecondaryFrostHex
    : crystal.accentSecondaryDarkHex;
  const accent = rgbToCss(palette[0], 0.45);
  const accentBright = rgbToCss(palette[1], 0.72);

  const activeFontSizeClass =
    fontScale === 'sm'
      ? 'text-[22px] lg:text-[26px]'
      : fontScale === 'md'
        ? 'text-[26px] lg:text-[31px]'
        : fontScale === 'lg'
          ? 'text-[29px] lg:text-[36px]'
          : 'text-[34px] lg:text-[42px]';

  const prevLine = activeIndex > 0 ? lines[activeIndex - 1] : null;
  const activeLine = activeIndex >= 0 ? lines[activeIndex] : null;
  const nextLine1 = lines[activeIndex + 1] ?? null;
  const nextLine2 = lines[activeIndex + 2] ?? null;

  return (
    <div className="relative z-10 flex flex-1 min-h-0 gap-3 overflow-hidden px-3.5 pb-3.5 pt-1.5 select-none">
      <audio
        ref={previewAudioRef}
        onEnded={() => setPlayingRecId(null)}
        className="hidden"
      />

      {/* Left Collapsible KTV Songbook & Queue Panel */}
      {songbookOpen && (
        <KaraokeSongbookPanel
          playingRecId={playingRecId}
          onPreviewRecording={toggleRecordingPreview}
        />
      )}

      {/* Right Full Concert Liquid Crystal Stage */}
      <div
        ref={stageRef}
        className="liquid-panel glass-sheen relative flex flex-1 min-w-0 flex-col overflow-hidden rounded-[26px]"
      >
        {/* Top Vocal-Reactive Specular Rim Bar */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 z-30 h-[2px] transition-opacity duration-100"
          style={{
            background: `linear-gradient(90deg, transparent 8%, ${activeAccentHex} 50%, transparent 92%)`,
            opacity: micEnabled ? Math.min(1, 0.25 + vuLevel * 0.85) : 0.22,
          }}
        />
        {mvBackdropEnabled && mvBackdropStream ? (
          <video
            ref={mvVideoRef}
            src={mvBackdropStream.videoUrl}
            muted
            playsInline
            loop
            className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-22 blur-[6px]"
          />
        ) : null}

        <div
          className="pointer-events-none absolute -left-20 top-8 h-[420px] w-[420px] rounded-full opacity-30 blur-[135px] transition-colors duration-1000"
          style={{ backgroundColor: accent }}
        />
        <div
          className="pointer-events-none absolute right-0 bottom-8 h-[380px] w-[380px] rounded-full opacity-22 blur-[135px] transition-colors duration-1000"
          style={{ backgroundColor: accentBright }}
        />

        {/* 1. Stage Top Control Bar */}
        <div
          className="relative z-20 flex flex-wrap items-center justify-between gap-2.5 border-b px-4 lg:px-6 py-2.5"
          style={{ borderColor: 'var(--lg-border-soft)' }}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={toggleSongbook}
              title={t.karaoke.toggleSongbook}
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-colors',
                songbookOpen
                  ? 'border-white/20 bg-white/12 text-white'
                  : 'border-white/10 bg-white/[0.04] text-white/65 hover:text-white'
              )}
            >
              <SidebarSimple size={15} />
            </button>

            {currentTrack ? (
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg ring-1 ring-white/15">
                  <CoverArt
                    src={currentTrack.coverUrl}
                    title={currentTrack.title}
                    artist={currentTrack.artist}
                    className="h-full w-full"
                    iconSize={16}
                    loading="eager"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-[13.5px] font-bold text-white">
                      {currentTrack.title}
                    </p>
                    {activeBeat && (
                      <span className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                        {t.karaoke.beatActiveBadge}
                      </span>
                    )}
                    {pitchSemitones !== 0 && (
                      <span className="shrink-0 rounded-full border border-cyan-400/35 bg-cyan-400/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-200">
                        Key {pitchSemitones > 0 ? `+${pitchSemitones}` : pitchSemitones}
                        {hdPitchActiveForKey === pitchSemitones ? ' HD' : ''}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-[11.5px] text-white/55">{currentTrack.artist}</p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-400/40 bg-fuchsia-400/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-fuchsia-200">
                  <MicrophoneStage size={13} weight="fill" />
                  {t.karaoke.studioBadge}
                </span>
              </div>
            )}
          </div>

          {/* Live Score Capsule */}
          {currentTrack && (
            <button
              type="button"
              onClick={openScorecard}
              title={t.karaoke.viewScorecard}
              className="flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 transition-colors hover:bg-white/[0.12]"
            >
              <Trophy size={15} weight="fill" className="text-amber-300" />
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-[15px] font-bold text-[var(--lg-text)] tabular-nums">
                  {liveScoredFrames > 0 ? liveScore.toFixed(1) : '--'}
                </span>
                <span className="text-[10px] text-[var(--lg-text-muted)]">/100</span>
              </div>
              {liveScoredFrames > 0 && (
                <span
                  className={cn(
                    'rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-bold',
                    gradeColorClass(liveGrade)
                  )}
                >
                  {liveGrade}
                </span>
              )}
              {liveCombo >= 3 && (
                <span className="rounded-full bg-amber-400/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                  x{liveCombo}
                </span>
              )}
              {liveScoredFrames > 0 && (
                <span className="hidden sm:inline font-mono text-[10px] text-emerald-300">
                  {livePitchPct}%
                </span>
              )}
            </button>
          )}

          {/* Stage Utilities & Quick Exit */}
          <div className="flex items-center gap-1.5">
            {currentTrack && matchedLyrics?.candidates && matchedLyrics.candidates.length > 1 && (
              <div ref={candidateMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setCandidateMenuOpen((v) => !v);
                    setMicMenuOpen(false);
                  }}
                  className="flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-white/80 hover:bg-white/12"
                >
                  <span>{t.lyrics.switchVersion}</span>
                  <CaretDown size={11} />
                </button>
                {candidateMenuOpen && (
                  <div className="liquid-dock absolute right-0 top-9 z-30 w-68 rounded-2xl p-2 shadow-2xl">
                    {matchedLyrics.candidates.map((cand) => (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => {
                          selectLyricCandidate(cand.id);
                          setCandidateMenuOpen(false);
                        }}
                        className={cn(
                          'w-full rounded-xl px-3 py-2 text-left text-[11.5px] transition-colors',
                          cand.id === matchedLyrics.selectedCandidateId
                            ? 'bg-cyan-400/20 font-semibold text-cyan-200'
                            : 'text-white/75 hover:bg-white/10 hover:text-white'
                        )}
                      >
                        <p className="truncate">{cand.label}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {currentTrack && (
              <div className="hidden lg:flex items-center gap-0.5 rounded-full border border-white/12 bg-white/[0.05] px-2 py-0.5">
                <span className="mr-1 text-[10.5px] text-white/50">{t.lyrics.offsetLabel}</span>
                <button
                  type="button"
                  onClick={() => void adjustLyricOffset(currentTrack.id, -100)}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-white/75 hover:bg-white/15"
                >
                  <Minus size={11} />
                </button>
                <span className="w-10 text-center font-mono text-[10.5px] text-white tabular-nums">
                  {trackOffsetMs >= 0
                    ? `+${(trackOffsetMs / 1000).toFixed(1)}s`
                    : `${(trackOffsetMs / 1000).toFixed(1)}s`}
                </span>
                <button
                  type="button"
                  onClick={() => void adjustLyricOffset(currentTrack.id, 100)}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-white/75 hover:bg-white/15"
                >
                  <Plus size={11} />
                </button>
                {trackOffsetMs !== 0 && (
                  <button
                    type="button"
                    onClick={() => void setLyricOffsetExact(currentTrack.id, 0)}
                    className="ml-0.5 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-cyan-200 hover:bg-white/20"
                  >
                    0s
                  </button>
                )}
              </div>
            )}

            {currentTrack && (
              <button
                type="button"
                onClick={cycleFontScale}
                title={t.karaoke.fontSize}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-white/80 hover:bg-white/15"
              >
                <TextAa size={14} />
              </button>
            )}

            {currentTrack && currentMv && (
              <button
                type="button"
                onClick={() => void toggleMvBackdrop()}
                title={t.karaoke.mvBackdrop}
                className={cn(
                  'flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition-colors',
                  mvBackdropEnabled
                    ? 'border-cyan-400/50 bg-cyan-400/20 text-cyan-200'
                    : 'border-white/12 bg-white/[0.05] text-white/75 hover:bg-white/15'
                )}
              >
                {mvBackdropLoading ? (
                  <SpinnerGap size={12} className="animate-spin" />
                ) : (
                  <FilmSlate size={12} weight="fill" />
                )}
                <span className="hidden xl:inline">MV</span>
              </button>
            )}

            {/* Prominent Always-Available Mic Selector & Setup Popover */}
            <div ref={micMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !micMenuOpen;
                  setMicMenuOpen(next);
                  setCandidateMenuOpen(false);
                  setBeatMenuOpen(false);
                  setMixerOpen(false);
                  if (next) void refreshMicDevices();
                }}
                title={t.karaoke.micDeviceLabel}
                className={cn(
                  'flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition-colors',
                  micEnabled
                    ? 'border-emerald-400/45 bg-emerald-400/15 text-emerald-100 hover:bg-emerald-400/25'
                    : micMenuOpen
                      ? 'border-cyan-400/45 bg-cyan-400/20 text-cyan-100'
                      : 'border-white/12 bg-white/[0.05] text-white/80 hover:bg-white/12'
                )}
              >
                {micEnabled ? (
                  <Microphone size={13} weight="fill" className="text-emerald-300" />
                ) : (
                  <MicrophoneSlash size={13} className="text-white/70" />
                )}
                <span className="max-w-[115px] truncate">
                  {activeMicLabel || settings.karaokeMicLabel || t.karaoke.micBtnLabel}
                </span>
                <CaretDown size={10} className="opacity-70" />
              </button>

              {micMenuOpen && (
                <div className="liquid-dock absolute right-0 top-10 z-40 w-[340px] max-w-[92vw] rounded-2xl p-4 shadow-2xl">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Microphone size={15} weight="fill" className="text-cyan-300" />
                      <h4 className="text-[13px] font-bold text-white">{t.karaoke.micDeviceLabel}</h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleProbeMics()}
                      disabled={probingMics}
                      className="flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-medium text-white/85 hover:bg-white/12 disabled:opacity-50"
                    >
                      <ArrowClockwise size={11} className={probingMics ? 'animate-spin' : ''} />
                      <span>{t.karaoke.micProbeBtn}</span>
                    </button>
                  </div>

                  <div className="space-y-3 text-[12px]">
                    <select
                      value={selectedMicId || settings.karaokeMicDeviceId || 'default'}
                      onChange={(e) => void selectMicDevice(e.target.value)}
                      style={{
                        backgroundColor: 'var(--lg-chart-bg)',
                        borderColor: 'var(--lg-border-soft)',
                        color: 'var(--lg-text)',
                      }}
                      className="w-full rounded-xl border px-2.5 py-2 text-[12px] outline-none focus:border-[var(--accent)]"
                    >
                      <option
                        value="default"
                        style={{ backgroundColor: isFrost ? '#F8FAFC' : '#0D101B' }}
                      >
                        {t.karaoke.micDefaultOption}
                      </option>
                      {micDevices.map((d, idx) => (
                        <option
                          key={d.deviceId}
                          value={d.deviceId}
                          style={{ backgroundColor: isFrost ? '#F8FAFC' : '#0D101B' }}
                        >
                          {d.label || `${t.karaoke.micUnknownDevice} ${idx + 1} (${d.deviceId.slice(0, 6)})`}
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={micStarting}
                        onClick={() => (micEnabled ? disableMic() : void enableMic())}
                        className={cn(
                          'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition-colors',
                          micEnabled
                            ? 'border-rose-400/45 bg-rose-500/20 text-rose-100'
                            : 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30'
                        )}
                      >
                        {micStarting ? (
                          <SpinnerGap size={13} className="animate-spin" />
                        ) : micEnabled ? (
                          <Microphone size={13} weight="fill" />
                        ) : (
                          <MicrophoneSlash size={13} />
                        )}
                        <span>{micEnabled ? t.karaoke.micStopTestLabel : t.karaoke.micTestLabel}</span>
                      </button>

                      <div className="flex flex-1 items-center gap-2 rounded-xl border border-white/10 bg-black/35 px-2.5 py-1.5">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                          <div
                            className={cn(
                              'h-full rounded-full transition-[width] duration-75',
                              vuClip ? 'bg-rose-400' : vuLevel > 0.72 ? 'bg-amber-300' : 'bg-emerald-400'
                            )}
                            style={{ width: `${Math.round(vuLevel * 100)}%` }}
                          />
                        </div>
                        <span className="flex h-6 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] font-mono text-[11px] font-bold tabular-nums text-cyan-200">
                          {micTestNote}
                        </span>
                      </div>
                    </div>

                    {micError && (
                      <p className="rounded-lg border border-rose-400/35 bg-rose-500/15 px-2.5 py-1.5 text-[11px] text-rose-200">
                        {micError}
                      </p>
                    )}

                    <div className="space-y-2 border-t border-white/10 pt-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <span className="w-18 text-white/75">{t.karaoke.micVolume}</span>
                        <input
                          type="range"
                          min={0}
                          max={2}
                          step={0.05}
                          value={micGain}
                          onChange={(e) => setMicGain(parseFloat(e.target.value))}
                          style={{ '--range-pct': `${Math.round((micGain / 2) * 100)}%` } as React.CSSProperties}
                          className="aether-range flex-1"
                        />
                        <span className="w-9 text-right font-mono text-[11px] text-white/70">
                          {Math.round(micGain * 100)}%
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <span className="w-18 text-white/75">{t.karaoke.echoLabel}</span>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={echoLevel}
                          onChange={(e) => setEchoLevel(parseFloat(e.target.value))}
                          style={{ '--range-pct': `${Math.round(echoLevel * 100)}%` } as React.CSSProperties}
                          className="aether-range flex-1"
                        />
                        <span className="w-9 text-right font-mono text-[11px] text-white/70">
                          {Math.round(echoLevel * 100)}%
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-3">
                        <span className="w-18 text-white/75">{t.karaoke.reverbLabel}</span>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={reverbLevel}
                          onChange={(e) => setReverbLevel(parseFloat(e.target.value))}
                          style={{ '--range-pct': `${Math.round(reverbLevel * 100)}%` } as React.CSSProperties}
                          className="aether-range flex-1"
                        />
                        <span className="w-9 text-right font-mono text-[11px] text-white/70">
                          {Math.round(reverbLevel * 100)}%
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setMonitorEnabled(!monitorEnabled)}
                      className={cn(
                        'flex w-full items-center justify-between rounded-xl border px-3 py-1.5 text-left text-[11.5px] transition-colors',
                        monitorEnabled
                          ? 'border-amber-400/45 bg-amber-400/15 text-amber-100'
                          : 'border-white/10 bg-white/[0.04] text-white/75 hover:bg-white/[0.08]'
                      )}
                    >
                      <span className="flex items-center gap-1.5">
                        <Headphones size={14} weight="fill" />
                        <span>{t.karaoke.monitorTitle}</span>
                      </span>
                      <span className="font-mono font-bold">{monitorEnabled ? 'ON' : 'OFF'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              title={t.mv.fullscreen}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-white/80 hover:bg-white/15"
            >
              {isFullscreen ? <CornersIn size={14} /> : <CornersOut size={14} />}
            </button>

            <button
              type="button"
              onClick={() => void closeKaraoke(false)}
              className="flex h-8 items-center gap-1 rounded-full border border-white/15 bg-white/[0.07] px-3 text-[11.5px] font-semibold text-white/85 hover:bg-rose-500/25 hover:text-rose-100"
            >
              <X size={13} weight="bold" />
              <span className="hidden md:inline">{t.karaoke.exitKaraoke}</span>
            </button>
          </div>
        </div>

        {/* 2. Welcome Stage when No Track Selected vs Active Singing Stage */}
        {!currentTrack ? (
          <div className="relative z-10 flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-8">
            <div
              className="mb-4 flex h-20 w-20 items-center justify-center rounded-[26px] border border-[var(--lg-border)] shadow-lg"
              style={{
                backgroundColor: 'var(--accent-soft)',
                boxShadow: '0 12px 36px var(--accent-glow)',
              }}
            >
              <MicrophoneStage size={38} weight="fill" style={{ color: 'var(--accent)' }} />
            </div>
            <h2 className="text-center text-[24px] lg:text-[28px] font-bold tracking-tight text-[var(--lg-text)]">
              {t.karaoke.welcomeTitle}
            </h2>
            <p className="mt-2 max-w-[540px] text-center text-[13.5px] text-[var(--lg-text-2)]">
              {t.karaoke.welcomeSubtitle}
            </p>

            {/* Welcome Mic & AI Studio Quick Setup Card */}
            <div className="liquid-panel mt-6 w-full max-w-[540px] rounded-2xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-white/85">
                  <Microphone size={14} weight="fill" className="text-cyan-300" />
                  <span>{t.karaoke.micDeviceLabel}</span>
                </div>
                {aiStatus && (
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-medium',
                      aiStatus.available && aiStatus.cuda
                        ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                        : aiStatus.available
                          ? 'border-cyan-400/35 bg-cyan-500/15 text-cyan-200'
                          : 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                    )}
                  >
                    <Waveform size={11} weight="fill" />
                    <span>
                      {aiStatus.available && aiStatus.cuda
                        ? t.karaoke.aiCudaReady.replace('{gpu}', aiStatus.device || 'CUDA')
                        : aiStatus.available
                          ? t.karaoke.aiCpuReady.replace('{py}', aiStatus.device || 'CPU')
                          : t.karaoke.aiUnavailable}
                    </span>
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedMicId || settings.karaokeMicDeviceId || 'default'}
                  onChange={(e) => void selectMicDevice(e.target.value)}
                  style={{
                    backgroundColor: 'var(--lg-chart-bg)',
                    borderColor: 'var(--lg-border-soft)',
                    color: 'var(--lg-text)',
                  }}
                  className="min-w-[200px] flex-1 rounded-xl border px-3 py-2 text-[12px] outline-none focus:border-[var(--accent)]"
                >
                  <option
                    value="default"
                    style={{ backgroundColor: isFrost ? '#F8FAFC' : '#0D101B' }}
                  >
                    {t.karaoke.micDefaultOption}
                  </option>
                  {micDevices.map((d, idx) => (
                    <option
                      key={d.deviceId}
                      value={d.deviceId}
                      style={{ backgroundColor: isFrost ? '#F8FAFC' : '#0D101B' }}
                    >
                      {d.label || `${t.karaoke.micUnknownDevice} ${idx + 1} (${d.deviceId.slice(0, 6)})`}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => void handleProbeMics()}
                  disabled={probingMics}
                  className="flex items-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-[12px] font-medium text-white/85 hover:bg-white/12 disabled:opacity-50"
                >
                  <ArrowClockwise size={13} className={probingMics ? 'animate-spin' : ''} />
                  <span>{t.karaoke.micProbeBtn}</span>
                </button>

                <button
                  type="button"
                  disabled={micStarting}
                  onClick={() => (micEnabled ? disableMic() : void enableMic())}
                  className={cn(
                    'flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-[12px] font-semibold transition-colors',
                    micEnabled
                      ? 'border-emerald-400/50 bg-emerald-400/20 text-emerald-200'
                      : 'border-cyan-400/40 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30'
                  )}
                >
                  {micStarting ? (
                    <SpinnerGap size={14} className="animate-spin" />
                  ) : micEnabled ? (
                    <Microphone size={14} weight="fill" />
                  ) : (
                    <MicrophoneSlash size={14} />
                  )}
                  <span>{micEnabled ? t.karaoke.micOn : t.karaoke.micTestLabel}</span>
                </button>
              </div>

              {micEnabled && (
                <div className="mt-3 flex items-center gap-3 rounded-xl border border-white/10 bg-black/35 px-3 py-2">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={cn(
                        'h-full rounded-full transition-[width] duration-75',
                        vuClip ? 'bg-rose-400' : vuLevel > 0.72 ? 'bg-amber-300' : 'bg-emerald-400'
                      )}
                      style={{ width: `${Math.round(vuLevel * 100)}%` }}
                    />
                  </div>
                  <span className="flex h-6 w-10 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] font-mono text-[11px] font-bold tabular-nums text-cyan-200">
                    {micTestNote}
                  </span>
                </div>
              )}

              {micError && (
                <p className="mt-2 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 py-1.5 text-xs text-rose-200">
                  {micError}
                </p>
              )}
            </div>

            {/* Mic / Audio Ready Quick Row */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              {recordings.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSongbookTab('recordings')}
                  className="flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-4 py-2 text-[12.5px] font-medium text-white/85 hover:bg-white/12"
                >
                  <MusicNotes size={15} />
                  <span>
                    {t.karaoke.recordingsTitle} ({recordings.length})
                  </span>
                </button>
              )}
            </div>

            {quickPickTracks.length > 0 && (
              <div className="mt-8 w-full max-w-[780px]">
                <p className="mb-3 text-center text-[11px] font-bold uppercase tracking-[0.18em] text-white/45">
                  {t.karaoke.quickPickTitle}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {quickPickTracks.map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => void singTrackNow(tr, quickPickTracks)}
                      className="liquid-capsule group flex items-center gap-3 rounded-2xl p-2.5 text-left transition-transform hover:-translate-y-0.5"
                    >
                      <CoverArt
                        src={tr.coverUrl}
                        title={tr.title}
                        artist={tr.artist}
                        className="h-12 w-12 shrink-0 rounded-xl"
                        iconSize={18}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-bold text-[var(--lg-text)]">
                          {tr.title}
                        </p>
                        <p className="truncate text-[11.5px] text-[var(--lg-text-muted)]">
                          {tr.artist}
                        </p>
                      </div>
                      <MicrophoneStage
                        size={16}
                        weight="fill"
                        style={{ color: 'var(--accent)' }}
                        className="shrink-0 opacity-75 group-hover:opacity-100"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Active Track Pitch Highway */}
            <section className="relative z-10 mx-auto mt-2.5 w-full max-w-[1060px] px-4 lg:px-6 shrink-0">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2">
                  <div className="liquid-capsule flex items-center rounded-full p-0.5">
                    <button
                      type="button"
                      onClick={() => setPitchLaneMode('relative')}
                      style={
                        pitchLaneMode === 'relative'
                          ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                          : undefined
                      }
                      className={cn(
                        'rounded-full px-2.5 py-0.5 font-semibold transition-colors',
                        pitchLaneMode !== 'relative' && 'text-[var(--lg-text-2)] hover:text-[var(--lg-text)]'
                      )}
                    >
                      {t.karaoke.laneRelative}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPitchLaneMode('melody')}
                      style={
                        pitchLaneMode === 'melody'
                          ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                          : undefined
                      }
                      className={cn(
                        'rounded-full px-2.5 py-0.5 font-semibold transition-colors',
                        pitchLaneMode !== 'melody' && 'text-[var(--lg-text-2)] hover:text-[var(--lg-text)]'
                      )}
                    >
                      {t.karaoke.laneMelody}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setOctaveSmart(!octaveSmart)}
                    className={cn(
                      'flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium transition-colors',
                      octaveSmart
                        ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-200'
                        : 'border-white/12 bg-white/[0.05] text-white/55 hover:text-white'
                    )}
                  >
                    <MusicNotes size={11} weight="fill" />
                    <span>{t.karaoke.octaveSmart}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {aiSeparating ? (
                    <div className="flex items-center gap-2 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/15 px-2.5 py-1 text-fuchsia-100">
                      <SpinnerGap size={12} className="animate-spin text-fuchsia-300" />
                      <span className="max-w-[200px] truncate text-[10.5px] font-medium">
                        {aiStageMessage || t.karaoke.aiPreparing}
                      </span>
                      <span className="font-mono text-[10.5px] font-bold tabular-nums text-fuchsia-200">
                        {Math.round(aiProgress)}%
                      </span>
                    </div>
                  ) : aiStemsActive ? (
                    <div className="flex items-center gap-1.5">
                      <span className="flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-200">
                        <CheckCircle size={12} weight="fill" />
                        <span>{t.karaoke.aiActiveBadge}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => void runAiSeparationForCurrentTrack(true)}
                        title={t.karaoke.aiReRunBtn}
                        className="rounded-full border border-white/12 bg-white/[0.05] px-2 py-0.5 text-[10px] text-white/65 hover:bg-white/12 hover:text-white"
                      >
                        <ArrowClockwise size={11} />
                      </button>
                    </div>
                  ) : aiStatus?.available ? (
                    <button
                      type="button"
                      onClick={() => void runAiSeparationForCurrentTrack(true)}
                      className="flex items-center gap-1 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/15 px-2.5 py-0.5 text-[10.5px] font-semibold text-fuchsia-200 transition hover:bg-fuchsia-500/25"
                    >
                      <Waveform size={11} weight="fill" />
                      <span>{t.karaoke.aiBtn}</span>
                    </button>
                  ) : null}

                  {aiError && !aiSeparating && (
                    <span
                      title={aiError}
                      className="max-w-[160px] truncate rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-200"
                    >
                      {aiError}
                    </span>
                  )}

                  {pitchContourLoading ? (
                    <span className="flex items-center gap-1.5 text-cyan-200/80">
                      <SpinnerGap size={12} className="animate-spin" />
                      {t.karaoke.analyzingPitch}
                    </span>
                  ) : pitchContour && pitchContour.points.length > 0 ? (
                    <span className="flex items-center gap-1.5 text-emerald-300/85">
                      <Waveform size={12} />
                      {t.karaoke.refPitchReady}
                    </span>
                  ) : (
                    <span className="text-white/45">{t.karaoke.refPitchLive}</span>
                  )}
                </div>
              </div>

              <div className="relative">
                <PitchHighwayCanvas activeLineIndex={activeIndex} lyricOffsetMs={trackOffsetMs} />

                {!micEnabled && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <button
                      type="button"
                      onClick={() => void enableMic()}
                      disabled={micStarting}
                      className="liquid-dock pointer-events-auto flex items-center gap-2 rounded-full px-4 py-2 text-[12px] font-semibold text-[var(--lg-text)] shadow-xl transition-transform hover:scale-105"
                    >
                      {micStarting ? (
                        <SpinnerGap size={14} className="animate-spin" style={{ color: 'var(--accent)' }} />
                      ) : (
                        <Microphone size={14} weight="fill" style={{ color: 'var(--accent)' }} />
                      )}
                      <span>{t.karaoke.enableMicPrompt}</span>
                    </button>
                  </div>
                )}
              </div>

              {micError && (
                <p className="mt-1 text-center text-[11px] text-rose-300">{micError}</p>
              )}
            </section>

            {/* Center Lyrics Hero Stage */}
            <main className="relative z-10 flex flex-1 min-h-0 flex-col items-center justify-center px-5 lg:px-10 py-2 overflow-hidden">
              <AnimatePresence>
                {lastLineJudgement && micEnabled && (
                  <motion.div
                    key={lastLineJudgement.key}
                    initial={{ opacity: 0, y: 10, scale: 0.86 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.25 }}
                    className={cn(
                      'mb-2 rounded-full border px-3 py-0.5 font-mono text-[11px] font-bold uppercase tracking-[0.2em]',
                      lastLineJudgement.type === 'perfect'
                        ? 'border-amber-300/60 bg-amber-400/20 text-amber-300'
                        : lastLineJudgement.type === 'great'
                          ? 'border-emerald-400/50 bg-emerald-400/20 text-emerald-300'
                          : lastLineJudgement.type === 'good'
                            ? 'border-sky-400/40 bg-sky-400/15 text-sky-300'
                            : 'border-[var(--lg-border-soft)] bg-[var(--lg-well)] text-[var(--lg-text-muted)]'
                    )}
                  >
                    {lastLineJudgement.type.toUpperCase()}
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {leadIn && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    className="mb-3 flex items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-400/12 px-3.5 py-1"
                  >
                    <span className="text-[10.5px] font-bold uppercase tracking-widest text-cyan-200">
                      {t.karaoke.getReady}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {[3, 2, 1].map((dotNum) => (
                        <span
                          key={dotNum}
                          className={cn(
                            'h-2 w-2 rounded-full transition-all duration-200',
                            leadIn.dotsRemaining >= dotNum
                              ? 'bg-cyan-300 scale-110 shadow-[0_0_10px_rgba(34,211,238,0.9)]'
                              : 'bg-white/20 scale-75'
                          )}
                        />
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {lyricsLoading ? (
                <div className="flex flex-col items-center gap-3 text-white/60">
                  <SpinnerGap size={28} className="animate-spin text-cyan-300" />
                  <p className="text-[13.5px]">{t.lyrics.searching}</p>
                </div>
              ) : matchedLyrics?.synced && lines.length > 0 ? (
                <div className="flex w-full max-w-[920px] flex-col items-center justify-center gap-3.5 text-center">
                  <button
                    type="button"
                    onClick={() =>
                      prevLine && audioEngine.seek(Math.max(0, prevLine.timeMs - trackOffsetMs))
                    }
                    className="min-h-[24px] max-w-[780px] truncate text-[15px] lg:text-[17px] font-medium text-white/35 transition-colors hover:text-white/75"
                  >
                    {prevLine?.text || ''}
                  </button>

                  <div className="group relative flex w-full items-center justify-center py-1.5">
                    {activeLine ? (
                      <>
                        <SweepingLyricLine
                          line={activeLine}
                          effectiveTimeMs={effectiveTimeMs}
                          fontSizeClass={activeFontSizeClass}
                          accentCss={accent}
                          isFrost={isFrost}
                          accentHex={activeAccentHex}
                          accentSecondaryHex={activeSecondaryHex}
                        />
                        <button
                          type="button"
                          onClick={() => handleSyncLineToNow(activeLine.timeMs)}
                          title={t.lyrics.syncHere}
                          className="absolute -right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-1.5 text-cyan-200 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-cyan-400/25"
                        >
                          <Crosshair size={14} />
                        </button>
                      </>
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-white/55">
                        <MusicNotes size={26} weight="duotone" className="text-cyan-300/70" />
                        <p className="text-[17px] font-semibold">
                          {lines[0]?.text || currentTrack.title}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        nextLine1 &&
                        audioEngine.seek(Math.max(0, nextLine1.timeMs - trackOffsetMs))
                      }
                      className="max-w-[820px] text-[17px] lg:text-[20px] font-semibold text-white/62 transition-colors hover:text-white"
                    >
                      {nextLine1?.text || ''}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        nextLine2 &&
                        audioEngine.seek(Math.max(0, nextLine2.timeMs - trackOffsetMs))
                      }
                      className="max-w-[780px] truncate text-[14px] lg:text-[15.5px] font-medium text-white/32 transition-colors hover:text-white/70"
                    >
                      {nextLine2?.text || ''}
                    </button>
                  </div>
                </div>
              ) : matchedLyrics?.plainText ? (
                <div className="h-full w-full max-w-[740px] overflow-y-auto px-4 py-4 text-center whitespace-pre-line text-[18px] font-semibold leading-[1.85] text-white/85">
                  {matchedLyrics.plainText}
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2.5 text-white/45">
                  <MusicNote size={36} weight="light" />
                  <p className="text-[14.5px] font-medium">{t.lyrics.instrumental}</p>
                </div>
              )}
            </main>

            {/* Bottom Studio Control Deck */}
            <footer className="liquid-dock glass-sheen relative z-20 mx-auto mb-3 w-[calc(100%-24px)] max-w-[1160px] rounded-[24px] px-4 lg:px-5 py-2.5 shrink-0">
              <div className="mb-2 flex items-center gap-3">
                <span className="w-10 text-right font-mono text-[10.5px] text-[var(--lg-text-muted)] tabular-nums">
                  {formatMs(displayTimeMs)}
                </span>
                <div
                  ref={seekBarRef}
                  onPointerDown={handleSeekDown}
                  onPointerMove={handleSeekMove}
                  onPointerUp={handleSeekUp}
                  onPointerCancel={() => setDragPct(null)}
                  className="group relative flex h-3.5 flex-1 cursor-pointer touch-none items-center"
                >
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-full group-hover:h-2 transition-[height]"
                    style={{ backgroundColor: 'var(--lg-well)' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${displayPct}%`,
                        background: 'linear-gradient(90deg, var(--accent), var(--accent-2))',
                      }}
                    />
                  </div>
                </div>
                <span className="w-10 font-mono text-[10.5px] text-[var(--lg-text-muted)] tabular-nums">
                  {formatMs(effectiveDurMs)}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Transport */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void prevTrack()}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-white/75 hover:bg-white/10 hover:text-white"
                  >
                    <SkipBack size={16} weight="fill" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void togglePlayPause()}
                    style={{
                      backgroundColor: 'var(--lg-play-bg)',
                      color: 'var(--lg-play-fg)',
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded-full shadow-lg transition-transform hover:scale-105 active:scale-95"
                  >
                    {isLoadingStream || beatSwitching ? (
                      <SpinnerGap size={16} className="animate-spin" />
                    ) : isPlaying ? (
                      <Pause size={16} weight="fill" />
                    ) : (
                      <Play size={16} weight="fill" className="ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void nextTrack(false)}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-white/75 hover:bg-white/10 hover:text-white"
                  >
                    <SkipForward size={16} weight="fill" />
                  </button>
                  <div className="hidden 2xl:block ml-1">
                    <FrequencyVisualizer bars={12} width={48} height={20} />
                  </div>
                </div>

                {/* Vocal / Beat / Tone / Tempo */}
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className={cn(
                      'flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1',
                      activeBeat && 'opacity-50 pointer-events-none'
                    )}
                    title={t.karaoke.vocalLevelTip}
                  >
                    <span className="text-[11px] font-semibold text-white/75 whitespace-nowrap">
                      {t.karaoke.singerVocal}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={vocalLevel}
                      onChange={(e) => setVocalLevel(parseFloat(e.target.value))}
                      style={{ '--range-pct': `${Math.round(vocalLevel * 100)}%` } as React.CSSProperties}
                      className="aether-range w-16"
                    />
                    <span className="w-7 font-mono text-[10px] text-cyan-200 tabular-nums">
                      {Math.round(vocalLevel * 100)}%
                    </span>
                    <div className="hidden md:flex items-center gap-0.5">
                      {[0, 0.2, 1].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setVocalLevel(preset)}
                          className={cn(
                            'rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold',
                            Math.abs(vocalLevel - preset) < 0.06
                              ? 'bg-cyan-400/25 text-cyan-200'
                              : 'text-white/50 hover:bg-white/10 hover:text-white'
                          )}
                        >
                          {Math.round(preset * 100)}%
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Beat Selector Popover */}
                  <div ref={beatMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !beatMenuOpen;
                        setBeatMenuOpen(next);
                        setMixerOpen(false);
                        if (next) void loadBeatsForCurrentTrack(false);
                      }}
                      className={cn(
                        'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors',
                        activeBeat
                          ? 'border-emerald-400/50 bg-emerald-400/20 text-emerald-200'
                          : 'border-white/15 bg-white/[0.06] text-white/85 hover:bg-white/12'
                      )}
                    >
                      {beatSwitching ? (
                        <SpinnerGap size={13} className="animate-spin" />
                      ) : (
                        <MusicNotes size={13} weight="fill" />
                      )}
                      <span>{activeBeat ? t.karaoke.usingBeat : t.karaoke.findBeatBtn}</span>
                    </button>

                    {beatMenuOpen && (
                      <div className="liquid-dock absolute bottom-11 left-0 z-30 w-[360px] max-w-[92vw] rounded-2xl p-3.5 shadow-2xl">
                        <div className="mb-2.5 flex items-center justify-between">
                          <div>
                            <h4 className="text-[13px] font-bold text-white">
                              {t.karaoke.beatListTitle}
                            </h4>
                            <p className="text-[11px] text-white/50">{t.karaoke.beatListSubtitle}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void loadBeatsForCurrentTrack(true)}
                            className="rounded-full bg-white/10 p-1.5 text-white/75 hover:bg-white/20"
                            title={t.downloads.retry}
                          >
                            <ArrowCounterClockwise size={13} />
                          </button>
                        </div>

                        {activeBeat && (
                          <button
                            type="button"
                            onClick={() => void selectBeat(null)}
                            className="mb-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-400/15 py-2 text-[12px] font-semibold text-cyan-200 hover:bg-cyan-400/25"
                          >
                            {t.karaoke.switchToOriginal}
                          </button>
                        )}

                        {beatsLoading ? (
                          <div className="flex items-center justify-center gap-2 py-8 text-white/60">
                            <SpinnerGap size={20} className="animate-spin text-cyan-300" />
                            <span className="text-[12.5px]">{t.karaoke.searchingBeats}</span>
                          </div>
                        ) : beatsError ? (
                          <p className="py-6 text-center text-[12px] text-white/55">{beatsError}</p>
                        ) : (
                          <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                            {beatCandidates.map((beat) => {
                              const selected = activeBeat?.youtubeId === beat.youtubeId;
                              return (
                                <div
                                  key={beat.youtubeId}
                                  className={cn(
                                    'flex items-center justify-between gap-2 rounded-xl border p-2 transition-colors',
                                    selected
                                      ? 'border-emerald-400/45 bg-emerald-400/15'
                                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.08]'
                                  )}
                                >
                                  <button
                                    type="button"
                                    onClick={() => void selectBeat(beat)}
                                    className="min-w-0 flex-1 text-left"
                                  >
                                    <p className="truncate text-[12px] font-semibold text-white">
                                      {beat.title}
                                    </p>
                                    <div className="mt-0.5 flex items-center gap-2 text-[10.5px] text-white/55">
                                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-cyan-200">
                                        {formatBeatTag(beat.tag)}
                                      </span>
                                      <span>{formatDuration(beat.duration)}</span>
                                      <span className="truncate">{beat.channel}</span>
                                    </div>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void downloadBeatCandidate(beat)}
                                    title={t.karaoke.downloadBeat}
                                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/80 hover:bg-white/20 hover:text-white"
                                  >
                                    <DownloadSimple size={14} />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Tone ±6 + HD */}
                  <div className="flex items-center gap-0.5 rounded-full border border-white/12 bg-white/[0.04] px-2 py-0.5">
                    <span className="px-1 text-[10.5px] font-semibold text-white/65">
                      {t.karaoke.keyLabel}
                    </span>
                    <button
                      type="button"
                      disabled={pitchSemitones <= -6}
                      onClick={() => void setPitchSemitones(pitchSemitones - 1)}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-white/80 hover:bg-white/15 disabled:opacity-35"
                    >
                      <Minus size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void setPitchSemitones(0)}
                      className="w-7 text-center font-mono text-[11px] font-bold text-white tabular-nums"
                    >
                      {pitchSemitones > 0 ? `+${pitchSemitones}` : pitchSemitones}
                    </button>
                    <button
                      type="button"
                      disabled={pitchSemitones >= 6}
                      onClick={() => void setPitchSemitones(pitchSemitones + 1)}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-white/80 hover:bg-white/15 disabled:opacity-35"
                    >
                      <Plus size={11} />
                    </button>
                    {pitchSemitones !== 0 && hdPitchActiveForKey !== pitchSemitones && (
                      <button
                        type="button"
                        disabled={hdPitchRendering}
                        onClick={() => void applyHdPitch()}
                        title={t.karaoke.hdPitchTip}
                        className="ml-0.5 flex items-center gap-0.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-200 hover:bg-amber-400/25"
                      >
                        {hdPitchRendering ? (
                          <SpinnerGap size={10} className="animate-spin" />
                        ) : (
                          <MagicWand size={10} weight="fill" />
                        )}
                        <span>HD</span>
                      </button>
                    )}
                  </div>

                  {/* Tempo */}
                  <div className="hidden md:flex items-center gap-0.5 rounded-full border border-white/12 bg-white/[0.04] px-2 py-0.5">
                    <Gauge size={12} className="text-white/60 ml-0.5" />
                    <button
                      type="button"
                      onClick={() => setTempoRate(tempoRate - 0.05)}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-white/75 hover:bg-white/15"
                    >
                      <Minus size={10} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTempoRate(1)}
                      className="w-9 text-center font-mono text-[10.5px] font-semibold text-white tabular-nums"
                    >
                      {tempoRate.toFixed(2)}x
                    </button>
                    <button
                      type="button"
                      onClick={() => setTempoRate(tempoRate + 0.05)}
                      className="flex h-6 w-6 items-center justify-center rounded-full text-white/75 hover:bg-white/15"
                    >
                      <Plus size={10} />
                    </button>
                  </div>
                </div>

                {/* Mic + Rec + Mixer FX */}
                <div ref={mixerMenuRef} className="relative flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={micStarting}
                    onClick={() => (micEnabled ? disableMic() : void enableMic())}
                    className={cn(
                      'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition-colors',
                      micEnabled
                        ? 'border-emerald-400/50 bg-emerald-400/20 text-emerald-200'
                        : 'border-white/15 bg-white/[0.06] text-white/80 hover:bg-white/12'
                    )}
                  >
                    {micStarting ? (
                      <SpinnerGap size={14} className="animate-spin" />
                    ) : micEnabled ? (
                      <Microphone size={14} weight="fill" />
                    ) : (
                      <MicrophoneSlash size={14} />
                    )}
                    <span>{micEnabled ? t.karaoke.micOn : t.karaoke.micOff}</span>
                    {micEnabled && (
                      <span className="flex h-2 w-8 overflow-hidden rounded-full bg-black/50">
                        <span
                          className={cn(
                            'h-full rounded-full transition-[width] duration-75',
                            vuClip ? 'bg-rose-400' : 'bg-emerald-300'
                          )}
                          style={{ width: `${Math.round(vuLevel * 100)}%` }}
                        />
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={savingRecording}
                    onClick={() => void toggleRecording()}
                    className={cn(
                      'flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition-colors',
                      isRecording
                        ? 'border-rose-400 bg-rose-500/30 text-rose-100 animate-pulse'
                        : 'border-white/15 bg-white/[0.06] text-white/85 hover:bg-rose-500/20'
                    )}
                  >
                    {savingRecording ? (
                      <SpinnerGap size={13} className="animate-spin" />
                    ) : isRecording ? (
                      <Stop size={13} weight="fill" />
                    ) : (
                      <Record size={13} weight="fill" className="text-rose-400" />
                    )}
                    <span className="font-mono">
                      {isRecording ? formatDuration(recordingSec) : t.karaoke.recBtn}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMixerOpen((v) => !v);
                      setBeatMenuOpen(false);
                    }}
                    title={t.karaoke.mixerTitle}
                    className={cn(
                      'flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-colors',
                      mixerOpen
                        ? 'border-cyan-400/45 bg-cyan-400/20 text-cyan-200'
                        : 'border-white/15 bg-white/[0.06] text-white/80 hover:bg-white/12'
                    )}
                  >
                    <SlidersHorizontal size={13} />
                    <span className="hidden sm:inline">{t.karaoke.mixerBtn}</span>
                  </button>

                  {mixerOpen && (
                    <div className="liquid-dock absolute bottom-11 right-0 z-30 w-[355px] max-w-[92vw] rounded-2xl p-4 shadow-2xl">
                      <h4 className="mb-3 text-[13px] font-bold text-white">
                        {t.karaoke.mixerTitle}
                      </h4>
                      <div className="space-y-3 text-[12px]">
                        <div>
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <label className="text-[11px] text-white/55">
                              {t.karaoke.micDeviceLabel}
                            </label>
                            <button
                              type="button"
                              onClick={() => void handleProbeMics()}
                              disabled={probingMics}
                              className="flex items-center gap-1 text-[10.5px] font-medium text-cyan-300 hover:underline disabled:opacity-50"
                            >
                              <ArrowClockwise size={11} className={probingMics ? 'animate-spin' : ''} />
                              <span>{t.karaoke.micProbeBtn}</span>
                            </button>
                          </div>
                          <select
                            value={selectedMicId || settings.karaokeMicDeviceId || 'default'}
                            onChange={(e) => void selectMicDevice(e.target.value)}
                            style={{
                              backgroundColor: 'var(--lg-chart-bg)',
                              borderColor: 'var(--lg-border-soft)',
                              color: 'var(--lg-text)',
                            }}
                            className="w-full rounded-xl border px-2.5 py-1.5 text-[12px] outline-none focus:border-[var(--accent)]"
                          >
                            <option
                              value="default"
                              style={{ backgroundColor: isFrost ? '#F8FAFC' : '#0D101B' }}
                            >
                              {t.karaoke.micDefaultDevice}
                            </option>
                            {micDevices.map((d, idx) => (
                              <option
                                key={d.deviceId}
                                value={d.deviceId}
                                style={{ backgroundColor: isFrost ? '#F8FAFC' : '#0D101B' }}
                              >
                                {d.label || `${t.karaoke.micUnknownDevice} ${idx + 1} (${d.deviceId.slice(0, 6)})`}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <span className="w-20 text-white/75">{t.karaoke.micVolume}</span>
                          <input
                            type="range"
                            min={0}
                            max={2}
                            step={0.05}
                            value={micGain}
                            onChange={(e) => setMicGain(parseFloat(e.target.value))}
                            style={{ '--range-pct': `${Math.round((micGain / 2) * 100)}%` } as React.CSSProperties}
                            className="aether-range flex-1"
                          />
                          <span className="w-10 text-right font-mono text-white/70">
                            {Math.round(micGain * 100)}%
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <span className="w-20 text-white/75">{t.karaoke.echoLabel}</span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.02}
                            value={echoLevel}
                            onChange={(e) => setEchoLevel(parseFloat(e.target.value))}
                            style={{ '--range-pct': `${Math.round(echoLevel * 100)}%` } as React.CSSProperties}
                            className="aether-range flex-1"
                          />
                          <span className="w-10 text-right font-mono text-white/70">
                            {Math.round(echoLevel * 100)}%
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <span className="w-20 text-white/75">{t.karaoke.reverbLabel}</span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.02}
                            value={reverbLevel}
                            onChange={(e) => setReverbLevel(parseFloat(e.target.value))}
                            style={{ '--range-pct': `${Math.round(reverbLevel * 100)}%` } as React.CSSProperties}
                            className="aether-range flex-1"
                          />
                          <span className="w-10 text-right font-mono text-white/70">
                            {Math.round(reverbLevel * 100)}%
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {(['studio', 'karaoke', 'concert'] as KaraokeReverbPreset[]).map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setReverbPreset(p)}
                              className={cn(
                                'flex-1 rounded-xl border py-1 text-[11px] font-semibold transition-colors',
                                reverbPreset === p
                                  ? 'border-cyan-400/50 bg-cyan-400/20 text-cyan-200'
                                  : 'border-white/10 bg-white/[0.04] text-white/60 hover:text-white'
                              )}
                            >
                              {p === 'studio'
                                ? t.karaoke.presetStudio
                                : p === 'karaoke'
                                  ? t.karaoke.presetKaraoke
                                  : t.karaoke.presetConcert}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => setMonitorEnabled(!monitorEnabled)}
                          className={cn(
                            'flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors',
                            monitorEnabled
                              ? 'border-amber-400/45 bg-amber-400/15 text-amber-100'
                              : 'border-white/10 bg-white/[0.04] text-white/75 hover:bg-white/[0.08]'
                          )}
                        >
                          <div className="flex items-center gap-2">
                            <Headphones size={15} weight="fill" />
                            <div>
                              <p className="font-semibold">{t.karaoke.monitorTitle}</p>
                              <p className="text-[10px] opacity-70">{t.karaoke.monitorHint}</p>
                            </div>
                          </div>
                          <span className="font-mono text-[11px] font-bold">
                            {monitorEnabled ? 'ON' : 'OFF'}
                          </span>
                        </button>

                        {recordings.length > 0 && (
                          <div className="flex items-center justify-between border-t border-white/10 pt-2">
                            <span className="text-[11px] text-white/60">
                              {t.karaoke.recordingsTitle} ({recordings.length})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setMixerOpen(false);
                                setSongbookTab('recordings');
                              }}
                              className="flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:underline"
                            >
                              <FolderOpen size={12} />
                              {t.karaoke.tabRecordings}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </footer>
          </>
        )}

        {/* 3. Scorecard Modal Overlay with Count-Up, Grade Stamp & 60ms Stagger */}
        <AnimatePresence>
          {showScorecard && completedScore && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              style={{ backgroundColor: 'var(--lg-modal-scrim)' }}
              className="absolute inset-0 z-40 flex items-center justify-center p-4 backdrop-blur-xl"
            >
              <motion.div
                initial={{ scale: 0.92, y: 16 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.94, y: 12 }}
                transition={{ duration: 0.28, ease: [0.22, 1.15, 0.36, 1] }}
                className="liquid-dock glass-sheen w-full max-w-[460px] rounded-[28px] p-6 text-center shadow-2xl"
              >
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-300/40 bg-amber-400/15 text-amber-400">
                  <Trophy size={30} weight="fill" />
                </div>
                <h3 className="text-[18px] font-bold text-[var(--lg-text)]">
                  {t.karaoke.scorecardTitle}
                </h3>
                <p className="mt-0.5 truncate text-[13px] text-[var(--lg-text-2)]">
                  {completedScore.trackTitle} — {completedScore.artist}
                </p>

                <div className="my-5 flex items-center justify-center gap-4">
                  <div className="text-left">
                    <p className="text-[11px] uppercase tracking-wider text-[var(--lg-text-muted)]">
                      {t.karaoke.totalScore}
                    </p>
                    <p className="font-mono text-[44px] font-bold leading-none text-[var(--lg-text)] tabular-nums">
                      {completedScore.scoredFrames > 0 ? displayFinalScore.toFixed(1) : '0.0'}
                    </p>
                  </div>
                  <div
                    className={cn(
                      'animate-grade-stamp flex h-16 w-16 items-center justify-center rounded-2xl border-2 font-mono text-[28px] font-bold',
                      gradeColorClass(completedScore.grade)
                    )}
                  >
                    {completedScore.grade}
                  </div>
                </div>

                <div
                  className="grid grid-cols-3 gap-2 rounded-2xl border p-3 text-[12px]"
                  style={{
                    backgroundColor: 'var(--lg-glass-subtle)',
                    borderColor: 'var(--lg-border-soft)',
                  }}
                >
                  <div className="stagger-card" style={{ animationDelay: '0ms' }}>
                    <p className="text-[10.5px] text-[var(--lg-text-muted)]">
                      {t.karaoke.pitchStat}
                    </p>
                    <p className="mt-0.5 font-mono text-[15px] font-bold text-emerald-400">
                      {completedScore.pitchAccuracyPct}%
                    </p>
                  </div>
                  <div className="stagger-card" style={{ animationDelay: '60ms' }}>
                    <p className="text-[10.5px] text-[var(--lg-text-muted)]">
                      {t.karaoke.coverageStat}
                    </p>
                    <p
                      className="mt-0.5 font-mono text-[15px] font-bold"
                      style={{ color: 'var(--accent)' }}
                    >
                      {completedScore.rhythmCoveragePct}%
                    </p>
                  </div>
                  <div className="stagger-card" style={{ animationDelay: '120ms' }}>
                    <p className="text-[10.5px] text-[var(--lg-text-muted)]">
                      {t.karaoke.maxCombo}
                    </p>
                    <p className="mt-0.5 font-mono text-[15px] font-bold text-amber-400">
                      x{completedScore.maxCombo}
                    </p>
                  </div>
                </div>

                {completedScore.suggestedKeyShift !== 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      void setPitchSemitones(pitchSemitones + completedScore.suggestedKeyShift);
                      dismissScorecard();
                    }}
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent)',
                    }}
                    className="liquid-capsule mt-3 w-full rounded-xl px-3 py-2 text-[12px] font-medium"
                  >
                    {completedScore.suggestedKeyShift > 0
                      ? t.karaoke.suggestKeyUp.replace('{n}', `+${completedScore.suggestedKeyShift}`)
                      : t.karaoke.suggestKeyDown.replace(
                          '{n}',
                          String(completedScore.suggestedKeyShift)
                        )}
                  </button>
                )}

                <div className="mt-5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void replayCurrentTrackKaraoke()}
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-contrast)',
                    }}
                    className="flex-1 rounded-full py-2.5 text-[12.5px] font-bold transition-transform hover:scale-[1.02]"
                  >
                    {t.karaoke.singAgain}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      dismissScorecard();
                      void nextTrack(false);
                    }}
                    className="liquid-capsule flex-1 rounded-full py-2.5 text-[12.5px] font-semibold text-[var(--lg-text)]"
                  >
                    {t.karaoke.nextSongBtn}
                  </button>
                  <button
                    type="button"
                    onClick={dismissScorecard}
                    className="liquid-capsule rounded-full px-4 py-2.5 text-[12.5px] font-semibold text-[var(--lg-text-2)]"
                  >
                    {t.karaoke.continueBtn}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
