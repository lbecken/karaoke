/**
 * Which Whisper model checks the lyrics on this device (docs/LYRICS-CHECK.md). Automatic by
 * default, from the research in reports/On device sung lyrics transcription.md:
 *
 * - WebGPU with shader-f16 → large-v3-turbo (q4f16): the most accurate model that runs in a page
 *   (21% WER on hard songs in the pilot, against 37% for small).
 * - WebGPU without f16 → small with a q4 decoder: the turbo exports all need f16.
 * - Desktop without WebGPU → small (q8) on WASM.
 * - iPhones and iPads, other phones without WebGPU, and devices reporting under 4 GB → base (q8)
 *   on WASM: Safari kills a page well below 2 GB, and turbo needed 1.97 GB on an iPhone 16e.
 *
 * Settings can override the model (`settings.transcriber`), for trying models on real phones.
 */

import type { EnvInfo } from '../metrics/env';
import { canRun, modelById, modelsFor, type Backend, type ModelEntry } from '../models';
import { capabilities } from './tiers';

export type TranscriberReason = 'webgpu-f16' | 'webgpu' | 'desktop-cpu' | 'phone' | 'low-memory' | 'chosen-in-settings';

export interface TranscriberChoice {
  modelId: string;
  backend: Backend;
  reason: TranscriberReason;
  /** Phone or tablet: confirm every download. */
  mobile: boolean;
}

/** Above this, a download is confirmed on desktops too (phones always confirm). */
export const CONFIRM_DOWNLOAD_BYTES = 100e6;

export function autoTranscriber(env: EnvInfo): TranscriberChoice {
  const c = capabilities(env);
  const mobile = c.mobile;
  if (env.isIOS) return { modelId: 'whisper-base-q8', backend: 'wasm', reason: 'phone', mobile };
  if (c.f16) return { modelId: 'whisper-turbo-q4f16', backend: 'webgpu', reason: 'webgpu-f16', mobile };
  if (c.gpu) return { modelId: 'whisper-small-fp32-q4', backend: 'webgpu', reason: 'webgpu', mobile };
  if (c.mobile) return { modelId: 'whisper-base-q8', backend: 'wasm', reason: 'phone', mobile };
  if (c.lowMemory) return { modelId: 'whisper-base-q8', backend: 'wasm', reason: 'low-memory', mobile };
  return { modelId: 'whisper-small-q8', backend: 'wasm', reason: 'desktop-cpu', mobile };
}

/** The backend a model runs on here: WebGPU when it can, else WASM; undefined if neither. */
export function backendFor(model: ModelEntry, env: EnvInfo): Backend | undefined {
  const c = capabilities(env);
  if (c.gpu && canRun(model, 'webgpu', c.f16)) return 'webgpu';
  if (canRun(model, 'wasm', false)) return 'wasm';
  return undefined;
}

/** Whisper models this device can run (offered in Settings and on the check screen). */
export function availableTranscribers(env: EnvInfo): ModelEntry[] {
  return modelsFor('transcription').filter((m) => backendFor(m, env) !== undefined);
}

/** `setting`: 'auto' (or unset) or a models.json id. Unknown or unusable ids fall back to auto. */
export function chooseTranscriber(env: EnvInfo, setting: string | undefined = 'auto'): TranscriberChoice {
  if (!setting || setting === 'auto') return autoTranscriber(env);
  const model = availableTranscribers(env).find((m) => m.id === setting);
  const backend = model && backendFor(model, env);
  if (!model || !backend) return autoTranscriber(env);
  return { modelId: model.id, backend, reason: 'chosen-in-settings', mobile: capabilities(env).mobile };
}

/** Whether to ask before downloading `missing` bytes of a model. */
export function shouldConfirmDownload(missing: number, mobile: boolean): boolean {
  return missing > 0 && (mobile || missing > CONFIRM_DOWNLOAD_BYTES);
}

export const transcriberModel = (choice: Pick<TranscriberChoice, 'modelId'>): ModelEntry => modelById(choice.modelId);
