/** Runs one stage in a fresh worker; the worker is always terminated afterwards. */

import type { FromWorker, Phase, StageStats, WorkerRequest } from '../workers/protocol';
import type { ProbeSample } from '../metrics/probe';

export interface StageCallbacks {
  onProgress?: (phase: Phase, done: number, total: number, detail?: string) => void;
  onLog?: (level: string, text: string) => void;
  onProbe?: (sample: ProbeSample) => void;
}

export interface StageOutcome<T> {
  result: T;
  stats: StageStats;
  wallMs: number;
}

export class CancelledError extends Error {
  constructor() {
    super('Cancelled');
  }
}

export function createWorker(stage: WorkerRequest['type']): Worker {
  switch (stage) {
    case 'separate':
      return new Worker(new URL('../workers/separate.worker.ts', import.meta.url), { type: 'module', name: 'separate' });
    case 'transcribe':
      return new Worker(new URL('../workers/transcribe.worker.ts', import.meta.url), { type: 'module', name: 'transcribe' });
    case 'align':
      return new Worker(new URL('../workers/align.worker.ts', import.meta.url), { type: 'module', name: 'align' });
  }
}

export function runStage<T>(request: WorkerRequest, transfer: Transferable[], callbacks: StageCallbacks, signal: AbortSignal): Promise<StageOutcome<T>> {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const worker = createWorker(request.type);
    const finish = (fn: () => void) => {
      worker.terminate();
      signal.removeEventListener('abort', onAbort);
      fn();
    };
    const onAbort = () => finish(() => reject(new CancelledError()));
    if (signal.aborted) return onAbort();
    signal.addEventListener('abort', onAbort);
    worker.onmessage = (event: MessageEvent<FromWorker>) => {
      const message = event.data;
      switch (message.type) {
        case 'progress':
          callbacks.onProgress?.(message.phase, message.done, message.total, message.detail);
          break;
        case 'log':
          callbacks.onLog?.(message.level, message.text);
          break;
        case 'probe':
          callbacks.onProbe?.(message.sample);
          break;
        case 'done':
          finish(() => resolve({ result: message.result as T, stats: message.stats, wallMs: performance.now() - started }));
          break;
        case 'error':
          finish(() => reject(Object.assign(new Error(message.message), { workerStack: message.stack })));
          break;
      }
    };
    worker.onerror = (event) => {
      event.preventDefault();
      finish(() => reject(new Error(`Worker failed to start or crashed: ${event.message || 'unknown error'}`)));
    };
    worker.postMessage(request, transfer);
  });
}
