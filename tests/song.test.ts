import { describe, expect, it } from 'vitest';
import { isPlayable, pendingStages, recoverInterrupted, stageFailed, stageFinished, stageStarted, toLyricsOnly, withLyrics, type Song } from '../src/core/song';

const song = (mode: Song['mode'] = 'karaoke'): Song => ({
  id: 's1',
  title: 'T',
  artist: 'A',
  durationS: 200,
  fileName: 'x.mp3',
  createdAt: 0,
  updatedAt: 0,
  mode,
  tier: mode === 'karaoke' ? 'high' : 'lyrics-only',
  status: 'processing',
  stages: {},
  files: {},
});

describe('song processing state', () => {
  it('needs separation only in karaoke mode', () => {
    expect(pendingStages(song())).toEqual(['separate']);
    expect(pendingStages(song('lyrics-only'))).toEqual([]);
  });

  it('runs a stage to completion', () => {
    let s = stageStarted(song(), 'separate', { modelId: 'm', backend: 'webgpu' }, 1);
    expect(s.status).toBe('processing');
    expect(s.stages.separate).toMatchObject({ status: 'running', attempts: 1, modelId: 'm' });
    s = stageFinished(s, 'separate', 1234, 2);
    expect(s.status).toBe('ready');
    expect(s.stages.separate).toMatchObject({ status: 'done', ms: 1234, attempts: 0 });
    expect(pendingStages(s)).toEqual([]);
  });

  it('marks a stage cut off by a reload as interrupted, counting attempts', () => {
    let s = stageStarted(song(), 'separate', {}, 1);
    s = recoverInterrupted(s, 5);
    expect(s.status).toBe('interrupted');
    expect(s.stages.separate).toMatchObject({ status: 'interrupted', attempts: 1 });
    s = recoverInterrupted(stageStarted(s, 'separate', {}, 6), 7);
    expect(s.stages.separate?.attempts).toBe(2);
  });

  it('records failures and cancellation', () => {
    const started = stageStarted(song(), 'separate', {}, 1);
    expect(stageFailed(started, 'separate', 'boom').status).toBe('failed');
    expect(stageFailed(started, 'separate', 'stop', true).status).toBe('cancelled');
  });

  it('can fall back to lyrics-only mode', () => {
    const s = toLyricsOnly(recoverInterrupted(stageStarted(song(), 'separate', {}, 1)));
    expect(s).toMatchObject({ mode: 'lyrics-only', tier: 'lyrics-only', status: 'ready', stages: {} });
  });

  it('adds alignment once lyrics exist, and redoes only alignment when they change', () => {
    const lyrics = { text: 'la la', source: 'manual' as const, language: 'en' as const, synced: false, updatedAt: 1 };
    let s = withLyrics(song(), lyrics);
    expect(pendingStages(s)).toEqual(['separate', 'align']);
    s = stageFinished(stageStarted(s, 'separate', {}), 'separate', 1);
    expect(isPlayable(s)).toBe(true);
    expect(pendingStages(s)).toEqual(['align']);
    s = stageFinished(stageStarted(s, 'align', {}), 'align', 1);
    s = { ...s, files: { ...s.files, timing: { name: 'timing', bytes: 10 } } };
    expect(s.status).toBe('ready');
    s = withLyrics(s, { ...lyrics, text: 'new words' });
    expect(pendingStages(s)).toEqual(['align']);
    expect(s.files.timing).toBeUndefined();
    expect(s.stages.separate?.status).toBe('done');
  });

  it('lyrics-only songs are playable at once and only need alignment', () => {
    const s = withLyrics(song('lyrics-only'), { text: 'x', source: 'manual', language: 'en', synced: false, updatedAt: 1 });
    expect(isPlayable(s)).toBe(true);
    expect(pendingStages(s)).toEqual(['align']);
  });
});
