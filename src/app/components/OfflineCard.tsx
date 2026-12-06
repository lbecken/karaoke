import { useCallback, useEffect, useRef, useState } from 'react';
import { LANGUAGES } from '../../languages';
import type { ModelEntry } from '../../models';
import { useTranscriber } from '../check-hooks';
import { useApp } from '../context';
import { appCacheStatus, downloadModels, offlineModelIds, offlineModels, useOnline, type AppCacheStatus, type OfflineModel } from '../offline';

/** Settings card: what offline use needs on this device, and downloading it ahead of time. */
export function OfflineCard() {
  const { t, bytes, tier, songLanguages } = useApp();
  const online = useOnline();
  const transcriber = useTranscriber();
  const [app, setApp] = useState<AppCacheStatus | null>();
  const [models, setModels] = useState<OfflineModel[]>();
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  const [message, setMessage] = useState<{ text: string; error?: boolean; ok?: boolean }>();
  const abort = useRef<AbortController>(undefined);

  const required = offlineModelIds(tier, songLanguages);
  const optional = { id: transcriber.modelId, role: 'transcription' as const };
  const key = [...required, optional].map((m) => m.id).join(',');

  const refresh = useCallback(async () => {
    const [status, list] = await Promise.all([appCacheStatus(), offlineModels([...required, optional])]);
    setApp(status ?? null);
    setModels(list);
    return { status, list };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => () => abort.current?.abort(), []);

  const run = async (which: ModelEntry[], withApp: boolean) => {
    const controller = new AbortController();
    abort.current = controller;
    setMessage(undefined);
    setProgress({ done: 0, total: which.reduce((sum, m) => sum + m.bytes, 0) });
    try {
      if (withApp && app && app.missing > 0) {
        const status = await appCacheStatus(true);
        if (status && status.missing > 0) throw new Error(t('offline.appIncomplete', { count: status.missing }));
      }
      await downloadModels(which, (done, total) => setProgress({ done, total }), controller.signal);
      const { list } = await refresh();
      const ready = list.filter((m) => m.role !== 'transcription').every((m) => m.missing === 0);
      setMessage({ text: t(ready ? 'offline.ready' : 'offline.partial'), ok: ready });
    } catch (error) {
      setMessage(controller.signal.aborted ? { text: t('offline.cancelled') } : { text: t('offline.failed', { error: (error as Error).message }), error: true });
      void refresh();
    } finally {
      setProgress(undefined);
      abort.current = undefined;
    }
  };

  const needed = models?.filter((m) => m.role !== 'transcription' && m.missing > 0) ?? [];
  const neededBytes = needed.reduce((sum, m) => sum + m.missing, 0) + (app && app.missing > 0 ? (app.bytes ?? 0) : 0);
  const speech = models?.find((m) => m.role === 'transcription');

  const label = (m: OfflineModel): string => {
    if (m.role === 'separation') return t('offline.separation', { name: m.model.name });
    if (m.role === 'transcription') return t('offline.transcription', { name: m.model.name });
    const languages = songLanguages.filter((code) => LANGUAGES[code].aligner === m.model.id).map((code) => LANGUAGES[code].name);
    return t('offline.alignment', { name: m.model.name, languages: languages.join(', ') });
  };
  const status = (missing: number | undefined) =>
    missing === undefined ? t('offline.checking') : missing === 0 ? t('offline.onDevice') : t('offline.toDownload', { size: bytes(missing) });

  return (
    <div className="card offline-card">
      <h2>{t('offline.title')}</h2>
      <p className="muted small">{t('offline.help')}</p>
      {app === null && <p className="notice warn small">{t('offline.noWorker')}</p>}
      <ul className="offline-list">
        {app && (
          <li>
            <span>{t('offline.app', { size: bytes(app.bytes ?? 0) })}</span>
            <span className={app.missing ? 'muted' : 'ok'}>{app.missing ? t('offline.appMissing', { count: app.missing, total: app.total }) : t('offline.onDevice')}</span>
          </li>
        )}
        {(models ?? required.map(() => undefined)).map((m, i) =>
          m ? (
            <li key={m.model.id + m.role}>
              <span>
                {label(m)} <span className="muted small">({bytes(m.model.bytes)})</span>
              </span>
              <span className={m.missing ? 'muted' : 'ok'}>{status(m.missing)}</span>
            </li>
          ) : (
            <li key={i}>{t('offline.checking')}</li>
          ),
        )}
      </ul>

      {progress ? (
        <div role="status">
          <progress max={progress.total || 1} value={progress.done} aria-label={t('offline.title')} />
          <p className="small">{t('offline.downloading', { done: bytes(progress.done), total: bytes(progress.total) })}</p>
          <button type="button" onClick={() => abort.current?.abort()}>
            {t('action.cancel')}
          </button>
        </div>
      ) : (
        <div className="buttons">
          {models && neededBytes > 0 && (
            <button type="button" className="primary" disabled={!online} onClick={() => void run(needed.map((m) => m.model), true)}>
              {t('offline.download', { size: bytes(neededBytes) })}
            </button>
          )}
          {speech && speech.missing > 0 && (
            <button type="button" disabled={!online} onClick={() => void run([speech.model], false)}>
              {t('offline.downloadSpeech', { size: bytes(speech.missing) })}
            </button>
          )}
        </div>
      )}
      {!online && !progress && neededBytes > 0 && <p className="muted small">{t('offline.needsInternet')}</p>}
      {models && neededBytes === 0 && !progress && !message && <p className="ok small">{t('offline.ready')}</p>}
      {message && (
        <p role={message.error ? 'alert' : 'status'} className={message.error ? 'error' : message.ok ? 'ok' : undefined}>
          {message.text}
        </p>
      )}
    </div>
  );
}

