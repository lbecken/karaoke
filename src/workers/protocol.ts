/** Messages between the page and the inference workers. Each stage runs in a fresh worker
 *  that is terminated afterwards, which is the only reliable way to free WASM memory. */

import type { SongLanguage } from '../languages';
import type { Backend } from '../models';
import type { ProbeSample } from '../metrics/probe';

export type Phase = 'download' | 'load' | 'run';
export type OptLevel = 'auto' | 'all' | 'extended' | 'basic' | 'disabled';

export type FromWorker =
  | { type: 'progress'; phase: Phase; done: number; total: number; detail?: string }
  | { type: 'log'; level: 'info' | 'warn' | 'error'; text: string }
  | { type: 'probe'; sample: ProbeSample }
  | { type: 'done'; result: unknown; stats: StageStats }
  | { type: 'error'; message: string; stack?: string };

export interface StageStats {
  backend: Backend;
  threads: number;
  downloadBytes: number;
  downloadMs: number;
  fromCache: boolean;
  verifyMs: number;
  loadMs: number;
  runMs: number;
  /** Host-side processing (STFT, resampling, Viterbi …) excluded from runMs. */
  hostMs: number;
  extra: Record<string, string | number | boolean>;
  peak: ProbeSample;
}

export interface SeparateRequest {
  /** WASM threads; 0 = automatic. */
  threads: number;
  /** ORT graph optimisation level; 'auto' picks per backend (see lib/ort.ts). */
  optLevel: OptLevel;
  type: 'separate';
  modelId: string;
  backend: Backend;
  left: Float32Array;
  right: Float32Array;
}

export interface SeparateResult {
  vocals: [Float32Array, Float32Array];
  instrumental: [Float32Array, Float32Array];
  segments: number;
}

export interface TranscribeRequest {
  /** WASM threads; 0 = automatic. */
  threads: number;
  /** ORT graph optimisation level; 'auto' picks per backend (see lib/ort.ts). */
  optLevel: OptLevel;
  type: 'transcribe';
  modelId: string;
  backend: Backend;
  /** Whisper language code (from the song language's pack, e.g. 'en', 'pt'). */
  language: string;
  /** Mono 16 kHz vocal stem. */
  audio: Float32Array;
}

export interface TranscribedWord {
  text: string;
  start: number;
  end: number;
}

export interface TranscribeResult {
  text: string;
  words: TranscribedWord[];
  chunks: Array<{ start: number; end: number; text: string; ms: number; skipped?: string }>;
}

export interface AlignRequest {
  /** WASM threads; 0 = automatic. */
  threads: number;
  /** ORT graph optimisation level; 'auto' picks per backend (see lib/ort.ts). */
  optLevel: OptLevel;
  type: 'align';
  modelId: string;
  backend: Backend;
  /** Mono 16 kHz vocal stem. */
  audio: Float32Array;
  lyrics: string;
  /** Song language: selects how words are normalised for the aligner (numbers, accents). */
  language: SongLanguage;
  windowSeconds: number;
}

export interface AlignedWord {
  text: string;
  line: number;
  start: number;
  end: number;
  confidence: number;
  /** What the aligner heard for this word (romanised, numbers spoken). */
  norm?: string;
  /** Start time of each character of `norm`, NaN where a character was not aligned. */
  charStarts?: number[];
}

export interface AlignResult {
  words: AlignedWord[];
  frames: number;
  tokens: number;
}

export type WorkerRequest = SeparateRequest | TranscribeRequest | AlignRequest;
