import { OFFLINE_DOWNLOAD_NEEDED, processor, secondsLeft, type JobState } from '../../core/processor';
import { isPlayable, type Song, type StageName, type StageState } from '../../core/song';
import { cleanLyrics } from '../../lyrics/clean';
import { startProcessing, switchToLyricsOnly, useLrcTiming } from '../actions';
import { useApp } from '../context';
import { useJobs, useSong, useTicker, useWakeLock } from '../hooks';
import { formatDuration, type Key } from '../i18n';
import { href, navigate } from '../router';

export function Process({ id }: { id: string }) {
  const { t } = useApp();
  const job = useJobs().get(id);
  const { song } = useSong(id);
  useTicker(!!job);
  useWakeLock(!!job);

  if (song === undefined) return <p className="muted">{t('app.loading')}</p>;
  if (song === null) return <p>{t('player.notFound')}</p>;

  const stages: StageName[] = [...(song.mode === 'karaoke' ? (['separate'] as const) : []), ...(song.lyrics ? (['align'] as const) : [])];
  const allDone = stages.every((s) => song.stages[s]?.status === 'done');

  return (
    <section aria-labelledby="process-title">
      <h1 id="process-title">{song.title}</h1>
      <p className="muted">{song.artist}</p>

      {stages.map((stage) => (
        <StageCard key={stage} song={song} stage={stage} state={song.stages[stage]} job={job?.stage === stage ? job : undefined} />
      ))}

      {!song.lyrics && (
        <div className="card">
          <a className="button primary" href={href({ name: 'lyrics', id })}>
            {job ? t('process.addLyrics') : t('action.addLyrics')}
          </a>
        </div>
      )}

      {allDone && !job && <p>{t('process.done')}</p>}
      <div className="buttons">
        {isPlayable(song) && (
          <a className={`button big ${allDone && !job ? 'primary' : ''}`} href={href({ name: 'player', id })}>
            {t('action.playNow')}
          </a>
        )}
        <a className="button quiet" href={href({ name: 'library' })}>
          {t('action.backToLibrary')}
        </a>
      </div>
    </section>
  );
}

function StageCard({ song, stage, state, job }: { song: Song; stage: StageName; state?: StageState; job?: JobState }) {
  const { t, bytes, lang, tier } = useApp();
  const title = t(`stage.${stage}` as Key);
  if (job) {
    const left = secondsLeft(job);
    const phase =
      job.phase === 'run'
        ? t(stage === 'separate' ? 'phase.runSeparate' : 'phase.runAlign')
        : t(`phase.${job.phase}` as Key, { done: bytes(job.bytesDone ?? 0), total: bytes(job.bytesTotal ?? 0) });
    return (
      <div className="card" aria-live="polite">
        <h2>{title}</h2>
        <p>
          {phase}
          {job.detail && job.phase === 'run' ? ` · ${job.detail}` : ''}
        </p>
        <progress max={1} value={job.fraction} aria-label={title} />
        <p className="muted">{left !== undefined ? t('process.left', { time: formatDuration(left, lang) }) : ' '}</p>
        <p className="small">{t('process.keepOpen')}</p>
        <button type="button" onClick={() => processor.cancel(song.id)}>
          {t('action.cancel')}
        </button>
      </div>
    );
  }
  const status = state?.status ?? 'pending';
  if (status === 'done') return <p className="stage-done">✓ {title}</p>;
  if (status === 'pending') {
    // Waiting for an earlier stage, or never started (e.g. the page was reloaded right after).
    const blocked = stage === 'align' && !isPlayable(song);
    return (
      <p className="muted">
        … {title}{' '}
        {!blocked && !processor.isRunning(song.id) && (
          <button type="button" onClick={() => startProcessing(song.id, tier)}>
            {t('action.start')}
          </button>
        )}
      </p>
    );
  }
  const attempts = state?.attempts ?? 0;
  // "running" with no job in this tab: cut off (start-up recovery marks it interrupted next load).
  const interrupted = status === 'interrupted' || status === 'running';
  const canSeparate = tier.mode === 'karaoke';
  const synced = song.lyrics ? cleanLyrics(song.lyrics.text).synced : false;
  const message =
    stage === 'separate'
      ? interrupted
        ? t('stopped.interrupted')
        : status === 'cancelled'
          ? t('stopped.cancelled')
          : state?.error === OFFLINE_DOWNLOAD_NEEDED
            ? t('offline.needsDownload')
            : t('stopped.failed', { error: state?.error ?? '?' })
      : interrupted
        ? t('stopped.alignInterrupted')
        : status === 'cancelled'
          ? t('stopped.cancelled')
          : state?.error === OFFLINE_DOWNLOAD_NEEDED
            ? t('offline.needsDownload')
            : t('stopped.alignFailed', { error: state?.error ?? '?' });
  return (
    <div className="card" role="alert">
      <h2>{t(`status.${interrupted ? 'interrupted' : status}` as Key)}</h2>
      <p>{message}</p>
      {interrupted && attempts >= 2 && <p>{t('stopped.interruptedAgain', { count: attempts })}</p>}
      <div className="buttons">
        {stage === 'separate' ? (
          <>
            {canSeparate && (
              <button type="button" className={attempts >= 2 ? '' : 'primary'} onClick={() => startProcessing(song.id, tier)}>
                {t('action.retry')}
              </button>
            )}
            <button
              type="button"
              className={attempts >= 2 || !canSeparate ? 'primary' : ''}
              onClick={() => void switchToLyricsOnly(song.id).then(() => navigate({ name: song.lyrics ? 'process' : 'lyrics', id: song.id }))}
            >
              {t('action.lyricsOnly')}
            </button>
          </>
        ) : (
          <>
            <button type="button" className={attempts >= 2 ? '' : 'primary'} onClick={() => startProcessing(song.id, tier)}>
              {t('action.retrySync')}
            </button>
            {synced && (
              <button type="button" className={attempts >= 2 ? 'primary' : ''} onClick={() => void useLrcTiming(song.id).then(() => navigate({ name: 'player', id: song.id }))}>
                {t('action.useLrcTiming')}
              </button>
            )}
            <a className="button quiet" href={href({ name: 'lyrics', id: song.id })}>
              {t('action.editLyrics')}
            </a>
          </>
        )}
      </div>
    </div>
  );
}
