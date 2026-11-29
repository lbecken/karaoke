/**
 * Memory probes for workers. Import this module FIRST in a worker, before any inference
 * library, so it can see every WebAssembly memory and WebGPU buffer the library creates.
 *
 * - WASM: wraps WebAssembly.Memory and WebAssembly.instantiate(Streaming) to collect
 *   memories, then reads their current byteLength (WASM memory never shrinks, so the
 *   last value is also the peak).
 * - WebGPU: wraps GPUDevice.createBuffer / GPUBuffer.destroy to count live buffer bytes.
 *   This counts buffers only (not textures or driver overhead), so it is a lower bound.
 *
 * Neither number is the process's real memory use; they are the parts we can observe from
 * JavaScript on every browser, including Safari, which has no memory API at all.
 */

const memories = new Set<WebAssembly.Memory>();
let gpuLive = 0;
let gpuPeak = 0;
const gpuSizes = new WeakMap<object, number>();

(function install() {
  const g = globalThis as typeof globalThis & { __cantaProbe?: boolean };
  if (g.__cantaProbe) return;
  g.__cantaProbe = true;

  const OriginalMemory = WebAssembly.Memory;
  WebAssembly.Memory = new Proxy(OriginalMemory, {
    construct(target, args: [WebAssembly.MemoryDescriptor]) {
      const memory = new target(...args);
      memories.add(memory);
      return memory;
    },
  });
  const collect = (instance: WebAssembly.Instance) => {
    for (const value of Object.values(instance.exports)) if (value instanceof OriginalMemory) memories.add(value);
  };
  const originalInstantiate = WebAssembly.instantiate;
  WebAssembly.instantiate = (async (...args: Parameters<typeof WebAssembly.instantiate>) => {
    const result = await (originalInstantiate as (...a: unknown[]) => Promise<unknown>)(...args);
    collect((result as WebAssembly.WebAssemblyInstantiatedSource).instance ?? (result as WebAssembly.Instance));
    return result;
  }) as typeof WebAssembly.instantiate;
  if (WebAssembly.instantiateStreaming) {
    const originalStreaming = WebAssembly.instantiateStreaming;
    WebAssembly.instantiateStreaming = async (...args) => {
      const result = await originalStreaming(...args);
      collect(result.instance);
      return result;
    };
  }

  const GPUDeviceCtor = (globalThis as { GPUDevice?: { prototype: GPUDevice } }).GPUDevice;
  const GPUBufferCtor = (globalThis as { GPUBuffer?: { prototype: GPUBuffer } }).GPUBuffer;
  if (GPUDeviceCtor && GPUBufferCtor) {
    const createBuffer = GPUDeviceCtor.prototype.createBuffer;
    GPUDeviceCtor.prototype.createBuffer = function (this: GPUDevice, descriptor: GPUBufferDescriptor) {
      const buffer = createBuffer.call(this, descriptor);
      gpuSizes.set(buffer, descriptor.size);
      gpuLive += descriptor.size;
      if (gpuLive > gpuPeak) gpuPeak = gpuLive;
      return buffer;
    };
    const destroy = GPUBufferCtor.prototype.destroy;
    GPUBufferCtor.prototype.destroy = function (this: GPUBuffer) {
      const size = gpuSizes.get(this);
      if (size !== undefined) {
        gpuLive -= size;
        gpuSizes.delete(this);
      }
      return destroy.call(this);
    };
  }
})();

export interface ProbeSample {
  wasmBytes: number;
  gpuLiveBytes: number;
  gpuPeakBytes: number;
  jsHeapBytes?: number;
}

export function sampleProbe(): ProbeSample {
  let wasmBytes = 0;
  for (const memory of memories) {
    try {
      wasmBytes += memory.buffer.byteLength;
    } catch {
      /* detached */
    }
  }
  const perf = performance as Performance & { memory?: { usedJSHeapSize: number } };
  return { wasmBytes, gpuLiveBytes: gpuLive, gpuPeakBytes: gpuPeak, jsHeapBytes: perf.memory?.usedJSHeapSize };
}
