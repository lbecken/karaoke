/** Shared plumbing for inference workers: messaging, memory probing, timing. */

import { sampleProbe, type ProbeSample } from '../metrics/probe';
import type { FromWorker, Phase, StageStats } from './protocol';
import type { Backend } from '../models';

const scope = self as unknown as DedicatedWorkerGlobalScope;

export function post(message: FromWorker, transfer: Transferable[] = []): void {
  scope.postMessage(message, transfer);
}

export function log(text: string, level: 'info' | 'warn' | 'error' = 'info'): void {
  post({ type: 'log', level, text });
}

export function progress(phase: Phase, done: number, total: number, detail?: string): void {
  post({ type: 'progress', phase, done, total, detail });
}

/** Tracks the peak of each probe value and reports samples to the page. */
export class Probe {
  peak: ProbeSample = { wasmBytes: 0, gpuLiveBytes: 0, gpuPeakBytes: 0 };
  private timer: ReturnType<typeof setInterval>;

  constructor(intervalMs = 500) {
    this.timer = setInterval(() => this.sample(), intervalMs);
  }

  sample(): ProbeSample {
    const s = sampleProbe();
    this.peak = {
      wasmBytes: Math.max(this.peak.wasmBytes, s.wasmBytes),
      gpuLiveBytes: Math.max(this.peak.gpuLiveBytes, s.gpuLiveBytes),
      gpuPeakBytes: Math.max(this.peak.gpuPeakBytes, s.gpuPeakBytes),
      jsHeapBytes: s.jsHeapBytes !== undefined ? Math.max(this.peak.jsHeapBytes ?? 0, s.jsHeapBytes) : undefined,
    };
    post({ type: 'probe', sample: s });
    return s;
  }

  stop(): void {
    clearInterval(this.timer);
    this.sample();
  }
}

export function newStats(backend: Backend, threads: number): StageStats {
  return {
    backend,
    threads,
    downloadBytes: 0,
    downloadMs: 0,
    fromCache: true,
    verifyMs: 0,
    loadMs: 0,
    runMs: 0,
    hostMs: 0,
    extra: {},
    peak: { wasmBytes: 0, gpuLiveBytes: 0, gpuPeakBytes: 0 },
  };
}

/** Captures console warnings (ORT reports CPU fallbacks this way) into the page log. */
export function forwardConsole(): void {
  const warn = console.warn.bind(console);
  const error = console.error.bind(console);
  console.warn = (...args: unknown[]) => {
    warn(...args);
    log(args.map(String).join(' ').slice(0, 500), 'warn');
  };
  console.error = (...args: unknown[]) => {
    error(...args);
    log(args.map(String).join(' ').slice(0, 500), 'error');
  };
}

export function handle(run: (data: unknown) => Promise<void>): void {
  scope.onmessage = async (event: MessageEvent) => {
    try {
      await run(event.data);
    } catch (error) {
      const e = error instanceof Error ? error : new Error(String(error));
      post({ type: 'error', message: e.message, stack: e.stack });
    }
  };
}
