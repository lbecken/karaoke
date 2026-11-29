/** Downloads all files of a model with combined progress and stats. */

import { fetchModelFile } from '../lib/model-cache';
import { fileUrl, type ModelEntry } from '../models';
import type { StageStats } from './protocol';
import { progress } from './kit';

export async function downloadModel(model: ModelEntry, stats: StageStats, filter?: (path: string) => boolean): Promise<Map<string, Uint8Array>> {
  const files = model.files.filter((f) => !filter || filter(f.path));
  const total = files.reduce((sum, f) => sum + f.bytes, 0);
  const out = new Map<string, Uint8Array>();
  let before = 0;
  for (const file of files) {
    const fetched = await fetchModelFile({ url: fileUrl(model, file.path), bytes: file.bytes, sha256: file.sha256 }, (loaded) =>
      progress('download', before + loaded, total, file.path),
    );
    before += file.bytes;
    stats.downloadBytes += file.bytes;
    stats.downloadMs += fetched.downloadMs;
    stats.verifyMs += fetched.verifyMs;
    stats.fromCache &&= fetched.fromCache;
    out.set(file.path, fetched.data);
  }
  return out;
}
