/** Typed access to models.json, the manifest of every model the app may download. */

import manifest from '../models.json';

export type Backend = 'webgpu' | 'wasm';
export type Task = 'separation' | 'transcription' | 'alignment';
export type Tier = 'lite' | 'standard' | 'high';

export interface ModelFile {
  path: string;
  bytes: number;
  sha256?: string;
}

export interface ModelEntry {
  id: string;
  task: Task;
  name: string;
  repo: string;
  revision: string;
  license: string;
  format: 'demucs-monolith' | 'demucs-chain' | 'transformers.js' | 'mms-ctc';
  backends: Backend[];
  requires: { shaderF16?: boolean };
  tiers: Tier[];
  bytes: number;
  files: ModelFile[];
  notes?: string;
  /** transformers.js dtype per sub-model. */
  dtype?: Record<string, string>;
  /** demucs-chain: nodes of piece 0 that must run on CPU. */
  forceCpuNodeNames?: string[];
  /** mms-ctc */
  inputName?: string;
  frameSamples?: number;
  receptiveField?: number;
}

export const MODELS = manifest.models as ModelEntry[];

export function modelById(id: string): ModelEntry {
  const model = MODELS.find((m) => m.id === id);
  if (!model) throw new Error(`Unknown model ${id}`);
  return model;
}

export function fileUrl(model: ModelEntry, path: string): string {
  return `https://huggingface.co/${model.repo}/resolve/${model.revision}/${path}`;
}

export function modelsFor(task: Task): ModelEntry[] {
  return MODELS.filter((m) => m.task === task);
}

/** Whether a model can run on this backend with the given GPU features. */
export function canRun(model: ModelEntry, backend: Backend, hasShaderF16: boolean): boolean {
  if (!model.backends.includes(backend)) return false;
  if (backend === 'webgpu' && model.requires.shaderF16 && !hasShaderF16) return false;
  return true;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${(bytes / 1e3).toFixed(0)} kB`;
}
