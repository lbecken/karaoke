import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { songFile } from '../../core/library';
import { OFFLINE_DOWNLOAD_NEEDED } from '../../core/processor';
import { isPlayable } from '../../core/song';
import { cleanLyrics } from '../../lyrics/clean';
import type { TimingDoc } from '../../lyrics/timing';
import type { StemPlayer } from '../../player/stem-player';
import { useLrcTiming } from '../actions';
import { loadPlayer } from '../load-player';
import { LyricsView, StaticLyrics } from '../components/LyricsView';
import { OffsetControl } from '../components/OffsetControl';
import { useApp } from '../context';
import { useJobs, useSong } from '../hooks';
import { formatClock } from '../i18n';
import { href } from '../router';

export function Player({ id }: { id: string }) {
  const { t, settings } = useApp();
  const { song } = useSong(id);
  const job = useJobs().get(id);
  const [player, setPlayer] = useState<StemPlayer>();
  const [timing, setTiming] = useState<TimingDoc>();
  const [seekTick, setSeekTick] = useState(0);
  const [error, setError] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const [guide, setGuide] = useState(0.3);
  const seek = useRef<HTMLInputElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const frame = useRef(0);
  const dragging = useRef(false);

  // Load (and dispose) the audio for this song. Reloads only when the audio itself changes.
  const audioKey = song && isPlayable(song) ? `${song.id}:${song.mode}:${song.files.instrumental?.bytes ?? song.files.original?.bytes}` : '';
  useEffect(() => {
    if (!song || !audioKey) return;
    let disposed = false;
    let created: StemPlayer | undefined;
    loadPlayer(song)
      .then((p) => {
        if (disposed) return p.dispose();
        created = p;
        p.onEnded = () => setPlaying(false);
        setPlayer(p);
      })
      .catch((e: Error) => !disposed && setError(e.message));
    return () => {
      disposed = true;
      cancelAnimationFrame(frame.current);
      created?.dispose();
    };
  }, [audioKey]);

  // The timing document, whenever the song has one.
  const timingKey = song?.files.timing ? `${song.id}:${song.files.timing.bytes}:${song.updatedAt}` : '';
  useEffect(() => {
    setTiming(undefined);
    if (!timingKey) return;
    let cancelled = false;
    void songFile(id, 'timing')
      .then((blob) => blob?.text())
      .then((text) => !cancelled && text && setTiming(JSON.parse(text) as TimingDoc));
    return () => {
      cancelled = true;
    };
  }, [id, timingKey]);

  const plainLines = useMemo(() => (song?.lyrics ? cleanLyrics(song.lyrics.text).lines.map((l) => l.text) : []), [song?.lyrics]);

  useEffect(() => player?.setVocalVolume(guide), [player, guide]);

  // The lyrics offset applies to the clock the lyrics and the ball read.
  useEffect(() => {
    if (!player) return;
    player.offsetMs = settings.offsetMs ?? 0;
    setSeekTick((n) => n + 1);
  }, [player, settings.offsetMs]);

  // Time display and seek bar follow the audio clock, updated outside React each frame.
  const paint = useCallback(() => {
    if (!player) return;
    const time = player.currentTime();
    if (clock.current) clock.current.textContent = `${formatClock(time)} / ${formatClock(player.duration)}`;
    if (seek.current && !dragging.current) seek.current.value = String(time);
  }, [player]);

  useEffect(() => {
    if (!player) return;
    paint();
    if (!playing) return;
    const loop = () => {
      paint();
      frame.current = requestAnimationFrame(loop);
    };
    frame.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame.current);
  }, [player, playing, paint]);

  const toggle = useCallback(async () => {
    if (!player) return;
    if (player.isPlaying) {
      player.pause();
      setPlaying(false);
    } else {
      await player.play();
      setPlaying(true);
    }
  }, [player]);

  const jump = useCallback(
    (delta: number) => {
      if (!player) return;
      player.seek(player.currentTime() + delta);
      paint();
      setSeekTick((n) => n + 1);
    },
    [player, paint],
  );

  // Keyboard: Space toggles, arrows jump, unless typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input[type=text], input:not([type]), textarea, select')) return;
      if (e.key === ' ' && !target.closest('button, a')) {
        e.preventDefault();
        void toggle();
      } else if (e.key === 'ArrowLeft' && !target.closest('input[type=range]')) jump(-5);
      else if (e.key === 'ArrowRight' && !target.closest('input[type=range]')) jump(5);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, jump]);

  // Lock-screen and headset controls.
  useEffect(() => {
    if (!song || !player || !('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: song.title, artist: song.artist, album: 'Canta' });
    navigator.mediaSession.setActionHandler('play', () => void toggle());
    navigator.mediaSession.setActionHandler('pause', () => void toggle());
    navigator.mediaSession.setActionHandler('seekbackward', () => jump(-5));
    navigator.mediaSession.setActionHandler('seekforward', () => jump(5));
    return () => {
      for (const action of ['play', 'pause', 'seekbackward', 'seekforward'] as const) navigator.mediaSession.setActionHandler(action, null);
    };
  }, [song, player, toggle, jump]);

  if (song === undefined) return <p className="muted">{t('app.loading')}</p>;
  if (song === null) return <p>{t('player.notFound')}</p>;
  if (!isPlayable(song))
    return (
      <section>
        <h1>{song.title}</h1>
        <p>{t('player.notReady')}</p>
        <a className="button" href={href({ name: 'process', id })}>
          {t('library.open')}
        </a>
      </section>
    );

  return (
    <section className="player" aria-labelledby="player-title">
      <h1 id="player-title">{song.title}</h1>
      <p className="muted">{song.artist}</p>
      {song.mode === 'lyrics-only' && <p className="notice lyrics-only small">{t('player.lyricsOnlyNote')}</p>}

      <div className="stage">
        {timing && timing.timing !== 'none' ? (
          <LyricsView doc={timing} player={player} playing={playing} seekTick={seekTick} />
        ) : song.lyrics ? (
          <div className="lyrics-pending">
            <p className="muted small" role="status">
              {job?.stage === 'align'
                ? t('player.syncing', { percent: Math.round(job.fraction * 100) })
                : song.stages.align?.status === 'failed'
                  ? song.stages.align.error === OFFLINE_DOWNLOAD_NEEDED
                    ? t('offline.needsDownload')
                    : t('stopped.alignFailed', { error: song.stages.align.error ?? '?' })
                  : t('player.unsynced')}
            </p>
            <StaticLyrics lines={plainLines} language={song.lyrics.language} />
          </div>
        ) : (
          <div className="lyrics-none">
            <p className="muted">{t('player.noLyrics')}</p>
            <a className="button primary" href={href({ name: 'lyrics', id })}>
              {t('action.addLyrics')}
            </a>
          </div>
        )}
        {song.lyrics && (
          <p className="stage-actions">
            <a className="button quiet small" href={href({ name: 'lyrics', id })}>
              {t('action.editLyrics')}
            </a>
            {timing && timing.timing !== 'none' && (
              <a className="button quiet small" href={href({ name: 'edit', id })}>
                {t('edit.link')}
              </a>
            )}
            <a className="button quiet small" href={href({ name: 'check', id })}>
              {t('check.link')}
            </a>
            {!timing && !job && (
              <a className="button quiet small" href={href({ name: 'process', id })}>
                {t('action.retrySync')}
              </a>
            )}
            {!timing && !job && song.stages.align?.status === 'failed' && song.lyrics.synced && (
              <button type="button" className="quiet small" onClick={() => void useLrcTiming(id)}>
                {t('action.useLrcTiming')}
              </button>
            )}
          </p>
        )}
      </div>

      {error && (
        <p className="error" role="alert">
          {t('app.error', { error })}
        </p>
      )}
      {!player && !error && <p role="status">{t('player.loading')}</p>}

      <div className="transport">
        <input
          ref={seek}
          type="range"
          min={0}
          max={player?.duration ?? song.durationS}
          step={0.1}
          defaultValue={0}
          disabled={!player}
          aria-label={t('player.position')}
          onPointerDown={() => (dragging.current = true)}
          onPointerUp={() => (dragging.current = false)}
          onChange={(e) => {
            player?.seek(Number(e.target.value));
            paint();
            setSeekTick((n) => n + 1);
          }}
        />
        <span ref={clock} className="clock" aria-hidden="true">
          0:00 / {formatClock(song.durationS)}
        </span>
        <div className="buttons center">
          <button type="button" onClick={() => jump(-5)} disabled={!player} title={t('player.back')}>
            −5 s<span className="visually-hidden">: {t('player.back')}</span>
          </button>
          <button type="button" className="primary big play" onClick={() => void toggle()} disabled={!player}>
            {playing ? t('player.pause') : t('player.play')}
          </button>
          <button type="button" onClick={() => jump(5)} disabled={!player} title={t('player.forward')}>
            +5 s<span className="visually-hidden">: {t('player.forward')}</span>
          </button>
        </div>
        {song.mode === 'karaoke' && (
          <label className="field inline">
            <span>{t('player.guide')}</span>
            <input type="range" min={0} max={1} step={0.05} value={guide} onChange={(e) => setGuide(Number(e.target.value))} />
            <span className="muted small">{Math.round(guide * 100)}%</span>
          </label>
        )}
        {timing && timing.timing !== 'none' && <OffsetControl compact />}
        <p className="muted small">{t('player.keys')}</p>
      </div>
    </section>
  );
}
