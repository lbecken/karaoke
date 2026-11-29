/**
 * One onnxruntime-web setup for every worker. The WebGPU bundle also runs the WASM (CPU)
 * execution provider, so a single self-hosted .wasm file serves both backends; nothing is
 * fetched from a CDN. transformers.js imports the same module (see package.json overrides).
 */

import * as ort from 'onnxruntime-web/webgpu';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import type { Backend } from '../models';

export { ort };

// Set at import time: transformers.js points wasmPaths at a CDN when it finds it unset,
// and it reads it when its module is evaluated. Import this module before transformers.js.
ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, import.meta.url).href };

let configured = false;

export function defaultThreads(): number {
  if (!self.crossOriginIsolated) return 1;
  return Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1));
}

export function configureOrt(threads = defaultThreads()): typeof ort {
  if (!configured) {
    ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, import.meta.url).href };
    ort.env.wasm.numThreads = threads;
    if (ort.env.webgpu) ort.env.webgpu.powerPreference = 'high-performance';
    ort.env.logLevel = 'warning';
    configured = true;
  }
  return ort;
}

export async function createSession(
  model: Uint8Array,
  backend: Backend,
  options: { forceCpuNodeNames?: string[]; gpuOutputs?: boolean } = {},
): Promise<ort.InferenceSession> {
  const executionProviders: ort.InferenceSession.ExecutionProviderConfig[] =
    backend === 'webgpu'
      ? [options.forceCpuNodeNames ? { name: 'webgpu', forceCpuNodeNames: options.forceCpuNodeNames } : 'webgpu']
      : ['wasm'];
  return ort.InferenceSession.create(model, {
    executionProviders,
    graphOptimizationLevel: 'all',
    ...(options.gpuOutputs && backend === 'webgpu' ? { preferredOutputLocation: 'gpu-buffer' as const } : {}),
  });
}

/** Reads a tensor's data whether it lives on the CPU or the GPU. */
export async function tensorData(tensor: ort.Tensor): Promise<Float32Array> {
  const data = tensor.location === 'cpu' ? tensor.data : await tensor.getData(true);
  return data as Float32Array;
}
