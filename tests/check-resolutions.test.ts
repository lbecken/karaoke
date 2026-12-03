import { describe, expect, it } from 'vitest';
import { findConflicts, type Conflict } from '../src/check/conflicts';
import { diffWords, lyricTokens } from '../src/check/diff';
import { applyResolutions, makeResolution, pendingConflicts, type Choice, type Decision, type ResolutionContext } from '../src/check/resolutions';
import { cleanLyrics } from '../src/lyrics/clean';
import { untimed } from '../src/lyrics/timing';
import { heard } from './check-helpers';

const ctx: ResolutionContext = {
  id: 'r1',
  songId: 'song-1',
  createdAt: 1_700_000_000_000,
  language: 'en',
  transcriberModelId: 'whisper-small',
  alignerModelId: 'mms-fa-q4',
  lyricsSource: 'lrclib',
};

let next = 0;
function decide(line: number, word: number, lyricsWords: string[], finalText: string, choice: Choice = 'edited'): Decision {
  return { id: `d${next++}`, choice, ref: { line, word, count: lyricsWords.length }, lyricsWords, finalText };
}

/** Applies against the lines cleanLyrics gives, as the TimingDoc is built from them. */
function apply(text: string, decisions: Decision[]) {
  return applyResolutions(text, cleanLyrics(text).lines, decisions);
}

describe('applyResolutions on plain text', () => {
  const text = 'Hello, darkness my old friend\n\n[Chorus]\nI\'ve come to  talk with you again (x2)\nThe end.\n';

  it('replaces one word and keeps everything else', () => {
    const r = apply(text, [decide(0, 1, ['darkness'], 'sadness')]);
    expect(r.text).toBe(text.replace('darkness', 'sadness'));
    expect(r.skipped).toEqual([]);
  });

  it('keeps punctuation attached to untouched words and around replaced ones', () => {
    const r = apply(text, [decide(0, 0, ['Hello,'], 'Hi,')]);
    expect(r.text).toBe(text.replace('Hello,', 'Hi,'));
  });

  it('applies several decisions on one line, including deletions and insertions', () => {
    const r = apply(text, [
      decide(1, 0, ["I've"], 'I have'),
      decide(1, 3, ['talk'], ''),
      decide(1, 7, [], 'tonight'),
      decide(1, 6, ['again'], 'again,'),
    ]);
    expect(r.skipped).toEqual([]);
    expect(r.text).toBe('Hello, darkness my old friend\n\n[Chorus]\nI have come to  with you again, tonight (x2)\nThe end.\n');
    expect(r.applied).toHaveLength(4);
  });

  it('inserts at the start of a line', () => {
    const r = apply(text, [decide(2, 0, [], 'Oh,')]);
    expect(r.text).toBe(text.replace('The end.', 'Oh, The end.'));
  });

  it('deletes every word of a line', () => {
    const r = apply(text, [decide(2, 0, ['The', 'end.'], '')]);
    expect(r.text).toBe('Hello, darkness my old friend\n\n[Chorus]\nI\'ve come to  talk with you again (x2)\n\n');
    expect(cleanLyrics(r.text).lines).toHaveLength(2);
  });

  it('deletes the last word with the space before it', () => {
    expect(apply('one two three', [decide(0, 2, ['three'], '')]).text).toBe('one two');
    expect(apply('one two three', [decide(0, 0, ['one'], '')]).text).toBe('two three');
  });

  it("changes nothing for 'lyrics' and 'ignored'", () => {
    const r = apply(text, [decide(0, 1, ['darkness'], 'darkness', 'lyrics'), decide(0, 2, ['my'], 'my', 'ignored')]);
    expect(r).toEqual({ text, applied: [], skipped: [] });
  });

  it('skips stale and overlapping decisions instead of corrupting the text', () => {
    const stale = decide(0, 1, ['brightness'], 'x');
    const a = decide(0, 1, ['darkness', 'my'], 'x');
    const b = decide(0, 2, ['my'], 'y');
    const r = apply(text, [stale, a, b]);
    expect(r.skipped.map((s) => [s.decision.id, s.reason])).toEqual([
      [stale.id, 'stale'],
      [b.id, 'overlap'],
    ]);
    expect(r.text).toBe(text.replace('darkness my', 'x'));
  });

  it('accepts TimingDoc lines', () => {
    const doc = untimed(cleanLyrics(text).lines, 'en');
    expect(applyResolutions(text, doc.lines, [decide(2, 1, ['end.'], 'end!')]).text).toBe(text.replace('end.', 'end!'));
  });

  it('keeps Windows line endings', () => {
    const crlf = 'one two\r\nthree four\r\n';
    expect(apply(crlf, [decide(1, 1, ['four'], 'five')]).text).toBe('one two\r\nthree five\r\n');
  });
});

describe('applyResolutions on LRC', () => {
  const lrc = '[ar:Someone]\n[offset:+0]\n[00:12.00]First line here\n[00:15.50] <00:15.50>Second <00:16.00>line, here\n[00:20.00]\n[00:21.00]Third line\n';

  it('changes only the words, keeping time tags, word tags and metadata', () => {
    const r = apply(lrc, [decide(1, 1, ['line,'], 'time,'), decide(0, 2, ['here'], 'there'), decide(2, 2, [], 'again')]);
    expect(r.skipped).toEqual([]);
    expect(r.text).toBe('[ar:Someone]\n[offset:+0]\n[00:12.00]First line there\n[00:15.50] <00:15.50>Second <00:16.00>time, here\n[00:20.00]\n[00:21.00]Third line again\n');
  });

  it('deletes a word without touching the next word tag', () => {
    expect(apply(lrc, [decide(1, 0, ['Second'], '')]).text).toBe(lrc.replace('<00:15.50>Second <00:16.00>', '<00:15.50><00:16.00>'));
  });

  it('maps lines in time order, not file order', () => {
    const shuffled = '[00:30.00]Later line\n[00:10.00]Earlier line\n';
    const r = apply(shuffled, [decide(0, 0, ['Earlier'], 'First')]);
    expect(r.text).toBe('[00:30.00]Later line\n[00:10.00]First line\n');
  });

  it('refuses to edit a line shared by several time tags', () => {
    const shared = '[00:10.00][00:40.00]Chorus words\n[00:20.00]Verse words\n';
    const r = apply(shared, [decide(2, 0, ['Chorus'], 'Choral'), decide(1, 0, ['Verse'], 'Versed')]);
    expect(r.skipped.map((s) => s.reason)).toEqual(['repeated-line']);
    expect(r.text).toBe('[00:10.00][00:40.00]Chorus words\n[00:20.00]Versed words\n');
  });

  it('refuses everything when the lines do not belong to the text', () => {
    const r = applyResolutions(lrc, [{ text: 'Something else' }], [decide(0, 0, ['Something'], 'x')]);
    expect(r.skipped.map((s) => s.reason)).toEqual(['unmapped-text']);
    expect(r.text).toBe(lrc);
  });
});

describe('end to end and records', () => {
  const text = '[00:00.00]I am sailing stormy waters\n[00:03.00]to be near you\n';
  const lines = cleanLyrics(text).lines;
  const tdoc = untimed(lines, 'en');
  tdoc.lines.forEach((l, li) => l.words.forEach((w, i) => Object.assign(w, { start: li * 3 + i * 0.5, end: li * 3 + (i + 1) * 0.5, confidence: 0.7 })));
  const conflicts = findConflicts(diffWords(lyricTokens(tdoc), heard([[0, 'I am sailing stormy daughters'], [3, 'to be near you tonight']]), 'en'));

  it('records and applies a decision from a conflict', () => {
    const c = conflicts.find((x) => x.kind === 'different')!;
    const res = makeResolution(c, 'heard', ctx, { score: 0.3 });
    expect(res).toMatchObject({ version: 1, conflictId: c.id, choice: 'heard', finalText: 'daughters', lyricsWords: ['waters'], score: 0.3, start: 2, end: 2.5 });
    expect(JSON.parse(JSON.stringify(res))).toEqual(res);
    const ins = makeResolution(conflicts.find((x) => x.kind === 'not-in-lyrics')!, 'edited', { ...ctx, id: 'r2' }, { edited: '  tonight,  ' });
    expect(ins.finalText).toBe('tonight,');
    expect(applyResolutions(text, tdoc.lines, [res, ins]).text).toBe('[00:00.00]I am sailing stormy daughters\n[00:03.00]to be near you tonight,\n');
  });

  it('keeps settled conflicts out of the pending list', () => {
    const kept = makeResolution(conflicts[0], 'lyrics', ctx);
    expect(kept.finalText).toBe(conflicts[0].lyricsWords.join(' '));
    const pending = pendingConflicts<Conflict>(conflicts, [kept]);
    expect(pending.map((c) => c.id)).toEqual(conflicts.slice(1).map((c) => c.id));
  });
});
