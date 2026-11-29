/**
 * One onnxruntime-web setup for every worker. The WebGPU build also runs the WASM (CPU)
 * execution provider, so one self-hosted loader (.mjs) and binary (.wasm) serve both
 * backends; nothing is fetched from a CDN. transformers.js imports the same module (see the
 * package.json overrides and the alias in vite.config.ts).
 */

import * as ort from 'onnxruntime-web/webgpu';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import type { Backend } from '../models';
import type { OptLevel } from '../workers/protocol';

export { ort };

// Set at import time: transformers.js points wasmPaths at a CDN when it finds it unset,
// and it reads it when its module is evaluated. Import this module before transformers.js.
const wasmPaths = { mjs: new URL(mjsUrl, import.meta.url).href, wasm: new URL(wasmUrl, import.meta.url).href };
ort.env.wasm.wasmPaths = { ...wasmPaths };

let configured = false;

export function defaultThreads(): number {
  if (!self.crossOriginIsolated) return 1;
  return Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1));
}

export function configureOrt(threads = defaultThreads()): typeof ort {
  if (!configured) {
    ort.env.wasm.wasmPaths = { ...wasmPaths };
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
  options: { forceCpuNodeNames?: string[]; gpuOutputs?: boolean; optLevel?: OptLevel } = {},
): Promise<ort.InferenceSession> {
  const executionProviders: ort.InferenceSession.ExecutionProviderConfig[] =
    backend === 'webgpu'
      ? [options.forceCpuNodeNames ? { name: 'webgpu', forceCpuNodeNames: options.forceCpuNodeNames } : 'webgpu']
      : ['wasm'];
  return ort.InferenceSession.create(model, {
    executionProviders,
    graphOptimizationLevel: resolveOptLevel(options.optLevel ?? 'auto', backend),
    ...(options.gpuOutputs && backend === 'webgpu' ? { preferredOutputLocation: 'gpu-buffer' as const } : {}),
  });
}

/** Reads a tensor's data whether it lives on the CPU or the GPU. */
export async function tensorData(tensor: ort.Tensor): Promise<Float32Array> {
  const data = tensor.location === 'cpu' ? tensor.data : await tensor.getData(true);
  return data as Float32Array;
}

/**
 * 'auto': 'all' on WebGPU, 'basic' on WASM. Measured on Demucs fp32 in WASM (headless Chromium,
 * 4 threads): 'basic' ran ~20% faster than 'all' with the same ~2.4 GB peak. See DECISIONS D14.
 */
export function resolveOptLevel(level: OptLevel, backend: Backend): Exclude<OptLevel, 'auto'> {
  if (level !== 'auto') return level;
  return backend === 'wasm' ? 'basic' : 'all';
}
