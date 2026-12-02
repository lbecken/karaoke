import { describe, expect, it } from 'vitest';
import { findConflicts, summarizeCheck } from '../src/check/conflicts';
import { diffWords, lyricTokens } from '../src/check/diff';
import { wordKeys } from '../src/check/words';
import type { SongLanguage } from '../src/languages';
import type { TimingDoc } from '../src/lyrics/timing';
import type { TranscribedWord } from '../src/workers/protocol';
import { doc, heard } from './check-helpers';

function check(d: TimingDoc, h: TranscribedWord[], lang: SongLanguage = 'en') {
  const diff = diffWords(lyricTokens(d), h, lang);
  return { diff, conflicts: findConflicts(diff) };
}

describe('findConflicts', () => {
  it('finds nothing for identical text', () => {
    const { diff, conflicts } = check(doc([[0, 'Sailing, I am sailing'], [5, 'Home again across the sea']]), heard([[0, 'sailing I am sailing'], [5, 'home again across the sea']]));
    expect(conflicts).toEqual([]);
    expect(diff.summary.agreement).toBe(1);
  });

  it('ignores accents, case and punctuation', () => {
    const { conflicts } = check(doc([[0, 'Você é o meu Coração!']], 'pt-BR'), heard([[0, 'voce e o meu coracao']]), 'pt-BR');
    expect(conflicts).toEqual([]);
  });

  it('reports one substituted word', () => {
    const { conflicts } = check(doc([[0, 'I am sailing, stormy waters']]), heard([[0, 'I am sailing stormy daughters']]));
    expect(conflicts).toHaveLength(1);
    const c = conflicts[0];
    expect(c.kind).toBe('different');
    expect(c.ref).toEqual({ line: 0, word: 4, count: 1 });
    expect(c.lyricsWords).toEqual(['waters']);
    expect(c.heardWords.map((w) => w.text)).toEqual(['daughters']);
    expect(c.start).toBe(2);
    expect(c.end).toBe(2.5);
    expect(c.minor).toBe(false);
    expect(c.features.kindDifferent).toBe(1);
    expect(c.features.similarity).toBeGreaterThan(0.5);
    expect(c.features.confidenceMean).toBeCloseTo(0.8);
    expect(c.features.localAgreement).toBe(1);
    expect(c.features.wholeLine).toBe(0);
    expect(c.features.duration).toBeCloseTo(0.5);
  });

  it('reports a lyrics line that was not heard as a whole-line conflict', () => {
    const { conflicts } = check(doc([[0, 'first line here'], [4, 'second line missing'], [8, 'third line here']]), heard([[0, 'first line here'], [8, 'third line here']]));
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ kind: 'not-heard', ref: { line: 1, word: 0, count: 3 }, start: 4, end: 5.5, heardWords: [] });
    expect(conflicts[0].features.wholeLine).toBe(1);
    expect(conflicts[0].features.similarity).toBe(0);
  });

  it('reports extra heard words with an insertion point', () => {
    const { conflicts } = check(doc([[0, 'take me home'], [5, 'country roads']]), heard([[0, 'take me home tonight'], [5, 'country roads']]));
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ kind: 'not-in-lyrics', ref: { line: 0, word: 3, count: 0 }, lyricsWords: [], start: 1.5, end: 2 });
    // Closer in time to the next line: inserted at its start.
    const next = check(doc([[0, 'take me home'], [5, 'country roads']]), heard([[0, 'take me home'], [4.5, 'oh'], [5, 'country roads']])).conflicts;
    expect(next[0].ref).toEqual({ line: 1, word: 0, count: 0 });
  });

  it('keeps each conflict within one line', () => {
    const { conflicts } = check(doc([[0, 'one two three'], [2, 'four five six']]), heard([[0, 'one two tree'], [1.6, 'for five six']]));
    expect(conflicts.map((c) => [c.ref.line, c.lyricsWords.join(' '), c.heardWords.map((w) => w.text).join(' ')])).toEqual([
      [0, 'three', 'tree'],
      [1, 'four', 'for'],
    ]);
  });

  it('puts an error in a repeated chorus on the repeat where it happened', () => {
    const chorus = 'we will rock you';
    const lyrics = doc([[10, chorus], [20, 'verse words here'], [40, chorus]]);
    // Both repeats heard, the second one wrong.
    const both = check(lyrics, heard([[10, chorus], [20, 'verse words here'], [40, 'we will lock you']])).conflicts;
    expect(both).toHaveLength(1);
    expect(both[0]).toMatchObject({ kind: 'different', ref: { line: 2, word: 2, count: 1 } });
    // Only the second repeat heard (with the error): without the time band the first repeat would
    // be an equally good match.
    const second = check(lyrics, heard([[40, 'we will lock you']])).conflicts;
    const different = second.filter((c) => c.kind === 'different');
    expect(different).toHaveLength(1);
    expect(different[0].ref.line).toBe(2);
    expect(different[0].start).toBe(41);
    expect(second.filter((c) => c.kind === 'not-heard').map((c) => c.ref.line)).toEqual([0, 1]);
  });

  it('uses the time band when the lyrics leave out a repeat', () => {
    // The lyrics write the chorus once (at 40 s); it is sung twice, the second time with an error.
    const lyrics = doc([[2, 'intro words'], [40, 'we will rock you']]);
    const h = heard([[2, 'intro words'], [10, 'we will rock you'], [40, 'we will lock you']]);
    const banded = findConflicts(diffWords(lyricTokens(lyrics), h, 'en'));
    expect(banded.map((c) => [c.kind, c.ref.line, Math.round(c.start)])).toEqual([
      ['not-in-lyrics', 0, 10],
      ['different', 1, 41],
    ]);
    // Without the band the lyric chorus would pair with the error-free first repeat, and the
    // error at 40 s would only show up as words missing from the lyrics.
    const unbanded = findConflicts(diffWords(lyricTokens(lyrics), h, 'en', { bandSeconds: Infinity }));
    expect(unbanded.map((c) => c.kind)).toEqual(['not-in-lyrics']);
  });

  it('widens to whole tokens (numbers)', () => {
    const { conflicts } = check(doc([[0, 'party like 1999']]), heard([[0, 'party like nineteen ninety five']]));
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].lyricsWords).toEqual(['1999']);
    expect(conflicts[0].heardWords.map((w) => w.text)).toEqual(['nineteen', 'ninety', 'five']);
    expect(check(doc([[0, 'party like 1999']]), heard([[0, 'party like nineteen ninety-nine']])).conflicts).toEqual([]);
  });

  it('marks vocable-only differences as minor', () => {
    const { conflicts } = check(doc([[0, 'I need you tonight']]), heard([[0, 'oh I need you yeah tonight ooooh']]));
    expect(conflicts.length).toBeGreaterThan(0);
    expect(conflicts.every((c) => c.minor && c.features.vocablesOnly === 1)).toBe(true);
    const mixed = check(doc([[0, 'I need you tonight']]), heard([[0, 'I need you baby tonight']])).conflicts;
    expect(mixed[0].minor).toBe(false);
  });

  it('gives the same ids when recomputed', () => {
    const d = doc([[0, 'I am sailing stormy waters'], [3, 'to be near you'], [6, 'to be free']]);
    const h = heard([[0, 'I am sailing stormy daughters'], [3, 'to be near'], [6, 'to be free yeah']]);
    const a = check(d, h).conflicts;
    const b = check(structuredClone(d), structuredClone(h)).conflicts;
    expect(a.length).toBe(3);
    expect(b.map((c) => c.id)).toEqual(a.map((c) => c.id));
    expect(new Set(a.map((c) => c.id)).size).toBe(3);
    // A small timing change keeps the id; a different word changes it.
    const shifted = check(doc([[0.1, 'I am sailing stormy waters']]), heard([[0.1, 'I am sailing stormy daughters']])).conflicts;
    expect(shifted[0].id).toBe(a[0].id);
    const other = check(doc([[0, 'I am sailing stormy waters']]), heard([[0, 'I am sailing stormy otters']])).conflicts;
    expect(other[0].id).not.toBe(a[0].id);
  });

  it('works for Brazilian Portuguese', () => {
    const d = doc([[0, 'Eu sei que vou te amar'], [4, 'Por toda a minha vida eu vou te amar']], 'pt-BR');
    const h = heard([[0, 'eu sei que vou te amar'], [4, 'por toda minha vida eu vou te amar']]);
    const { conflicts } = check(d, h, 'pt-BR');
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ kind: 'not-heard', lyricsWords: ['a'], ref: { line: 1, word: 2, count: 1 } });
  });

  it('interpolates times when nothing in the conflict is timed', () => {
    const d = doc([[NaN, 'one two three four']]);
    const { conflicts } = check(d, [
      { text: 'one', start: 1, end: 1.5 },
      { text: 'two', start: 2, end: 2.5 },
      { text: 'four', start: 4, end: 4.5 },
    ]);
    expect(conflicts[0]).toMatchObject({ kind: 'not-heard', start: 2.5, end: 4 });
  });
});

describe('spoken-form equivalents', () => {
  const same = (a: string, b: string, lang: SongLanguage) => expect(wordKeys(a, lang).join(' ')).toBe(wordKeys(b, lang).join(' '));

  it('equates English contractions and spellings', () => {
    same('gonna', 'going to', 'en');
    same('wanna', 'want to', 'en');
    same("'cause", 'because', 'en');
    same('cuz', 'because', 'en');
    same("'til", 'until', 'en');
    same('till', 'until', 'en');
    same('yea', 'yeah', 'en');
    same('ok', 'okay', 'en');
    same("'em", 'them', 'en');
    same("runnin'", 'running', 'en');
    same('nothin’', 'nothing', 'en');
    expect(wordKeys('thin', 'en')).not.toEqual(wordKeys('thing', 'en'));
  });

  it('equates Portuguese spoken forms', () => {
    same('pra', 'para', 'pt-BR');
    same('pro', 'para o', 'pt-BR');
    same('tá', 'está', 'pt-BR');
    same('tô', 'estou', 'pt-BR');
    same('né', 'não é', 'pt-BR');
    same('cê', 'você', 'pt-BR');
    same('vamo', 'vamos', 'pt-BR');
    // English-only entries do not apply to Portuguese ("em" is "in").
    expect(wordKeys('em', 'pt-BR')).toEqual(['em']);
  });

  it('does not create conflicts in a full check', () => {
    expect(check(doc([[0, "I'm gonna love you 'til the end"]]), heard([[0, 'Im going to love you until the end']])).conflicts).toEqual([]);
    expect(check(doc([[0, 'Tô indo pra casa, né']], 'pt-BR'), heard([[0, 'estou indo para casa não é']]), 'pt-BR').conflicts).toEqual([]);
  });
});

describe('summarizeCheck', () => {
  it('counts major and minor conflicts', () => {
    const { diff, conflicts } = check(doc([[0, 'I need you tonight my love']]), heard([[0, 'oh I need you tonight my dove']]));
    expect(summarizeCheck(diff, conflicts)).toMatchObject({ major: 1, minor: 1, likelyWrongLyrics: false });
  });

  it('flags lyrics that mostly disagree, given enough heard words', () => {
    const lines: Array<[number, string]> = Array.from({ length: 10 }, (_, i) => [i * 5, 'the quick brown fox jumps']);
    const other: Array<[number, string]> = Array.from({ length: 10 }, (_, i) => [i * 5, 'a lazy dog sleeps here']);
    const { diff, conflicts } = check(doc(lines), heard(other));
    expect(summarizeCheck(diff, conflicts).likelyWrongLyrics).toBe(true);
    const few = check(doc(lines.slice(0, 2)), heard(other.slice(0, 2)));
    expect(summarizeCheck(few.diff, few.conflicts).likelyWrongLyrics).toBe(false);
  });
});
