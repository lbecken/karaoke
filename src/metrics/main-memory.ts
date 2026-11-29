/**
 * Main-thread memory sampling. Two sources, both Chromium-only:
 * - performance.memory: this page's JS heap (not WASM, not workers, not GPU).
 * - performance.measureUserAgentSpecificMemory(): the whole agent cluster, including
 *   workers and WASM memory; needs cross-origin isolation and may take seconds per call.
 * Safari and Firefox expose neither, so on iPhone the benchmark relies on the worker probes
 * and on whether the page survives.
 */

export interface MainMemoryPeak {
  jsHeapBytes?: number;
  uaSpecificBytes?: number;
  uaSamples: number;
}

type UaMemory = { bytes: number };

export class MainMemorySampler {
  peak: MainMemoryPeak = { uaSamples: 0 };
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  start(): void {
    this.running = true;
    this.timer = setInterval(() => this.sampleHeap(), 500);
    void this.loopUa();
  }

  stop(): MainMemoryPeak {
    this.running = false;
    clearInterval(this.timer);
    this.sampleHeap();
    return this.peak;
  }

  reset(): void {
    this.peak = { uaSamples: 0 };
  }

  private sampleHeap(): void {
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    if (memory) this.peak.jsHeapBytes = Math.max(this.peak.jsHeapBytes ?? 0, memory.usedJSHeapSize);
  }

  private async loopUa(): Promise<void> {
    const measure = (performance as Performance & { measureUserAgentSpecificMemory?: () => Promise<UaMemory> }).measureUserAgentSpecificMemory;
    if (!measure || !self.crossOriginIsolated) return;
    while (this.running) {
      try {
        const result = await measure.call(performance);
        this.peak.uaSpecificBytes = Math.max(this.peak.uaSpecificBytes ?? 0, result.bytes);
        this.peak.uaSamples++;
      } catch {
        return;
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}
