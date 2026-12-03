import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadTiming, saveTiming, setSongLyricsWithTiming } from '../../core/library';
import { isPlayable } from '../../core/song';
import { detectSongLanguage } from '../../languages';
import { cleanLyrics } from '../../lyrics/clean';
import { lowConfidenceWords, moveLine, nudgeLine } from '../../lyrics/edit';
import { parseLrc, writeLrc } from '../../lyrics/lrc';
import { ensureSyllables, timingFromLrcWords, type TimingDoc } from '../../lyrics/timing';
import type { StemPlayer } from '../../player/stem-player';
import { saveLyrics } from '../actions';
import { useApp } from '../context';
import { useSong } from '../hooks';
import { formatClock } from '../i18n';
import { loadPlayer } from '../load-player';
import { href, navigate } from '../router';

const PREROLL = 3; // s of song before a line when tapping along
const SNIPPET_PAD = 0.3; // s around a line when playing it

/** m:ss.s */
const clockTenths = (t: number) => `${formatClock(t)}.${Math.floor((t * 10) % 10)}`;

type Mode = { kind: 'idle' } | { kind: 'snippet'; line: number; until: number } | { kind: 'tap'; next: number };

/**
 * The timing editor (Phase 5): play any line, nudge it, or tap along to set line starts by hand.
 * Edits are kept as a draft with undo until Save. Also imports and exports enhanced .lrc files.
 */
export function Edit({ id }: { id: string }) {
  const { t, settings, tier, songLanguages } = useApp();
  const { song, reload } = useSong(id);
  const [saved, setSaved] = useState<TimingDoc | null>();
  const [draft, setDraft] = useState<TimingDoc>();
  const [history, setHistory] = useState<TimingDoc[]>([]);
  const [player, setPlayer] = useState<StemPlayer>();
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const [playingLine, setPlayingLine] = useState(-1);
  const [message, setMessage] = useState<string>();
  const [selected, setSelected] = useState(0);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const frame = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);

  // Saved timing → draft.
  const timingKey = song?.files.timing ? `${song.files.timing.bytes}:${song.updatedAt}` : 'none';
  useEffect(() => {
    let cancelled = false;
    void loadTiming(id).then((doc) => {
      if (cancelled) return;
      const ready = doc && doc.timing !== 'none' ? ensureSyllables(doc) : null;
      setSaved(ready);
      setDraft(ready ?? undefined);
      setHistory([]);
    });
    return () => {
      cancelled = true;
    };
  }, [id, timingKey]);

  // Audio: instrumental + guide vocal (or the original), loaded once per song.
  const audioKey = song && isPlayable(song) ? `${song.id}:${song.mode}` : '';
  useEffect(() => {
    if (!song || !audioKey) return;
    let created: StemPlayer | undefined;
    let disposed = false;
    void loadPlayer(song).then((p) => {
      if (disposed) return p.dispose();
      created = p;
      setPlayer(p);
    });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame.current);
      created?.dispose();
    };
  }, [audioKey]); // keyed on the audio, not on every change of the song record

  useEffect(() => {
    if (player) player.offsetMs = settings.offsetMs ?? 0;
  }, [player, settings.offsetMs]);

  const dirty = !!draft && draft !== saved && history.length > 0;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const edit = (next: TimingDoc) => {
    if (!draft) return;
    setHistory((h) => [...h, draft]);
    setDraft(next);
    setMessage(undefined);
  };

  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    player?.pause();
    setMode({ kind: 'idle' });
    setPlayingLine(-1);
  }, [player]);

  // While playing: follow the line under the play head; end snippets on time.
  const follow = useCallback(() => {
    if (!player || !draft) return;
    const loop = () => {
      const time = player.lyricsTime();
      const m = modeRef.current;
      if (m.kind === 'snippet' && player.currentTime() >= m.until) return stop();
      if (!player.isPlaying) return stop();
      // A snippet marks its own line (it starts a little before it); tapping follows the play head.
      let line = m.kind === 'snippet' ? m.line : -1;
      if (m.kind !== 'snippet') draftRef.current?.lines.forEach((l, i) => (l.start <= time ? (line = i) : undefined));
      setPlayingLine(line);
      frame.current = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(loop);
  }, [player, draft, stop]);

  const playLine = async (i: number) => {
    if (!player || !draft) return;
    const line = draft.lines[i];
    stop();
    player.setMainVolume(song?.mode === 'karaoke' ? 0 : 1); // the separated vocal alone
    player.setVocalVolume(1);
    setSelected(i);
    setMode({ kind: 'snippet', line: i, until: line.end + SNIPPET_PAD + (settings.offsetMs ?? 0) / 1000 });
    await player.play(Math.max(0, line.start - SNIPPET_PAD + (settings.offsetMs ?? 0) / 1000));
    follow();
  };

  const startTap = async (from: number) => {
    if (!player || !draft) return;
    stop();
    player.setMainVolume(1);
    player.setVocalVolume(1);
    setMode({ kind: 'tap', next: from });
    await player.play(Math.max(0, draft.lines[from].start - PREROLL + (settings.offsetMs ?? 0) / 1000));
    follow();
  };

  const tap = useCallback(() => {
    const m = modeRef.current;
    if (m.kind !== 'tap' || !player || !draft) return;
    edit(moveLine(draft, m.next, player.lyricsTime()));
    if (m.next + 1 >= draft.lines.length) stop();
    else setMode({ kind: 'tap', next: m.next + 1 });
  }, [player, draft, stop]); // edit() reads the same draft

  // Space taps while tapping along.
  useEffect(() => {
    if (mode.kind !== 'tap') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        tap();
      } else if (e.key === 'Escape') stop();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode.kind, tap, stop]);

  const unsure = useMemo(() => (draft ? lowConfidenceWords(draft) : new Set<string>()), [draft]);

  if (song === undefined || saved === undefined) return <p className="muted">{t('app.loading')}</p>;
  if (song === null) return <p>{t('player.notFound')}</p>;

  const exportLrc = () => {
    const doc = draft ?? saved;
    if (!doc) return;
    const text = writeLrc(doc, { title: song.title, artist: song.artist, album: song.album, lengthS: song.durationS });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    a.download = `${[song.artist, song.title].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|]+/g, '_') || 'lyrics'}.lrc`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const importLrc = async (file: File) => {
    const text = await file.text();
    const parsed = parseLrc(text);
    const { lines, synced } = cleanLyrics(text);
    if (lines.length === 0) return setMessage(t('edit.importEmpty'));
    const language = detectSongLanguage(lines.map((l) => l.text).join('\n'), song.lyrics?.language ?? songLanguages[0], songLanguages);
    const lyrics = { text, source: 'manual' as const, language, synced, updatedAt: Date.now() };
    const fileTiming = timingFromLrcWords(parsed.lines, language, song.durationS);
    stop();
    if (fileTiming && confirm(t('edit.importUseTiming'))) {
      await setSongLyricsWithTiming(id, lyrics, fileTiming, 'imported');
      reload();
      setMessage(t('edit.imported'));
    } else {
      await saveLyrics(id, lyrics, tier);
      navigate({ name: 'process', id });
    }
  };

  return (
    <section aria-labelledby="edit-title" className="editor">
      <h1 id="edit-title">{t('edit.title', { title: song.title })}</h1>
      <p className="muted">{t('edit.intro')}</p>

      <div className="buttons">
        <a className="button quiet" href={href({ name: 'lyrics', id })}>
          {t('action.editLyrics')}
        </a>
        <button type="button" onClick={exportLrc} disabled={!draft}>
          {t('edit.export')}
        </button>
        <button type="button" onClick={() => fileInput.current?.click()}>
          {t('edit.import')}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".lrc,.txt,text/plain"
          className="visually-hidden"
          aria-label={t('edit.import')}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void importLrc(file);
          }}
        />
      </div>

      {!draft ? (
        <p className="card">{t('edit.noTiming')}</p>
      ) : (
        <>
          {mode.kind === 'tap' ? (
            <div className="card tap-panel" aria-live="polite">
              <h2>{t('edit.tapTitle')}</h2>
              <p className="tap-line">{draft.lines[mode.next]?.text}</p>
              {draft.lines[mode.next + 1] && <p className="muted">{t('edit.tapNext', { text: draft.lines[mode.next + 1].text })}</p>}
              <div className="buttons center">
                <button type="button" className="primary big tap-button" onClick={tap}>
                  {t('edit.tapButton')}
                </button>
                <button type="button" onClick={stop}>
                  {t('edit.stop')}
                </button>
              </div>
              <p className="muted small">{t('edit.tapHelp')}</p>
            </div>
          ) : (
            <div className="buttons">
              <button type="button" className="primary" onClick={() => void startTap(selected)} disabled={!player}>
                {t('edit.tapFrom', { n: selected + 1 })}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft(history[history.length - 1]);
                  setHistory((h) => h.slice(0, -1));
                  setMessage(undefined);
                }}
                disabled={history.length === 0}
              >
                {t('edit.undo')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await saveTiming(id, draft);
                  setSaved(draft);
                  setHistory([]);
                  setMessage(t('edit.saved'));
                }}
                disabled={!dirty}
              >
                {t('edit.save')}
              </button>
              {dirty && (
                <button
                  type="button"
                  className="quiet"
                  onClick={() => {
                    setDraft(saved ?? undefined);
                    setHistory([]);
                  }}
                >
                  {t('edit.discard')}
                </button>
              )}
            </div>
          )}
          <p className="muted small" role="status">
            {message ?? (dirty ? t('edit.unsaved') : '')} {unsure.size > 0 && t('edit.unsure')} {song.mode === 'karaoke' && t('edit.vocalsOnly')}
          </p>

          <ol className="edit-lines">
            {draft.lines.map((line, i) => {
              const edited = line.words.some((w) => w.edited);
              return (
                <li key={i} className={`${i === playingLine ? 'playing' : ''}${i === selected ? ' selected' : ''}`} onClick={() => setSelected(i)}>
                  <button type="button" className="icon" onClick={() => void playLine(i)} aria-label={t('edit.playLine', { n: i + 1 })} disabled={!player}>
                    ▶
                  </button>
                  <span className="edit-time">{clockTenths(line.start)}</span>
                  <span className="edit-text">
                    {line.words.map((w, k) => (
                      <span key={k}>
                        {unsure.has(`${i}:${k}`) ? <mark className="unsure">{w.text}</mark> : w.text}{' '}
                      </span>
                    ))}
                    {edited && <span className="badge">{t('edit.edited')}</span>}
                  </span>
                  <span className="edit-nudge">
                    <button type="button" onClick={() => edit(nudgeLine(draft, i, -0.1))} aria-label={t('edit.earlier', { n: i + 1 })}>
                      −
                    </button>
                    <button type="button" onClick={() => edit(nudgeLine(draft, i, 0.1))} aria-label={t('edit.later', { n: i + 1 })}>
                      +
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}
