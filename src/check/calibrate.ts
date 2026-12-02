/**
 * The conflict classifier: logistic regression over ConflictFeatures predicting P(the lyrics were
 * wrong here). It orders conflicts for review and hides the ones that are probably transcription
 * errors. It starts from hand-set priors and learns from the user's own decisions
 * (resolutions.ts): 'heard' and 'edited' are label 1, 'lyrics' label 0, 'ignored' is no label.
 *
 * Pure and deterministic: full-batch gradient descent from the prior, no randomness, no clock.
 */

import type { Conflict, ConflictFeatures } from './conflicts';
import type { Resolution } from './resolutions';

export const FEATURES = [
  'kindDifferent',
  'kindNotHeard',
  'kindNotInLyrics',
  'lyricsWords',
  'heardWords',
  'similarity',
  'confidenceMean',
  'confidenceMin',
  'localAgreement',
  'vocablesOnly',
  'wholeLine',
  'duration',
] as const satisfies ReadonlyArray<keyof ConflictFeatures>;

export interface CalibrationModel {
  version: 1;
  /** Feature names, in weight order. */
  features: string[];
  /** Weights on standardised features: z = (x − mean) / scale. */
  weights: number[];
  bias: number;
  mean: number[];
  scale: number[];
  /** Labelled samples the model was trained on; 0 for the prior. */
  samples: number;
  /** ms since epoch, from the caller; null for the prior. */
  trainedAt: number | null;
}

/**
 * Hand-set priors, NOT measured: they encode what we expect before any user data exists, in raw
 * feature units (mean 0, scale 1). Most disagreements are the transcriber mis-hearing singing
 * (20-45% WER), so the lyrics are right unless something points the other way:
 *
 * - bias 2, offset by the typical confidence and similarity terms: an ordinary one-word
 *   difference (similarity 0.5, confidence 0.7) scores about 0.27, worth a look;
 * - a confident aligner (it found every letter of the lyric words in the audio) and similar
 *   spellings (a mis-hearing) → lyrics right;
 * - vocables only → right (backing vocals, ad-libs);
 * - extra heard words → mostly ad-libs the lyrics leave out;
 * - a whole line in conflict, or more words involved → suspicious (other version, missing repeat).
 */
const PRIOR_WEIGHTS: Record<(typeof FEATURES)[number], number> = {
  kindDifferent: 0,
  kindNotHeard: 0,
  kindNotInLyrics: -0.7,
  lyricsWords: 0.1,
  heardWords: 0.1,
  similarity: -1.5,
  confidenceMean: -2.5,
  confidenceMin: -1,
  localAgreement: 0,
  vocablesOnly: -3,
  wholeLine: 1.5,
  duration: 0,
};

export const PRIOR: CalibrationModel = {
  version: 1,
  features: [...FEATURES],
  weights: FEATURES.map((f) => PRIOR_WEIGHTS[f]),
  bias: 2,
  mean: FEATURES.map(() => 0),
  scale: FEATURES.map(() => 1),
  samples: 0,
  trainedAt: null,
};

export interface TrainingSample {
  features: ConflictFeatures;
  /** 1 = the lyrics were wrong. */
  label: 0 | 1;
}

/** Labelled samples from resolutions; 'ignored' ones carry no label and are left out. */
export function samplesFromResolutions(resolutions: readonly Resolution[]): TrainingSample[] {
  return resolutions.filter((r) => r.choice !== 'ignored').map((r) => ({ features: r.features, label: r.choice === 'lyrics' ? 0 : 1 }));
}

function vector(features: ConflictFeatures, names: readonly string[]): number[] {
  const record = features as unknown as Record<string, number>;
  return names.map((n) => {
    const v = record[n];
    return Number.isFinite(v) ? v : 0;
  });
}

const sigmoid = (z: number) => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));

export function score(features: ConflictFeatures, model: CalibrationModel = PRIOR): number {
  const x = vector(features, model.features);
  let z = model.bias;
  for (let i = 0; i < x.length; i++) z += (model.weights[i] * (x[i] - model.mean[i])) / model.scale[i];
  // Clamp so that the probability stays strictly inside (0, 1) in floating point.
  return sigmoid(Math.max(-30, Math.min(30, z)));
}

export interface TrainOptions {
  /** Stored as the model's trainedAt (ms). */
  trainedAt: number;
  /** Below this many labelled samples, or with only one label present, the prior is returned. */
  minSamples?: number;
  /** L2 strength pulling the weights toward the prior (per sample, on standardised features). */
  l2?: number;
  iterations?: number;
  learningRate?: number;
  prior?: CalibrationModel;
}

/** Re-expresses a model's weights for another standardisation, without changing its scores. */
function restandardise(model: CalibrationModel, names: readonly string[], mean: number[], scale: number[]): { weights: number[]; bias: number } {
  let bias = model.bias;
  const weights = names.map((name, i) => {
    const k = model.features.indexOf(name);
    if (k < 0) return 0;
    const raw = model.weights[k] / model.scale[k];
    bias += raw * (mean[i] - model.mean[k]);
    return raw * scale[i];
  });
  return { weights, bias };
}

export function train(samples: readonly TrainingSample[], options: TrainOptions): CalibrationModel {
  const prior = options.prior ?? PRIOR;
  const minSamples = options.minSamples ?? 30;
  const l2 = options.l2 ?? 0.05;
  const iterations = options.iterations ?? 2000;
  const rate = options.learningRate ?? 0.2;
  const positives = samples.filter((s) => s.label === 1).length;
  if (samples.length < minSamples || positives === 0 || positives === samples.length) return prior;

  const names = [...FEATURES];
  const xs = samples.map((s) => vector(s.features, names));
  const ys = samples.map((s) => s.label);
  const n = xs.length;
  const d = names.length;
  const mean = names.map((_, j) => xs.reduce((a, x) => a + x[j], 0) / n);
  const scale = names.map((_, j) => {
    const sd = Math.sqrt(xs.reduce((a, x) => a + (x[j] - mean[j]) ** 2, 0) / n);
    return sd > 1e-9 ? sd : 1;
  });
  const zs = xs.map((x) => x.map((v, j) => (v - mean[j]) / scale[j]));

  const start = restandardise(prior, names, mean, scale);
  const anchor = start.weights;
  const w = [...start.weights];
  let b = start.bias;
  const grad = new Array<number>(d);
  for (let it = 0; it < iterations; it++) {
    grad.fill(0);
    let gb = 0;
    for (let i = 0; i < n; i++) {
      let z = b;
      for (let j = 0; j < d; j++) z += w[j] * zs[i][j];
      const err = sigmoid(z) - ys[i];
      gb += err;
      for (let j = 0; j < d; j++) grad[j] += err * zs[i][j];
    }
    for (let j = 0; j < d; j++) w[j] -= rate * (grad[j] / n + l2 * (w[j] - anchor[j]));
    b -= rate * (gb / n);
  }
  return { version: 1, features: names, weights: w, bias: b, mean, scale, samples: n, trainedAt: options.trainedAt };
}

export type Scored<C extends Conflict = Conflict> = C & { score: number };

export interface Ranked<C extends Conflict = Conflict> {
  /** Worth the user's attention, by time. */
  review: Scored<C>[];
  /** Vocables only, or probably a transcription error, by time. */
  minor: Scored<C>[];
}

/** Default: below 15% P(lyrics wrong) a conflict is minor. A prior, like the weights. */
export const MINOR_BELOW = 0.15;

export function rank<C extends Conflict>(conflicts: readonly C[], model: CalibrationModel = PRIOR, threshold = MINOR_BELOW): Ranked<C> {
  const scored = conflicts.map((c) => ({ ...c, score: score(c.features, model) })).sort((a, b) => a.start - b.start);
  return {
    review: scored.filter((c) => !c.minor && c.score >= threshold),
    minor: scored.filter((c) => c.minor || c.score < threshold),
  };
}
