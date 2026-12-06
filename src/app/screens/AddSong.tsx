import { useEffect, useRef, useState } from 'react';
import { missingBytes } from '../../core/downloads';
import { addSong } from '../../core/library';
import { readTags, tagsFromFileName } from '../../core/tags';
import { modelById } from '../../models';
import { startProcessing } from '../actions';
import { useApp } from '../context';
import { useOnline } from '../offline';
import { formatClock, type Key } from '../i18n';
import { navigate } from '../router';

/** A file dropped anywhere in the app is handed over here (see App.tsx). */
let handedOver: File | undefined;
export function handOverFile(file: File): void {
  handedOver = file;
}

interface Picked {
  file: File;
  title: string;
  artist: string;
  album?: string;
  durationS: number;
}

function readDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    const url = URL.createObjectURL(file);
    const finish = (value?: number) => {
      URL.revokeObjectURL(url);
      resolve(value && Number.isFinite(value) && value > 0 ? value : undefined);
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => finish(audio.duration);
    audio.onerror = () => finish(undefined);
    audio.src = url;
  });
}

async function readPicked(file: File): Promise<Picked | undefined> {
  const [durationS, head] = await Promise.all([readDuration(file), file.arrayBuffer()]);
  if (!durationS) return undefined;
  const fromTags = readTags(new Uint8Array(head));
  const fromName = tagsFromFileName(file.name);
  return {
    file,
    durationS,
    title: fromTags.title ?? fromName.title ?? file.name,
    artist: fromTags.artist ?? fromName.artist ?? '',
    album: fromTags.album,
  };
}

export function AddSong() {
  const { t, bytes, tier, env } = useApp();
  const online = useOnline();
  const [state, setState] = useState<'pick' | 'reading' | 'unreadable' | 'form' | 'saving'>('pick');
  const [picked, setPicked] = useState<Picked>();
  const [missing, setMissing] = useState<number>();
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const separation = tier.separation ? modelById(tier.separation) : undefined;

  const pick = async (file: File) => {
    setState('reading');
    setError(undefined);
    const result = await readPicked(file).catch(() => undefined);
    if (!result) return setState('unreadable');
    setPicked(result);
    setState('form');
  };

  useEffect(() => {
    if (handedOver) {
      const file = handedOver;
      handedOver = undefined;
      void pick(file);
    }
    const onHandOver = () => {
      if (!handedOver) return;
      const file = handedOver;
      handedOver = undefined;
      void pick(file);
    };
    window.addEventListener('canta:file', onHandOver);
    return () => window.removeEventListener('canta:file', onHandOver);
  }, []);

  useEffect(() => {
    if (separation) void missingBytes([separation]).then(setMissing);
    else setMissing(0);
  }, [separation]);

  const blockedOffline = !online && !!separation && !!missing && missing > 0;

  const start = async () => {
    if (!picked || blockedOffline) return;
    if (separation && missing && missing > 0 && (env.isIOS || env.isAndroid) && !confirm(t('add.confirmDownload', { size: bytes(missing) }))) return;
    setState('saving');
    try {
      if (missing && missing > 0) await navigator.storage?.persist?.().catch(() => false);
      const song = await addSong(picked.file, { title: picked.title.trim() || picked.file.name, artist: picked.artist.trim(), album: picked.album, durationS: picked.durationS }, tier);
      if (song.mode === 'karaoke') {
        startProcessing(song.id, tier);
        navigate({ name: 'process', id: song.id });
      } else {
        navigate({ name: 'lyrics', id: song.id });
      }
    } catch (e) {
      setError((e as Error).message);
      setState('form');
    }
  };

  return (
    <section aria-labelledby="add-title">
      <h1 id="add-title">{t('add.title')}</h1>
      <p className="muted">{t('add.privacy')}</p>

      {(state === 'pick' || state === 'unreadable' || state === 'reading') && (
        <div className="dropzone">
          <input
            ref={input}
            id="song-file"
            type="file"
            accept="audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus"
            className="visually-hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void pick(file);
              e.target.value = '';
            }}
          />
          <label htmlFor="song-file" className="button primary big">
            {t('add.pick')}
          </label>
          <p className="muted">{t('add.drop')}</p>
          {state === 'reading' && <p role="status">{t('add.reading')}</p>}
          {state === 'unreadable' && <p className="error" role="alert">{t('add.unreadable')}</p>}
        </div>
      )}

      {picked && (state === 'form' || state === 'saving') && (
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <label className="field">
            <span>{t('field.title')}</span>
            <input value={picked.title} onChange={(e) => setPicked({ ...picked, title: e.target.value })} required />
          </label>
          <label className="field">
            <span>{t('field.artist')}</span>
            <input value={picked.artist} onChange={(e) => setPicked({ ...picked, artist: e.target.value })} />
          </label>
          <p>
            {t('field.length')}: {formatClock(picked.durationS)}
          </p>
          <div className={`notice ${tier.mode}`}>
            <p>{t(tier.mode === 'karaoke' ? 'add.modeKaraoke' : 'add.modeLyricsOnly')}</p>
            {tier.tier === 'cpu' ? <p className="small">{t('add.slowCpu')}</p> : <p className="muted small">{t(`reason.${tier.reason}` as Key)}</p>}
            {separation && missing !== undefined && <p className="small">{missing > 0 ? t('add.download', { size: bytes(missing) }) : t('add.cached')}</p>}
          </div>
          {blockedOffline && (
            <p className="notice warn" role="status">
              {t('offline.addNeedsDownload', { size: bytes(missing!) })}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {t('app.error', { error })}
            </p>
          )}
          <div className="buttons">
            <button type="submit" className="primary big" disabled={state === 'saving' || blockedOffline}>
              {t(tier.mode === 'karaoke' ? 'add.startKaraoke' : 'add.startLyricsOnly')}
            </button>
            <button type="button" className="quiet" onClick={() => setState('pick')} disabled={state === 'saving'}>
              {t('add.another')}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
