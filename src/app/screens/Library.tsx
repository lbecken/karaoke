import { useEffect, useState } from 'react';
import { deleteSong, songBytes, storageUse } from '../../core/library';
import { secondsLeft, type JobState } from '../../core/processor';
import { isPlayable, type Song } from '../../core/song';
import { useApp } from '../context';
import { useJobs, useSongs, useTicker } from '../hooks';
import { formatClock, formatDuration, type Key } from '../i18n';
import { href } from '../router';

export function Library() {
  const { t, bytes } = useApp();
  const { songs, reload } = useSongs();
  const jobs = useJobs();
  const [storage, setStorage] = useState<{ usage?: number; quota?: number }>({});
  useEffect(() => void storageUse().then(setStorage), [songs]);
  useTicker(jobs.size > 0);

  if (!songs) return <p className="muted">{t('app.loading')}</p>;

  const remove = async (song: Song) => {
    if (!confirm(t('library.deleteConfirm', { title: song.title }))) return;
    await deleteSong(song.id);
    reload();
  };

  return (
    <section aria-labelledby="library-title">
      <div className="heading-row">
        <h1 id="library-title">{t('library.title')}</h1>
        <a className="button primary" href={href({ name: 'add' })}>
          {t('nav.add')}
        </a>
      </div>
      {songs.length === 0 ? (
        <p className="empty">{t('library.empty')}</p>
      ) : (
        <ul className="songs">
          {songs.map((song) => (
            <SongRow key={song.id} song={song} job={jobs.get(song.id)} onDelete={() => void remove(song)} />
          ))}
        </ul>
      )}
      {storage.usage !== undefined && storage.quota !== undefined && (
        <p className="muted small">{t('library.storage', { used: bytes(storage.usage), quota: bytes(storage.quota) })}</p>
      )}
    </section>
  );
}

function SongRow({ song, job, onDelete }: { song: Song; job?: JobState; onDelete: () => void }) {
  const { t, bytes, lang } = useApp();
  const playable = isPlayable(song);
  const separating = job?.stage === 'separate';
  const target = playable && !separating ? href({ name: 'player', id: song.id }) : href({ name: 'process', id: song.id });
  const align = song.stages.align?.status;
  const statusText = job
    ? t(job.stage === 'align' ? 'status.syncing' : 'status.processing')
    : !playable
      ? t(`status.${song.status === 'processing' ? 'interrupted' : song.status}` as Key)
      : song.lyrics && align && align !== 'done'
        ? t(align === 'pending' ? 'status.syncing' : 'status.syncFailed')
        : undefined;
  const left = job && secondsLeft(job);
  return (
    <li className="song">
      <a className="song-main" href={target}>
        <span className="song-title">{song.title}</span>
        <span className="song-artist">{song.artist || t('library.unknownArtist')}</span>
        <span className="song-meta">
          {formatClock(song.durationS)} · {bytes(songBytes(song))} · <span className={`badge ${song.mode}`}>{t(`mode.${song.mode}` as Key)}</span>
          {song.files.timing && <span className="badge"> {t('library.lyrics')}</span>}
          {statusText && <span className={`status ${job ? 'processing' : song.status}`}> · {statusText}</span>}
        </span>
        {job && (
          <progress className="mini" max={1} value={job.fraction} aria-label={t(`phase.${job.phase}` as Key, { done: '', total: '' })}>
            {Math.round(job.fraction * 100)}%
          </progress>
        )}
        {left !== undefined && <span className="muted small">{t('process.left', { time: formatDuration(left, lang) })}</span>}
      </a>
      <div className="song-actions">
        {playable && !separating && (
          <a className="button" href={href({ name: 'player', id: song.id })}>
            {t('library.play')}
          </a>
        )}
        <button type="button" className="quiet" onClick={onDelete} disabled={!!job} aria-label={`${t('library.delete')}: ${song.title}`}>
          {t('library.delete')}
        </button>
      </div>
    </li>
  );
}
