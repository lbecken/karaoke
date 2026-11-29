import type { StereoPcm } from './pcm';

/** Decodes a user file to stereo float PCM at `sampleRate` (the browser resamples). */
export async function decodeFile(file: Blob, sampleRate = 44100): Promise<StereoPcm> {
  const bytes = await file.arrayBuffer();
  const Ctx = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const context = new Ctx(2, 1, sampleRate);
  const buffer = await context.decodeAudioData(bytes);
  const left = buffer.getChannelData(0).slice();
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1).slice() : left.slice();
  return { sampleRate: buffer.sampleRate, left, right };
}
