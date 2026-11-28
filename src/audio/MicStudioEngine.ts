import { KaraokeReverbPreset } from '../types/music';
import { detectPitchYin, midiToNoteName } from './pitchDetector';

export interface MicSampleState {
  rms: number;
  clipping: boolean;
  freq: number;
  midi: number;
  confidence: number;
  voiced: boolean;
}

class MicStudioEngine {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private micGainNode: GainNode | null = null;
  private hpf: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private dryGain: GainNode | null = null;
  private echoDelay: DelayNode | null = null;
  private echoFeedback: GainNode | null = null;
  private echoLevelGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private reverbLevelGain: GainNode | null = null;
  private micMaster: GainNode | null = null;
  private monitorGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;

  private tdBuffer: Float32Array<ArrayBuffer> | null = null;
  private recentMidis: number[] = [];
  private activeDeviceLabel = '';
  private lastSampleAt = 0;
  private lastSample: MicSampleState = {
    rms: 0,
    clipping: false,
    freq: 0,
    midi: 0,
    confidence: 0,
    voiced: false,
  };

  private micGain = 1.05;
  private monitorEnabled = false;
  private echoLevel = 0.25;
  private reverbLevel = 0.35;
  private reverbPreset: KaraokeReverbPreset = 'karaoke';

  private mediaRecorder: MediaRecorder | null = null;
  private recordMixDest: MediaStreamAudioDestinationNode | null = null;
  private connectedMusicNode: AudioNode | null = null;
  private musicRecordSource: MediaStreamAudioSourceNode | null = null;
  private recordChunks: Blob[] = [];
  private recordStartMs = 0;

  public async listInputDevices(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput');
  }

  public async probeAndListInputDevices(): Promise<MediaDeviceInfo[]> {
    const initial = await this.listInputDevices();
    const hasLabels = initial.some((d) => Boolean(d.label && d.label.trim().length > 0));
    if (!hasLabels && navigator.mediaDevices?.getUserMedia) {
      try {
        const probeStream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: false,
        });
        for (const tr of probeStream.getTracks()) {
          tr.stop();
        }
      } catch {
        // Permission denied or no physical mic attached
      }
      return this.listInputDevices();
    }
    return initial;
  }

  public getActiveDeviceLabel(): string {
    const trackLabel = this.stream?.getAudioTracks?.()?.[0]?.label;
    return trackLabel || this.activeDeviceLabel || '';
  }

  private createImpulseResponse(ctx: AudioContext, preset: KaraokeReverbPreset): AudioBuffer {
    const rate = ctx.sampleRate;
    const duration = preset === 'studio' ? 0.65 : preset === 'karaoke' ? 1.45 : 2.35;
    const decay = preset === 'studio' ? 3.8 : preset === 'karaoke' ? 2.6 : 2.1;
    const len = Math.max(1024, Math.floor(rate * duration));
    const buffer = ctx.createBuffer(2, len, rate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.45;
      }
    }
    return buffer;
  }

  public async startMic(deviceId?: string, sharedCtx?: AudioContext): Promise<void> {
    this.stopMic();

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      ...(deviceId && deviceId !== 'default' ? { deviceId: { exact: deviceId } } : {}),
    };

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: false,
    });
    this.stream = stream;
    this.activeDeviceLabel = stream.getAudioTracks()[0]?.label || '';

    const ctx =
      sharedCtx && sharedCtx.state !== 'closed'
        ? sharedCtx
        : this.ctx && this.ctx.state !== 'closed'
          ? this.ctx
          : new AudioContext();
    this.ctx = ctx;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const source = ctx.createMediaStreamSource(stream);
    const micGainNode = ctx.createGain();
    micGainNode.gain.value = this.micGain;

    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = 90;
    hpf.Q.value = 0.707;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -20;
    compressor.knee.value = 18;
    compressor.ratio.value = 3.5;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.16;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 1.0;

    // Echo loop: Delay -> Warm Lowpass -> Feedback
    const echoDelay = ctx.createDelay(1.0);
    echoDelay.delayTime.value = 0.24;
    const echoFilter = ctx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.value = 3200;
    const echoFeedback = ctx.createGain();
    echoFeedback.gain.value = 0.28;
    const echoLevelGain = ctx.createGain();
    echoLevelGain.gain.value = this.echoLevel * 0.55;

    // Convolver Reverb
    const convolver = ctx.createConvolver();
    convolver.buffer = this.createImpulseResponse(ctx, this.reverbPreset);
    const reverbLevelGain = ctx.createGain();
    reverbLevelGain.gain.value = this.reverbLevel * 0.7;

    const micMaster = ctx.createGain();
    micMaster.gain.value = 1.0;

    const monitorGain = ctx.createGain();
    monitorGain.gain.value = this.monitorEnabled ? 0.9 : 0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;

    source.connect(micGainNode);
    micGainNode.connect(hpf);
    hpf.connect(compressor);

    // Raw compressed voice feeds analyser for clean zero-echo pitch detection
    compressor.connect(analyser);

    compressor.connect(dryGain);
    dryGain.connect(micMaster);

    compressor.connect(echoDelay);
    echoDelay.connect(echoFilter);
    echoFilter.connect(echoLevelGain);
    echoFilter.connect(echoFeedback);
    echoFeedback.connect(echoDelay);
    echoLevelGain.connect(micMaster);

    compressor.connect(convolver);
    convolver.connect(reverbLevelGain);
    reverbLevelGain.connect(micMaster);

    micMaster.connect(monitorGain);
    monitorGain.connect(ctx.destination);

    this.source = source;
    this.micGainNode = micGainNode;
    this.hpf = hpf;
    this.compressor = compressor;
    this.dryGain = dryGain;
    this.echoDelay = echoDelay;
    this.echoFeedback = echoFeedback;
    this.echoLevelGain = echoLevelGain;
    this.convolver = convolver;
    this.reverbLevelGain = reverbLevelGain;
    this.micMaster = micMaster;
    this.monitorGain = monitorGain;
    this.analyser = analyser;
    this.recentMidis = [];
  }

  public stopMic(): void {
    this.recentMidis = [];
    const nodes = [
      this.source,
      this.micGainNode,
      this.hpf,
      this.compressor,
      this.dryGain,
      this.echoDelay,
      this.echoFeedback,
      this.echoLevelGain,
      this.convolver,
      this.reverbLevelGain,
      this.micMaster,
      this.monitorGain,
      this.analyser,
    ];
    for (const node of nodes) {
      if (!node) continue;
      try {
        node.disconnect();
      } catch {
        // Ignore disconnect error
      }
    }

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore stop error
        }
      }
    }

    this.stream = null;
    this.activeDeviceLabel = '';
    this.lastSampleAt = 0;
    this.lastSample = {
      rms: 0,
      clipping: false,
      freq: 0,
      midi: 0,
      confidence: 0,
      voiced: false,
    };
    this.source = null;
    this.micGainNode = null;
    this.hpf = null;
    this.compressor = null;
    this.dryGain = null;
    this.echoDelay = null;
    this.echoFeedback = null;
    this.echoLevelGain = null;
    this.convolver = null;
    this.reverbLevelGain = null;
    this.micMaster = null;
    this.monitorGain = null;
    this.analyser = null;
  }

  public isActive(): boolean {
    return Boolean(this.stream && this.analyser && this.ctx);
  }

  public setMicGain(gain: number): void {
    this.micGain = Math.max(0, Math.min(2, gain));
    if (this.micGainNode && this.ctx) {
      this.micGainNode.gain.setTargetAtTime(this.micGain, this.ctx.currentTime, 0.02);
    }
  }

  public setMonitorEnabled(enabled: boolean): void {
    this.monitorEnabled = enabled;
    if (this.monitorGain && this.ctx) {
      this.monitorGain.gain.setTargetAtTime(enabled ? 0.9 : 0, this.ctx.currentTime, 0.02);
    }
  }

  public setEchoLevel(level: number): void {
    this.echoLevel = Math.max(0, Math.min(1, level));
    if (this.echoLevelGain && this.ctx) {
      this.echoLevelGain.gain.setTargetAtTime(this.echoLevel * 0.55, this.ctx.currentTime, 0.02);
    }
  }

  public setReverbLevel(level: number): void {
    this.reverbLevel = Math.max(0, Math.min(1, level));
    if (this.reverbLevelGain && this.ctx) {
      this.reverbLevelGain.gain.setTargetAtTime(this.reverbLevel * 0.7, this.ctx.currentTime, 0.02);
    }
  }

  public setReverbPreset(preset: KaraokeReverbPreset): void {
    this.reverbPreset = preset;
    if (this.convolver && this.ctx) {
      this.convolver.buffer = this.createImpulseResponse(this.ctx, preset);
    }
  }

  public getLastRmsState(): {
    rms: number;
    clipping: boolean;
    noteName: string;
    voiced: boolean;
  } {
    if (!this.analyser || !this.ctx || !this.stream) {
      return { rms: 0, clipping: false, noteName: '', voiced: false };
    }
    // Only sample fresh when PitchHighwayCanvas isn't polling (e.g. Welcome stage or Settings Test Mic)
    if (performance.now() - this.lastSampleAt > 110) {
      this.sampleMicState();
    }
    return {
      rms: this.lastSample.rms,
      clipping: this.lastSample.clipping,
      noteName:
        this.lastSample.voiced && this.lastSample.midi > 0
          ? midiToNoteName(this.lastSample.midi)
          : '',
      voiced: this.lastSample.voiced,
    };
  }

  public sampleMicState(): MicSampleState {
    if (!this.analyser || !this.ctx || !this.stream) {
      const empty: MicSampleState = {
        rms: 0,
        clipping: false,
        freq: 0,
        midi: 0,
        confidence: 0,
        voiced: false,
      };
      this.lastSample = empty;
      return empty;
    }

    const needed = this.analyser.fftSize;
    if (!this.tdBuffer || this.tdBuffer.length !== needed) {
      this.tdBuffer = new Float32Array(new ArrayBuffer(needed * 4));
    }
    this.analyser.getFloatTimeDomainData(this.tdBuffer);

    let peak = 0;
    for (let i = 0; i < this.tdBuffer.length; i++) {
      const a = Math.abs(this.tdBuffer[i]);
      if (a > peak) peak = a;
    }

    const res = detectPitchYin(this.tdBuffer, this.ctx.sampleRate, {
      minFreq: 82,
      maxFreq: 980,
      threshold: 0.19,
      rmsThreshold: 0.011,
    });

    let smoothedMidi = res.midi;
    if (res.voiced && res.midi > 0) {
      this.recentMidis.push(res.midi);
      if (this.recentMidis.length > 3) this.recentMidis.shift();
      const sorted = [...this.recentMidis].sort((a, b) => a - b);
      smoothedMidi = sorted[Math.floor(sorted.length / 2)];
    } else if (this.recentMidis.length > 0) {
      this.recentMidis.shift();
    }

    const sample: MicSampleState = {
      rms: res.rms,
      clipping: peak >= 0.96,
      freq: res.freq,
      midi: smoothedMidi,
      confidence: res.confidence,
      voiced: res.voiced,
    };
    this.lastSample = sample;
    this.lastSampleAt = performance.now();
    return sample;
  }

  public startRecording(
    musicNode: AudioNode | null,
    fallbackMusicStream: MediaStream | null = null
  ): void {
    const ctx =
      musicNode && musicNode.context instanceof AudioContext
        ? musicNode.context
        : this.ctx && this.ctx.state !== 'closed'
          ? this.ctx
          : new AudioContext();
    this.ctx = ctx;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const mixDest = ctx.createMediaStreamDestination();
    this.recordMixDest = mixDest;

    if (this.micMaster && this.micMaster.context === ctx) {
      this.micMaster.connect(mixDest);
    }

    this.connectedMusicNode = null;
    this.musicRecordSource = null;
    if (musicNode && musicNode.context === ctx) {
      try {
        musicNode.connect(mixDest);
        this.connectedMusicNode = musicNode;
      } catch {
        this.connectedMusicNode = null;
      }
    } else if (fallbackMusicStream && fallbackMusicStream.getAudioTracks().length > 0) {
      try {
        const musicSrc = ctx.createMediaStreamSource(fallbackMusicStream);
        musicSrc.connect(mixDest);
        this.musicRecordSource = musicSrc;
      } catch {
        this.musicRecordSource = null;
      }
    }

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : 'audio/webm';
    const recorder = new MediaRecorder(mixDest.stream, {
      mimeType,
      audioBitsPerSecond: 256_000,
    });

    this.recordChunks = [];
    this.recordStartMs = Date.now();
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        this.recordChunks.push(e.data);
      }
    };

    recorder.start(250);
    this.mediaRecorder = recorder;
  }

  public async stopRecording(): Promise<{ bytes: Uint8Array; durationSec: number } | null> {
    const recorder = this.mediaRecorder;
    if (!recorder || recorder.state === 'inactive') {
      return null;
    }

    const blob = await new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        resolve(new Blob(this.recordChunks, { type: recorder.mimeType || 'audio/webm' }));
      };
      recorder.stop();
    });

    const elapsedSec = (Date.now() - this.recordStartMs) / 1000;
    const durationSec = Math.max(1, elapsedSec);
    this.mediaRecorder = null;

    try {
      if (this.micMaster && this.recordMixDest) {
        this.micMaster.disconnect(this.recordMixDest);
      }
    } catch {
      // Ignore disconnect error
    }
    try {
      if (this.connectedMusicNode && this.recordMixDest) {
        this.connectedMusicNode.disconnect(this.recordMixDest);
      }
    } catch {
      // Ignore disconnect error
    }
    try {
      this.musicRecordSource?.disconnect();
    } catch {
      // Ignore disconnect error
    }
    this.connectedMusicNode = null;
    this.musicRecordSource = null;
    this.recordMixDest = null;

    const arrayBuf = await blob.arrayBuffer();
    if (elapsedSec < 0.7 || arrayBuf.byteLength < 1024) {
      throw new Error('RECORDING_TOO_SHORT');
    }
    return {
      bytes: new Uint8Array(arrayBuf),
      durationSec,
    };
  }
}

export const micStudioEngine = new MicStudioEngine();
