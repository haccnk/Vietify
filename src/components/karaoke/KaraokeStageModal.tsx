import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowCounterClockwise,
  CaretDown,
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
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkle,
  SpinnerGap,
  Stop,
  TextAa,
  Trophy,
  Waveform,
  X,
} from '@phosphor-icons/react';
import { audioEngine, usePlaybackTime } from '../../audio/AudioEngine';
import { micStudioEngine } from '../../audio/MicStudioEngine';
import { useKaraokeStore } from '../../store/useKaraokeStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { KaraokeBeatTag, KaraokeGrade, KaraokeReverbPreset, LyricLine } from '../../types/music';
import { rgbToCss } from '../../utils/colorExtractor';
import {
  buildLineWordTimings,
  computeLeadInCountdown,
  computeWordSweepRatio,
} from '../../utils/karaokeTiming';
import { cn, formatDuration, formatMs } from '../../utils/format';
import { FrequencyVisualizer } from '../audio/FrequencyVisualizer';
import { CoverArt } from '../ui/CoverArt';
import { PitchHighwayCanvas } from './PitchHighwayCanvas';

const BASE_VOCAL_LEAD_MS = 55;

interface SweepingLyricLineProps {
  line: LyricLine;
  effectiveTimeMs: number;
  fontSizeClass: string;
  accentCss: string;
}

const SweepingLyricLine: React.FC<SweepingLyricLineProps> = ({
  line,
  effectiveTimeMs,
  fontSizeClass,
  accentCss,
}) => {
  const words = useMemo(() => buildLineWordTimings(line), [line]);

  if (words.length === 0) {
    return (
      <span className={cn('font-bold tracking-tight text-white', fontSizeClass)}>{line.text}</span>
    );
  }

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-center gap-y-1 text-center font-bold leading-[1.32] tracking-tight',
        fontSizeClass
      )}
      style={{ textShadow: `0 6px 28px ${accentCss}` }}
    >
      {words.map((word, idx) => {
        const pct = Math.round(computeWordSweepRatio(word, effectiveTimeMs) * 1000) / 10;
        const activeWord = pct > 0 && pct < 100;
        return (
          <span
            key={`${word.timeMs}_${idx}`}
            className="inline-block whitespace-pre"
            style={{
              backgroundImage: `linear-gradient(90deg, #FFFFFF 0%, #67E8F9 ${pct}%, rgba(255,255,255,0.34) ${Math.min(100, pct + 1.5)}%)`,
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

export const KaraokeStageModal: React.FC = () => {
  const isOpen = useKaraokeStore((s) => s.isOpen);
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

  const closeKaraoke = useKaraokeStore((s) => s.closeKaraoke);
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

  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const isLoadingStream = usePlayerStore((s) => s.isLoadingStream);
  const lyricsPayload = usePlayerStore((s) => s.lyricsPayload);
  const lyricsLoading = usePlayerStore((s) => s.lyricsLoading);
  const currentMv = usePlayerStore((s) => s.currentMv);
  const palette = usePlayerStore((s) => s.ambientPalette);
  const settings = usePlayerStore((s) => s.settings);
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

  const [dragPct, setDragPct] = useState<number | null>(null);
  const [beatMenuOpen, setBeatMenuOpen] = useState(false);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [candidateMenuOpen, setCandidateMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [vuLevel, setVuLevel] = useState(0);
  const [vuClip, setVuClip] = useState(false);
  const [playingRecId, setPlayingRecId] = useState<string | null>(null);

  // Sync Escape key & Fullscreen state cleanly
  useEffect(() => {
    if (!isOpen) {
      setBeatMenuOpen(false);
      setMixerOpen(false);
      setCandidateMenuOpen(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        if (showScorecard) dismissScorecard();
        else if (beatMenuOpen) setBeatMenuOpen(false);
        else if (mixerOpen) setMixerOpen(false);
        else void closeKaraoke(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [beatMenuOpen, closeKaraoke, dismissScorecard, isOpen, mixerOpen, showScorecard]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Poll Mic VU Meter gently while mic is enabled
  useEffect(() => {
    if (!isOpen || !micEnabled) {
      setVuLevel(0);
      setVuClip(false);
      return;
    }
    const id = setInterval(() => {
      const sample = micStudioEngine.sampleMicState();
      setVuLevel(Math.min(1, sample.rms * 6.5));
      setVuClip(sample.clipping);
    }, 85);
    return () => clearInterval(id);
  }, [isOpen, micEnabled]);

  // Keep subtle silent MV backdrop synced to playback clock when enabled
  useEffect(() => {
    const v = mvVideoRef.current;
    if (!isOpen || !mvBackdropEnabled || !mvBackdropStream || !v) return;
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
  }, [currentTimeMs, isOpen, isPlaying, mvBackdropEnabled, mvBackdropStream]);

  const trackOffsetMs = currentTrack ? settings.lyricOffsets[currentTrack.id] ?? 0 : 0;
  const effectiveTimeMs =
    currentTimeMs - audioEngine.getOutputLatencyMs() + BASE_VOCAL_LEAD_MS + trackOffsetMs;
  const lines = lyricsPayload?.lines ?? [];

  const activeIndex = useMemo(() => {
    if (!lyricsPayload?.synced || lines.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (effectiveTimeMs >= lines[i].timeMs) idx = i;
      else break;
    }
    return idx;
  }, [effectiveTimeMs, lines, lyricsPayload?.synced]);

  const leadIn = useMemo(
    () =>
      lyricsPayload?.synced ? computeLeadInCountdown(lines, activeIndex, effectiveTimeMs) : null,
    [activeIndex, effectiveTimeMs, lines, lyricsPayload?.synced]
  );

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

  const accent = rgbToCss(palette[0], 0.55);
  const accentBright = rgbToCss(palette[1], 0.8);

  const activeFontSizeClass =
    fontScale === 'sm'
      ? 'text-[22px] lg:text-[26px]'
      : fontScale === 'md'
        ? 'text-[26px] lg:text-[32px]'
        : fontScale === 'lg'
          ? 'text-[30px] lg:text-[38px]'
          : 'text-[34px] lg:text-[44px]';

  const prevLine = activeIndex > 0 ? lines[activeIndex - 1] : null;
  const activeLine = activeIndex >= 0 ? lines[activeIndex] : null;
  const nextLine1 = lines[activeIndex + 1] ?? null;
  const nextLine2 = lines[activeIndex + 2] ?? null;

  return (
    <AnimatePresence>
      {isOpen && currentTrack && (
        <motion.div
          ref={stageRef}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.36, ease: [0.32, 0.72, 0, 1] }}
          className="fixed inset-0 z-[35] flex flex-col overflow-hidden bg-[#05060B]/96 backdrop-blur-3xl select-none"
        >
          {/* Ambient & Optional MV Cinema Backdrop */}
          {mvBackdropEnabled && mvBackdropStream ? (
            <video
              ref={mvVideoRef}
              src={mvBackdropStream.videoUrl}
              muted
              playsInline
              loop
              className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-22 blur-[6px] transition-opacity duration-700"
            />
          ) : null}

          <div
            className="pointer-events-none absolute -left-24 top-12 h-[480px] w-[480px] rounded-full opacity-32 blur-[140px] transition-colors duration-1000"
            style={{ backgroundColor: accent }}
          />
          <div
            className="pointer-events-none absolute right-0 bottom-10 h-[440px] w-[440px] rounded-full opacity-25 blur-[140px] transition-colors duration-1000"
            style={{ backgroundColor: accentBright }}
          />

          <audio
            ref={previewAudioRef}
            onEnded={() => setPlayingRecId(null)}
            className="hidden"
          />

          {/* ─── 1. Top Studio Header Bar ─── */}
          <header className="relative z-20 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-black/35 px-5 lg:px-8 py-3">
            {/* Track + Stage Badge */}
            <div className="flex min-w-0 items-center gap-3">
              <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl ring-1 ring-white/20 shadow-lg">
                <CoverArt
                  src={currentTrack.coverUrl}
                  title={currentTrack.title}
                  artist={currentTrack.artist}
                  className="h-full w-full"
                  iconSize={20}
                  loading="eager"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-fuchsia-400/40 bg-gradient-to-r from-fuchsia-500/20 to-cyan-400/20 px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-fuchsia-200">
                    <MicrophoneStage size={12} weight="fill" />
                    {t.karaoke.studioBadge}
                  </span>
                  {activeBeat && (
                    <span className="rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                      {t.karaoke.beatActiveBadge}
                    </span>
                  )}
                  {pitchSemitones !== 0 && (
                    <span className="rounded-full border border-cyan-400/35 bg-cyan-400/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-200">
                      Key {pitchSemitones > 0 ? `+${pitchSemitones}` : pitchSemitones}
                      {hdPitchActiveForKey === pitchSemitones ? ' HD' : ''}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-[14px] font-bold text-white">
                  {currentTrack.title}{' '}
                  <span className="font-normal text-white/55">— {currentTrack.artist}</span>
                </p>
              </div>
            </div>

            {/* Center Live Score Pill */}
            <button
              type="button"
              onClick={openScorecard}
              title={t.karaoke.viewScorecard}
              className="flex items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 transition-colors hover:bg-white/[0.12]"
            >
              <Trophy size={16} weight="fill" className="text-amber-300" />
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-[16px] font-bold text-white tabular-nums">
                  {liveScoredFrames > 0 ? liveScore.toFixed(1) : '--'}
                </span>
                <span className="text-[10.5px] text-white/45">/100</span>
              </div>
              {liveScoredFrames > 0 && (
                <span
                  className={cn(
                    'rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-bold',
                    gradeColorClass(liveGrade)
                  )}
                >
                  {liveGrade}
                </span>
              )}
              {liveCombo >= 3 && (
                <span className="rounded-full bg-gradient-to-r from-amber-400/25 to-rose-400/25 px-2 py-0.5 font-mono text-[10.5px] font-bold text-amber-200">
                  x{liveCombo}
                </span>
              )}
              {liveScoredFrames > 0 && (
                <span className="hidden sm:inline font-mono text-[10.5px] text-emerald-300">
                  {livePitchPct}%
                </span>
              )}
            </button>

            {/* Right Lyric Sync & Window Tools */}
            <div className="flex items-center gap-2">
              {lyricsPayload?.candidates && lyricsPayload.candidates.length > 1 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setCandidateMenuOpen((v) => !v)}
                    className="flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.05] px-3 py-1.5 text-[11.5px] font-medium text-white/80 hover:bg-white/12"
                  >
                    <span>{t.lyrics.switchVersion}</span>
                    <CaretDown size={11} />
                  </button>
                  {candidateMenuOpen && (
                    <div className="absolute right-0 top-10 z-30 w-72 rounded-2xl border border-white/15 bg-[#0D101A]/96 p-2 shadow-2xl backdrop-blur-2xl">
                      {lyricsPayload.candidates.map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => {
                            selectLyricCandidate(cand.id);
                            setCandidateMenuOpen(false);
                          }}
                          className={cn(
                            'w-full rounded-xl px-3 py-2 text-left text-[12px] transition-colors',
                            cand.id === lyricsPayload.selectedCandidateId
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

              {/* Lyric Offset ±0.1s */}
              <div className="hidden md:flex items-center gap-0.5 rounded-full border border-white/12 bg-white/[0.05] px-2 py-1">
                <span className="mr-1 text-[11px] text-white/50">{t.lyrics.offsetLabel}</span>
                <button
                  type="button"
                  onClick={() => void adjustLyricOffset(currentTrack.id, -100)}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-white/75 hover:bg-white/15"
                >
                  <Minus size={11} />
                </button>
                <span className="w-11 text-center font-mono text-[11px] text-white tabular-nums">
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

              <button
                type="button"
                onClick={cycleFontScale}
                title={t.karaoke.fontSize}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-white/80 hover:bg-white/15"
              >
                <TextAa size={15} />
              </button>

              {currentMv && (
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
                    <SpinnerGap size={13} className="animate-spin" />
                  ) : (
                    <FilmSlate size={13} weight="fill" />
                  )}
                  <span className="hidden lg:inline">MV</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                title={t.mv.fullscreen}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-white/80 hover:bg-white/15"
              >
                {isFullscreen ? <CornersIn size={15} /> : <CornersOut size={15} />}
              </button>

              <button
                type="button"
                onClick={() => void closeKaraoke(false)}
                title={t.karaoke.closeStage}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/[0.08] text-white/85 hover:bg-rose-500/25 hover:text-rose-100"
              >
                <X size={16} weight="bold" />
              </button>
            </div>
          </header>

          {/* ─── 2. Pitch Highway & Lane Toolbar ─── */}
          <section className="relative z-10 mx-auto mt-3 w-full max-w-[1180px] px-5 lg:px-8 shrink-0">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
              <div className="flex items-center gap-2">
                <div className="flex items-center rounded-full border border-white/12 bg-white/[0.05] p-0.5">
                  <button
                    type="button"
                    onClick={() => setPitchLaneMode('relative')}
                    className={cn(
                      'rounded-full px-2.5 py-0.5 font-medium transition-colors',
                      pitchLaneMode === 'relative'
                        ? 'bg-cyan-400/25 text-cyan-100'
                        : 'text-white/55 hover:text-white'
                    )}
                  >
                    {t.karaoke.laneRelative}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPitchLaneMode('melody')}
                    className={cn(
                      'rounded-full px-2.5 py-0.5 font-medium transition-colors',
                      pitchLaneMode === 'melody'
                        ? 'bg-cyan-400/25 text-cyan-100'
                        : 'text-white/55 hover:text-white'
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
                  <Sparkle size={12} weight="fill" />
                  <span>{t.karaoke.octaveSmart}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                {pitchContourLoading ? (
                  <span className="flex items-center gap-1.5 text-cyan-200/80">
                    <SpinnerGap size={13} className="animate-spin" />
                    {t.karaoke.analyzingPitch}
                  </span>
                ) : pitchContour && pitchContour.points.length > 0 ? (
                  <span className="flex items-center gap-1.5 text-emerald-300/85">
                    <Waveform size={13} />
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
                    className="pointer-events-auto flex items-center gap-2 rounded-full border border-fuchsia-400/45 bg-[#0A0D18]/90 px-4 py-2 text-[12.5px] font-semibold text-white shadow-xl backdrop-blur-xl transition-transform hover:scale-105 hover:border-cyan-300"
                  >
                    {micStarting ? (
                      <SpinnerGap size={15} className="animate-spin text-cyan-300" />
                    ) : (
                      <Microphone size={15} weight="fill" className="text-fuchsia-300" />
                    )}
                    <span>{t.karaoke.enableMicPrompt}</span>
                  </button>
                </div>
              )}
            </div>

            {micError && (
              <p className="mt-1 text-center text-[11.5px] text-rose-300">{micError}</p>
            )}
          </section>

          {/* ─── 3. Center Lyrics Hero Stage (Word-by-Word Sweep) ─── */}
          <main className="relative z-10 flex flex-1 min-h-0 flex-col items-center justify-center px-6 lg:px-14 py-2 overflow-hidden">
            {/* Line Judgement Badge Pop */}
            <AnimatePresence>
              {lastLineJudgement && micEnabled && (
                <motion.div
                  key={lastLineJudgement.key}
                  initial={{ opacity: 0, y: 10, scale: 0.86 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.25 }}
                  className={cn(
                    'mb-2 rounded-full border px-3.5 py-0.5 font-mono text-[11.5px] font-bold uppercase tracking-[0.2em]',
                    lastLineJudgement.type === 'perfect'
                      ? 'border-amber-300/60 bg-amber-400/20 text-amber-200'
                      : lastLineJudgement.type === 'great'
                        ? 'border-emerald-400/50 bg-emerald-400/20 text-emerald-200'
                        : lastLineJudgement.type === 'good'
                          ? 'border-cyan-400/40 bg-cyan-400/15 text-cyan-200'
                          : 'border-white/20 bg-white/10 text-white/60'
                  )}
                >
                  {lastLineJudgement.type.toUpperCase()}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Lead-in 3-Dot Countdown */}
            <AnimatePresence>
              {leadIn && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className="mb-4 flex items-center gap-2.5 rounded-full border border-cyan-400/35 bg-cyan-400/12 px-4 py-1.5"
                >
                  <span className="text-[11px] font-bold uppercase tracking-widest text-cyan-200">
                    {t.karaoke.getReady}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[3, 2, 1].map((dotNum) => (
                      <span
                        key={dotNum}
                        className={cn(
                          'h-2.5 w-2.5 rounded-full transition-all duration-200',
                          leadIn.dotsRemaining >= dotNum
                            ? 'bg-cyan-300 scale-110 shadow-[0_0_12px_rgba(34,211,238,0.9)]'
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
                <SpinnerGap size={30} className="animate-spin text-cyan-300" />
                <p className="text-[14px]">{t.lyrics.searching}</p>
              </div>
            ) : lyricsPayload?.synced && lines.length > 0 ? (
              <div className="flex w-full max-w-[980px] flex-col items-center justify-center gap-4 text-center">
                {/* Previous Line */}
                <button
                  type="button"
                  onClick={() =>
                    prevLine && audioEngine.seek(Math.max(0, prevLine.timeMs - trackOffsetMs))
                  }
                  className="min-h-[28px] max-w-[820px] truncate text-[16px] lg:text-[18px] font-medium text-white/35 transition-colors hover:text-white/75"
                >
                  {prevLine?.text || ''}
                </button>

                {/* Active Hero Sweeping Line */}
                <div className="group relative flex w-full items-center justify-center py-2">
                  {activeLine ? (
                    <>
                      <SweepingLyricLine
                        line={activeLine}
                        effectiveTimeMs={effectiveTimeMs}
                        fontSizeClass={activeFontSizeClass}
                        accentCss={accent}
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
                      <MusicNotes size={28} weight="duotone" className="text-cyan-300/70" />
                      <p className="text-[18px] font-semibold">
                        {lines[0]?.text || currentTrack.title}
                      </p>
                    </div>
                  )}
                </div>

                {/* Next Two Lines */}
                <div className="flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      nextLine1 &&
                      audioEngine.seek(Math.max(0, nextLine1.timeMs - trackOffsetMs))
                    }
                    className="max-w-[860px] text-[18px] lg:text-[21px] font-semibold text-white/62 transition-colors hover:text-white"
                  >
                    {nextLine1?.text || ''}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      nextLine2 &&
                      audioEngine.seek(Math.max(0, nextLine2.timeMs - trackOffsetMs))
                    }
                    className="max-w-[820px] truncate text-[15px] lg:text-[16px] font-medium text-white/32 transition-colors hover:text-white/70"
                  >
                    {nextLine2?.text || ''}
                  </button>
                </div>
              </div>
            ) : lyricsPayload?.plainText ? (
              <div className="h-full w-full max-w-[760px] overflow-y-auto px-4 py-4 text-center whitespace-pre-line text-[19px] font-semibold leading-[1.85] text-white/85">
                {lyricsPayload.plainText}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 text-white/45">
                <MusicNote size={40} weight="light" />
                <p className="text-[15px] font-medium">{t.lyrics.instrumental}</p>
              </div>
            )}
          </main>

          {/* ─── 4. Bottom Studio Control Deck ─── */}
          <footer className="relative z-20 mx-auto mb-3.5 w-[calc(100%-28px)] max-w-[1320px] rounded-[24px] border border-white/14 bg-[#0A0D16]/90 px-5 py-3 shadow-[0_24px_70px_rgba(0,0,0,0.8)] backdrop-blur-2xl shrink-0">
            {/* Seekbar (ZERO transition-[width] for zero lag) */}
            <div className="mb-2.5 flex items-center gap-3">
              <span className="w-10 text-right font-mono text-[11px] text-white/55 tabular-nums">
                {formatMs(displayTimeMs)}
              </span>
              <div
                ref={seekBarRef}
                onPointerDown={handleSeekDown}
                onPointerMove={handleSeekMove}
                onPointerUp={handleSeekUp}
                onPointerCancel={() => setDragPct(null)}
                className="group relative flex h-4 flex-1 cursor-pointer touch-none items-center"
              >
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15 group-hover:h-2">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-fuchsia-400 to-cyan-300"
                    style={{ width: `${displayPct}%` }}
                  />
                </div>
              </div>
              <span className="w-10 font-mono text-[11px] text-white/55 tabular-nums">
                {formatMs(effectiveDurMs)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Left: Transport & Visualizer */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void prevTrack()}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-white/75 hover:bg-white/10 hover:text-white"
                >
                  <SkipBack size={18} weight="fill" />
                </button>
                <button
                  type="button"
                  onClick={() => void togglePlayPause()}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-black shadow-lg transition-transform hover:scale-105 active:scale-95"
                >
                  {isLoadingStream || beatSwitching ? (
                    <SpinnerGap size={18} className="animate-spin" />
                  ) : isPlaying ? (
                    <Pause size={18} weight="fill" />
                  ) : (
                    <Play size={18} weight="fill" className="ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void nextTrack(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-white/75 hover:bg-white/10 hover:text-white"
                >
                  <SkipForward size={18} weight="fill" />
                </button>
                <div className="hidden xl:block ml-1">
                  <FrequencyVisualizer bars={14} width={56} height={22} />
                </div>
              </div>

              {/* Center: Vocal Remover + Beat Finder + Tone + Tempo */}
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Vocal Level Slider */}
                <div
                  className={cn(
                    'flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5',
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
                    className="aether-range w-20"
                  />
                  <span className="w-8 font-mono text-[10.5px] text-cyan-200 tabular-nums">
                    {Math.round(vocalLevel * 100)}%
                  </span>
                  <div className="hidden sm:flex items-center gap-0.5">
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

                {/* Beat Selector Popover Trigger */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !beatMenuOpen;
                      setBeatMenuOpen(next);
                      setMixerOpen(false);
                      if (next) void loadBeatsForCurrentTrack(false);
                    }}
                    className={cn(
                      'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-semibold transition-colors',
                      activeBeat
                        ? 'border-emerald-400/50 bg-emerald-400/20 text-emerald-200'
                        : 'border-white/15 bg-white/[0.06] text-white/85 hover:bg-white/12'
                    )}
                  >
                    {beatSwitching ? (
                      <SpinnerGap size={14} className="animate-spin" />
                    ) : (
                      <MusicNotes size={14} weight="fill" />
                    )}
                    <span>{activeBeat ? t.karaoke.usingBeat : t.karaoke.findBeatBtn}</span>
                  </button>

                  {beatMenuOpen && (
                    <div className="absolute bottom-12 left-0 z-30 w-[380px] max-w-[92vw] rounded-2xl border border-white/15 bg-[#0D101B]/98 p-3.5 shadow-2xl backdrop-blur-2xl">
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
                        <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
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

                {/* Key / Tone ±6 Stepper + HD Tone Upgrade */}
                <div className="flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-2 py-1">
                  <span className="px-1 text-[11px] font-semibold text-white/65">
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
                    className="w-8 text-center font-mono text-[11.5px] font-bold text-white tabular-nums"
                    title={t.lyrics.resetOffset}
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
                      className="ml-0.5 flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-400/25"
                    >
                      {hdPitchRendering ? (
                        <SpinnerGap size={11} className="animate-spin" />
                      ) : (
                        <MagicWand size={11} weight="fill" />
                      )}
                      <span>HD</span>
                    </button>
                  )}
                </div>

                {/* Tempo Stepper */}
                <div className="hidden lg:flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-2 py-1">
                  <Gauge size={13} className="text-white/60 ml-0.5" />
                  <button
                    type="button"
                    onClick={() => setTempoRate(tempoRate - 0.05)}
                    className="flex h-6 w-6 items-center justify-center rounded-full text-white/75 hover:bg-white/15"
                  >
                    <Minus size={11} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setTempoRate(1)}
                    className="w-10 text-center font-mono text-[11px] font-semibold text-white tabular-nums"
                  >
                    {tempoRate.toFixed(2)}x
                  </button>
                  <button
                    type="button"
                    onClick={() => setTempoRate(tempoRate + 0.05)}
                    className="flex h-6 w-6 items-center justify-center rounded-full text-white/75 hover:bg-white/15"
                  >
                    <Plus size={11} />
                  </button>
                </div>
              </div>

              {/* Right: Mic Toggle + VU + Mixer/FX Drawer + Record Button */}
              <div className="relative flex items-center gap-2">
                <button
                  type="button"
                  disabled={micStarting}
                  onClick={() => (micEnabled ? disableMic() : void enableMic())}
                  className={cn(
                    'flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors',
                    micEnabled
                      ? 'border-emerald-400/50 bg-emerald-400/20 text-emerald-200'
                      : 'border-white/15 bg-white/[0.06] text-white/80 hover:bg-white/12'
                  )}
                >
                  {micStarting ? (
                    <SpinnerGap size={15} className="animate-spin" />
                  ) : micEnabled ? (
                    <Microphone size={15} weight="fill" />
                  ) : (
                    <MicrophoneSlash size={15} />
                  )}
                  <span>{micEnabled ? t.karaoke.micOn : t.karaoke.micOff}</span>

                  {micEnabled && (
                    <span className="flex h-2 w-10 overflow-hidden rounded-full bg-black/50">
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
                    'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors',
                    isRecording
                      ? 'border-rose-400 bg-rose-500/30 text-rose-100 animate-pulse'
                      : 'border-white/15 bg-white/[0.06] text-white/85 hover:bg-rose-500/20'
                  )}
                >
                  {savingRecording ? (
                    <SpinnerGap size={14} className="animate-spin" />
                  ) : isRecording ? (
                    <Stop size={14} weight="fill" />
                  ) : (
                    <Record size={14} weight="fill" className="text-rose-400" />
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
                    'flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors',
                    mixerOpen
                      ? 'border-cyan-400/45 bg-cyan-400/20 text-cyan-200'
                      : 'border-white/15 bg-white/[0.06] text-white/80 hover:bg-white/12'
                  )}
                >
                  <SlidersHorizontal size={14} />
                  <span className="hidden xl:inline">{t.karaoke.mixerBtn}</span>
                </button>

                {/* Mic Mixer, Echo/Reverb FX & Recordings Popover */}
                {mixerOpen && (
                  <div className="absolute bottom-12 right-0 z-30 w-[370px] max-w-[92vw] rounded-2xl border border-white/15 bg-[#0D101B]/98 p-4 shadow-2xl backdrop-blur-2xl">
                    <h4 className="mb-3 text-[13.5px] font-bold text-white">
                      {t.karaoke.mixerTitle}
                    </h4>

                    <div className="space-y-3 text-[12px]">
                      {/* Mic Selector */}
                      <div>
                        <label className="mb-1 block text-[11px] text-white/55">
                          {t.karaoke.micDeviceLabel}
                        </label>
                        <select
                          value={selectedMicId}
                          onChange={(e) => void selectMicDevice(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-black/50 px-2.5 py-1.5 text-[12px] text-white outline-none"
                        >
                          <option value="default">{t.karaoke.micDefaultDevice}</option>
                          {micDevices.map((d) => (
                            <option key={d.deviceId} value={d.deviceId}>
                              {d.label || `Microphone (${d.deviceId.slice(0, 6)})`}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Mic Gain */}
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

                      {/* Echo */}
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

                      {/* Reverb */}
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

                      {/* Reverb Presets */}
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

                      {/* Headphone Monitor Toggle */}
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

                      {/* Saved Recordings */}
                      <div className="border-t border-white/10 pt-2.5">
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-[11.5px] font-bold text-white/85">
                            {t.karaoke.recordingsTitle} ({recordings.length})
                          </span>
                          {recordings[0] && (
                            <button
                              type="button"
                              onClick={() =>
                                void window.aetherAPI.revealFile(recordings[0].filePath)
                              }
                              className="flex items-center gap-1 text-[11px] text-cyan-300 hover:underline"
                            >
                              <FolderOpen size={12} />
                              {t.downloads.openDownloadDir}
                            </button>
                          )}
                        </div>
                        {recordings.length === 0 ? (
                          <p className="py-2 text-center text-[11px] text-white/45">
                            {t.karaoke.noRecordings}
                          </p>
                        ) : (
                          <div className="max-h-32 space-y-1 overflow-y-auto pr-1">
                            {recordings.slice(0, 6).map((rec) => (
                              <div
                                key={rec.id}
                                className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.04] px-2.5 py-1.5"
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleRecordingPreview(rec.id, rec.filePath)}
                                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                >
                                  {playingRecId === rec.id ? (
                                    <Pause size={13} weight="fill" className="text-cyan-300 shrink-0" />
                                  ) : (
                                    <Play size={13} weight="fill" className="text-white/75 shrink-0" />
                                  )}
                                  <div className="min-w-0">
                                    <p className="truncate text-[11.5px] font-semibold text-white">
                                      {rec.title}
                                    </p>
                                    <p className="text-[10px] text-white/45">
                                      {formatDuration(rec.duration)}
                                      {rec.grade && rec.score !== undefined
                                        ? ` • ${rec.grade} (${rec.score.toFixed(0)})`
                                        : ''}
                                    </p>
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void window.aetherAPI.revealFile(rec.filePath)}
                                  className="rounded-lg p-1 text-white/55 hover:bg-white/10 hover:text-white"
                                >
                                  <FolderOpen size={13} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </footer>

          {/* ─── 5. Scorecard Result Modal Overlay ─── */}
          <AnimatePresence>
            {showScorecard && completedScore && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl"
              >
                <motion.div
                  initial={{ scale: 0.9, y: 18 }}
                  animate={{ scale: 1, y: 0 }}
                  exit={{ scale: 0.9, y: 18 }}
                  className="w-full max-w-[460px] rounded-[28px] border border-white/18 bg-[#0B0F1A]/95 p-6 text-center shadow-[0_32px_90px_rgba(0,0,0,0.85)]"
                >
                  <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-300/40 bg-amber-400/15 text-amber-300">
                    <Trophy size={30} weight="fill" />
                  </div>
                  <h3 className="text-[18px] font-bold text-white">{t.karaoke.scorecardTitle}</h3>
                  <p className="mt-0.5 truncate text-[13px] text-white/60">
                    {completedScore.trackTitle} — {completedScore.artist}
                  </p>

                  <div className="my-5 flex items-center justify-center gap-4">
                    <div className="text-left">
                      <p className="text-[11px] uppercase tracking-wider text-white/45">
                        {t.karaoke.totalScore}
                      </p>
                      <p className="font-mono text-[44px] font-bold leading-none text-white tabular-nums">
                        {completedScore.scoredFrames > 0
                          ? completedScore.totalScore.toFixed(1)
                          : '0.0'}
                      </p>
                    </div>
                    <div
                      className={cn(
                        'flex h-16 w-16 items-center justify-center rounded-2xl border-2 font-mono text-[28px] font-bold',
                        gradeColorClass(completedScore.grade)
                      )}
                    >
                      {completedScore.grade}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-[12px]">
                    <div>
                      <p className="text-[10.5px] text-white/45">{t.karaoke.pitchStat}</p>
                      <p className="mt-0.5 font-mono text-[15px] font-bold text-emerald-300">
                        {completedScore.pitchAccuracyPct}%
                      </p>
                    </div>
                    <div>
                      <p className="text-[10.5px] text-white/45">{t.karaoke.coverageStat}</p>
                      <p className="mt-0.5 font-mono text-[15px] font-bold text-cyan-300">
                        {completedScore.rhythmCoveragePct}%
                      </p>
                    </div>
                    <div>
                      <p className="text-[10.5px] text-white/45">{t.karaoke.maxCombo}</p>
                      <p className="mt-0.5 font-mono text-[15px] font-bold text-amber-300">
                        x{completedScore.maxCombo}
                      </p>
                    </div>
                  </div>

                  {completedScore.suggestedKeyShift !== 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        void setPitchSemitones(
                          pitchSemitones + completedScore.suggestedKeyShift
                        );
                        dismissScorecard();
                      }}
                      className="mt-3 w-full rounded-xl border border-cyan-400/35 bg-cyan-400/12 px-3 py-2 text-[12px] font-medium text-cyan-200 hover:bg-cyan-400/20"
                    >
                      {completedScore.suggestedKeyShift > 0
                        ? t.karaoke.suggestKeyUp.replace(
                            '{n}',
                            `+${completedScore.suggestedKeyShift}`
                          )
                        : t.karaoke.suggestKeyDown.replace(
                            '{n}',
                            String(completedScore.suggestedKeyShift)
                          )}
                    </button>
                  )}

                  <div className="mt-5 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void replayCurrentTrackKaraoke()}
                      className="flex-1 rounded-full bg-white py-2.5 text-[13px] font-bold text-black transition-transform hover:scale-[1.02]"
                    >
                      {t.karaoke.singAgain}
                    </button>
                    <button
                      type="button"
                      onClick={dismissScorecard}
                      className="flex-1 rounded-full border border-white/15 bg-white/[0.08] py-2.5 text-[13px] font-semibold text-white hover:bg-white/15"
                    >
                      {t.karaoke.continueBtn}
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
