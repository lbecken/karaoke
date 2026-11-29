import { describe, expect, it } from 'vitest';
import { availableTiers, chooseTier } from '../src/core/tiers';
import type { EnvInfo } from '../src/metrics/env';

const base: EnvInfo = {
  userAgent: 'test',
  isIOS: false,
  isAndroid: false,
  crossOriginIsolated: true,
  sharedArrayBuffer: true,
  wasmSimd: true,
  gpu: { available: false },
  screen: '1×1',
};
const gpu = (features: string[] = [], isFallbackAdapter = false) => ({ available: true, features, isFallbackAdapter });

describe('chooseTier', () => {
  it('uses the fp16 chain on WebGPU with shader-f16 (verified on M4 Max)', () => {
    const t = chooseTier({ ...base, gpu: gpu(['shader-f16']) });
    expect(t).toMatchObject({ tier: 'high', mode: 'karaoke', backend: 'webgpu', separation: 'demucs-chain-fp16', reason: 'webgpu-f16' });
  });

  it('uses fp32 on WebGPU without shader-f16', () => {
    expect(chooseTier({ ...base, gpu: gpu() })).toMatchObject({ tier: 'standard', separation: 'demucs-fp32', backend: 'webgpu' });
  });

  it('gives phones without WebGPU lyrics-only mode (iPhone 11 / iOS 18 crashed)', () => {
    const t = chooseTier({ ...base, isIOS: true });
    expect(t).toMatchObject({ tier: 'lyrics-only', mode: 'lyrics-only', reason: 'phone-no-webgpu' });
    expect(t.separation).toBeUndefined();
  });

  it('runs on the CPU on desktops without WebGPU, unless memory is low', () => {
    expect(chooseTier(base)).toMatchObject({ tier: 'cpu', backend: 'wasm', separation: 'demucs-fp32' });
    expect(chooseTier({ ...base, deviceMemoryGB: 2 })).toMatchObject({ tier: 'lyrics-only', reason: 'low-memory' });
  });

  it('ignores software fallback adapters', () => {
    expect(chooseTier({ ...base, gpu: gpu(['shader-f16'], true) }).tier).toBe('cpu');
  });

  it('honours a setting only when the device can run it', () => {
    const env = { ...base, gpu: gpu() };
    expect(availableTiers(env)).toEqual(['standard', 'cpu', 'lyrics-only']);
    expect(chooseTier(env, 'cpu')).toMatchObject({ tier: 'cpu', reason: 'chosen-in-settings' });
    expect(chooseTier(env, 'high').tier).toBe('standard'); // not available: falls back to auto
    expect(chooseTier(env, 'lyrics-only')).toMatchObject({ mode: 'lyrics-only', backend: 'webgpu' });
  });
});
