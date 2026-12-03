import { describe, expect, it } from 'vitest';
import { PRIOR, rank, samplesFromResolutions, score, train, type CalibrationModel, type TrainingSample } from '../src/check/calibrate';
import type { Conflict, ConflictFeatures } from '../src/check/conflicts';
import type { Resolution } from '../src/check/resolutions';

/** Deterministic pseudo-random numbers (mulberry32). */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function features(r: () => number, patch: Partial<ConflictFeatures> = {}): ConflictFeatures {
  const conf = r();
  return {
    kindDifferent: 1,
    kindNotHeard: 0,
    kindNotInLyrics: 0,
    lyricsWords: 1 + Math.floor(r() * 3),
    heardWords: 1 + Math.floor(r() * 3),
    similarity: r(),
    confidenceMean: conf,
    confidenceMin: conf * (0.5 + r() / 2),
    localAgreement: 0.5 + r() / 2,
    vocablesOnly: 0,
    wholeLine: 0,
    duration: 0.3 + r() * 2,
    ...patch,
  };
}

/** Label 1 when the aligner was unsure (confidence < 0.6), with 5% label noise. */
function synthetic(n: number, seed: number): TrainingSample[] {
  const r = rng(seed);
  return Array.from({ length: n }, () => {
    const f = features(r);
    const label = (f.confidenceMean < 0.6) !== r() < 0.05 ? 1 : 0;
    return { features: f, label };
  });
}

function logLoss(model: CalibrationModel, samples: TrainingSample[]): number {
  return samples.reduce((a, s) => a - Math.log(s.label ? score(s.features, model) : 1 - score(s.features, model)), 0) / samples.length;
}

function accuracy(model: CalibrationModel, samples: TrainingSample[]): number {
  return samples.filter((s) => (score(s.features, model) >= 0.5 ? 1 : 0) === s.label).length / samples.length;
}

describe('calibration', () => {
  it('scores strictly inside (0, 1) and follows the priors', () => {
    const r = rng(1);
    for (let i = 0; i < 200; i++) {
      const p = score(features(r, { lyricsWords: Math.floor(r() * 1000), duration: r() * 1e6 }));
      expect(p).toBeGreaterThan(0);
      expect(p).toBeLessThan(1);
    }
    const base = features(rng(2), { confidenceMean: 0.9, confidenceMin: 0.9, similarity: 0.8 });
    expect(score({ ...base, confidenceMean: 0.1, confidenceMin: 0.1 })).toBeGreaterThan(score(base));
    expect(score({ ...base, vocablesOnly: 1 })).toBeLessThan(score(base));
    expect(score({ ...base, kindDifferent: 0, kindNotHeard: 1, wholeLine: 1, confidenceMean: 0.2, confidenceMin: 0.1, similarity: 0 })).toBeGreaterThan(0.5);
  });

  it('returns the prior below the minimum or with one label only', () => {
    const data = synthetic(200, 3);
    expect(train(data.slice(0, 29), { trainedAt: 1 })).toBe(PRIOR);
    expect(train(data.map((s) => ({ ...s, label: 0 as const })), { trainedAt: 1 })).toBe(PRIOR);
  });

  it('learns from data where low aligner confidence means the lyrics were wrong', () => {
    const data = synthetic(300, 4);
    const test = synthetic(300, 5);
    const model = train(data, { trainedAt: 123 });
    expect(model).toMatchObject({ samples: 300, trainedAt: 123, version: 1 });
    expect(logLoss(model, test)).toBeLessThan(logLoss(PRIOR, test));
    expect(accuracy(model, test)).toBeGreaterThan(Math.max(0.85, accuracy(PRIOR, test)));
    expect(JSON.parse(JSON.stringify(model))).toEqual(model);
  });

  it('is deterministic', () => {
    const data = synthetic(100, 6);
    expect(train(data, { trainedAt: 1 })).toEqual(train(data, { trainedAt: 1 }));
  });

  it('turns resolutions into labels, without ignored ones', () => {
    const f = features(rng(7));
    const res = (choice: Resolution['choice']) => ({ choice, features: f }) as Resolution;
    expect(samplesFromResolutions([res('lyrics'), res('heard'), res('edited'), res('ignored')]).map((s) => s.label)).toEqual([0, 1, 1]);
  });

  it('ranks conflicts into review and minor, each by time', () => {
    const r = rng(8);
    const conflict = (start: number, patch: Partial<ConflictFeatures>, minor = false): Conflict => ({
      id: `c${start}`,
      kind: 'different',
      start,
      end: start + 1,
      ref: { line: 0, word: 0, count: 1 },
      lyricsWords: ['a'],
      heardWords: [],
      minor,
      features: features(r, patch),
    });
    const suspicious = { confidenceMean: 0.1, confidenceMin: 0.1, similarity: 0, wholeLine: 1 };
    const { review, minor } = rank([
      conflict(30, suspicious),
      conflict(10, suspicious),
      conflict(20, { confidenceMean: 0.95, confidenceMin: 0.95, similarity: 0.9 }),
      conflict(5, suspicious, true),
    ]);
    expect(review.map((c) => c.start)).toEqual([10, 30]);
    expect(minor.map((c) => c.start)).toEqual([5, 20]);
    expect(review.every((c) => c.score >= 0.15)).toBe(true);
  });
});
