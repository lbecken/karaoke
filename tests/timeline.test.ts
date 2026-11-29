import { describe, expect, it } from 'vitest';
import { songPosition, spanIndexAt, wordState } from '../src/player/timeline';

const words = [
  { start: 1, end: 1.5 },
  { start: 2, end: 2.4 },
  { start: 2.4, end: 3 },
  { start: 10, end: 11 },
];

describe('spanIndexAt', () => {
  it('finds the last started word', () => {
    expect(spanIndexAt(words, 0.5)).toBe(-1);
    expect(spanIndexAt(words, 1)).toBe(0);
    expect(spanIndexAt(words, 2.39)).toBe(1);
    expect(spanIndexAt(words, 2.4)).toBe(2);
    expect(spanIndexAt(words, 5)).toBe(2);
    expect(spanIndexAt(words, 99)).toBe(3);
    expect(spanIndexAt([], 1)).toBe(-1);
  });
});

describe('wordState', () => {
  it('marks the current word only while it is being sung', () => {
    expect(wordState(words, 0, 1, 2.1)).toBe('sung');
    expect(wordState(words, 1, 1, 2.1)).toBe('now');
    expect(wordState(words, 2, 1, 2.1)).toBe('future');
    expect(wordState(words, 2, 2, 5)).toBe('sung'); // in the gap after the word ended
  });
});

describe('songPosition', () => {
  it('subtracts output latency and the user offset', () => {
    // Started at context time 10 from song position 30; now 12; 50 ms latency; +100 ms offset.
    expect(songPosition(12, 10, 30, 0.05, 100)).toBeCloseTo(31.85, 6);
  });
});
