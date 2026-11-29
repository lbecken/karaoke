import { describe, expect, it } from 'vitest';
import { decodeStem, encodePcm16, packStem, unpackStem } from '../src/core/stem-codec';

describe('stem container', () => {
  it('round-trips header and chunks', async () => {
    const blob = packStem({ version: 1, codec: 'opus', sampleRate: 48000, channels: 2, frames: 960, description: 'AQI=' }, [
      { timestamp: 0, duration: 20000, data: Uint8Array.from([1, 2, 3]) },
      { timestamp: 20000, duration: 20000, data: Uint8Array.from([4]) },
    ]);
    const { header, chunks } = await unpackStem(blob);
    expect(header).toMatchObject({ codec: 'opus', sampleRate: 48000, frames: 960, description: 'AQI=' });
    expect(chunks.map((c) => [c.timestamp, c.duration, [...c.data]])).toEqual([
      [0, 20000, [1, 2, 3]],
      [20000, 20000, [4]],
    ]);
  });

  it('rejects other files', async () => {
    await expect(unpackStem(new Blob([new Uint8Array(16)]))).rejects.toThrow(/Not a Canta stem/);
  });
});

describe('16-bit PCM stems', () => {
  it('round-trips within quantisation error, across chunk boundaries', async () => {
    const n = 150_000;
    const left = new Float32Array(n).map((_, i) => Math.sin(i / 50) * 0.8);
    const right = new Float32Array(n).map((_, i) => Math.cos(i / 70) * 0.5);
    const blob = encodePcm16([left, right], 44100);
    expect(blob.size).toBeLessThan(n * 4 + 2000);
    const out = await decodeStem(blob);
    expect(out.sampleRate).toBe(44100);
    expect(out.channels[0].length).toBe(n);
    let maxErr = 0;
    for (let i = 0; i < n; i += 13) maxErr = Math.max(maxErr, Math.abs(out.channels[0][i] - left[i]), Math.abs(out.channels[1][i] - right[i]));
    expect(maxErr).toBeLessThan(1e-4);
  });
});
