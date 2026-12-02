/** Pieces shared by the lyrics check screen, the lyrics draft and Settings. */

import { useState } from 'react';
import { secondsLeft } from '../../core/processor';
import type { Song } from '../../core/song';
import { availableTranscribers, chooseTranscriber, type TranscriberChoice } from '../../core/transcriber';
import { transcribeBlock, transcriptions, type TranscriptionJob } from '../../core/transcription';
import { draftLyrics } from '../../check/transcript';
import type { SongLanguage } from '../../languages';
import { modelById } from '../../models';
import { startTranscription, useMissingBytes, useTranscriber, useTranscriptionJobs, useTranscript } from '../check-hooks';
import { useApp } from '../context';
import { useJobs, useTicker, useWakeLock } from '../hooks';
import { formatDuration, type Key } from '../i18n';

/** Speech-model select with the download size; `value` undefined means the Settings choice. */
export function TranscriberPicker({ value, onChange }: { value: TranscriberChoice; onChange: (choice: TranscriberChoice) => void }) {
  const { t, bytes, env } = useApp();
  const missing = useMissingBytes(value.modelId);
  return (
    <>
      <label className="field">
        <span>{t('check.modelLabel')}</span>
        <select value={value.modelId} onChange={(e) => onChange(chooseTranscriber(env, e.target.value))}>
          {availableTranscribers(env).map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({bytes(m.bytes)})
            </option>
          ))}
        </select>
      </label>
      <p className="muted small">{missing === undefined ? ' ' : missing > 0 ? t('check.download', { size: bytes(missing) }) : t('check.cached')}</p>
    </>
  );
}

/** Progress of a running transcription, in the processing screen's style, with Cancel. */
export function TranscriptionProgress({ job }: { job: TranscriptionJob }) {
  const { t, bytes, lang } = useApp();
  useTicker(true);
  useWakeLock(true);
  const left = secondsLeft(job);
  const phase = job.phase === 'run' ? t('check.running') : t(`phase.${job.phase}` as Key, { done: bytes(job.bytesDone ?? 0), total: bytes(job.bytesTotal ?? 0) });
  return (
    <div className="card" aria-live="polite">
      <h2>{t('check.running')}</h2>
      <p>
        {phase}
        {job.detail && job.phase === 'run' ? ` · ${job.detail}` : ''}
      </p>
      <progress max={1} value={job.fraction} aria-label={t('check.running')} />
      <p className="muted">{left !== undefined ? t('process.left', { time: formatDuration(left, lang) }) : ' '}</p>
      <p className="small">{t('process.keepOpen')}</p>
      <button type="button" onClick={() => transcriptions.cancel(job.songId)}>
        {t('action.cancel')}
      </button>
    </div>
  );
}

/** Why a transcription cannot start now, as text; undefined when it can. */
export function useBlockText(song: Song | null | undefined): string | undefined {
  const { t } = useApp();
  useJobs();
  useTranscriptionJobs();
  const block = song ? transcribeBlock(song) : undefined;
  return block === 'running' ? t('check.otherRunning') : block === 'busy' ? t('check.busy') : block === 'needs-vocals' ? t('check.needsVocals') : undefined;
}

/** The last run's outcome when it did not finish: failed, cancelled or cut off. */
export function LastRunProblem({ song }: { song: Song }) {
  const { t } = useApp();
  const job = useTranscriptionJobs().get(song.id);
  const state = song.transcription;
  if (!state || job) return null;
  // "running" with no job in this tab: cut off; start-up marks it interrupted on the next load.
  const message =
    state.status === 'interrupted' || state.status === 'running'
      ? t('check.interrupted')
      : state.status === 'cancelled'
        ? t('check.cancelled')
        : state.status === 'failed'
          ? t('check.failed', { error: state.error ?? '?' })
          : undefined;
  return message ? (
    <p className="notice warn" role="alert">
      {message}
    </p>
  ) : null;
}

/**
 * "Draft lyrics from the audio" for a song without lyrics: runs the same transcription as the
 * check (or reuses a stored transcript) and hands the text to the Lyrics form. Nothing is saved
 * as lyrics until the user presses the form's save button.
 */
export function DraftFromAudio({ song, language, onDraft }: { song: Song; language: SongLanguage; onDraft: (text: string) => void }) {
  const { t, bytes } = useApp();
  const settingsChoice = useTranscriber();
  const [choice, setChoice] = useState<TranscriberChoice>();
  const current = choice ?? settingsChoice;
  const job = useTranscriptionJobs().get(song.id);
  const stored = useTranscript(song);
  const blocked = useBlockText(song);
  const [status, setStatus] = useState<string>();

  const fill = (text: string) => {
    if (!text.trim()) return setStatus(t('draft.empty'));
    onDraft(text);
    setStatus(t('draft.filled'));
  };

  const start = async () => {
    setStatus(undefined);
    try {
      const transcript = await startTranscription(song, current, language, (size, model) => confirm(t('check.confirmDownload', { size: bytes(size), model })));
      if (transcript) fill(draftLyrics(transcript));
    } catch {
      /* shown from the song record */
    }
  };

  return (
    <div className="card">
      <h2>{t('draft.title')}</h2>
      <p className="muted">{t('draft.intro')}</p>
      <p className="notice warn">{t('draft.warning')}</p>
      {job ? (
        <TranscriptionProgress job={job} />
      ) : (
        <>
          <LastRunProblem song={song} />
          {stored ? (
            <div className="buttons">
              <button type="button" className="primary" onClick={() => fill(draftLyrics(stored))}>
                {t('draft.use')}
              </button>
            </div>
          ) : (
            <>
              <TranscriberPicker value={current} onChange={setChoice} />
              {blocked && <p className="muted">{blocked}</p>}
              <div className="buttons">
                <button type="button" className="primary" disabled={!!blocked} onClick={() => void start()}>
                  {t('draft.start')}
                </button>
              </div>
            </>
          )}
        </>
      )}
      {status && (
        <p role="status" aria-live="polite">
          {status}
        </p>
      )}
    </div>
  );
}

export const modelName = (id: string): string => {
  try {
    return modelById(id).name;
  } catch {
    return id;
  }
};
