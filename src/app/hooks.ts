import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { getSong, listSongs } from '../core/library';
import { processor, type JobState } from '../core/processor';
import type { Song } from '../core/song';

export function useJobs(): ReadonlyMap<string, JobState> {
  return useSyncExternalStore(processor.subscribe, processor.getSnapshot);
}

/** All songs; reloads when any job starts or ends. */
export function useSongs(): { songs: Song[] | undefined; reload: () => void } {
  const [songs, setSongs] = useState<Song[]>();
  const jobs = useJobs();
  const running = [...jobs.keys()].join(',');
  const reload = useCallback(() => void listSongs().then(setSongs), []);
  useEffect(reload, [reload, running]);
  return { songs, reload };
}

/** One song; reloads when its job starts or ends. */
export function useSong(id: string): { song: Song | null | undefined; reload: () => void } {
  const [song, setSong] = useState<Song | null>();
  const job = useJobs().get(id);
  const active = job ? `${job.stage}` : '';
  const reload = useCallback(() => void getSong(id).then((s) => setSong(s ?? null)), [id]);
  useEffect(reload, [reload, active]);
  return { song, reload };
}

/** Re-renders every `ms` while `active` (for elapsed/remaining time displays). */
export function useTicker(active: boolean, ms = 1000): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setTick((n) => n + 1), ms);
    return () => clearInterval(timer);
  }, [active, ms]);
}

/** Keeps the screen on while `active`, where the Wake Lock API exists (processing on phones). */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let cancelled = false;
    const acquire = () =>
      navigator.wakeLock
        .request('screen')
        .then((l) => (cancelled ? void l.release() : (lock = l)))
        .catch(() => undefined);
    void acquire();
    const onVisible = () => document.visibilityState === 'visible' && void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release();
    };
  }, [active]);
}
