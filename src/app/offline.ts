/**
 * The app's side of offline use: talking to the service worker (public/sw.js) about the app's
 * cached files and updates, the online state, and downloading models ahead of time.
 */

import { useEffect, useState } from 'react';
import { missingBytes } from '../core/downloads';
import { modelsForLanguages, type SongLanguage } from '../languages';
import { prefetchModelFile } from '../lib/model-cache';
import { fileUrl, modelById, type ModelEntry } from '../models';
import type { TierChoice } from '../core/tiers';

export interface AppCacheStatus {
  version: string;
  total: number;
  missing: number;
  bytes?: number;
}

/** Asks the service worker how much of the app is cached (and to cache the rest, with `fill`). */
export async function appCacheStatus(fill = false): Promise<AppCacheStatus | undefined> {
  const worker = typeof navigator !== 'undefined' ? navigator.serviceWorker?.controller : undefined;
  if (!worker) return undefined;
  const channel = new MessageChannel();
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), fill ? 600_000 : 10_000);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(event.data as AppCacheStatus);
    };
    worker.postMessage({ type: 'app-cache', fill }, [channel.port2]);
  });
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

/** A new version of the app is installed and waits for the user (see public/sw.js). */
export function useUpdateReady(): { ready: boolean; apply: () => void } {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  useEffect(() => {
    const container = navigator.serviceWorker;
    if (!container) return;
    let registration: ServiceWorkerRegistration | undefined;
    const check = () => {
      if (registration?.waiting && container.controller) setWaiting(registration.waiting);
    };
    const onFound = () => {
      const installing = registration?.installing;
      installing?.addEventListener('statechange', check);
    };
    void container.getRegistration().then((r) => {
      registration = r;
      check();
      r?.addEventListener('updatefound', onFound);
    });
    return () => registration?.removeEventListener('updatefound', onFound);
  }, []);
  return {
    ready: !!waiting,
    apply: () => {
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      waiting?.postMessage({ type: 'skip-waiting' });
    },
  };
}

export interface OfflineModel {
  model: ModelEntry;
  role: 'separation' | 'alignment' | 'transcription';
  /** Bytes still to download (0 = on this device). */
  missing: number;
}

/** The models this device (tier) and these song languages need to work offline. */
export function offlineModelIds(tier: TierChoice, languages: readonly SongLanguage[]): { id: string; role: OfflineModel['role'] }[] {
  const out: { id: string; role: OfflineModel['role'] }[] = [];
  if (tier.separation) out.push({ id: tier.separation, role: 'separation' });
  for (const id of modelsForLanguages(languages)) {
    const role = modelById(id).task === 'transcription' ? 'transcription' : 'alignment';
    out.push({ id, role });
  }
  return out;
}

export async function offlineModels(ids: { id: string; role: OfflineModel['role'] }[]): Promise<OfflineModel[]> {
  return Promise.all(ids.map(async ({ id, role }) => ({ model: modelById(id), role, missing: await missingBytes([modelById(id)]) })));
}

/**
 * Downloads every file of these models that is not on the device yet, into the cache the model's
 * loader reads (transformers.js reads its own). Progress counts bytes over all models.
 */
export async function downloadModels(models: ModelEntry[], onProgress: (done: number, total: number) => void, signal: AbortSignal): Promise<void> {
  const total = models.reduce((sum, m) => sum + m.bytes, 0);
  let done = 0;
  await navigator.storage?.persist?.().catch(() => false);
  for (const model of models) {
    const cacheName = model.format === 'transformers.js' ? 'transformers-cache' : undefined;
    for (const file of model.files) {
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      const before = done;
      await prefetchModelFile({ url: fileUrl(model, file.path), bytes: file.bytes, sha256: file.sha256 }, cacheName, (loaded) => onProgress(before + loaded, total), signal);
      done = before + file.bytes;
      onProgress(done, total);
    }
  }
}
