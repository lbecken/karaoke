import { processor, secondsLeft } from '../../core/processor';
import { chooseTier } from '../../core/tiers';
import { startProcessing, switchToLyricsOnly } from '../actions';
import { useApp } from '../context';
import { useJobs, useSong, useTicker, useWakeLock } from '../hooks';
import { formatDuration, type Key } from '../i18n';
import { href, navigate } from '../router';

export function Process({ id }: { id: string }) {
  const { t, bytes, lang, env, settings } = useApp();
  const job = useJobs().get(id);
  const { song } = useSong(id);
  useTicker(!!job);
  useWakeLock(!!job);

  if (song === undefined) return <p className="muted">{t('app.loading')}</p>;
  if (song === null) return <p>{t('player.notFound')}</p>;

  const tier = chooseTier(env, settings.tier);
  const canSeparate = tier.mode === 'karaoke';
  const attempts = song.stages.separate?.attempts ?? 0;
  const left = job && secondsLeft(job);
  // A song saved but never started (page closed right after adding) reads as interrupted.
  const status = song.status === 'processing' ? 'interrupted' : song.status;

  return (
    <section aria-labelledby="process-title">
      <h1 id="process-title">{song.title}</h1>
      <p className="muted">{song.artist}</p>

      {job ? (
        <div className="card" aria-live="polite">
          <h2>{t('process.title')}</h2>
          <p>
            {t(`phase.${job.phase}` as Key, {
              done: bytes(job.bytesDone ?? 0),
              total: bytes(job.bytesTotal ?? 0),
            })}
            {job.detail && job.phase === 'run' ? ` · ${job.detail}` : ''}
          </p>
          <progress max={1} value={job.fraction} aria-label={t('process.title')} />
          <p className="muted">{left !== undefined ? t('process.left', { time: formatDuration(left, lang) }) : ' '}</p>
          <p className="small">{t('process.keepOpen')}</p>
          <button type="button" onClick={() => processor.cancel(id)}>
            {t('action.cancel')}
          </button>
        </div>
      ) : song.status === 'ready' ? (
        <div className="card">
          <p>{t('process.done')}</p>
          <div className="buttons">
            <a className="button primary big" href={href({ name: 'player', id })}>
              {t('action.playNow')}
            </a>
            <a className="button" href={href({ name: 'library' })}>
              {t('action.backToLibrary')}
            </a>
          </div>
        </div>
      ) : (
        <div className="card" role="alert">
          <h2>{t(`status.${status}` as Key)}</h2>
          <p>
            {status === 'interrupted'
              ? t('stopped.interrupted')
              : status === 'cancelled'
                ? t('stopped.cancelled')
                : t('stopped.failed', { error: song.stages.separate?.error ?? '?' })}
          </p>
          {status === 'interrupted' && attempts >= 2 && <p>{t('stopped.interruptedAgain', { count: attempts })}</p>}
          <div className="buttons">
            {canSeparate && (
              <button type="button" className={attempts >= 2 ? '' : 'primary'} onClick={() => startProcessing(id, tier)}>
                {t('action.retry')}
              </button>
            )}
            <button
              type="button"
              className={attempts >= 2 || !canSeparate ? 'primary' : ''}
              onClick={() => void switchToLyricsOnly(id).then(() => navigate({ name: 'player', id }))}
            >
              {t('action.lyricsOnly')}
            </button>
            <a className="button quiet" href={href({ name: 'library' })}>
              {t('action.backToLibrary')}
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
