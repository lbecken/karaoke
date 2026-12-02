/** Hooks and actions for the lyrics check (screens/Check.tsx, the draft on the Lyrics screen, Settings). */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Transcript } from '../check/transcript';
import { calibration, type CalibrationState } from '../core/calibration';
import { missingBytes } from '../core/downloads';
import { songFile } from '../core/library';
import type { Song } from '../core/song';
import { decodeStem } from '../core/stem-codec';
import { chooseTranscriber, shouldConfirmDownload, type TranscriberChoice } from '../core/transcriber';
import { readTranscript, transcriptions, type TranscriptionJob } from '../core/transcription';
import type { SongLanguage } from '../languages';
import type { TimingDoc } from '../lyrics/timing';
import { modelById } from '../models';
import { StemPlayer } from '../player/stem-player';
import { useApp } from './context';

export function useTranscriptionJobs(): ReadonlyMap<string, TranscriptionJob> {
  return useSyncExternalStore(transcriptions.subscribe, transcriptions.getSnapshot);
}

export function useCalibration(): CalibrationState {
  return useSyncExternalStore(calibration.subscribe, calibration.getSnapshot);
}

/** The speech model from Settings (automatic by default). */
export function useTranscriber(): TranscriberChoice {
  const { env, settings } = useApp();
  return useMemo(() => chooseTranscriber(env, settings.transcriber), [env, settings.transcriber]);
}

/** Bytes of a model still to download (undefined while checking the cache). */
export function useMissingBytes(modelId: string): number | undefined {
  const [missing, setMissing] = useState<number>();
  useEffect(() => {
    let cancelled = false;
    setMissing(undefined);
    void missingBytes([modelById(modelId)]).then((n) => !cancelled && setMissing(n));
    return () => {
      cancelled = true;
    };
  }, [modelId]);
  return missing;
}

/** The song's timing document, reloaded when it changes. */
export function useTimingDoc(song: Song | null | undefined): TimingDoc | undefined {
  const [doc, setDoc] = useState<TimingDoc>();
  const key = song?.files.timing ? `${song.id}:${song.files.timing.bytes}:${song.lyrics?.updatedAt}:${song.stages.align?.finishedAt}` : '';
  useEffect(() => {
    setDoc(undefined);
    if (!key || !song) return;
    let cancelled = false;
    void songFile(song.id, 'timing')
      .then((blob) => blob?.text())
      .then((text) => !cancelled && text && setDoc(JSON.parse(text) as TimingDoc));
    return () => {
      cancelled = true;
    };
  }, [key]);
  return doc;
}

/** The song's stored transcript, reloaded when it changes; null when there is none. */
export function useTranscript(song: Song | null | undefined): Transcript | null | undefined {
  const [transcript, setTranscript] = useState<Transcript | null>();
  const key = song ? `${song.id}:${song.files.transcript?.bytes ?? 0}:${song.transcription?.finishedAt ?? 0}` : '';
  useEffect(() => {
    setTranscript(undefined);
    if (!key || !song) return;
    let cancelled = false;
    void readTranscript(song.id).then((t) => !cancelled && setTranscript(t ?? null));
    return () => {
      cancelled = true;
    };
  }, [key]);
  return transcript;
}

/**
 * Asks before the first download of the model (phones always, desktops above ~100 MB), then
 * runs the transcription. Resolves undefined if the user declined; the outcome of a run that
 * fails is also kept on the song record (Song.transcription).
 */
export async function startTranscription(
  song: Song,
  choice: TranscriberChoice,
  language: SongLanguage,
  confirmDownload: (size: number, modelName: string) => boolean,
): Promise<Transcript | undefined> {
  const model = modelById(choice.modelId);
  const missing = await missingBytes([model]);
  if (shouldConfirmDownload(missing, choice.mobile) && !confirmDownload(missing, model.name)) return undefined;
  if (missing > 0) await navigator.storage?.persist?.().catch(() => false);
  return transcriptions.run(song.id, choice, language, (text) => console.info(text));
}

/**
 * Plays short parts of a song for reviewing conflicts: the vocal stem when there is one, else the
 * original. The audio is decoded on the first play and released when the screen closes.
 */
export function usePartPlayer(song: Song | null | undefined): { playing: string | undefined; play: (key: string, start: number, end: number) => Promise<void>; stop: () => void } {
  const player = useRef<Promise<StemPlayer> | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [playing, setPlaying] = useState<string>();
  const songKey = song ? `${song.id}:${song.mode}:${song.files.vocals?.bytes ?? 0}` : '';

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      const p = player.current;
      player.current = undefined;
      setPlaying(undefined);
      void p?.then((x) => x.dispose()).catch(() => undefined);
    },
    [songKey],
  );

  const load = async (s: Song): Promise<StemPlayer> => {
    const vocals = s.files.vocals ? await songFile(s.id, 'vocals') : undefined;
    if (vocals) return new StemPlayer(await decodeStem(vocals));
    const original = await songFile(s.id, 'original');
    if (!original) throw new Error('original file missing');
    return new StemPlayer(await StemPlayer.decodeFile(original));
  };

  const stop = () => {
    clearTimeout(timer.current);
    void player.current?.then((p) => p.pause()).catch(() => undefined);
    setPlaying(undefined);
  };

  const play = async (key: string, start: number, end: number) => {
    if (!song) return;
    clearTimeout(timer.current);
    setPlaying(key);
    player.current ??= load(song);
    try {
      const p = await player.current;
      const from = Math.max(0, start - 1.5);
      const to = Math.min(p.duration, end + 1.5);
      await p.play(from);
      timer.current = setTimeout(() => {
        p.pause();
        setPlaying(undefined);
      }, (to - from) * 1000);
    } catch (error) {
      player.current = undefined;
      setPlaying(undefined);
      console.warn('Could not play the part:', error);
    }
  };

  return { playing, play, stop };
}
