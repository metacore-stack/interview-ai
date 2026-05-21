// AudioWorklet that downsamples to 16 kHz Int16 mono PCM (Deepgram input format).
// Float32 [-1, 1] → Int16 [-32768, 32767], linear-interpolation resampler.
// Loaded with new URL(..., import.meta.url) so Vite emits it as a worker chunk.

declare const sampleRate: number;
declare const registerProcessor: (
  name: string,
  ctor: new () => AudioWorkletProcessor,
) => void;

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor();
}

const TARGET_SAMPLE_RATE = 16_000;

class PcmProcessor extends AudioWorkletProcessor {
  private readonly sourceRate: number;

  constructor() {
    super();
    this.sourceRate = sampleRate;
  }

  private resample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
    if (fromRate === toRate) return input;
    const ratio = fromRate / toRate;
    const outLength = Math.round(input.length / ratio);
    const output = new Float32Array(outLength);
    for (let i = 0; i < outLength; i++) {
      const srcIndex = i * ratio;
      const lo = Math.floor(srcIndex);
      const hi = Math.min(input.length - 1, Math.ceil(srcIndex));
      const t = srcIndex - lo;
      const lowSample = input[lo] ?? 0;
      const highSample = input[hi] ?? 0;
      output[i] = lowSample * (1 - t) + highSample * t;
    }
    return output;
  }

  private floatToInt16(input: Float32Array): Int16Array {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const raw = input[i] ?? 0;
      const clamped = Math.max(-1, Math.min(1, raw));
      out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    return out;
  }

  process(inputs: Float32Array[][]): boolean {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channel = input[0];
    if (!channel || channel.length === 0) return true;

    const resampled = this.resample(channel, this.sourceRate, TARGET_SAMPLE_RATE);
    const int16 = this.floatToInt16(resampled);
    this.port.postMessage(int16.buffer, [int16.buffer]);
    return true;
  }
}

registerProcessor("pcm-processor", PcmProcessor);
