/**
 * Self-contained AudioWorkletProcessor code served from LocalMediaServer
 * (`/worklet/pitch-shifter.js`) so Chromium loads it cleanly in packaged builds.
 * Uses a dual-tap Hann-windowed modulated delay line for low-latency live pitch
 * shifting (-6 to +6 semitones) without altering song tempo.
 */
export const PITCH_SHIFTER_WORKLET_CODE = `
class AetherPitchShifterProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      {
        name: 'pitchRatio',
        defaultValue: 1.0,
        minValue: 0.5,
        maxValue: 2.0,
        automationRate: 'k-rate',
      },
    ];
  }

  constructor() {
    super();
    this.bufferSize = 4096;
    this.mask = this.bufferSize - 1;
    this.windowSize = 2048;
    this.minDelay = 64;
    this.buffers = [new Float32Array(this.bufferSize), new Float32Array(this.bufferSize)];
    this.writeIndex = 0;
    this.phase = 0;
  }

  readInterpolated(buf, floatDelay) {
    const readPos = this.writeIndex - floatDelay;
    const base = Math.floor(readPos);
    const frac = readPos - base;
    const i0 = base & this.mask;
    const i1 = (base + 1) & this.mask;
    return buf[i0] * (1 - frac) + buf[i1] * frac;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const frameCount = output[0].length;
    if (!input || input.length === 0) {
      for (let ch = 0; ch < output.length; ch++) {
        output[ch].fill(0);
      }
      return true;
    }

    while (this.buffers.length < output.length) {
      this.buffers.push(new Float32Array(this.bufferSize));
    }

    const ratioParam = parameters.pitchRatio;
    const ratio = Math.max(0.5, Math.min(2.0, ratioParam.length > 0 ? ratioParam[0] : 1.0));
    const bypass = Math.abs(ratio - 1.0) < 0.002;
    const phaseDelta = (1.0 - ratio) / this.windowSize;

    for (let i = 0; i < frameCount; i++) {
      for (let ch = 0; ch < output.length; ch++) {
        const inCh = input[Math.min(ch, input.length - 1)];
        const sample = inCh ? inCh[i] : 0;
        this.buffers[ch][this.writeIndex] = sample;

        if (bypass) {
          output[ch][i] = sample;
        }
      }

      if (!bypass) {
        let p1 = this.phase;
        let p2 = p1 + 0.5;
        if (p2 >= 1.0) p2 -= 1.0;

        const d1 = this.minDelay + p1 * this.windowSize;
        const d2 = this.minDelay + p2 * this.windowSize;
        const w1 = 0.5 * (1.0 - Math.cos(2.0 * Math.PI * p1));
        const w2 = 1.0 - w1;

        for (let ch = 0; ch < output.length; ch++) {
          const buf = this.buffers[ch];
          const y1 = this.readInterpolated(buf, d1);
          const y2 = this.readInterpolated(buf, d2);
          output[ch][i] = y1 * w1 + y2 * w2;
        }

        let nextPhase = this.phase + phaseDelta;
        nextPhase = nextPhase - Math.floor(nextPhase);
        this.phase = nextPhase;
      }

      this.writeIndex = (this.writeIndex + 1) & this.mask;
    }

    return true;
  }
}

registerProcessor('aether-pitch-shifter', AetherPitchShifterProcessor);
`;
