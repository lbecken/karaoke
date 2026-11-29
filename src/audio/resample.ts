/**
 * Band-limited resampling of mono float PCM with a Kaiser-windowed sinc filter.
 *
 * Runs anywhere (main thread, workers, Node tests), unlike OfflineAudioContext. When the
 * rate ratio reduces to a small fraction (44100→16000 is 160/441) the filter is
 * precomputed per output phase, which makes a 5-minute song take well under a second.
 */

export interface ResampleOptions {
  /** Filter half-length in zero crossings of the low-pass sinc. Higher = sharper, slower. */
  zeroCrossings?: number;
  /** Kaiser window beta. */
  beta?: number;
  /** Cutoff as a fraction of the lower Nyquist frequency. */
  rolloff?: number;
}

export function resample(input: Float32Array, fromRate: number, toRate: number, options: ResampleOptions = {}): Float32Array {
  if (!(fromRate > 0 && toRate > 0)) throw new Error(`Invalid sample rates ${fromRate} → ${toRate}`);
  if (fromRate === toRate) return input.slice();
  const zeroCrossings = options.zeroCrossings ?? 16;
  const beta = options.beta ?? 8.6;
  const rolloff = options.rolloff ?? 0.945;

  const outLength = Math.floor((input.length * toRate) / fromRate);
  const output = new Float32Array(outLength);
  // Cutoff relative to the input sample rate (cycles per input sample, Nyquist = 0.5).
  const cutoff = 0.5 * rolloff * Math.min(1, toRate / fromRate);
  const halfWidth = Math.ceil(zeroCrossings / (2 * cutoff)); // in input samples
  const i0Beta = besselI0(beta);

  const kernel = (x: number): number => {
    // x: distance in input samples from the output sample position.
    const r = x / (halfWidth + 1);
    if (r <= -1 || r >= 1) return 0;
    const w = besselI0(beta * Math.sqrt(1 - r * r)) / i0Beta;
    const arg = 2 * cutoff * x;
    const sinc = arg === 0 ? 1 : Math.sin(Math.PI * arg) / (Math.PI * arg);
    return 2 * cutoff * sinc * w;
  };

  const g = gcd(Math.round(fromRate), Math.round(toRate));
  const up = Math.round(toRate) / g; // number of distinct output phases
  const down = Math.round(fromRate) / g;
  const taps = 2 * halfWidth + 1;

  if (Number.isInteger(fromRate) && Number.isInteger(toRate) && up <= 2048) {
    // Polyphase: output sample i sits at input position i*down/up = base + phase/up.
    const table = new Float32Array(up * taps);
    for (let phase = 0; phase < up; phase++) {
      const frac = phase / up;
      for (let k = 0; k < taps; k++) table[phase * taps + k] = kernel(k - halfWidth - frac);
    }
    for (let i = 0; i < outLength; i++) {
      const pos = i * down;
      const base = Math.floor(pos / up);
      const phase = pos - base * up;
      const offset = phase * taps;
      let sum = 0;
      const start = base - halfWidth;
      for (let k = 0; k < taps; k++) {
        const n = start + k;
        if (n >= 0 && n < input.length) sum += input[n] * table[offset + k];
      }
      output[i] = sum;
    }
    return output;
  }

  // General ratio: evaluate the kernel directly.
  const step = fromRate / toRate;
  for (let i = 0; i < outLength; i++) {
    const pos = i * step;
    const base = Math.floor(pos);
    const frac = pos - base;
    let sum = 0;
    for (let k = -halfWidth; k <= halfWidth; k++) {
      const n = base + k;
      if (n >= 0 && n < input.length) sum += input[n] * kernel(k - frac);
    }
    output[i] = sum;
  }
  return output;
}

function besselI0(x: number): number {
  let sum = 1;
  let term = 1;
  const half = x / 2;
  for (let k = 1; k < 50; k++) {
    term *= (half / k) * (half / k);
    sum += term;
    if (term < 1e-12 * sum) break;
  }
  return sum;
}

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}
