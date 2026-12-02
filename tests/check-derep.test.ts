import { describe, expect, it } from 'vitest';
import { derep, plainNorm } from '../src/check/derep';
import { heard } from './check-helpers';

const texts = (ws: { text: string }[]) => ws.map((w) => w.text).join(' ');

describe('derep', () => {
  it('cuts a one-word loop to four repeats and keeps their timestamps', () => {
    const words = heard([[0, `hello ${'bum '.repeat(200)}goodbye`]]);
    const out = derep(words);
    expect(texts(out)).toBe('hello bum bum bum bum goodbye');
    expect(out[1]).toBe(words[1]);
    expect(out[4]).toBe(words[4]);
    expect(out[5]).toBe(words[words.length - 1]);
  });

  it('cuts loops of 2- to 4-word phrases', () => {
    expect(texts(derep(heard([[0, `${'oh baby '.repeat(10)}end`]])))).toBe(`${'oh baby '.repeat(4)}end`);
    expect(texts(derep(heard([[0, `${'I want you now '.repeat(8)}`]])))).toBe('I want you now '.repeat(4).trim());
  });

  it('leaves up to four repeats alone, as the pilot does', () => {
    const words = heard([[0, 'no no no no way']]);
    expect(derep(words)).toEqual(words);
  });

  it('compares case- and punctuation-insensitively and drops bare punctuation', () => {
    const out = derep(heard([[0, 'Na, na, Na! na. NA na - ok']]));
    expect(texts(out)).toBe('Na, na, Na! na. ok');
    expect(plainNorm('Don’t!')).toBe("don't");
    expect(plainNorm("'cause")).toBe('cause');
  });
});
