// The lyrics check as wired into the app: settled conflicts after re-alignment, transcripts,
// drafts, model choice per device, song state, and the corrections export.
import { describe, expect, it } from 'vitest';
import { PRIOR } from '../src/check/calibrate';
import { findConflicts, type Conflict } from '../src/check/conflicts';
import { diffWords, lyricTokens } from '../src/check/diff';
import { buildCorrectionsExport, exportFileName } from '../src/check/export';
import { makeResolution, pendingConflicts, SETTLED_TOLERANCE_SECONDS, type ResolutionContext } from '../src/check/resolutions';
import { checkLyrics, draftLyrics, makeTranscript, whisperLanguage } from '../src/check/transcript';
import { isPlayable, pendingStages, recoverInterrupted, songStatus, withLyrics, type Song } from '../src/core/song';
import { autoTranscriber, availableTranscribers, chooseTranscriber, shouldConfirmDownload } from '../src/core/transcriber';
import type { EnvInfo } from '../src/metrics/env';
import { doc, heard } from './check-helpers';

const ctx: ResolutionContext = {
  id: 'r1',
  songId: 'song-1',
  createdAt: 1_700_000_000_000,
  language: 'en',
  transcriberModelId: 'whisper-base-q8',
  alignerModelId: 'mms-fa-q4',
  lyricsSource: 'manual',
};

/** Conflicts for lyrics whose first line starts at `shift` s; the transcript stays where it is. */
function conflictsAt(shift: number): Conflict[] {
  const lyrics = doc([
    [10 + shift, 'the evening light is coming home'],
    [40 + shift, 'the evening light is coming home'],
  ]);
  return findConflicts(diffWords(lyricTokens(lyrics), heard([[10, 'the morning light is coming home'], [40, 'the morning light is coming home']]), 'en'));
}

describe('settled conflicts after re-alignment', () => {
  it('stays settled when the start moves across a whole second', () => {
    const before = conflictsAt(-0.1); // starts at 10.4 s and 40.4 s ("evening" is the second word)
    expect(before).toHaveLength(2);
    const kept = makeResolution(before[0], 'lyrics', ctx);
    const after = conflictsAt(0.2); // 10.7 s: the rounded second changes, and with it the id
    expect(after[0].id).not.toBe(before[0].id);
    const pending = pendingConflicts(after, [kept], { language: 'en' });
    expect(pending.map((c) => c.start)).toEqual([after[1].start]);
  });

  it('does not settle the same words in another repeat', () => {
    const c = conflictsAt(0);
    const pending = pendingConflicts(c, [makeResolution(c[0], 'ignored', ctx)]);
    expect(pending).toEqual([c[1]]);
    expect(c[1].start - c[0].start).toBeGreaterThan(SETTLED_TOLERANCE_SECONDS);
  });

  it('does not settle a conflict whose words changed', () => {
    const c = conflictsAt(0);
    const other = { ...c[0], id: 'x', lyricsWords: ['afternoon'] };
    expect(pendingConflicts([other], [makeResolution(c[0], 'lyrics', ctx)])).toEqual([other]);
  });

  it('settles an edit the transcript still disagrees with', () => {
    const c = conflictsAt(0)[0];
    const edited = makeResolution(c, 'edited', ctx, { edited: 'Mornin’' });
    const recomputed = { ...c, id: 'new', start: c.start + 0.8, lyricsWords: ['Mornin’'], heardWords: c.heardWords };
    // "Mornin’" normalises like "morning" (dropped g), so it would not even conflict; use another word.
    const again = { ...recomputed, lyricsWords: ['dawning'] };
    const editedDawn = makeResolution(c, 'edited', ctx, { edited: 'dawning' });
    expect(pendingConflicts([recomputed], [edited])).toEqual([]);
    expect(pendingConflicts([again], [editedDawn])).toEqual([]);
    expect(pendingConflicts([again], [edited])).toEqual([again]);
  });

  it('still settles by id alone (records without words)', () => {
    const c = conflictsAt(0);
    expect(pendingConflicts(c, [{ conflictId: c[1].id }])).toEqual([c[0]]);
  });
});

describe('transcripts', () => {
  const result = {
    words: [
      { text: ' la', start: 1, end: 1.2 },
      { text: 'la', start: 1.2, end: 1.4 },
      { text: 'la', start: 1.4, end: 1.6 },
      { text: 'la', start: 1.6, end: 1.8 },
      { text: 'la', start: 1.8, end: 2 },
      { text: 'la', start: 2, end: 2.2 },
      { text: 'hold', start: 6, end: 6.3 },
      { text: 'on', start: 6.3, end: 6.6 },
    ],
    chunks: [
      { start: 0.5, end: 3, text: 'la la la la la la', ms: 10 },
      { start: 5.5, end: 8, text: 'hold on', ms: 10 },
    ],
  };

  it('maps song languages to Whisper codes', () => {
    expect(whisperLanguage('pt-BR')).toBe('pt');
    expect(whisperLanguage('en')).toBe('en');
  });

  it('runs the loop filter before storing', () => {
    const t = makeTranscript(result, { modelId: 'whisper-tiny-q8', backend: 'wasm', language: 'pt-BR', audio: 'original', createdAt: 5 });
    expect(t.words.map((w) => w.text.trim())).toEqual(['la', 'la', 'la', 'la', 'hold', 'on']);
    expect(t).toMatchObject({ rawWords: 8, whisperLanguage: 'pt', language: 'pt-BR', createdAt: 5, chunks: [{ start: 0.5, end: 3 }, { start: 5.5, end: 8 }] });
  });

  it('drafts one line per chunk', () => {
    const t = makeTranscript(result, { modelId: 'm', backend: 'wasm', language: 'en', audio: 'vocals', createdAt: 0 });
    expect(draftLyrics(t)).toBe('la la la la\nhold on');
    expect(draftLyrics({ chunks: [], words: [{ text: 'hi', start: 0, end: 1 }] })).toBe('hi');
  });

  it('checks lyrics against a transcript, leaving settled conflicts out', () => {
    const lyrics = doc([
      [2, 'the evening light is coming home'],
      [7.5, 'we sing all night long'],
    ]);
    const transcript = { words: heard([[2, 'the morning light is coming home'], [7.5, 'we sing together all night long']]) };
    const first = checkLyrics(lyrics, transcript, [], PRIOR);
    const all = [...first.review, ...first.minor];
    expect(all.map((c) => c.kind).sort()).toEqual(['different', 'not-in-lyrics']);
    expect(first.summary.agreement).toBeCloseTo(10 / 11);
    const kept = makeResolution(all.find((c) => c.kind === 'not-in-lyrics')!, 'lyrics', ctx);
    const second = checkLyrics(lyrics, transcript, [kept], PRIOR);
    expect([...second.review, ...second.minor].map((c) => c.kind)).toEqual(['different']);
    expect(second.settled).toBe(1);
  });
});

const env = (over: Partial<EnvInfo> & { f16?: boolean; webgpu?: boolean } = {}): EnvInfo => ({
  userAgent: 'x',
  isIOS: false,
  isAndroid: false,
  crossOriginIsolated: true,
  sharedArrayBuffer: true,
  wasmSimd: true,
  screen: '1x1',
  gpu: over.webgpu ? { available: true, features: over.f16 ? ['shader-f16'] : [] } : { available: false },
  ...over,
});

describe('transcriber choice', () => {
  it('picks a model per device', () => {
    expect(autoTranscriber(env({ webgpu: true, f16: true }))).toMatchObject({ modelId: 'whisper-turbo-q4f16', backend: 'webgpu' });
    expect(autoTranscriber(env({ webgpu: true }))).toMatchObject({ modelId: 'whisper-small-fp32-q4', backend: 'webgpu' });
    expect(autoTranscriber(env())).toMatchObject({ modelId: 'whisper-small-q8', backend: 'wasm' });
    expect(autoTranscriber(env({ isIOS: true, webgpu: true, f16: true }))).toMatchObject({ modelId: 'whisper-base-q8', backend: 'wasm', mobile: true });
    expect(autoTranscriber(env({ isAndroid: true }))).toMatchObject({ modelId: 'whisper-base-q8', backend: 'wasm' });
    expect(autoTranscriber(env({ deviceMemoryGB: 2 }))).toMatchObject({ modelId: 'whisper-base-q8', backend: 'wasm' });
  });

  it('honours a Settings override the device can run, else falls back to auto', () => {
    expect(chooseTranscriber(env(), 'whisper-tiny-q8')).toMatchObject({ modelId: 'whisper-tiny-q8', backend: 'wasm', reason: 'chosen-in-settings' });
    expect(chooseTranscriber(env(), 'whisper-turbo-q4f16')).toMatchObject({ modelId: 'whisper-small-q8', reason: 'desktop-cpu' });
    expect(chooseTranscriber(env({ webgpu: true, f16: true }), 'whisper-base-q8')).toMatchObject({ backend: 'webgpu' });
    expect(availableTranscribers(env()).every((m) => m.backends.includes('wasm'))).toBe(true);
    expect(availableTranscribers(env({ webgpu: true, f16: true })).map((m) => m.id)).toContain('whisper-turbo-q4f16');
  });

  it('confirms large downloads everywhere and every download on phones', () => {
    expect(shouldConfirmDownload(0, true)).toBe(false);
    expect(shouldConfirmDownload(44e6, false)).toBe(false);
    expect(shouldConfirmDownload(44e6, true)).toBe(true);
    expect(shouldConfirmDownload(250e6, false)).toBe(true);
  });
});

describe('song state with a transcription', () => {
  const song: Song = {
    id: 's1',
    title: 'T',
    artist: 'A',
    durationS: 20,
    fileName: 'x.mp3',
    createdAt: 0,
    updatedAt: 0,
    mode: 'lyrics-only',
    tier: 'lyrics-only',
    status: 'ready',
    stages: { align: { status: 'done', attempts: 0 } },
    files: { timing: { name: 'timing', bytes: 10 }, transcript: { name: 'transcript', bytes: 20 } },
    lyrics: { text: 'a b', source: 'manual', language: 'en', synced: false, updatedAt: 1 },
  };

  it('never makes transcription a pipeline stage or a failure', () => {
    for (const status of ['running', 'failed', 'cancelled', 'interrupted'] as const) {
      const s = { ...song, transcription: { status, attempts: 1 } };
      expect(pendingStages(s)).toEqual([]);
      expect(songStatus(s)).toBe('ready');
      expect(isPlayable(s)).toBe(true);
    }
  });

  it('marks a transcription cut off by a page kill as interrupted', () => {
    const s = recoverInterrupted({ ...song, transcription: { status: 'running', attempts: 2 } }, 9);
    expect(s.transcription).toMatchObject({ status: 'interrupted', attempts: 2, finishedAt: 9 });
    expect(s.status).toBe('ready');
  });

  it('keeps the transcript when the lyrics change', () => {
    const s = withLyrics(song, { ...song.lyrics!, text: 'a c', updatedAt: 2 });
    expect(s.files.transcript).toEqual(song.files.transcript);
    expect(s.files.timing).toBeUndefined();
  });
});

describe('corrections export', () => {
  it('holds the schema, app version, records and model', () => {
    const c = conflictsAt(0)[0];
    const r = makeResolution(c, 'heard', ctx);
    const out = buildCorrectionsExport([r], PRIOR, { version: '0.0.1', commit: 'abc' }, Date.UTC(2026, 11, 2));
    expect(out).toMatchObject({ schema: 'canta-corrections', schemaVersion: 1, exportedAt: '2026-12-02T00:00:00.000Z', app: { name: 'Canta', version: '0.0.1' }, records: [r], calibration: PRIOR });
    expect(JSON.parse(JSON.stringify(out))).toEqual(out);
    expect(exportFileName(Date.UTC(2026, 11, 2))).toBe('canta-corrections-2026-12-02.json');
  });
});
