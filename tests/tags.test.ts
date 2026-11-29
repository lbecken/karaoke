import { describe, expect, it } from 'vitest';
import { readTags, tagsFromFileName } from '../src/core/tags';

const enc = new TextEncoder();
const bytes = (...parts: Array<number[] | Uint8Array | string>) => {
  const arrays = parts.map((p) => (typeof p === 'string' ? Uint8Array.from([...p].map((c) => c.charCodeAt(0))) : Uint8Array.from(p)));
  const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of arrays) {
    out.set(a, o);
    o += a.length;
  }
  return out;
};
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const syncsafe = (n: number) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];

function id3Frame(id: string, text: Uint8Array, encoding: number, major: 3 | 4) {
  const body = bytes([encoding], text);
  return bytes(id, major === 4 ? syncsafe(body.length) : be32(body.length), [0, 0], body);
}
function id3(major: 3 | 4, frames: Uint8Array[]) {
  const body = bytes(...frames, new Uint8Array(16)); // padding
  return bytes('ID3', [major, 0, 0], syncsafe(body.length), body, [0xff, 0xfb, 0x90, 0x00]);
}

describe('readTags', () => {
  it('reads ID3v2.3 with Latin-1 and UTF-16 text', () => {
    const utf16 = bytes([0xff, 0xfe], ...[...'Coração'].map((c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8]));
    const tag = id3(3, [id3Frame('TIT2', utf16, 1, 3), id3Frame('TPE1', bytes('Artista'), 0, 3), id3Frame('TALB', bytes('Disco'), 0, 3)]);
    expect(readTags(tag)).toEqual({ title: 'Coração', artist: 'Artista', album: 'Disco' });
  });

  it('reads ID3v2.4 with UTF-8 text and syncsafe sizes', () => {
    const tag = id3(4, [id3Frame('TIT2', enc.encode('Canção'), 3, 4), id3Frame('TPE1', enc.encode('Fulano'), 3, 4)]);
    expect(readTags(tag)).toMatchObject({ title: 'Canção', artist: 'Fulano' });
  });

  it('falls back to ID3v1', () => {
    const field = (s: string) => bytes(s, new Uint8Array(30 - s.length));
    const v1 = bytes(new Uint8Array(500), 'TAG', field('Old Title'), field('Old Artist'), field('Old Album'), new Uint8Array(35));
    expect(readTags(v1)).toEqual({ title: 'Old Title', artist: 'Old Artist', album: 'Old Album' });
  });

  it('reads MP4 ilst atoms', () => {
    const box = (type: string, ...content: Uint8Array[]) => {
      const body = bytes(...content);
      return bytes(be32(body.length + 8), type, body);
    };
    const item = (type: string, value: string) => box(type, box('data', bytes(be32(1), be32(0)), enc.encode(value)));
    const file = bytes(
      box('ftyp', bytes('M4A '), new Uint8Array(4)),
      box('moov', box('udta', box('meta', new Uint8Array(4), box('hdlr', new Uint8Array(25)), box('ilst', item('©nam', 'Mp4 Title'), item('©ART', 'Mp4 Artist'))))),
    );
    expect(readTags(file)).toEqual({ title: 'Mp4 Title', artist: 'Mp4 Artist' });
  });

  it('reads FLAC and Ogg Opus comments', () => {
    const comments = (...entries: string[]) => bytes(le32(4), 'test', le32(entries.length), ...entries.map((e) => bytes(le32(enc.encode(e).length), enc.encode(e))));
    const vc = comments('TITLE=Flac Title', 'artist=Flac Artist');
    const flac = bytes('fLaC', [0x00, 0, 0, 34], new Uint8Array(34), [0x84, (vc.length >> 16) & 255, (vc.length >> 8) & 255, vc.length & 255], vc);
    expect(readTags(flac)).toEqual({ title: 'Flac Title', artist: 'Flac Artist' });
    const ogg = bytes('OggS', new Uint8Array(40), 'OpusHead', new Uint8Array(11), 'OggS', new Uint8Array(30), 'OpusTags', comments('TITLE=Opus Title'));
    expect(readTags(ogg)).toEqual({ title: 'Opus Title' });
  });

  it('returns nothing for unknown data', () => {
    expect(readTags(new Uint8Array(1000))).toEqual({});
  });
});

describe('tagsFromFileName', () => {
  it('guesses artist and title', () => {
    expect(tagsFromFileName('Christopher Cross - Sailing.mp3')).toEqual({ artist: 'Christopher Cross', title: 'Sailing' });
    expect(tagsFromFileName('03 - Sailing.m4a')).toEqual({ title: 'Sailing' });
    expect(tagsFromFileName('my_song.flac')).toEqual({ title: 'my song' });
  });
});
