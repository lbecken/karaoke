/** How much of a set of models is still to be downloaded (the rest is in the Cache API). */

import { fileUrl, type ModelEntry } from '../models';

export async function missingBytes(models: ModelEntry[]): Promise<number> {
  let missing = 0;
  let caches_: Cache[] = [];
  try {
    caches_ = [await caches.open('canta-models-v1'), await caches.open('transformers-cache')];
  } catch {
    return models.reduce((sum, m) => sum + m.bytes, 0);
  }
  for (const model of models) {
    for (const file of model.files) {
      const url = fileUrl(model, file.path);
      let hit = false;
      for (const cache of caches_) if (await cache.match(url)) hit = true;
      if (!hit) missing += file.bytes;
    }
  }
  return missing;
}
