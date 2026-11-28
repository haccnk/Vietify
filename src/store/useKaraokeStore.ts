import { create } from 'zustand';
import {
  KaraokeAiStatus,
  KaraokeBeatCandidate,
  KaraokeGrade,
  KaraokeLineJudgement,
  KaraokePitchContour,
  KaraokePitchLaneMode,
  KaraokeRecordingItem,
  KaraokeReverbPreset,
  KaraokeScoreSummary,
  MvStreamPayload,
  Track,
} from '../types/music';
import { audioEngine } from '../audio/AudioEngine';
import { micStudioEngine } from '../audio/MicStudioEngine';
import { KaraokeScoringSession } from '../utils/karaokeScoring';
import { usePlayerStore } from './usePlayerStore';

export const karaokeScoringSession = new KaraokeScoringSession();

interface KaraokeStoreState {
  isOpen: boolean;
  keepAudioActiveWhenClosed: boolean;

  // App-wide Songbook & Queue UI
  songbookOpen: boolean;
  songbookTab: 'picker' | 'queue' | 'library' | 'recordings';
  karaokeSearchQuery: string;

  // Audio & Vocal / Beat / Pitch / Tempo
  vocalLevel: number; // 0..1 (1 = original vocal, 0 = instrumental only)
  preferredVocalLevel: number;
  audioSourceMode: 'vocal-remover' | 'ai-stems' | 'beat' | 'hd-pitch';
  beatCandidates: KaraokeBeatCandidate[];
  beatsLoading: boolean;
  beatsError: string | null;
  activeBeat: KaraokeBeatCandidate | null;
  beatSwitching: boolean;

  // AI Vocal Separation (HTDemucs + torchfcpe)
  aiStatus: KaraokeAiStatus | null;
  aiSeparating: boolean;
  aiProgress: number;
  aiStageMessage: string;
  aiError: string | null;
  aiStemsActive: boolean;
  aiStemsTrackId: string | null;
  aiInstrumentalUrl: string | null;
  aiVocalsUrl: string | null;

  pitchSemitones: number; // -6..+6
  hdPitchRendering: boolean;
  hdPitchActiveForKey: number | null;
  tempoRate: number; // 0.8..1.2

  // Pitch contour & lane settings
  pitchContour: KaraokePitchContour | null;
  pitchContourLoading: boolean;
  pitchLaneMode: KaraokePitchLaneMode;
  octaveSmart: boolean;
  fontScale: 'sm' | 'md' | 'lg' | 'xl';

  // MV backdrop
  mvBackdropEnabled: boolean;
  mvBackdropStream: MvStreamPayload | null;
  mvBackdropLoading: boolean;

  // Mic & Mixer & Recording
  micEnabled: boolean;
  micStarting: boolean;
  micError: string | null;
  micDevices: MediaDeviceInfo[];
  selectedMicId: string;
  activeMicLabel: string;
  micGain: number;
  monitorEnabled: boolean;
  echoLevel: number;
  reverbLevel: number;
  reverbPreset: KaraokeReverbPreset;
  isRecording: boolean;
  recordingSec: number;
  savingRecording: boolean;
  recordings: KaraokeRecordingItem[];

  // Live Scoring & Scorecard
  liveScore: number;
  liveGrade: KaraokeGrade;
  liveCombo: number;
  livePitchPct: number;
  liveCoveragePct: number;
  liveScoredFrames: number;
  lastLineJudgement: { type: KaraokeLineJudgement; key: number } | null;
  completedScore: KaraokeScoreSummary | null;
  showScorecard: boolean;

  // Actions
  initKaraokeTrackWatcher: () => void;
  openKaraoke: () => Promise<void>;
  closeKaraoke: (keepAudioActive?: boolean) => Promise<void>;
  toggleKaraoke: () => Promise<void>;
  setSongbookOpen: (open: boolean) => void;
  toggleSongbook: () => void;
  setSongbookTab: (tab: 'picker' | 'queue' | 'library' | 'recordings') => void;
  setKaraokeSearchQuery: (q: string) => void;
  singTrackNow: (track: Track, contextList?: Track[]) => Promise<void>;
  queueTrackForKaraoke: (track: Track) => void;

  setVocalLevel: (level: number) => void;
  setPitchSemitones: (semitones: number) => Promise<void>;
  applyHdPitch: () => Promise<void>;
  setTempoRate: (rate: number) => void;
  setPitchLaneMode: (mode: KaraokePitchLaneMode) => void;
  setOctaveSmart: (enabled: boolean) => void;
  cycleFontScale: () => void;
  toggleMvBackdrop: () => Promise<void>;

  loadBeatsForCurrentTrack: (force?: boolean) => Promise<void>;
  selectBeat: (beat: KaraokeBeatCandidate | null) => Promise<void>;
  downloadBeatCandidate: (beat: KaraokeBeatCandidate) => Promise<void>;

  refreshMicDevices: () => Promise<void>;
  probeMicDevices: () => Promise<void>;
  enableMic: (deviceId?: string) => Promise<void>;
  disableMic: () => void;
  selectMicDevice: (deviceId: string) => Promise<void>;
  checkAiStatus: () => Promise<KaraokeAiStatus | null>;
  runAiSeparationForCurrentTrack: (force?: boolean) => Promise<void>;
  setMicGain: (gain: number) => void;
  setMonitorEnabled: (enabled: boolean) => void;
  setEchoLevel: (level: number) => void;
  setReverbLevel: (level: number) => void;
  setReverbPreset: (preset: KaraokeReverbPreset) => void;

  toggleRecording: () => Promise<void>;
  loadRecordings: () => Promise<void>;

  pushLiveScoreSnapshot: (snap: {
    score: number;
    grade: KaraokeGrade;
    combo: number;
    pitchAccuracyPct: number;
    rhythmCoveragePct: number;
    scoredFrames: number;
    emittedLineJudgement?: KaraokeLineJudgement;
  }) => void;
  resetScore: () => void;
  openScorecard: () => void;
  dismissScorecard: () => void;
  replayCurrentTrackKaraoke: () => Promise<void>;
}

let watcherInitialized = false;
let contourReqId = 0;
let aiReqId = 0;
let beatSwitchReqId = 0;
let mvBackdropReqId = 0;
let recordingTimer: ReturnType<typeof setInterval> | null = null;
let lastPlaybackProgress = { trackId: '', currentMs: 0, durationMs: 0 };

async function waitForOriginalTrackUrl(trackId: string): Promise<string | null> {
  let sourceUrl = audioEngine.getActiveTrackOriginalUrl(trackId);
  for (let i = 0; i < 45 && !sourceUrl; i++) {
    if (usePlayerStore.getState().currentTrack?.id !== trackId) return null;
    await new Promise((r) => setTimeout(r, 300));
    sourceUrl = audioEngine.getActiveTrackOriginalUrl(trackId);
  }
  return sourceUrl;
}

async function waitAndExtractPitchContour(track: Track): Promise<void> {
  const reqId = ++contourReqId;
  useKaraokeStore.setState({ pitchContourLoading: true, pitchContour: null });

  const sourceUrl = await waitForOriginalTrackUrl(track.id);
  if (
    !sourceUrl ||
    reqId !== contourReqId ||
    usePlayerStore.getState().currentTrack?.id !== track.id ||
    !window.aetherAPI?.extractKaraokePitchContour
  ) {
    if (reqId === contourReqId) {
      useKaraokeStore.setState({ pitchContourLoading: false });
    }
    return;
  }

  try {
    const contour = await window.aetherAPI.extractKaraokePitchContour(track, sourceUrl);
    if (reqId !== contourReqId || usePlayerStore.getState().currentTrack?.id !== track.id) return;
    useKaraokeStore.setState({ pitchContour: contour, pitchContourLoading: false });
  } catch {
    if (reqId === contourReqId) {
      useKaraokeStore.setState({ pitchContourLoading: false });
    }
  }
}

export const useKaraokeStore = create<KaraokeStoreState>((set, get) => ({
  isOpen: false,
  keepAudioActiveWhenClosed: false,

  songbookOpen: true,
  songbookTab: 'picker',
  karaokeSearchQuery: '',

  vocalLevel: 1,
  preferredVocalLevel: 0,
  audioSourceMode: 'vocal-remover',
  beatCandidates: [],
  beatsLoading: false,
  beatsError: null,
  activeBeat: null,
  beatSwitching: false,

  aiStatus: null,
  aiSeparating: false,
  aiProgress: 0,
  aiStageMessage: '',
  aiError: null,
  aiStemsActive: false,
  aiStemsTrackId: null,
  aiInstrumentalUrl: null,
  aiVocalsUrl: null,

  pitchSemitones: 0,
  hdPitchRendering: false,
  hdPitchActiveForKey: null,
  tempoRate: 1,

  pitchContour: null,
  pitchContourLoading: false,
  pitchLaneMode: 'relative',
  octaveSmart: true,
  fontScale: 'lg',

  mvBackdropEnabled: false,
  mvBackdropStream: null,
  mvBackdropLoading: false,

  micEnabled: false,
  micStarting: false,
  micError: null,
  micDevices: [],
  selectedMicId: 'default',
  activeMicLabel: '',
  micGain: 1.05,
  monitorEnabled: false,
  echoLevel: 0.25,
  reverbLevel: 0.35,
  reverbPreset: 'karaoke',
  isRecording: false,
  recordingSec: 0,
  savingRecording: false,
  recordings: [],

  liveScore: 0,
  liveGrade: 'S',
  liveCombo: 0,
  livePitchPct: 0,
  liveCoveragePct: 0,
  liveScoredFrames: 0,
  lastLineJudgement: null,
  completedScore: null,
  showScorecard: false,

  initKaraokeTrackWatcher: () => {
    if (watcherInitialized) return;
    watcherInitialized = true;

    const savedMicId = usePlayerStore.getState().settings.karaokeMicDeviceId;
    const savedMicLabel = usePlayerStore.getState().settings.karaokeMicLabel;
    if (savedMicId) {
      set({ selectedMicId: savedMicId, activeMicLabel: savedMicLabel || '' });
    }

    window.aetherAPI?.onKaraokeAiProgress?.((ev) => {
      const curId = usePlayerStore.getState().currentTrack?.id;
      if (curId && ev.trackId === curId) {
        set({
          aiProgress: ev.progress,
          aiStageMessage: ev.message,
        });
      }
    });

    void get().checkAiStatus();

    audioEngine.subscribeTime((snap) => {
      const curTrack = usePlayerStore.getState().currentTrack;
      if (!curTrack) return;
      if (snap.durationMs > 0) {
        lastPlaybackProgress = {
          trackId: curTrack.id,
          currentMs: snap.currentTimeMs,
          durationMs: snap.durationMs,
        };
      }
    });

    usePlayerStore.subscribe((state, prevState) => {
      if (
        state.settings.karaokeMicDeviceId &&
        state.settings.karaokeMicDeviceId !== get().selectedMicId &&
        !get().micEnabled
      ) {
        set({
          selectedMicId: state.settings.karaokeMicDeviceId,
          activeMicLabel: state.settings.karaokeMicLabel || '',
        });
      }

      const nextId = state.currentTrack?.id;
      const prevTrack = prevState.currentTrack;
      const prevId = prevTrack?.id;

      if (nextId === prevId) return;

      const k = get();
      if (
        k.isOpen &&
        prevTrack &&
        lastPlaybackProgress.trackId === prevTrack.id &&
        lastPlaybackProgress.durationMs > 20_000 &&
        lastPlaybackProgress.currentMs >= lastPlaybackProgress.durationMs * 0.9 &&
        karaokeScoringSession.getSummary(prevTrack).scoredFrames >= 12
      ) {
        const summary = karaokeScoringSession.getSummary(prevTrack);
        set({ completedScore: summary, showScorecard: true });
        if (state.currentTrack) {
          setTimeout(() => {
            if (useKaraokeStore.getState().showScorecard && usePlayerStore.getState().isPlaying) {
              void usePlayerStore.getState().togglePlayPause();
            }
          }, 160);
        }
      }

      if (k.isRecording) {
        void get().toggleRecording();
      }

      contourReqId++;
      aiReqId++;
      beatSwitchReqId++;
      mvBackdropReqId++;
      karaokeScoringSession.reset();
      void window.aetherAPI?.cancelKaraokeAiSeparation?.();

      audioEngine.clearKaraokeDualStems();
      audioEngine.setKaraokeTempo(1);
      void audioEngine.setKaraokePitchSemitones(0, state.mediaPort);

      const keepAudio = k.isOpen || k.keepAudioActiveWhenClosed;
      const nextVocal = keepAudio ? k.preferredVocalLevel : 1;
      audioEngine.setKaraokeVocalLevel(nextVocal);

      set({
        vocalLevel: nextVocal,
        audioSourceMode: 'vocal-remover',
        beatCandidates: [],
        beatsLoading: false,
        beatsError: null,
        activeBeat: null,
        beatSwitching: false,
        aiSeparating: false,
        aiProgress: 0,
        aiStageMessage: '',
        aiError: null,
        aiStemsActive: false,
        aiStemsTrackId: null,
        aiInstrumentalUrl: null,
        aiVocalsUrl: null,
        pitchSemitones: 0,
        hdPitchRendering: false,
        hdPitchActiveForKey: null,
        tempoRate: 1,
        pitchContour: null,
        pitchContourLoading: false,
        mvBackdropStream: null,
        mvBackdropLoading: false,
        liveScore: 0,
        liveGrade: 'S',
        liveCombo: 0,
        livePitchPct: 0,
        liveCoveragePct: 0,
        liveScoredFrames: 0,
        lastLineJudgement: null,
      });

      if (k.isOpen && state.currentTrack) {
        const trackForAi = state.currentTrack;
        const autoAi = state.settings.karaokeAutoAiSeparate !== false;
        void (async () => {
          const status = get().aiStatus ?? (autoAi ? await get().checkAiStatus() : null);
          const cur = usePlayerStore.getState().currentTrack;
          if (!cur || cur.id !== trackForAi.id || !get().isOpen) return;
          if (status?.available && autoAi) {
            void get().runAiSeparationForCurrentTrack(false);
          } else {
            void waitAndExtractPitchContour(trackForAi);
          }
        })();
      }
    });
  },

  openKaraoke: async () => {
    const pState = usePlayerStore.getState();
    const track = pState.currentTrack;

    audioEngine.setKaraokeSuspendCrossfade(true);

    const k = get();
    const targetVocal = k.activeBeat ? 1 : k.preferredVocalLevel;
    audioEngine.setKaraokeVocalLevel(k.activeBeat ? 1 : targetVocal);

    const savedMicId = pState.settings.karaokeMicDeviceId || k.selectedMicId || 'default';
    set({
      isOpen: true,
      vocalLevel: k.activeBeat ? 1 : targetVocal,
      showScorecard: false,
      songbookOpen: true,
      selectedMicId: savedMicId,
    });

    void get().loadRecordings();
    void get().refreshMicDevices();
    const status = k.aiStatus ?? (await get().checkAiStatus());

    if (track) {
      const autoAi = pState.settings.karaokeAutoAiSeparate !== false;
      if (status?.available && autoAi && get().aiStemsTrackId !== track.id) {
        void get().runAiSeparationForCurrentTrack(false);
      } else if (!get().pitchContour || get().pitchContour?.trackId !== track.id) {
        void waitAndExtractPitchContour(track);
      }
    }
  },

  closeKaraoke: async (keepAudioActive = false) => {
    const k = get();
    if (k.isRecording) {
      await get().toggleRecording();
    }
    if (k.micEnabled) {
      micStudioEngine.stopMic();
    }

    if (!keepAudioActive) {
      aiReqId++;
      contourReqId++;
      void window.aetherAPI?.cancelKaraokeAiSeparation?.();
      audioEngine.setKaraokeSuspendCrossfade(false);
      audioEngine.clearKaraokeDualStems();
      audioEngine.setKaraokeVocalLevel(1);
      audioEngine.setKaraokeTempo(1);
      await audioEngine.setKaraokePitchSemitones(0, usePlayerStore.getState().mediaPort);
      if (k.activeBeat || k.aiStemsActive || k.hdPitchActiveForKey !== null) {
        const curId = usePlayerStore.getState().currentTrack?.id;
        await audioEngine.setKaraokeAlternateSource(null, curId);
      }
      set({
        isOpen: false,
        keepAudioActiveWhenClosed: false,
        micEnabled: false,
        vocalLevel: 1,
        activeBeat: null,
        aiStemsActive: false,
        aiStemsTrackId: null,
        aiInstrumentalUrl: null,
        aiVocalsUrl: null,
        aiSeparating: false,
        audioSourceMode: 'vocal-remover',
        pitchSemitones: 0,
        hdPitchActiveForKey: null,
        tempoRate: 1,
        mvBackdropEnabled: false,
        showScorecard: false,
      });
    } else {
      set({
        isOpen: false,
        keepAudioActiveWhenClosed: true,
        micEnabled: false,
        showScorecard: false,
      });
    }
  },

  toggleKaraoke: async () => {
    if (get().isOpen) {
      await get().closeKaraoke(false);
    } else {
      await get().openKaraoke();
    }
  },

  setSongbookOpen: (open) => set({ songbookOpen: open }),
  toggleSongbook: () => set((s) => ({ songbookOpen: !s.songbookOpen })),
  setSongbookTab: (tab) => set({ songbookTab: tab }),
  setKaraokeSearchQuery: (q) => set({ karaokeSearchQuery: q }),

  singTrackNow: async (track, contextList) => {
    const k = get();
    audioEngine.setKaraokeVocalLevel(k.preferredVocalLevel);
    await usePlayerStore
      .getState()
      .playTrack(track, contextList, { contextName: 'Karaoke Songbook' });
  },

  queueTrackForKaraoke: (track) => {
    usePlayerStore.getState().addToQueue(track);
  },

  setVocalLevel: (level) => {
    const clamped = Math.max(0, Math.min(1, Number(level.toFixed(2))));
    if (!get().activeBeat) {
      audioEngine.setKaraokeVocalLevel(clamped);
    }
    set({ vocalLevel: clamped, preferredVocalLevel: clamped });
  },

  checkAiStatus: async () => {
    if (!window.aetherAPI?.getKaraokeAiStatus) return null;
    try {
      const status = await window.aetherAPI.getKaraokeAiStatus();
      set({ aiStatus: status });
      return status;
    } catch {
      return null;
    }
  },

  runAiSeparationForCurrentTrack: async (force = false) => {
    const track = usePlayerStore.getState().currentTrack;
    if (!track || !window.aetherAPI?.separateKaraokeAiStems) return;

    const k = get();
    if (!force && k.aiStemsTrackId === track.id && k.aiInstrumentalUrl && k.aiVocalsUrl) {
      const applied = await audioEngine.setKaraokeDualStems(
        track.id,
        k.aiInstrumentalUrl,
        k.aiVocalsUrl,
        k.preferredVocalLevel
      );
      if (!applied || usePlayerStore.getState().currentTrack?.id !== track.id) return;
      set({
        activeBeat: null,
        aiStemsActive: true,
        audioSourceMode: 'ai-stems',
      });
      return;
    }

    const reqId = ++aiReqId;
    set({
      aiSeparating: true,
      aiProgress: 4,
      aiStageMessage: usePlayerStore.getState().t().karaoke.aiPreparing,
      aiError: null,
      pitchContourLoading: true,
    });

    const sourceUrl = await waitForOriginalTrackUrl(track.id);
    if (!sourceUrl || reqId !== aiReqId || usePlayerStore.getState().currentTrack?.id !== track.id) {
      if (reqId === aiReqId) {
        set({ aiSeparating: false, pitchContourLoading: false });
      }
      return;
    }

    try {
      const res = await window.aetherAPI.separateKaraokeAiStems(track, sourceUrl, force);
      if (
        reqId !== aiReqId ||
        usePlayerStore.getState().currentTrack?.id !== track.id ||
        !get().isOpen
      ) {
        if (reqId === aiReqId) set({ aiSeparating: false, pitchContourLoading: false });
        return;
      }

      const applied = await audioEngine.setKaraokeDualStems(
        track.id,
        res.instrumentalUrl,
        res.vocalsUrl,
        get().preferredVocalLevel
      );
      if (
        !applied ||
        reqId !== aiReqId ||
        usePlayerStore.getState().currentTrack?.id !== track.id ||
        !get().isOpen
      ) {
        if (reqId === aiReqId) set({ aiSeparating: false, pitchContourLoading: false });
        return;
      }

      set({
        aiSeparating: false,
        aiProgress: 100,
        aiStageMessage: '',
        aiError: null,
        aiStemsActive: true,
        aiStemsTrackId: track.id,
        aiInstrumentalUrl: res.instrumentalUrl,
        aiVocalsUrl: res.vocalsUrl,
        activeBeat: null,
        audioSourceMode: 'ai-stems',
        pitchContour: res.pitchContour,
        pitchContourLoading: false,
      });

      const tKara = usePlayerStore.getState().t().karaoke;
      usePlayerStore.getState().showToast(
        res.cached
          ? tKara.aiLoadedCached
          : tKara.aiSeparatedDone.replace('{sec}', res.elapsedSec.toFixed(1))
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI separation failed';
      const isCancelledOrMismatch =
        msg.includes('AI_CANCELLED') || msg.includes('AI_TRACK_MISMATCH');
      if (
        reqId !== aiReqId ||
        usePlayerStore.getState().currentTrack?.id !== track.id ||
        !get().isOpen ||
        isCancelledOrMismatch
      ) {
        if (reqId === aiReqId) {
          set({ aiSeparating: false, aiProgress: 0, aiStageMessage: '', pitchContourLoading: false });
        }
        return;
      }
      set({
        aiSeparating: false,
        aiProgress: 0,
        aiStageMessage: '',
        aiError: msg,
        pitchContourLoading: false,
      });
      // Gracefully fall back to DSP pitch extraction on non-AI path
      void waitAndExtractPitchContour(track);
    }
  },

  setPitchSemitones: async (semitones) => {
    const clamped = Math.max(-6, Math.min(6, Math.round(semitones)));
    const mediaPort = usePlayerStore.getState().mediaPort;
    const prevHdKey = get().hdPitchActiveForKey;

    set({ pitchSemitones: clamped, hdPitchActiveForKey: null });

    if (prevHdKey !== null) {
      const k = get();
      const trackId = usePlayerStore.getState().currentTrack?.id;
      if (trackId && k.aiStemsTrackId === trackId && k.aiInstrumentalUrl && k.aiVocalsUrl && !k.activeBeat) {
        const applied = await audioEngine.setKaraokeDualStems(
          trackId,
          k.aiInstrumentalUrl,
          k.aiVocalsUrl,
          k.preferredVocalLevel
        );
        if (applied && usePlayerStore.getState().currentTrack?.id === trackId) {
          set({ aiStemsActive: true, audioSourceMode: 'ai-stems' });
        }
      } else if (trackId) {
        await audioEngine.setKaraokeAlternateSource(null, trackId);
        const activeBeat = k.activeBeat;
        if (activeBeat && window.aetherAPI?.resolveKaraokeBeatStream) {
          const res = await window.aetherAPI.resolveKaraokeBeatStream(
            activeBeat.youtubeId,
            activeBeat.title
          );
          if (usePlayerStore.getState().currentTrack?.id !== trackId) return;
          await audioEngine.setKaraokeAlternateSource(res.url, trackId);
        }
        if (usePlayerStore.getState().currentTrack?.id === trackId) {
          set({ audioSourceMode: activeBeat ? 'beat' : 'vocal-remover' });
        }
      }
    }

    await audioEngine.setKaraokePitchSemitones(clamped, mediaPort);
  },

  applyHdPitch: async () => {
    const k = get();
    const track = usePlayerStore.getState().currentTrack;
    const mediaPort = usePlayerStore.getState().mediaPort;
    if (!track || k.pitchSemitones === 0 || !window.aetherAPI?.renderKaraokeHdPitch) return;

    let baseUrl = k.aiStemsActive && k.aiInstrumentalUrl ? k.aiInstrumentalUrl : audioEngine.getActiveTrackOriginalUrl(track.id);
    if (k.activeBeat && window.aetherAPI.resolveKaraokeBeatStream) {
      try {
        const beatRes = await window.aetherAPI.resolveKaraokeBeatStream(
          k.activeBeat.youtubeId,
          k.activeBeat.title
        );
        baseUrl = beatRes.url;
      } catch {
        // Fallback to active URL
      }
    }
    if (!baseUrl) return;

    const targetKey = k.pitchSemitones;
    set({ hdPitchRendering: true });
    try {
      const rendered = await window.aetherAPI.renderKaraokeHdPitch(baseUrl, track.id, targetKey);
      if (get().pitchSemitones !== targetKey || usePlayerStore.getState().currentTrack?.id !== track.id) {
        set({ hdPitchRendering: false });
        return;
      }
      audioEngine.clearKaraokeDualStems();
      await audioEngine.setKaraokePitchSemitones(0, mediaPort);
      const swapped = await audioEngine.setKaraokeAlternateSource(rendered.url, track.id);
      if (!swapped || usePlayerStore.getState().currentTrack?.id !== track.id) {
        set({ hdPitchRendering: false });
        return;
      }
      set({
        hdPitchRendering: false,
        hdPitchActiveForKey: targetKey,
        aiStemsActive: false,
        audioSourceMode: 'hd-pitch',
      });
      usePlayerStore.getState().showToast(usePlayerStore.getState().t().karaoke.hdPitchReady);
    } catch (err) {
      set({ hdPitchRendering: false });
      const msg = err instanceof Error ? err.message : 'HD Pitch failed';
      usePlayerStore.getState().showToast(msg);
    }
  },

  setTempoRate: (rate) => {
    const clamped = Math.max(0.8, Math.min(1.2, Number(rate.toFixed(2))));
    audioEngine.setKaraokeTempo(clamped);
    set({ tempoRate: clamped });
  },

  setPitchLaneMode: (mode) => set({ pitchLaneMode: mode }),
  setOctaveSmart: (enabled) => set({ octaveSmart: enabled }),
  cycleFontScale: () =>
    set((s) => ({
      fontScale:
        s.fontScale === 'sm'
          ? 'md'
          : s.fontScale === 'md'
            ? 'lg'
            : s.fontScale === 'lg'
              ? 'xl'
              : 'sm',
    })),

  toggleMvBackdrop: async () => {
    const k = get();
    if (k.mvBackdropEnabled) {
      mvBackdropReqId++;
      set({ mvBackdropEnabled: false, mvBackdropLoading: false });
      return;
    }

    const mv = usePlayerStore.getState().currentMv;
    if (!mv) return;
    if (k.mvBackdropStream) {
      set({ mvBackdropEnabled: true });
      return;
    }

    const reqId = ++mvBackdropReqId;
    set({ mvBackdropEnabled: true, mvBackdropLoading: true });
    try {
      const stream = await window.aetherAPI.resolveMvStream(mv.youtubeId);
      if (reqId === mvBackdropReqId) {
        set({ mvBackdropStream: stream, mvBackdropLoading: false });
      }
    } catch {
      if (reqId === mvBackdropReqId) {
        set({ mvBackdropEnabled: false, mvBackdropLoading: false });
      }
    }
  },

  loadBeatsForCurrentTrack: async (force = false) => {
    const track = usePlayerStore.getState().currentTrack;
    if (!track || !window.aetherAPI?.searchKaraokeBeats) return;
    const k = get();
    if (!force && k.beatCandidates.length > 0) return;

    set({ beatsLoading: true, beatsError: null });
    try {
      const list = await window.aetherAPI.searchKaraokeBeats(track);
      if (usePlayerStore.getState().currentTrack?.id !== track.id) return;
      set({
        beatCandidates: list,
        beatsLoading: false,
        beatsError: list.length === 0 ? usePlayerStore.getState().t().karaoke.noBeatsFound : null,
      });
    } catch (err) {
      set({
        beatsLoading: false,
        beatsError: err instanceof Error ? err.message : 'Unable to search beats',
      });
    }
  },

  selectBeat: async (beat) => {
    const track = usePlayerStore.getState().currentTrack;
    if (!track) return;
    const reqId = ++beatSwitchReqId;

    if (!beat) {
      set({ beatSwitching: true });
      try {
        const k = get();
        if (k.aiStemsTrackId === track.id && k.aiInstrumentalUrl && k.aiVocalsUrl) {
          const applied = await audioEngine.setKaraokeDualStems(
            track.id,
            k.aiInstrumentalUrl,
            k.aiVocalsUrl,
            k.preferredVocalLevel
          );
          if (!applied || reqId !== beatSwitchReqId || usePlayerStore.getState().currentTrack?.id !== track.id) return;
          set({
            activeBeat: null,
            aiStemsActive: true,
            audioSourceMode: 'ai-stems',
            vocalLevel: k.preferredVocalLevel,
            hdPitchActiveForKey: null,
            beatSwitching: false,
          });
        } else {
          audioEngine.clearKaraokeDualStems();
          await audioEngine.setKaraokeAlternateSource(null, track.id);
          if (reqId !== beatSwitchReqId || usePlayerStore.getState().currentTrack?.id !== track.id) return;
          const restoreVocal = get().preferredVocalLevel;
          audioEngine.setKaraokeVocalLevel(restoreVocal);
          set({
            activeBeat: null,
            aiStemsActive: false,
            audioSourceMode: 'vocal-remover',
            vocalLevel: restoreVocal,
            hdPitchActiveForKey: null,
            beatSwitching: false,
          });
        }
      } catch {
        if (reqId === beatSwitchReqId) set({ beatSwitching: false });
      }
      return;
    }

    set({ beatSwitching: true });
    try {
      const res = await window.aetherAPI.resolveKaraokeBeatStream(beat.youtubeId, beat.title);
      if (reqId !== beatSwitchReqId || usePlayerStore.getState().currentTrack?.id !== track.id) {
        return;
      }
      audioEngine.clearKaraokeDualStems();
      // Disable Mid/Side vocal suppression on authentic YouTube beats to keep full stereo punch
      audioEngine.setKaraokeVocalLevel(1);
      const swapped = await audioEngine.setKaraokeAlternateSource(res.url, track.id);
      if (!swapped || reqId !== beatSwitchReqId || usePlayerStore.getState().currentTrack?.id !== track.id) return;

      set({
        activeBeat: beat,
        aiStemsActive: false,
        audioSourceMode: 'beat',
        hdPitchActiveForKey: null,
        beatSwitching: false,
      });
      usePlayerStore
        .getState()
        .showToast(usePlayerStore.getState().t().karaoke.beatLoaded.replace('{title}', beat.title));
    } catch (err) {
      if (reqId === beatSwitchReqId) {
        set({ beatSwitching: false });
        usePlayerStore
          .getState()
          .showToast(err instanceof Error ? err.message : 'Unable to load beat');
      }
    }
  },

  downloadBeatCandidate: async (beat) => {
    const cur = usePlayerStore.getState().currentTrack;
    const synthetic: Track = {
      id: `beat_${beat.youtubeId}`,
      title: beat.title,
      artist: cur?.artist || beat.channel,
      album: 'Karaoke Beats',
      duration: beat.duration || cur?.duration || 210,
      coverUrl: cur?.coverUrl || beat.thumbnailUrl,
      youtubeId: beat.youtubeId,
      sourceUrl: `https://www.youtube.com/watch?v=${beat.youtubeId}`,
      sourceType: 'youtube',
    };
    await usePlayerStore.getState().enqueueDownloads([synthetic], 'Karaoke Beats');
    usePlayerStore.getState().showToast(usePlayerStore.getState().t().karaoke.beatQueuedDownload);
  },

  refreshMicDevices: async () => {
    try {
      const devices = await micStudioEngine.listInputDevices();
      const selId = get().selectedMicId;
      const found = devices.find((d) => d.deviceId === selId);
      set({
        micDevices: devices,
        ...(found?.label ? { activeMicLabel: found.label } : {}),
      });
    } catch {
      // Ignore enumerate failure
    }
  },

  probeMicDevices: async () => {
    try {
      const devices = await micStudioEngine.probeAndListInputDevices();
      const selId = get().selectedMicId;
      const found = devices.find((d) => d.deviceId === selId);
      set({
        micDevices: devices,
        ...(found?.label ? { activeMicLabel: found.label } : {}),
      });
    } catch {
      // Ignore probe failure
    }
  },

  enableMic: async (deviceId) => {
    const targetId = deviceId ?? get().selectedMicId;
    set({ micStarting: true, micError: null });
    try {
      await micStudioEngine.startMic(targetId, audioEngine.getSharedAudioContext());
      const k = get();
      micStudioEngine.setMicGain(k.micGain);
      micStudioEngine.setMonitorEnabled(k.monitorEnabled);
      micStudioEngine.setEchoLevel(k.echoLevel);
      micStudioEngine.setReverbLevel(k.reverbLevel);
      micStudioEngine.setReverbPreset(k.reverbPreset);
      const label = micStudioEngine.getActiveDeviceLabel();
      set({
        micEnabled: true,
        micStarting: false,
        micError: null,
        selectedMicId: targetId,
        activeMicLabel: label,
      });
      void get().refreshMicDevices();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : usePlayerStore.getState().t().karaoke.micPermissionErr;
      set({ micEnabled: false, micStarting: false, micError: msg });
    }
  },

  disableMic: () => {
    if (get().isRecording) {
      void get().toggleRecording();
    }
    micStudioEngine.stopMic();
    set({ micEnabled: false });
  },

  selectMicDevice: async (deviceId) => {
    const dev = get().micDevices.find((d) => d.deviceId === deviceId);
    const devLabel = dev?.label || '';
    set({ selectedMicId: deviceId, ...(devLabel ? { activeMicLabel: devLabel } : {}) });
    void window.aetherAPI?.updateSettings?.({
      karaokeMicDeviceId: deviceId,
      karaokeMicLabel: devLabel,
    });
    if (get().micEnabled) {
      await get().enableMic(deviceId);
    }
  },

  setMicGain: (gain) => {
    const clamped = Math.max(0, Math.min(2, gain));
    micStudioEngine.setMicGain(clamped);
    set({ micGain: clamped });
  },

  setMonitorEnabled: (enabled) => {
    micStudioEngine.setMonitorEnabled(enabled);
    set({ monitorEnabled: enabled });
  },

  setEchoLevel: (level) => {
    const clamped = Math.max(0, Math.min(1, level));
    micStudioEngine.setEchoLevel(clamped);
    set({ echoLevel: clamped });
  },

  setReverbLevel: (level) => {
    const clamped = Math.max(0, Math.min(1, level));
    micStudioEngine.setReverbLevel(clamped);
    set({ reverbLevel: clamped });
  },

  setReverbPreset: (preset) => {
    micStudioEngine.setReverbPreset(preset);
    set({ reverbPreset: preset });
  },

  toggleRecording: async () => {
    const k = get();
    const track = usePlayerStore.getState().currentTrack;
    if (!track) return;

    if (!k.isRecording) {
      if (!k.micEnabled) {
        await get().enableMic();
        if (!get().micEnabled) return;
      }
      const musicNode = audioEngine.getMasterPostEqNode();
      const musicStream = audioEngine.getMasterRecordStream();
      micStudioEngine.startRecording(musicNode, musicStream);
      if (recordingTimer) clearInterval(recordingTimer);
      set({ isRecording: true, recordingSec: 0 });
      recordingTimer = setInterval(() => {
        set((s) => ({ recordingSec: s.recordingSec + 1 }));
      }, 1000);
      return;
    }

    if (recordingTimer) {
      clearInterval(recordingTimer);
      recordingTimer = null;
    }
    set({ isRecording: false, savingRecording: true });

    try {
      const captured = await micStudioEngine.stopRecording();
      if (!captured || !window.aetherAPI?.saveKaraokeRecording) {
        set({ savingRecording: false, recordingSec: 0 });
        return;
      }

      const summary = karaokeScoringSession.getSummary(track);
      const item = await window.aetherAPI.saveKaraokeRecording({
        audioBytes: captured.bytes,
        trackId: track.id,
        title: track.title,
        artist: track.artist,
        coverUrl: track.coverUrl,
        durationSec: captured.durationSec,
        score: summary.scoredFrames >= 8 ? summary.totalScore : undefined,
        grade: summary.scoredFrames >= 8 ? summary.grade : undefined,
      });

      set((s) => ({
        savingRecording: false,
        recordingSec: 0,
        recordings: [item, ...s.recordings.filter((r) => r.id !== item.id)],
      }));
      usePlayerStore.getState().showToast(usePlayerStore.getState().t().karaoke.recordingSaved);
    } catch (err) {
      set({ savingRecording: false, recordingSec: 0 });
      const rawMsg = err instanceof Error ? err.message : 'Unable to save recording';
      const friendly =
        rawMsg === 'RECORDING_TOO_SHORT'
          ? usePlayerStore.getState().t().karaoke.recordingTooShort
          : rawMsg;
      usePlayerStore.getState().showToast(friendly);
    }
  },

  loadRecordings: async () => {
    if (!window.aetherAPI?.listKaraokeRecordings) return;
    try {
      const list = await window.aetherAPI.listKaraokeRecordings();
      set({ recordings: list });
    } catch {
      // Ignore
    }
  },

  pushLiveScoreSnapshot: (snap) => {
    set((s) => ({
      liveScore: snap.score,
      liveGrade: snap.grade,
      liveCombo: snap.combo,
      livePitchPct: snap.pitchAccuracyPct,
      liveCoveragePct: snap.rhythmCoveragePct,
      liveScoredFrames: snap.scoredFrames,
      lastLineJudgement: snap.emittedLineJudgement
        ? { type: snap.emittedLineJudgement, key: Date.now() }
        : s.lastLineJudgement,
    }));
  },

  resetScore: () => {
    karaokeScoringSession.reset();
    set({
      liveScore: 0,
      liveGrade: 'S',
      liveCombo: 0,
      livePitchPct: 0,
      liveCoveragePct: 0,
      liveScoredFrames: 0,
      lastLineJudgement: null,
      completedScore: null,
      showScorecard: false,
    });
  },

  openScorecard: () => {
    const track = usePlayerStore.getState().currentTrack;
    if (!track) return;
    const summary = karaokeScoringSession.getSummary(track);
    set({ completedScore: summary, showScorecard: true });
  },

  dismissScorecard: () => set({ showScorecard: false }),

  replayCurrentTrackKaraoke: async () => {
    const scoreTargetId = get().completedScore?.trackId;
    const pState = usePlayerStore.getState();
    get().resetScore();

    if (scoreTargetId && pState.currentTrack?.id !== scoreTargetId) {
      const target =
        pState.playHistory.find((t) => t.id === scoreTargetId) ??
        pState.originalContextQueue.find((t) => t.id === scoreTargetId);
      if (target) {
        await pState.playTrack(target, undefined, { skipHistoryPush: true });
        return;
      }
    }

    audioEngine.seek(0);
    await audioEngine.setPlaying(true);
  },
}));
