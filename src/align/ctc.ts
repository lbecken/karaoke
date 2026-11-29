/**
 * CTC forced alignment: the Viterbi path of a known token sequence through a matrix of
 * per-frame log-probabilities (the same formulation as torchaudio.functional.forced_align).
 *
 * States interleave blanks with the tokens: [blank, t1, blank, t2, …, tL, blank]. From a
 * state the path may stay, advance one, or skip a blank when the two tokens differ.
 *
 * An optional "star" token (MMS forced aligner convention) absorbs audio that is not in
 * the text, such as ad-libs or backing vocals. If the model has no star output, pass
 * `starId` beyond the vocabulary and its log-probability is taken as `starLogProb`.
 * torchaudio uses 0 (probability 1). That makes star frames free, so the star swallows the
 * first frames of the next token and delays its onset; for karaoke the onset matters most,
 * so the default here is log(0.5). See tests/ctc.test.ts.
 *
 * Memory: one byte of back-pointer per (frame, state). A 4-minute song at 50 frames/s with
 * 2000 characters needs ~48 MB; long inputs should be aligned in pieces (Phase 2).
 */

export interface CtcAlignInput {
  /** Row-major [frames × vocabSize] log-probabilities (log-softmax output). */
  logProbs: Float32Array;
  frames: number;
  vocabSize: number;
  /** Target token ids, without blanks. */
  tokens: ArrayLike<number>;
  blankId: number;
  /** Id used for the star token in `tokens`, if any. */
  starId?: number;
  /** Log-probability of the star token when the model does not emit it. Default log(0.5). */
  starLogProb?: number;
}

export interface TokenSpan {
  /** Index into the input token sequence. */
  index: number;
  token: number;
  /** Frame range [start, end). */
  start: number;
  end: number;
  /** Mean per-frame probability of the token over its frames (0..1). */
  confidence: number;
}

export interface CtcAlignResult {
  spans: TokenSpan[];
  /** Total log-probability of the best path. */
  logProb: number;
}

const NEG_INF = -Infinity;

export function ctcForcedAlign(input: CtcAlignInput): CtcAlignResult {
  const { logProbs, frames: T, vocabSize: V, tokens, blankId } = input;
  const L = tokens.length;
  if (L === 0) return { spans: [], logProb: 0 };
  if (logProbs.length < T * V) throw new Error('logProbs is smaller than frames × vocabSize');
  const starId = input.starId ?? -1;
  const starInVocab = starId >= 0 && starId < V;
  const starLogProb = input.starLogProb ?? Math.log(0.5);

  // Minimum frames: one per token plus one blank between equal neighbours.
  let required = L;
  for (let i = 1; i < L; i++) if (tokens[i] === tokens[i - 1]) required++;
  if (T < required) throw new Error(`Audio too short to align: ${T} frames for ${required} required`);

  const S = 2 * L + 1;
  const label = new Int32Array(S);
  for (let s = 0; s < S; s++) label[s] = s % 2 === 0 ? blankId : tokens[(s - 1) >> 1];
  const canSkip = new Uint8Array(S);
  for (let s = 2; s < S; s++) canSkip[s] = label[s] !== blankId && label[s] !== label[s - 2] ? 1 : 0;

  const emit = (t: number, tok: number): number =>
    tok === starId && !starInVocab ? starLogProb : logProbs[t * V + tok];

  let prev = new Float64Array(S).fill(NEG_INF);
  let curr = new Float64Array(S).fill(NEG_INF);
  const back = new Uint8Array(T * S); // 0 = stay, 1 = from s-1, 2 = from s-2

  prev[0] = emit(0, label[0]);
  prev[1] = emit(0, label[1]);
  for (let t = 1; t < T; t++) {
    // States that can still reach the end in the remaining frames, and that are reachable.
    const sMin = Math.max(0, S - 2 * (T - t));
    const sMax = Math.min(S - 1, 2 * t + 1);
    curr.fill(NEG_INF);
    const row = t * S;
    for (let s = sMin; s <= sMax; s++) {
      let best = prev[s];
      let from = 0;
      if (s >= 1 && prev[s - 1] > best) {
        best = prev[s - 1];
        from = 1;
      }
      if (canSkip[s] && prev[s - 2] > best) {
        best = prev[s - 2];
        from = 2;
      }
      if (best === NEG_INF) continue;
      curr[s] = best + emit(t, label[s]);
      back[row + s] = from;
    }
    const swap = prev;
    prev = curr;
    curr = swap;
  }

  let s = prev[S - 1] >= prev[S - 2] ? S - 1 : S - 2;
  const logProb = prev[s];
  if (logProb === NEG_INF) throw new Error('No valid alignment path');

  // Backtrack: state per frame.
  const stateAt = new Int32Array(T);
  for (let t = T - 1; t >= 0; t--) {
    stateAt[t] = s;
    if (t > 0) s -= back[t * S + s];
  }

  const spans: TokenSpan[] = [];
  let t = 0;
  while (t < T) {
    const state = stateAt[t];
    let end = t + 1;
    while (end < T && stateAt[end] === state) end++;
    if (state % 2 === 1) {
      const index = (state - 1) >> 1;
      const token = tokens[index];
      let probSum = 0;
      for (let f = t; f < end; f++) probSum += Math.exp(emit(f, token));
      spans.push({ index, token, start: t, end, confidence: probSum / (end - t) });
    }
    t = end;
  }
  return { spans, logProb };
}
