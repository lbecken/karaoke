import { useCallback, useEffect, useRef, useState } from 'react';
import { songFile } from '../../core/library';
import { decodeStem } from '../../core/stem-codec';
import type { Song } from '../../core/song';
import { StemPlayer } from '../../player/stem-player';
import { useApp } from '../context';
import { useSong } from '../hooks';
import { formatClock } from '../i18n';
import { href } from '../router';

async function loadPlayer(song: Song): Promise<StemPlayer> {
  if (song.mode === 'lyrics-only') {
    const original = await songFile(song.id, 'original');
    if (!original) throw new Error('original file missing');
    return new StemPlayer(await StemPlayer.decodeFile(original));
  }
  const [instrumental, vocals] = await Promise.all([songFile(song.id, 'instrumental'), songFile(song.id, 'vocals')]);
  if (!instrumental || !vocals) throw new Error('stems missing');
  const [a, b] = await Promise.all([decodeStem(instrumental), decodeStem(vocals)]);
  return new StemPlayer(a, b);
}

export function Player({ id }: { id: string }) {
  const { t } = useApp();
  const { song } = useSong(id);
  const [player, setPlayer] = useState<StemPlayer>();
  const [error, setError] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const [guide, setGuide] = useState(0.3);
  const seek = useRef<HTMLInputElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const frame = useRef(0);
  const dragging = useRef(false);

  // Load (and dispose) the audio for this song.
  useEffect(() => {
    if (!song || song.status !== 'ready') return;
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
  }, [song]);

  useEffect(() => player?.setVocalVolume(guide), [player, guide]);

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
  if (song.status !== 'ready')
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

      <div className="stage" aria-hidden="true">
        <p className="lyrics-placeholder">{t('player.lyricsSoon')}</p>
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
          }}
        />
        <span ref={clock} className="clock" aria-hidden="true">
          0:00 / {formatClock(song.durationS)}
        </span>
        <div className="buttons center">
          <button type="button" onClick={() => jump(-5)} disabled={!player} aria-label={t('player.back')}>
            −5 s
          </button>
          <button type="button" className="primary big play" onClick={() => void toggle()} disabled={!player}>
            {playing ? t('player.pause') : t('player.play')}
          </button>
          <button type="button" onClick={() => jump(5)} disabled={!player} aria-label={t('player.forward')}>
            +5 s
          </button>
        </div>
        {song.mode === 'karaoke' && (
          <label className="field inline">
            <span>{t('player.guide')}</span>
            <input type="range" min={0} max={1} step={0.05} value={guide} onChange={(e) => setGuide(Number(e.target.value))} />
            <span className="muted small">{Math.round(guide * 100)}%</span>
          </label>
        )}
        <p className="muted small">{t('player.keys')}</p>
      </div>
    </section>
  );
}
