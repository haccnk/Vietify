export interface PitchDetectOptions {
  minFreq?: number;
  maxFreq?: number;
  threshold?: number;
  rmsThreshold?: number;
}

export interface PitchDetectResult {
  freq: number;
  midi: number;
  confidence: number;
  voiced: boolean;
  rms: number;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

let yinScratch = new Float32Array(1024);

export function freqToMidi(freq: number): number {
  if (!Number.isFinite(freq) || freq <= 0) return 0;
  return 69 + 12 * Math.log2(freq / 440);
}

export function midiToNoteName(midi: number): string {
  if (!Number.isFinite(midi) || midi <= 0) return '--';
  const rounded = Math.round(midi);
  const idx = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  return `${NOTE_NAMES[idx]}${octave}`;
}

/**
 * Signed semitone offset (`userMidi - refMidi`).
 * When `octaveSmart` is enabled, folds ±12 octave differences into [-6, +6]
 * so male/female singers singing an octave apart still measure accurate pitch.
 */
export function computePitchDeltaSemitones(
  userMidi: number,
  refMidi: number,
  octaveSmart: boolean
): number {
  if (octaveSmart) {
    const wrapped = ((((userMidi - refMidi) % 12) + 18) % 12) - 6;
    return wrapped;
  }
  return Math.max(-12, Math.min(12, userMidi - refMidi));
}

/**
 * Fast, dependency-free YIN fundamental frequency detector.
 * Works identically in Electron main (PCM buffers) and Chromium renderer (AnalyserNode).
 */
export function detectPitchYin(
  buffer: Float32Array,
  sampleRate: number,
  opts: PitchDetectOptions = {}
): PitchDetectResult {
  const minFreq = opts.minFreq ?? 82; // E2
  const maxFreq = opts.maxFreq ?? 980; // B5
  const threshold = opts.threshold ?? 0.19;
  const rmsThreshold = opts.rmsThreshold ?? 0.01;

  const n = buffer.length;
  if (n < 64 || sampleRate <= 0) {
    return { freq: 0, midi: 0, confidence: 0, voiced: false, rms: 0 };
  }

  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const s = buffer[i];
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / n);
  if (rms < rmsThreshold) {
    return { freq: 0, midi: 0, confidence: 0, voiced: false, rms };
  }

  const halfLen = Math.floor(n / 2);
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxTau = Math.min(halfLen - 2, Math.ceil(sampleRate / minFreq));
  if (maxTau <= minTau + 2) {
    return { freq: 0, midi: 0, confidence: 0, voiced: false, rms };
  }

  if (yinScratch.length < maxTau + 2) {
    yinScratch = new Float32Array(maxTau + 16);
  }
  const cmnd = yinScratch;
  cmnd[0] = 1;

  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    let diffSum = 0;
    for (let i = 0; i < halfLen; i++) {
      const d = buffer[i] - buffer[i + tau];
      diffSum += d * d;
    }
    runningSum += diffSum;
    cmnd[tau] = runningSum > 0 ? (diffSum * tau) / runningSum : 1;
  }

  let bestTau = -1;
  for (let tau = minTau; tau <= maxTau; tau++) {
    if (cmnd[tau] < threshold) {
      while (tau + 1 <= maxTau && cmnd[tau + 1] < cmnd[tau]) {
        tau++;
      }
      bestTau = tau;
      break;
    }
  }

  // Soft fallback to global minimum if slightly above strict threshold
  if (bestTau === -1) {
    let minVal = 1;
    let minIdx = -1;
    for (let tau = minTau; tau <= maxTau; tau++) {
      if (cmnd[tau] < minVal) {
        minVal = cmnd[tau];
        minIdx = tau;
      }
    }
    if (minIdx !== -1 && minVal < Math.min(0.32, threshold + 0.1)) {
      bestTau = minIdx;
    }
  }

  if (bestTau <= 0) {
    return { freq: 0, midi: 0, confidence: 0, voiced: false, rms };
  }

  // Parabolic interpolation for sub-sample accuracy
  let betterTau = bestTau;
  if (bestTau > minTau && bestTau < maxTau) {
    const s0 = cmnd[bestTau - 1];
    const s1 = cmnd[bestTau];
    const s2 = cmnd[bestTau + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-6) {
      const delta = (s2 - s0) / denom;
      if (Math.abs(delta) < 1) {
        betterTau += delta;
      }
    }
  }

  const freq = sampleRate / betterTau;
  if (!Number.isFinite(freq) || freq < minFreq || freq > maxFreq) {
    return { freq: 0, midi: 0, confidence: 0, voiced: false, rms };
  }

  const confidence = Math.max(0, Math.min(1, 1 - cmnd[bestTau]));
  return {
    freq,
    midi: freqToMidi(freq),
    confidence,
    voiced: confidence >= 0.65,
    rms,
  };
}
