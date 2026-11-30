/**
 * Picks what a device can do, from its capabilities and the Phase 0 measurements
 * (docs/PHASE0.md): HTDemucs needs ~2.4 GB of WASM memory, which phones cannot give a page, so
 * phones without WebGPU get lyrics-only mode (DECISIONS.md D16).
 */

import type { EnvInfo } from '../metrics/env';
import type { Backend } from '../models';

export type TierId = 'high' | 'standard' | 'cpu' | 'lyrics-only';
export type TierSetting = 'auto' | TierId;
export type Mode = 'karaoke' | 'lyrics-only';

export type TierReason =
  | 'webgpu-f16'
  | 'webgpu'
  | 'desktop-cpu'
  | 'phone-no-webgpu'
  | 'low-memory'
  | 'chosen-in-settings';

export interface TierChoice {
  tier: TierId;
  mode: Mode;
  backend: Backend;
  /** Separation model id, absent in lyrics-only mode. */
  separation?: string;
  /** Aligner model id (used from Phase 2). */
  aligner: string;
  reason: TierReason;
  /** Phone or tablet: smaller aligner windows, download confirmation. */
  mobile: boolean;
}

const ALIGNER = 'mms-fa-q4';

export function capabilities(env: EnvInfo) {
  const gpu = env.gpu.available && !env.gpu.isFallbackAdapter;
  return {
    gpu,
    f16: gpu && (env.gpu.features?.includes('shader-f16') ?? false),
    mobile: env.isIOS || env.isAndroid,
    lowMemory: env.deviceMemoryGB !== undefined && env.deviceMemoryGB < 4,
  };
}

const TIERS: Record<TierId, Omit<TierChoice, 'reason' | 'mobile'>> = {
  high: { tier: 'high', mode: 'karaoke', backend: 'webgpu', separation: 'demucs-chain-fp16', aligner: ALIGNER },
  standard: { tier: 'standard', mode: 'karaoke', backend: 'webgpu', separation: 'demucs-fp32', aligner: ALIGNER },
  cpu: { tier: 'cpu', mode: 'karaoke', backend: 'wasm', separation: 'demucs-fp32', aligner: ALIGNER },
  'lyrics-only': { tier: 'lyrics-only', mode: 'lyrics-only', backend: 'wasm', aligner: ALIGNER },
};

/** Tiers this device can run at all (offered in Settings). */
export function availableTiers(env: EnvInfo): TierId[] {
  const c = capabilities(env);
  const out: TierId[] = [];
  if (c.f16) out.push('high');
  if (c.gpu) out.push('standard');
  out.push('cpu', 'lyrics-only');
  return out;
}

export function autoTier(env: EnvInfo): TierChoice {
  const c = capabilities(env);
  const mobile = c.mobile;
  if (c.f16) return { ...TIERS.high, reason: 'webgpu-f16', mobile };
  if (c.gpu) return { ...TIERS.standard, reason: 'webgpu', mobile };
  if (c.mobile) return { ...TIERS['lyrics-only'], reason: 'phone-no-webgpu', mobile };
  if (c.lowMemory) return { ...TIERS['lyrics-only'], reason: 'low-memory', mobile };
  return { ...TIERS.cpu, reason: 'desktop-cpu', mobile };
}

export function chooseTier(env: EnvInfo, setting: TierSetting = 'auto'): TierChoice {
  if (setting === 'auto' || !availableTiers(env).includes(setting)) return autoTier(env);
  const choice: TierChoice = { ...TIERS[setting], reason: 'chosen-in-settings', mobile: capabilities(env).mobile };
  // Lyrics-only alignment can still use the GPU when there is one.
  if (setting === 'lyrics-only' && capabilities(env).gpu) choice.backend = 'webgpu';
  return choice;
}
