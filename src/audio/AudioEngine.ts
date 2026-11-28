import { useEffect, useState } from 'react';
import { Track } from '../types/music';
import { PITCH_SHIFTER_WORKLET_CODE } from './pitchShiftWorklet';

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_PRESETS: Record<string, number[]> = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bass: [6.5, 5.5, 4.0, 1.5, 0, -0.5, 0.5, 1.5, 2.0, 2.0],
  vocal: [-2.0, -1.5, -0.5, 1.5, 4.0, 4.5, 3.5, 1.5, 0.5, 0],
  acoustic: [3.0, 2.5, 1.0, 0.5, 1.5, 2.0, 3.0, 3.5, 3.0, 2.0],
  electronic: [5.5, 4.5, 1.5, 0, -1.5, 1.0, 2.5, 4.0, 5.0, 5.5],
  hifi: [3.5, 2.5, 0.5, -0.5, 0, 1.0, 2.5, 4.0, 4.5, 5.0],
  latenight: [2.5, 2.0, 1.0, 0, 1.5, 2.0, 1.0, -1.0, -2.5, -3.5],
};

export interface PlaybackTimeSnapshot {
  currentTimeMs: number;
  durationMs: number;
}

type TimeListener = (snap: PlaybackTimeSnapshot) => void;

interface Deck {
  audio: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  trackId: string | null;
}

class DualDeckAudioEngine {
  private ctx: AudioContext | null = null;
  private deckA: Deck | null = null;
  private deckB: Deck | null = null;
  private activeKey: 'A' | 'B' = 'A';
  private masterGain: GainNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private analyser: AnalyserNode | null = null;

  // Additive Karaoke DSP graph (100% bypassed when vocalLevel=1 and pitchSemitones=0)
  private karaokeInput: GainNode | null = null;
  private karaokeOut: GainNode | null = null;
  private karaokeDryGain: GainNode | null = null;
  private karaokeWetGain: GainNode | null = null;
  private pitchDryGain: GainNode | null = null;
  private pitchWetGain: GainNode | null = null;
  private pitchWorkletNode: AudioWorkletNode | null = null;
  private pitchWorkletPromise: Promise<boolean> | null = null;
  private refVocalAnalyser: AnalyserNode | null = null;
  private recordDest: MediaStreamAudioDestinationNode | null = null;
  private karaokeVocalAudio: HTMLAudioElement | null = null;
  private karaokeVocalSource: MediaElementAudioSourceNode | null = null;
  private karaokeVocalGain: GainNode | null = null;
  private dualStemActive = false;
  private dualStemTrackId: string | null = null;
  private lastVocalSyncAt = 0;

  private karaokeVocalLevel = 1;
  private karaokePitchSemitones = 0;
  private karaokeTempoRate = 1;
  private karaokeSuspendCrossfade = false;
  private activeTrackOriginalUrl: string | null = null;
  private activeTrackOriginalTrackId: string | null = null;
  private karaokeOriginalSrc: string | null = null;

  private eqEnabled = true;
  private eqBands = [...EQ_PRESETS.flat];
  private volume = 0.85;
  private muted = false;
  private crossfadeSeconds = 3;

  private rafId: number | null = null;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private freqScratch: Uint8Array<ArrayBuffer> | null = null;

  private transitionId = 0;
  private isSwitching = false;
  private crossfadeInProgress = false;
  private crossfadeTriggeredForId: string | null = null;
  private currentTrackId: string | null = null;
  private crossfadeTimer: ReturnType<typeof setTimeout> | null = null;
  private seekTimer: ReturnType<typeof setTimeout> | null = null;

  private pendingSeekTargetMs: number | null = null;
  private pendingSeekUntil = 0;
  private lastKnownTrackId: string | null = null;
  private lastKnownTimeMs = 0;
  private pausedSinceMs: number | null = null;

  private timeListeners = new Set<TimeListener>();
  private lastSnapshot: PlaybackTimeSnapshot = { currentTimeMs: 0, durationMs: 0 };

  public onTrackEnded?: () => void;
  public onCrossfadeReady?: () => void;
  public onMediaSessionAction?: (action: 'play' | 'pause' | 'next' | 'prev') => void;
  public onPlaybackError?: (msg: string) => void;
  public onPlayStateChange?: (playing: boolean) => void;

  private ensureContext(): AudioContext {
    if (this.ctx && this.deckA && this.deckB && this.masterGain && this.analyser) {
      return this.ctx;
    }

    const ctx = new AudioContext();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;
    this.masterGain = master;

    const filters: BiquadFilterNode[] = EQ_FREQUENCIES.map((freq, idx) => {
      const f = ctx.createBiquadFilter();
      if (idx === 0) f.type = 'lowshelf';
      else if (idx === EQ_FREQUENCIES.length - 1) f.type = 'highshelf';
      else {
        f.type = 'peaking';
        f.Q.value = 1.4;
      }
      f.frequency.value = freq;
      f.gain.value = this.eqEnabled ? (this.eqBands[idx] ?? 0) : 0;
      return f;
    });
    this.eqFilters = filters;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.82;
    this.analyser = analyser;

    let head: AudioNode = master;
    for (const f of filters) {
      head.connect(f);
      head = f;
    }
    head.connect(analyser);
    analyser.connect(ctx.destination);

    // Karaoke Dual-Band Mid/Side Vocal Suppressor + Pitch Worklet + Silent Reference Vocal Tap
    const kInput = ctx.createGain();
    const kOut = ctx.createGain();
    const kDry = ctx.createGain();
    kDry.gain.value = this.karaokeVocalLevel;
    const kWet = ctx.createGain();
    kWet.gain.value = Math.max(0, 1 - this.karaokeVocalLevel);

    kInput.connect(kDry);
    kDry.connect(kOut);

    const splitter = ctx.createChannelSplitter(2);
    const merger = ctx.createChannelMerger(2);
    kInput.connect(splitter);

    // Mid = 0.5*L + 0.5*R
    const midL = ctx.createGain();
    midL.gain.value = 0.5;
    const midR = ctx.createGain();
    midR.gain.value = 0.5;
    const midSum = ctx.createGain();
    splitter.connect(midL, 0);
    splitter.connect(midR, 1);
    midL.connect(midSum);
    midR.connect(midSum);

    // Preserve centered kick/bass (<180Hz) + gentle top air (>4800Hz) on wet branch
    const midLowpass = ctx.createBiquadFilter();
    midLowpass.type = 'lowpass';
    midLowpass.frequency.value = 180;
    midLowpass.Q.value = 0.707;
    midSum.connect(midLowpass);
    midLowpass.connect(merger, 0, 0);
    midLowpass.connect(merger, 0, 1);

    const midHighpass = ctx.createBiquadFilter();
    midHighpass.type = 'highpass';
    midHighpass.frequency.value = 4800;
    midHighpass.Q.value = 0.707;
    const midHighGain = ctx.createGain();
    midHighGain.gain.value = 0.5;
    midSum.connect(midHighpass);
    midHighpass.connect(midHighGain);
    midHighGain.connect(merger, 0, 0);
    midHighGain.connect(merger, 0, 1);

    // Side = 0.5*L - 0.5*R (cancels centered vocals while preserving stereo instruments)
    const sidePosL = ctx.createGain();
    sidePosL.gain.value = 0.5;
    const sideNegR = ctx.createGain();
    sideNegR.gain.value = -0.5;
    const sideSum = ctx.createGain();
    splitter.connect(sidePosL, 0);
    splitter.connect(sideNegR, 1);
    sidePosL.connect(sideSum);
    sideNegR.connect(sideSum);

    const sideHighpass = ctx.createBiquadFilter();
    sideHighpass.type = 'highpass';
    sideHighpass.frequency.value = 120;
    sideHighpass.Q.value = 0.707;
    sideSum.connect(sideHighpass);

    const sideOutL = ctx.createGain();
    sideOutL.gain.value = 1.25;
    const sideOutR = ctx.createGain();
    sideOutR.gain.value = -1.25;
    sideHighpass.connect(sideOutL);
    sideHighpass.connect(sideOutR);
    sideOutL.connect(merger, 0, 0);
    sideOutR.connect(merger, 0, 1);

    merger.connect(kWet);
    kWet.connect(kOut);

    // Silent reference vocal bandpass -> analyser for realtime fallback pitch tracking
    const refHp = ctx.createBiquadFilter();
    refHp.type = 'highpass';
    refHp.frequency.value = 130;
    const refLp = ctx.createBiquadFilter();
    refLp.type = 'lowpass';
    refLp.frequency.value = 1050;
    const refAnalyser = ctx.createAnalyser();
    refAnalyser.fftSize = 2048;
    midSum.connect(refHp);
    refHp.connect(refLp);
    refLp.connect(refAnalyser);

    const pDry = ctx.createGain();
    pDry.gain.value = 1;
    const pWet = ctx.createGain();
    pWet.gain.value = 0;
    kOut.connect(pDry);
    pDry.connect(master);

    this.karaokeInput = kInput;
    this.karaokeOut = kOut;
    this.karaokeDryGain = kDry;
    this.karaokeWetGain = kWet;
    this.pitchDryGain = pDry;
    this.pitchWetGain = pWet;
    this.refVocalAnalyser = refAnalyser;

    // Companion isolated Vocal Stem audio element (AI HTDemucs Dual-Stem playback)
    const vocAudio = new Audio();
    vocAudio.crossOrigin = 'anonymous';
    vocAudio.preload = 'auto';
    const vocSource = ctx.createMediaElementSource(vocAudio);
    const vocGain = ctx.createGain();
    vocGain.gain.value = 0;
    vocSource.connect(vocGain);
    vocGain.connect(kOut);
    this.karaokeVocalAudio = vocAudio;
    this.karaokeVocalSource = vocSource;
    this.karaokeVocalGain = vocGain;

    const createDeck = (initialGain: number): Deck => {
      const audio = new Audio();
      audio.crossOrigin = 'anonymous';
      audio.preload = 'auto';
      const source = ctx.createMediaElementSource(audio);
      const gain = ctx.createGain();
      gain.gain.value = initialGain;
      source.connect(gain);
      gain.connect(kInput);

      const deck: Deck = { audio, source, gain, trackId: null };

      audio.addEventListener('ended', () => {
        if (
          this.getActiveDeck() === deck &&
          deck.trackId !== null &&
          deck.trackId === this.currentTrackId &&
          !this.crossfadeInProgress
        ) {
          this.onTrackEnded?.();
        }
      });

      audio.addEventListener('error', () => {
        if (
          !this.isSwitching &&
          this.getActiveDeck() === deck &&
          deck.trackId !== null &&
          deck.trackId === this.currentTrackId &&
          Boolean(audio.getAttribute('src'))
        ) {
          this.onPlaybackError?.(audio.error?.message || 'Audio stream playback error');
        }
      });

      audio.addEventListener('play', () => {
        if (
          !this.isSwitching &&
          this.getActiveDeck() === deck &&
          deck.trackId !== null &&
          deck.trackId === this.currentTrackId
        ) {
          this.pausedSinceMs = null;
          this.onPlayStateChange?.(true);
        }
      });

      audio.addEventListener('pause', () => {
        if (
          !this.isSwitching &&
          !audio.ended &&
          this.getActiveDeck() === deck &&
          deck.trackId !== null &&
          deck.trackId === this.currentTrackId
        ) {
          this.pausedSinceMs = Date.now();
          this.onPlayStateChange?.(false);
        }
      });

      audio.addEventListener('seeked', () => {
        if (this.getActiveDeck() === deck && deck.trackId === this.currentTrackId) {
          this.pendingSeekTargetMs = null;
          this.pendingSeekUntil = 0;
          this.samplePlaybackState();
        }
      });

      return deck;
    };

    this.deckA = createDeck(1);
    this.deckB = createDeck(0);
    this.startLoop();
    this.setupMediaSession();

    return ctx;
  }

  private getActiveDeck(): Deck | null {
    return this.activeKey === 'A' ? this.deckA : this.deckB;
  }

  private getStandbyDeck(): Deck | null {
    return this.activeKey === 'A' ? this.deckB : this.deckA;
  }

  private clearTimers(): void {
    if (this.crossfadeTimer) {
      clearTimeout(this.crossfadeTimer);
      this.crossfadeTimer = null;
    }
    if (this.seekTimer) {
      clearTimeout(this.seekTimer);
      this.seekTimer = null;
    }
  }

  private hardStopDeck(deck: Deck | null): void {
    if (!deck) return;
    deck.trackId = null;
    try {
      deck.audio.pause();
      deck.audio.removeAttribute('src');
      deck.audio.load();
    } catch {
      // Ignore deck reset failure
    }
    if (this.ctx) {
      const now = this.ctx.currentTime;
      deck.gain.gain.cancelScheduledValues(now);
      deck.gain.gain.setValueAtTime(0, now);
    } else {
      deck.gain.gain.value = 0;
    }
  }

  private emitSnapshot(next: PlaybackTimeSnapshot, force = false): void {
    if (
      !force &&
      next.currentTimeMs === this.lastSnapshot.currentTimeMs &&
      next.durationMs === this.lastSnapshot.durationMs
    ) {
      return;
    }
    this.lastSnapshot = next;
    for (const fn of this.timeListeners) {
      fn(next);
    }
  }

  public stopAll(): void {
    ++this.transitionId;
    this.isSwitching = false;
    this.clearTimers();
    this.crossfadeInProgress = false;
    this.crossfadeTriggeredForId = null;
    this.pendingSeekTargetMs = null;
    this.pendingSeekUntil = 0;
    this.pausedSinceMs = null;
    this.activeTrackOriginalUrl = null;
    this.activeTrackOriginalTrackId = null;
    this.karaokeOriginalSrc = null;
    this.dualStemTrackId = null;
    this.clearKaraokeDualStems();
    this.hardStopDeck(this.deckA);
    this.hardStopDeck(this.deckB);
    this.emitSnapshot({ currentTimeMs: 0, durationMs: 0 }, true);
  }

  public setPendingTrack(trackId: string, keepOutgoingPlaying: boolean): void {
    this.currentTrackId = trackId;
    this.crossfadeTriggeredForId = null;
    this.pendingSeekTargetMs = null;
    this.pendingSeekUntil = 0;
    this.pausedSinceMs = null;
    // Always clear previous track's source references & vocal stem immediately to prevent cross-track bleed
    this.activeTrackOriginalUrl = null;
    this.activeTrackOriginalTrackId = null;
    this.karaokeOriginalSrc = null;
    this.clearKaraokeDualStems();
    if (this.lastKnownTrackId !== trackId) {
      this.lastKnownTrackId = trackId;
      this.lastKnownTimeMs = 0;
    }
    if (keepOutgoingPlaying) {
      this.crossfadeInProgress = true;
    } else {
      ++this.transitionId;
      this.clearTimers();
      this.crossfadeInProgress = false;
      this.hardStopDeck(this.deckA);
      this.hardStopDeck(this.deckB);
    }

    this.emitSnapshot({ currentTimeMs: 0, durationMs: 0 }, true);
  }

  private samplePlaybackState(): PlaybackTimeSnapshot {
    const active = this.getActiveDeck();
    if (
      active &&
      active.trackId !== null &&
      active.trackId === this.currentTrackId &&
      Boolean(active.audio.getAttribute('src'))
    ) {
      const hasPendingSeek =
        this.pendingSeekTargetMs !== null && Date.now() < this.pendingSeekUntil;

      if (active.audio.readyState < 1) {
        const curMs = hasPendingSeek ? this.pendingSeekTargetMs! : 0;
        this.emitSnapshot({ currentTimeMs: curMs, durationMs: 0 });
        return this.lastSnapshot;
      }

      const rawCurMs = Math.round((active.audio.currentTime || 0) * 1000);
      const curMs = hasPendingSeek ? this.pendingSeekTargetMs! : rawCurMs;
      const dur =
        Number.isFinite(active.audio.duration) && active.audio.duration > 0
          ? active.audio.duration
          : 0;
      const durMs = Math.round(dur * 1000);

      this.lastKnownTrackId = active.trackId;
      this.lastKnownTimeMs = curMs;
      this.emitSnapshot({ currentTimeMs: curMs, durationMs: durMs });

      if (
        this.dualStemActive &&
        this.dualStemTrackId === this.currentTrackId &&
        active.trackId === this.currentTrackId &&
        this.karaokeVocalAudio &&
        this.karaokeVocalAudio.getAttribute('src')
      ) {
        if (active.audio.paused && !this.karaokeVocalAudio.paused) {
          this.karaokeVocalAudio.pause();
        } else if (
          !active.audio.paused &&
          !active.audio.ended &&
          this.karaokeVocalAudio.readyState >= 2
        ) {
          if (this.karaokeVocalAudio.paused) {
            try {
              this.karaokeVocalAudio.currentTime = active.audio.currentTime;
            } catch {
              // Ignore seek before ready
            }
            void this.karaokeVocalAudio.play().catch(() => {});
          } else {
            const drift = Math.abs(this.karaokeVocalAudio.currentTime - active.audio.currentTime);
            const perfNow = performance.now();
            if (drift > 0.055 && perfNow - this.lastVocalSyncAt > 450) {
              this.lastVocalSyncAt = perfNow;
              try {
                this.karaokeVocalAudio.currentTime = active.audio.currentTime;
              } catch {
                // Ignore drift seek failure
              }
            }
          }
        }
      }

      if (
        !active.audio.paused &&
        !this.crossfadeInProgress &&
        !this.karaokeSuspendCrossfade &&
        this.crossfadeSeconds > 0 &&
        dur > this.crossfadeSeconds + 6 &&
        dur - active.audio.currentTime <= this.crossfadeSeconds &&
        this.crossfadeTriggeredForId !== this.currentTrackId
      ) {
        this.crossfadeTriggeredForId = this.currentTrackId;
        this.onCrossfadeReady?.();
      }
    } else {
      this.emitSnapshot({ currentTimeMs: 0, durationMs: 0 });
    }
    return this.lastSnapshot;
  }

  private startLoop(): void {
    if (this.rafId === null) {
      const tick = () => {
        this.samplePlaybackState();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    // Keep playback clock & crossfade alive only when document is hidden/occluded
    if (this.intervalId === null) {
      this.intervalId = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) {
          this.samplePlaybackState();
        }
      }, 120);
    }
  }

  private setupMediaSession(): void {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', () => this.onMediaSessionAction?.('play'));
      navigator.mediaSession.setActionHandler('pause', () => this.onMediaSessionAction?.('pause'));
      navigator.mediaSession.setActionHandler('nexttrack', () =>
        this.onMediaSessionAction?.('next')
      );
      navigator.mediaSession.setActionHandler('previoustrack', () =>
        this.onMediaSessionAction?.('prev')
      );
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') {
          this.seek(details.seekTime * 1000);
        }
      });
    } catch {
      // Ignore unsupported media session actions
    }
  }

  public updateMediaMetadata(track: Track): void {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album || 'Aether Music',
        artwork: track.coverUrl
          ? [{ src: track.coverUrl, sizes: '512x512', type: 'image/jpeg' }]
          : [],
      });
    } catch {
      // Ignore
    }
  }

  public subscribeTime(listener: TimeListener): () => void {
    this.timeListeners.add(listener);
    listener(this.lastSnapshot);
    return () => this.timeListeners.delete(listener);
  }

  public getCurrentSnapshot(): PlaybackTimeSnapshot {
    const active = this.getActiveDeck();
    if (
      active &&
      active.trackId !== null &&
      active.trackId === this.currentTrackId &&
      Boolean(active.audio.getAttribute('src'))
    ) {
      const hasPendingSeek =
        this.pendingSeekTargetMs !== null && Date.now() < this.pendingSeekUntil;
      if (active.audio.readyState < 1) {
        this.lastSnapshot = {
          currentTimeMs: hasPendingSeek ? this.pendingSeekTargetMs! : 0,
          durationMs: 0,
        };
      } else {
        const rawCurMs = Math.round((active.audio.currentTime || 0) * 1000);
        const curMs = hasPendingSeek ? this.pendingSeekTargetMs! : rawCurMs;
        const dur =
          Number.isFinite(active.audio.duration) && active.audio.duration > 0
            ? active.audio.duration
            : 0;
        const durMs = Math.round(dur * 1000);
        this.lastSnapshot = { currentTimeMs: curMs, durationMs: durMs };
      }
    } else {
      this.lastSnapshot = { currentTimeMs: 0, durationMs: 0 };
    }
    return this.lastSnapshot;
  }

  public getLastKnownTimeMs(trackId?: string): number {
    if (trackId && this.lastKnownTrackId !== trackId) return 0;
    return this.lastKnownTimeMs;
  }

  public getActiveDeckStatus(): {
    playable: boolean;
    isRemote: boolean;
    ended: boolean;
    pausedDurationMs: number;
  } {
    const active = this.getActiveDeck();
    const src = active?.audio.getAttribute('src') || '';
    const playable = Boolean(
      active &&
        active.trackId !== null &&
        active.trackId === this.currentTrackId &&
        src &&
        !active.audio.error &&
        active.audio.networkState !== HTMLMediaElement.NETWORK_NO_SOURCE
    );
    return {
      playable,
      isRemote: src.includes('/stream?'),
      ended: Boolean(active?.audio.ended),
      pausedDurationMs: this.pausedSinceMs ? Date.now() - this.pausedSinceMs : 0,
    };
  }

  public waitForPlaybackAdvance(timeoutMs = 4500): Promise<boolean> {
    const active = this.getActiveDeck();
    if (
      !active ||
      active.trackId === null ||
      active.trackId !== this.currentTrackId ||
      !active.audio.getAttribute('src')
    ) {
      return Promise.resolve(false);
    }
    if (active.audio.error || active.audio.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) {
      return Promise.resolve(false);
    }

    const expectedTrackId = active.trackId;
    const startTime = active.audio.currentTime || 0;

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(poll);
        active.audio.removeEventListener('error', onErr);
        active.audio.removeEventListener('playing', onPlaying);
        resolve(ok);
      };

      const check = () => {
        if (settled) return;
        if (this.getActiveDeck() !== active || active.trackId !== expectedTrackId) {
          finish(true);
          return;
        }
        if (active.audio.paused) {
          finish(true);
          return;
        }
        if (
          active.audio.error ||
          active.audio.networkState === HTMLMediaElement.NETWORK_NO_SOURCE
        ) {
          finish(false);
          return;
        }
        if (
          active.audio.ended ||
          active.audio.currentTime > startTime + 0.05 ||
          active.audio.readyState >= 3
        ) {
          finish(true);
        }
      };

      const onErr = () => finish(false);
      const onPlaying = () => {
        if (active.audio.readyState >= 3) finish(true);
      };

      active.audio.addEventListener('error', onErr);
      active.audio.addEventListener('playing', onPlaying);

      const poll = setInterval(check, 200);
      const timer = setTimeout(() => {
        if (settled) return;
        if (
          this.getActiveDeck() !== active ||
          active.trackId !== expectedTrackId ||
          active.audio.paused
        ) {
          finish(true);
          return;
        }
        const advanced =
          active.audio.ended ||
          active.audio.currentTime > startTime + 0.05 ||
          active.audio.readyState >= 3;
        finish(advanced);
      }, timeoutMs);

      check();
    });
  }

  public isPlaying(): boolean {
    const active = this.getActiveDeck();
    return Boolean(
      active &&
        active.trackId !== null &&
        active.trackId === this.currentTrackId &&
        !active.audio.paused &&
        !active.audio.ended
    );
  }

  public getCompactSpectrum(bins = 28): number[] {
    if (!this.analyser || !this.isPlaying()) return [];

    const needed = this.analyser.frequencyBinCount;
    if (!this.freqScratch || this.freqScratch.length !== needed) {
      this.freqScratch = new Uint8Array(new ArrayBuffer(needed));
    }
    this.analyser.getByteFrequencyData(this.freqScratch);

    const usable = Math.max(bins, Math.floor(needed * 0.72));
    const step = Math.max(1, Math.floor(usable / bins));
    const out: number[] = [];
    for (let i = 0; i < bins; i++) {
      let peak = 0;
      const base = i * step;
      for (let j = 0; j < step; j++) {
        const val = this.freqScratch[Math.min(needed - 1, base + j)] ?? 0;
        if (val > peak) peak = val;
      }
      out.push(Number(Math.pow(peak / 255, 0.85).toFixed(3)));
    }
    return out;
  }

  public getOutputLatencyMs(): number {
    if (!this.ctx) return 0;
    const out = (this.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0;
    const base = this.ctx.baseLatency ?? 0;
    return Math.min(350, Math.round((out + base) * 1000));
  }

  public getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser) return false;
    this.analyser.getByteFrequencyData(target);
    return true;
  }

  public async playTrack(
    url: string,
    track: Track,
    useCrossfade = false,
    startAtMs = 0
  ): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const txId = ++this.transitionId;
    this.clearTimers();
    this.isSwitching = true;
    this.pausedSinceMs = null;
    this.pendingSeekTargetMs = null;
    this.pendingSeekUntil = 0;

    const outgoing = this.getActiveDeck()!;
    const incoming = this.getStandbyDeck()!;

    const canCrossfade =
      useCrossfade &&
      this.crossfadeSeconds > 0 &&
      !outgoing.audio.paused &&
      !outgoing.audio.ended &&
      outgoing.trackId !== null &&
      outgoing.trackId !== track.id;

    this.updateMediaMetadata(track);
    this.currentTrackId = track.id;
    this.lastKnownTrackId = track.id;
    this.lastKnownTimeMs = Math.max(0, startAtMs);
    this.crossfadeTriggeredForId = null;
    this.activeTrackOriginalUrl = url;
    this.activeTrackOriginalTrackId = track.id;
    this.karaokeOriginalSrc = null;
    this.clearKaraokeDualStems();

    const applyTempoOnDeck = (deck: Deck) => {
      deck.audio.preservesPitch = true;
      deck.audio.playbackRate = this.karaokeTempoRate;
    };
    applyTempoOnDeck(outgoing);
    applyTempoOnDeck(incoming);

    if (canCrossfade) {
      this.crossfadeInProgress = true;
      this.activeKey = this.activeKey === 'A' ? 'B' : 'A';

      incoming.trackId = track.id;
      incoming.audio.src = url;
      if (startAtMs <= 0 && incoming.audio.readyState > 0) {
        incoming.audio.currentTime = 0;
      }

      const startNow = ctx.currentTime;
      incoming.gain.gain.cancelScheduledValues(startNow);
      incoming.gain.gain.setValueAtTime(0.001, startNow);

      try {
        await incoming.audio.play();
      } finally {
        this.isSwitching = false;
      }

      if (txId !== this.transitionId) {
        this.hardStopDeck(incoming);
        return;
      }

      const now = ctx.currentTime;
      const fadeDur = Math.max(0.5, this.crossfadeSeconds);
      const curOutGain = Math.max(0.001, outgoing.gain.gain.value);

      outgoing.gain.gain.cancelScheduledValues(now);
      outgoing.gain.gain.setValueAtTime(curOutGain, now);
      outgoing.gain.gain.linearRampToValueAtTime(0.0001, now + fadeDur);

      incoming.gain.gain.cancelScheduledValues(now);
      incoming.gain.gain.setValueAtTime(0.001, now);
      incoming.gain.gain.linearRampToValueAtTime(1, now + fadeDur);

      this.crossfadeTimer = setTimeout(() => {
        if (txId !== this.transitionId) return;
        this.hardStopDeck(outgoing);
        const endNow = ctx.currentTime;
        incoming.gain.gain.cancelScheduledValues(endNow);
        incoming.gain.gain.setValueAtTime(1, endNow);
        this.crossfadeInProgress = false;
        this.crossfadeTimer = null;
      }, fadeDur * 1000 + 80);
      return;
    }

    // Immediate switch: silence standby AND outgoing before loading incoming
    this.crossfadeInProgress = false;
    this.hardStopDeck(incoming);
    this.hardStopDeck(outgoing);

    outgoing.trackId = track.id;
    const now = ctx.currentTime;
    outgoing.gain.gain.cancelScheduledValues(now);
    outgoing.gain.gain.setValueAtTime(1, now);

    if (startAtMs > 0) {
      this.pendingSeekTargetMs = startAtMs;
      this.pendingSeekUntil = Date.now() + 5000;
      this.emitSnapshot(
        { currentTimeMs: startAtMs, durationMs: this.lastSnapshot.durationMs },
        true
      );
      const targetSec = startAtMs / 1000;
      const applyStartSeek = () => {
        if (txId !== this.transitionId || outgoing.trackId !== track.id) return;
        const dur = Number.isFinite(outgoing.audio.duration) ? outgoing.audio.duration : 0;
        const clamped = dur > 1 ? Math.min(dur - 0.5, targetSec) : targetSec;
        if (clamped > 0 && Math.abs(outgoing.audio.currentTime - clamped) > 0.75) {
          try {
            outgoing.audio.currentTime = clamped;
          } catch {
            // Ignore seek failure before seekable range ready
          }
        }
      };
      outgoing.audio.addEventListener('loadedmetadata', applyStartSeek, { once: true });
      outgoing.audio.addEventListener(
        'canplay',
        () => {
          if (txId !== this.transitionId || outgoing.trackId !== track.id) return;
          const dur = Number.isFinite(outgoing.audio.duration) ? outgoing.audio.duration : 0;
          const clamped = dur > 1 ? Math.min(dur - 0.5, targetSec) : targetSec;
          if (clamped > 0 && Math.abs(outgoing.audio.currentTime - clamped) > 1.5) {
            try {
              outgoing.audio.currentTime = clamped;
            } catch {
              // Ignore
            }
          }
        },
        { once: true }
      );
    }

    outgoing.audio.src = url;
    if (startAtMs <= 0 && outgoing.audio.readyState > 0) {
      outgoing.audio.currentTime = 0;
    }

    try {
      await outgoing.audio.play();
    } finally {
      this.isSwitching = false;
    }

    if (txId !== this.transitionId) {
      this.hardStopDeck(outgoing);
      return;
    }
    this.hardStopDeck(incoming);
  }

  public async setPlaying(playing: boolean): Promise<boolean> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    // Ensure the standby deck is always silenced before changing active state
    this.clearTimers();
    this.crossfadeInProgress = false;
    this.hardStopDeck(this.getStandbyDeck());

    const active = this.getActiveDeck();
    if (
      !active ||
      !active.audio.getAttribute('src') ||
      active.trackId === null ||
      active.trackId !== this.currentTrackId
    ) {
      return false;
    }

    const now = ctx.currentTime;
    active.gain.gain.cancelScheduledValues(now);
    active.gain.gain.setValueAtTime(1, now);

    if (playing) {
      if (active.audio.error || active.audio.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) {
        return false;
      }
      if (active.audio.ended) {
        active.audio.currentTime = 0;
      }
      try {
        await active.audio.play();
        if (this.dualStemActive && this.karaokeVocalAudio?.getAttribute('src')) {
          try {
            this.karaokeVocalAudio.currentTime = active.audio.currentTime;
          } catch {
            // Ignore
          }
          void this.karaokeVocalAudio.play().catch(() => {});
        }
        this.pausedSinceMs = null;
        return true;
      } catch {
        return false;
      }
    } else {
      active.audio.pause();
      if (this.dualStemActive && this.karaokeVocalAudio && !this.karaokeVocalAudio.paused) {
        this.karaokeVocalAudio.pause();
      }
      this.pausedSinceMs = Date.now();
      return true;
    }
  }

  public seek(ms: number): void {
    const active = this.getActiveDeck();
    const ctx = this.ctx;
    if (
      !active ||
      !ctx ||
      active.trackId !== this.currentTrackId ||
      !Number.isFinite(active.audio.duration) ||
      active.audio.duration <= 0
    ) {
      return;
    }

    const dur = active.audio.duration;
    const targetSec = Math.max(0, Math.min(dur - 0.05, ms / 1000));
    const targetMs = Math.round(targetSec * 1000);
    const now = ctx.currentTime;

    if (this.crossfadeSeconds > 0 && targetSec < dur - this.crossfadeSeconds - 2) {
      this.crossfadeTriggeredForId = null;
    }

    if (this.seekTimer) {
      clearTimeout(this.seekTimer);
      this.seekTimer = null;
    }

    this.pendingSeekTargetMs = targetMs;
    this.pendingSeekUntil = Date.now() + 900;
    this.lastKnownTimeMs = targetMs;
    this.emitSnapshot({ currentTimeMs: targetMs, durationMs: Math.round(dur * 1000) }, true);

    active.gain.gain.cancelScheduledValues(now);
    active.gain.gain.setValueAtTime(Math.max(0.05, active.gain.gain.value), now);
    active.gain.gain.linearRampToValueAtTime(0.05, now + 0.025);

    this.seekTimer = setTimeout(() => {
      if (active.trackId === this.currentTrackId) {
        try {
          active.audio.currentTime = targetSec;
          if (this.dualStemActive && this.karaokeVocalAudio?.getAttribute('src')) {
            this.karaokeVocalAudio.currentTime = targetSec;
          }
        } catch {
          // Ignore seek error
        }
        const t = ctx.currentTime;
        active.gain.gain.setValueAtTime(0.05, t);
        active.gain.gain.linearRampToValueAtTime(1, t + 0.04);
      }
      this.seekTimer = null;
    }, 28);
  }

  public setVolume(vol: number, muted = this.muted): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public setSleepAttenuation(factor: number): void {
    if (this.masterGain && this.ctx) {
      const target = (this.muted ? 0 : this.volume) * Math.max(0, Math.min(1, factor));
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }
  }

  public setCrossfadeSeconds(seconds: number): void {
    this.crossfadeSeconds = Math.max(0, Math.min(12, seconds));
  }

  public setEqualizer(enabled: boolean, bands: number[]): void {
    this.eqEnabled = enabled;
    this.eqBands = bands.slice(0, 10);
    if (!this.ctx || this.eqFilters.length === 0) return;

    const now = this.ctx.currentTime;
    this.eqFilters.forEach((filter, idx) => {
      const gainVal = enabled ? (this.eqBands[idx] ?? 0) : 0;
      filter.gain.setTargetAtTime(gainVal, now, 0.03);
    });
  }

  public setKaraokeVocalLevel(level: number): void {
    const clamped = Math.max(0, Math.min(1, level));
    this.karaokeVocalLevel = clamped;
    if (!this.ctx || !this.karaokeDryGain || !this.karaokeWetGain) return;
    const now = this.ctx.currentTime;
    if (this.dualStemActive && this.karaokeVocalGain) {
      // AI Dual-Stem mode: instrumental deck plays pure 1.0, AI vocal stem tracks slider smoothly
      this.karaokeDryGain.gain.setTargetAtTime(1, now, 0.025);
      this.karaokeWetGain.gain.setTargetAtTime(0, now, 0.025);
      this.karaokeVocalGain.gain.setTargetAtTime(clamped, now, 0.025);
    } else {
      if (this.karaokeVocalGain) {
        this.karaokeVocalGain.gain.setTargetAtTime(0, now, 0.025);
      }
      this.karaokeDryGain.gain.setTargetAtTime(clamped, now, 0.025);
      this.karaokeWetGain.gain.setTargetAtTime(1 - clamped, now, 0.025);
    }
  }

  public setKaraokeSuspendCrossfade(suspended: boolean): void {
    this.karaokeSuspendCrossfade = suspended;
  }

  public clearKaraokeDualStems(): void {
    this.dualStemActive = false;
    this.dualStemTrackId = null;
    if (this.karaokeVocalGain && this.ctx) {
      this.karaokeVocalGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
    }
    if (this.karaokeVocalAudio) {
      try {
        this.karaokeVocalAudio.pause();
        this.karaokeVocalAudio.removeAttribute('src');
        this.karaokeVocalAudio.load();
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  public async setKaraokeDualStems(
    expectedTrackId: string,
    instrumentalUrl: string,
    vocalsUrl: string,
    vocalLevel: number
  ): Promise<boolean> {
    if (!expectedTrackId || this.currentTrackId !== expectedTrackId) {
      return false;
    }

    const ctx = this.ensureContext();
    if (!this.karaokeVocalAudio || !this.karaokeVocalGain) return false;

    const swapped = await this.setKaraokeAlternateSource(instrumentalUrl, expectedTrackId);
    if (!swapped || this.currentTrackId !== expectedTrackId) {
      this.clearKaraokeDualStems();
      return false;
    }

    this.dualStemActive = true;
    this.dualStemTrackId = expectedTrackId;

    const active = this.getActiveDeck();
    this.karaokeVocalAudio.src = vocalsUrl;
    this.karaokeVocalAudio.preservesPitch = true;
    this.karaokeVocalAudio.playbackRate = this.karaokeTempoRate;

    await new Promise<void>((resolve) => {
      const voc = this.karaokeVocalAudio!;
      if (voc.readyState >= 1) {
        resolve();
        return;
      }
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(t);
        voc.removeEventListener('loadedmetadata', done);
        voc.removeEventListener('error', done);
        resolve();
      };
      const t = setTimeout(done, 4000);
      voc.addEventListener('loadedmetadata', done, { once: true });
      voc.addEventListener('error', done, { once: true });
    });

    if (
      this.currentTrackId !== expectedTrackId ||
      !this.dualStemActive ||
      this.dualStemTrackId !== expectedTrackId
    ) {
      this.clearKaraokeDualStems();
      return false;
    }

    if (active && active.trackId === expectedTrackId) {
      try {
        this.karaokeVocalAudio.currentTime = active.audio.currentTime || 0;
      } catch {
        // Ignore
      }
      if (!active.audio.paused && !active.audio.ended) {
        void this.karaokeVocalAudio.play().catch(() => {});
      }
    }

    const clamped = Math.max(0, Math.min(1, vocalLevel));
    this.karaokeVocalLevel = clamped;
    const now = ctx.currentTime;
    this.karaokeDryGain?.gain.setTargetAtTime(1, now, 0.02);
    this.karaokeWetGain?.gain.setTargetAtTime(0, now, 0.02);
    this.karaokeVocalGain.gain.setTargetAtTime(clamped, now, 0.025);
    return true;
  }

  public setKaraokeTempo(rate: number): void {
    const clamped = Math.max(0.75, Math.min(1.25, rate));
    this.karaokeTempoRate = clamped;
    for (const deck of [this.deckA, this.deckB]) {
      if (!deck) continue;
      deck.audio.preservesPitch = true;
      deck.audio.playbackRate = clamped;
    }
    if (this.karaokeVocalAudio) {
      this.karaokeVocalAudio.preservesPitch = true;
      this.karaokeVocalAudio.playbackRate = clamped;
    }
  }

  private async ensurePitchWorklet(mediaPort: number): Promise<AudioWorkletNode | null> {
    const ctx = this.ensureContext();
    if (!this.karaokeOut || !this.pitchWetGain || !this.masterGain) return null;
    if (this.pitchWorkletNode) return this.pitchWorkletNode;
    if (!ctx.audioWorklet) return null;

    if (!this.pitchWorkletPromise) {
      // Load from same-origin Blob URL first so file:// packaged Electron builds never hit cross-origin blocks
      this.pitchWorkletPromise = (async () => {
        let blobUrl: string | null = null;
        try {
          blobUrl = URL.createObjectURL(
            new Blob([PITCH_SHIFTER_WORKLET_CODE], { type: 'application/javascript' })
          );
          await ctx.audioWorklet.addModule(blobUrl);
          return true;
        } catch {
          if (mediaPort > 0) {
            try {
              await ctx.audioWorklet.addModule(
                `http://127.0.0.1:${mediaPort}/worklet/pitch-shifter.js`
              );
              return true;
            } catch {
              return false;
            }
          }
          return false;
        } finally {
          if (blobUrl) {
            setTimeout(() => URL.revokeObjectURL(blobUrl!), 2000);
          }
        }
      })();
    }

    const ok = await this.pitchWorkletPromise;
    if (!ok) {
      this.pitchWorkletPromise = null;
      return null;
    }

    if (!this.pitchWorkletNode) {
      const node = new AudioWorkletNode(ctx, 'aether-pitch-shifter', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      this.karaokeOut.connect(node);
      node.connect(this.pitchWetGain);
      this.pitchWetGain.connect(this.masterGain);
      this.pitchWorkletNode = node;
    }
    return this.pitchWorkletNode;
  }

  public async setKaraokePitchSemitones(semitones: number, mediaPort: number): Promise<void> {
    const clamped = Math.max(-6, Math.min(6, Math.round(semitones)));
    this.karaokePitchSemitones = clamped;
    const ctx = this.ensureContext();
    if (!this.pitchDryGain || !this.pitchWetGain) return;

    if (clamped === 0) {
      const now = ctx.currentTime;
      this.pitchDryGain.gain.setTargetAtTime(1, now, 0.025);
      this.pitchWetGain.gain.setTargetAtTime(0, now, 0.025);
      return;
    }

    const node = await this.ensurePitchWorklet(mediaPort);
    if (!node || this.karaokePitchSemitones === 0) return;

    const ratio = Math.pow(2, this.karaokePitchSemitones / 12);
    const param = node.parameters.get('pitchRatio');
    const now = ctx.currentTime;
    if (param) {
      param.setValueAtTime(ratio, now);
    }
    this.pitchDryGain.gain.setTargetAtTime(0, now, 0.025);
    this.pitchWetGain.gain.setTargetAtTime(1, now, 0.025);
  }

  public async setKaraokeAlternateSource(
    url: string | null,
    expectedTrackId?: string
  ): Promise<boolean> {
    const wantTrackId = expectedTrackId ?? this.currentTrackId;
    const active = this.getActiveDeck();
    if (
      !active ||
      !wantTrackId ||
      active.trackId !== wantTrackId ||
      this.currentTrackId !== wantTrackId
    ) {
      return false;
    }

    const currentSrc = active.audio.getAttribute('src') || '';
    if (!this.karaokeOriginalSrc && currentSrc) {
      this.karaokeOriginalSrc = currentSrc;
    }

    const targetUrl = url ?? this.karaokeOriginalSrc ?? this.activeTrackOriginalUrl;
    if (!targetUrl) return false;
    if (targetUrl === currentSrc) return true;

    const resumeSec = Number.isFinite(active.audio.currentTime) ? active.audio.currentTime : 0;
    const wasPlaying = !active.audio.paused && !active.audio.ended;

    this.isSwitching = true;
    try {
      this.pendingSeekTargetMs = Math.round(resumeSec * 1000);
      this.pendingSeekUntil = Date.now() + 4500;
      active.audio.src = targetUrl;
      active.audio.preservesPitch = true;
      active.audio.playbackRate = this.karaokeTempoRate;

      await new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          active.audio.removeEventListener('loadedmetadata', onMeta);
          active.audio.removeEventListener('error', onErr);
          resolve();
        };
        const onMeta = () => {
          if (
            active.trackId === wantTrackId &&
            this.currentTrackId === wantTrackId &&
            resumeSec > 0.2
          ) {
            const dur = Number.isFinite(active.audio.duration) ? active.audio.duration : 0;
            const target = dur > 1 ? Math.min(dur - 0.5, resumeSec) : resumeSec;
            try {
              active.audio.currentTime = target;
            } catch {
              // Ignore seek before buffer ready
            }
          }
          finish();
        };
        const onErr = () => finish();
        const timer = setTimeout(finish, 4000);
        active.audio.addEventListener('loadedmetadata', onMeta, { once: true });
        active.audio.addEventListener('error', onErr, { once: true });
      });

      this.pendingSeekTargetMs = null;
      this.pendingSeekUntil = 0;

      if (active.trackId !== wantTrackId || this.currentTrackId !== wantTrackId) {
        return false;
      }

      if (wasPlaying) {
        await active.audio.play();
      }
      this.samplePlaybackState();
      return true;
    } finally {
      this.isSwitching = false;
    }
  }

  public getActiveTrackOriginalUrl(expectedTrackId?: string): string | null {
    if (expectedTrackId) {
      if (this.activeTrackOriginalTrackId !== expectedTrackId) return null;
    } else {
      if (!this.currentTrackId || this.activeTrackOriginalTrackId !== this.currentTrackId) {
        return null;
      }
    }
    return this.karaokeOriginalSrc ?? this.activeTrackOriginalUrl;
  }

  public getReferenceVocalTimeDomain(target: Float32Array<ArrayBuffer>): {
    ok: boolean;
    sampleRate: number;
  } {
    if (!this.refVocalAnalyser || !this.ctx || !this.isPlaying()) {
      return { ok: false, sampleRate: 0 };
    }
    this.refVocalAnalyser.getFloatTimeDomainData(target);
    return { ok: true, sampleRate: this.ctx.sampleRate };
  }

  public getMasterRecordStream(): MediaStream | null {
    if (!this.ctx || !this.analyser) return null;
    if (!this.recordDest) {
      this.recordDest = this.ctx.createMediaStreamDestination();
      this.analyser.connect(this.recordDest);
    }
    return this.recordDest.stream;
  }

  public getSharedAudioContext(): AudioContext {
    return this.ensureContext();
  }

  public getMasterPostEqNode(): AudioNode | null {
    this.ensureContext();
    return this.analyser;
  }
}

export const audioEngine = new DualDeckAudioEngine();

export function usePlaybackTime(): PlaybackTimeSnapshot {
  const [snap, setSnap] = useState<PlaybackTimeSnapshot>(() =>
    audioEngine.getCurrentSnapshot()
  );

  useEffect(() => {
    return audioEngine.subscribeTime((next) => {
      setSnap(next);
    });
  }, []);

  return snap;
}
