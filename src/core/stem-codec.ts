/**
 * Compressed storage for separated stems.
 *
 * Uncompressed float stems of a 5-minute stereo song are ~100 MB each (BRIEF §8). Canta encodes
 * them with WebCodecs Opus when the browser can (about 4 MB per stem at 128 kb/s), and falls back
 * to 16-bit PCM (half of float) where it cannot. Chunks go into a small container of our own:
 *
 *   "CSTM" | u32 header length | header JSON | chunks…
 *   chunk  = f64 timestamp (µs) | u32 duration (µs) | u32 byte length | bytes
 *
 * Decoding uses WebCodecs AudioDecoder for Opus. The same browser that encoded a stem decodes it,
 * since the library is per-origin storage on one device.
 */

export type StemCodec = 'opus' | 'pcm16';

export interface StemHeader {
  version: 1;
  codec: StemCodec;
  sampleRate: number;
  channels: number;
  /** Sample frames of the source, at sampleRate. */
  frames: number;
  /** Base64 of the decoder description (OpusHead), when the encoder provides one. */
  description?: string;
  bitrate?: number;
}

export interface StemChunk {
  timestamp: number;
  duration: number;
  data: Uint8Array;
}

export interface DecodedStem {
  sampleRate: number;
  channels: Float32Array[];
}

const MAGIC = 'CSTM';

// ---------- container ----------

export function packStem(header: StemHeader, chunks: StemChunk[]): Blob {
  const json = new TextEncoder().encode(JSON.stringify(header));
  const head = new Uint8Array(8);
  head.set([...MAGIC].map((c) => c.charCodeAt(0)));
  new DataView(head.buffer).setUint32(4, json.length, true);
  const parts: BlobPart[] = [head, json];
  for (const chunk of chunks) {
    const meta = new ArrayBuffer(16);
    const view = new DataView(meta);
    view.setFloat64(0, chunk.timestamp, true);
    view.setUint32(8, chunk.duration, true);
    view.setUint32(12, chunk.data.byteLength, true);
    parts.push(meta, chunk.data as Uint8Array<ArrayBuffer>);
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}

export async function unpackStem(blob: Blob): Promise<{ header: StemHeader; chunks: StemChunk[] }> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== MAGIC) throw new Error('Not a Canta stem file');
  const headerLength = view.getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + headerLength))) as StemHeader;
  const chunks: StemChunk[] = [];
  let pos = 8 + headerLength;
  while (pos + 16 <= bytes.length) {
    const timestamp = view.getFloat64(pos, true);
    const duration = view.getUint32(pos + 8, true);
    const length = view.getUint32(pos + 12, true);
    pos += 16;
    if (pos + length > bytes.length) throw new Error('Truncated stem file');
    chunks.push({ timestamp, duration, data: bytes.subarray(pos, pos + length) });
    pos += length;
  }
  return { header, chunks };
}

// ---------- 16-bit PCM ----------

const PCM_CHUNK_FRAMES = 1 << 16;

export function encodePcm16(channels: Float32Array[], sampleRate: number): Blob {
  const frames = channels[0]?.length ?? 0;
  const chunks: StemChunk[] = [];
  for (let start = 0; start < frames; start += PCM_CHUNK_FRAMES) {
    const n = Math.min(PCM_CHUNK_FRAMES, frames - start);
    const data = new Uint8Array(n * channels.length * 2);
    const view = new DataView(data.buffer);
    let o = 0;
    for (let i = 0; i < n; i++) {
      for (const ch of channels) {
        const s = Math.max(-1, Math.min(1, ch[start + i]));
        view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        o += 2;
      }
    }
    chunks.push({ timestamp: (start / sampleRate) * 1e6, duration: Math.round((n / sampleRate) * 1e6), data });
  }
  return packStem({ version: 1, codec: 'pcm16', sampleRate, channels: channels.length, frames }, chunks);
}

function decodePcm16(header: StemHeader, chunks: StemChunk[]): DecodedStem {
  const channels = Array.from({ length: header.channels }, () => new Float32Array(header.frames));
  let frame = 0;
  for (const chunk of chunks) {
    const view = new DataView(chunk.data.buffer, chunk.data.byteOffset, chunk.data.byteLength);
    const n = chunk.data.byteLength / (2 * header.channels);
    let o = 0;
    for (let i = 0; i < n && frame < header.frames; i++, frame++) {
      for (let c = 0; c < header.channels; c++) {
        channels[c][frame] = view.getInt16(o, true) / 0x8000;
        o += 2;
      }
    }
  }
  return { sampleRate: header.sampleRate, channels };
}

// ---------- Opus via WebCodecs ----------

const OPUS_BITRATE = 128_000;

export async function opusSupported(sampleRate: number, channels: number): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioDecoder === 'undefined') return false;
  try {
    const enc = await AudioEncoder.isConfigSupported({ codec: 'opus', sampleRate, numberOfChannels: channels, bitrate: OPUS_BITRATE });
    const dec = await AudioDecoder.isConfigSupported({ codec: 'opus', sampleRate, numberOfChannels: channels });
    return !!enc.supported && !!dec.supported;
  } catch {
    return false;
  }
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromBase64(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

async function encodeOpus(channels: Float32Array[], sampleRate: number): Promise<Blob> {
  const frames = channels[0].length;
  const chunks: StemChunk[] = [];
  let description: Uint8Array | undefined;
  let failure: Error | undefined;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      chunks.push({ timestamp: chunk.timestamp, duration: chunk.duration ?? 0, data });
      const d = meta?.decoderConfig?.description;
      if (d && !description) description = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d);
    },
    error: (e) => (failure = e instanceof Error ? e : new Error(String(e))),
  });
  encoder.configure({ codec: 'opus', sampleRate, numberOfChannels: channels.length, bitrate: OPUS_BITRATE });
  const block = 9600; // 200 ms at 48 kHz
  for (let start = 0; start < frames; start += block) {
    if (failure) break;
    const n = Math.min(block, frames - start);
    const planar = new Float32Array(n * channels.length);
    channels.forEach((ch, c) => planar.set(ch.subarray(start, start + n), c * n));
    const data = new AudioData({ format: 'f32-planar', sampleRate, numberOfFrames: n, numberOfChannels: channels.length, timestamp: Math.round((start / sampleRate) * 1e6), data: planar });
    encoder.encode(data);
    data.close();
    // Bound the queue so a phone does not hold the whole song twice.
    while (encoder.encodeQueueSize > 16) await new Promise((r) => setTimeout(r, 1));
  }
  await encoder.flush();
  encoder.close();
  if (failure) throw failure;
  const header: StemHeader = { version: 1, codec: 'opus', sampleRate, channels: channels.length, frames, bitrate: OPUS_BITRATE };
  if (description) header.description = toBase64(description);
  return packStem(header, chunks);
}

async function decodeOpus(header: StemHeader, chunks: StemChunk[]): Promise<DecodedStem> {
  const pieces: AudioData[] = [];
  let failure: Error | undefined;
  const decoder = new AudioDecoder({
    output: (data) => pieces.push(data),
    error: (e) => (failure = e instanceof Error ? e : new Error(String(e))),
  });
  decoder.configure({
    codec: 'opus',
    sampleRate: header.sampleRate,
    numberOfChannels: header.channels,
    ...(header.description ? { description: fromBase64(header.description) } : {}),
  });
  for (const chunk of chunks) {
    decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: chunk.timestamp, duration: chunk.duration, data: chunk.data }));
    while (decoder.decodeQueueSize > 64) await new Promise((r) => setTimeout(r, 1));
  }
  await decoder.flush();
  decoder.close();
  if (failure) throw failure;
  const outRate = pieces[0]?.sampleRate ?? header.sampleRate;
  const total = Math.round((header.frames * outRate) / header.sampleRate);
  const channels = Array.from({ length: header.channels }, () => new Float32Array(total));
  for (const piece of pieces) {
    // Place each block by its timestamp, so encoder priming never shifts the audio.
    const at = Math.round((piece.timestamp / 1e6) * outRate);
    for (let c = 0; c < header.channels; c++) {
      const plane = new Float32Array(piece.numberOfFrames);
      piece.copyTo(plane, { planeIndex: c, format: 'f32-planar' });
      const from = Math.max(0, -at);
      const to = Math.min(plane.length, total - at);
      if (to > from) channels[c].set(plane.subarray(from, to), at + from);
    }
    piece.close();
  }
  return { sampleRate: outRate, channels };
}

// ---------- public ----------

export async function encodeStem(channels: Float32Array[], sampleRate: number, prefer: StemCodec = 'opus'): Promise<{ blob: Blob; codec: StemCodec }> {
  if (prefer === 'opus' && (await opusSupported(sampleRate, channels.length))) {
    try {
      return { blob: await encodeOpus(channels, sampleRate), codec: 'opus' };
    } catch (error) {
      console.warn('Opus encoding failed; storing 16-bit PCM instead', error);
    }
  }
  return { blob: encodePcm16(channels, sampleRate), codec: 'pcm16' };
}

export async function decodeStem(blob: Blob): Promise<DecodedStem> {
  const { header, chunks } = await unpackStem(blob);
  if (header.codec === 'pcm16') return decodePcm16(header, chunks);
  if (header.codec === 'opus') return decodeOpus(header, chunks);
  throw new Error(`Unknown stem codec ${String(header.codec)}`);
}
