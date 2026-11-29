/**
 * Reads title, artist and album from common audio file tags, without dependencies:
 * ID3v2.2/2.3/2.4 and ID3v1 (MP3), MP4/M4A `ilst` atoms, FLAC and Ogg (Vorbis/Opus) comments.
 * Anything unreadable is skipped; the caller falls back to the file name.
 */

export interface Tags {
  title?: string;
  artist?: string;
  album?: string;
}

const latin1 = new TextDecoder('latin1');
const utf8 = new TextDecoder('utf-8');

function clean(s: string | undefined): string | undefined {
  const v = s?.replace(/\0+$/g, '').replace(/\0/g, ' ').trim();
  return v ? v : undefined;
}

function ascii(b: Uint8Array, offset: number, length: number): string {
  let s = '';
  for (let i = 0; i < length && offset + i < b.length; i++) s += String.fromCharCode(b[offset + i]);
  return s;
}

export function readTags(bytes: Uint8Array): Tags {
  try {
    if (ascii(bytes, 0, 3) === 'ID3') {
      const t = readId3v2(bytes);
      if (t.title || t.artist) return t;
    }
    if (ascii(bytes, 0, 4) === 'fLaC') return readFlac(bytes);
    if (ascii(bytes, 0, 4) === 'OggS') return readOgg(bytes);
    if (ascii(bytes, 4, 4) === 'ftyp') return readMp4(bytes);
    return readId3v1(bytes);
  } catch {
    return {};
  }
}

// ---------- ID3 ----------

function syncsafe(b: Uint8Array, o: number): number {
  return ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);
}

function decodeId3Text(frame: Uint8Array): string {
  const encoding = frame[0];
  const body = frame.subarray(1);
  switch (encoding) {
    case 0:
      return latin1.decode(body);
    case 1:
      return new TextDecoder(body[0] === 0xfe && body[1] === 0xff ? 'utf-16be' : 'utf-16le').decode(body.subarray(body[0] === 0xff || body[0] === 0xfe ? 2 : 0));
    case 2:
      return new TextDecoder('utf-16be').decode(body);
    case 3:
      return utf8.decode(body);
    default:
      return '';
  }
}

function removeUnsync(b: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < b.length; i++) {
    out.push(b[i]);
    if (b[i] === 0xff && b[i + 1] === 0x00) i++;
  }
  return Uint8Array.from(out);
}

function readId3v2(bytes: Uint8Array): Tags {
  const major = bytes[3];
  const flags = bytes[5];
  const size = syncsafe(bytes, 6);
  let tag = bytes.subarray(10, 10 + size);
  if (flags & 0x80 && major < 4) tag = removeUnsync(tag);
  let pos = 0;
  if (flags & 0x40 && major >= 3) {
    // Extended header: v2.4 size is syncsafe and includes itself; v2.3 excludes its 4 size bytes.
    pos = major === 4 ? syncsafe(tag, 0) : ((tag[0] << 24) | (tag[1] << 16) | (tag[2] << 8) | tag[3]) + 4;
  }
  const ids = major === 2 ? { title: 'TT2', artist: 'TP1', album: 'TAL' } : { title: 'TIT2', artist: 'TPE1', album: 'TALB' };
  const out: Tags = {};
  const idLen = major === 2 ? 3 : 4;
  const headerLen = major === 2 ? 6 : 10;
  while (pos + headerLen <= tag.length) {
    const id = ascii(tag, pos, idLen);
    if (!/^[A-Z0-9]+$/.test(id)) break; // padding
    const frameSize =
      major === 2
        ? (tag[pos + 3] << 16) | (tag[pos + 4] << 8) | tag[pos + 5]
        : major === 4
          ? syncsafe(tag, pos + 4)
          : ((tag[pos + 4] << 24) | (tag[pos + 5] << 16) | (tag[pos + 6] << 8) | tag[pos + 7]) >>> 0;
    const start = pos + headerLen;
    if (frameSize <= 0 || start + frameSize > tag.length) break;
    const frame = tag.subarray(start, start + frameSize);
    if (id === ids.title) out.title = clean(decodeId3Text(frame));
    else if (id === ids.artist) out.artist = clean(decodeId3Text(frame));
    else if (id === ids.album) out.album = clean(decodeId3Text(frame));
    pos = start + frameSize;
  }
  return out;
}

function readId3v1(bytes: Uint8Array): Tags {
  if (bytes.length < 128) return {};
  const o = bytes.length - 128;
  if (ascii(bytes, o, 3) !== 'TAG') return {};
  const field = (start: number) => clean(latin1.decode(bytes.subarray(o + start, o + start + 30)));
  return { title: field(3), artist: field(33), album: field(63) };
}

// ---------- MP4 ----------

function u32(b: Uint8Array, o: number): number {
  return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
}

function* boxes(b: Uint8Array, start: number, end: number): Generator<{ type: string; start: number; end: number }> {
  let pos = start;
  while (pos + 8 <= end) {
    let size = u32(b, pos);
    const type = ascii(b, pos + 4, 4);
    let header = 8;
    if (size === 1) {
      size = Number((BigInt(u32(b, pos + 8)) << 32n) | BigInt(u32(b, pos + 12)));
      header = 16;
    } else if (size === 0) size = end - pos;
    if (size < header || pos + size > end) return;
    yield { type, start: pos + header, end: pos + size };
    pos += size;
  }
}

function child(b: Uint8Array, parent: { start: number; end: number }, type: string, skip = 0) {
  for (const box of boxes(b, parent.start + skip, parent.end)) if (box.type === type) return box;
  return undefined;
}

function readMp4(bytes: Uint8Array): Tags {
  const root = { start: 0, end: bytes.length };
  const moov = child(bytes, root, 'moov');
  const udta = moov && child(bytes, moov, 'udta');
  const meta = udta && child(bytes, udta, 'meta');
  const ilst = meta && child(bytes, meta, 'ilst', 4); // meta is a full box: skip version + flags
  if (!ilst) return {};
  const out: Tags = {};
  for (const item of boxes(bytes, ilst.start, ilst.end)) {
    const data = child(bytes, item, 'data');
    if (!data) continue;
    const value = clean(utf8.decode(bytes.subarray(data.start + 8, data.end)));
    if (item.type === '©nam') out.title = value;
    else if (item.type === '©ART') out.artist = value;
    else if (item.type === '©alb') out.album = value;
  }
  return out;
}

// ---------- Vorbis comments (FLAC, Ogg) ----------

function le32(b: Uint8Array, o: number): number {
  return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
}

function readVorbisComments(b: Uint8Array, offset: number): Tags {
  let pos = offset;
  const vendor = le32(b, pos);
  pos += 4 + vendor;
  const count = le32(b, pos);
  pos += 4;
  const out: Tags = {};
  for (let i = 0; i < count && pos + 4 <= b.length; i++) {
    const len = le32(b, pos);
    pos += 4;
    if (pos + len > b.length) break;
    const entry = utf8.decode(b.subarray(pos, pos + len));
    pos += len;
    const eq = entry.indexOf('=');
    if (eq < 0) continue;
    const key = entry.slice(0, eq).toUpperCase();
    const value = clean(entry.slice(eq + 1));
    if (key === 'TITLE') out.title ??= value;
    else if (key === 'ARTIST') out.artist ??= value;
    else if (key === 'ALBUM') out.album ??= value;
  }
  return out;
}

function readFlac(bytes: Uint8Array): Tags {
  let pos = 4;
  while (pos + 4 <= bytes.length) {
    const header = bytes[pos];
    const type = header & 0x7f;
    const length = (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
    if (type === 4) return readVorbisComments(bytes.subarray(0, pos + 4 + length), pos + 4);
    if (header & 0x80) break;
    pos += 4 + length;
  }
  return {};
}

function readOgg(bytes: Uint8Array): Tags {
  // The comment header sits in the first pages; find its signature and parse from there.
  const window = bytes.subarray(0, Math.min(bytes.length, 256 * 1024));
  for (const [sig, skip] of [
    ['OpusTags', 8],
    ['\u0003vorbis', 7],
  ] as const) {
    const at = indexOf(window, sig);
    if (at >= 0) return readVorbisComments(window, at + skip);
  }
  return {};
}

function indexOf(b: Uint8Array, s: string): number {
  outer: for (let i = 0; i + s.length <= b.length; i++) {
    for (let j = 0; j < s.length; j++) if (b[i + j] !== s.charCodeAt(j)) continue outer;
    return i;
  }
  return -1;
}

// ---------- file name ----------

/** "Artist - Title.mp3", "01 - Title.mp3", "Title.mp3" → best guess. */
export function tagsFromFileName(name: string): Tags {
  const base = name
    .replace(/\.[^.]+$/, '')
    .replace(/_/g, ' ')
    .replace(/^\s*\d{1,3}\s*[-._)]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = base.split(/\s+-\s+/);
  if (parts.length >= 2) return { artist: parts[0], title: parts.slice(1).join(' - ') };
  return { title: base || undefined };
}
