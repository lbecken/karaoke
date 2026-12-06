import { useEffect, useState } from 'react';
import { detectSongLanguage, LANGUAGES, SONG_LANGUAGES, type SongLanguage } from '../../languages';
import { cleanLyrics } from '../../lyrics/clean';
import { LrclibRateLimitError, lrclibSearchPageUrl, lyricsOf, rankResults, searchLrclib, webLyricsSearchUrl, type LrclibTrack } from '../../lyrics/lrclib';
import { isPlayable } from '../../core/song';
import { saveLyrics } from '../actions';
import { useApp } from '../context';
import { useOnline } from '../offline';
import { useSong } from '../hooks';
import { formatClock } from '../i18n';
import { href, navigate } from '../router';
import { DraftFromAudio } from '../components/CheckParts';

export function Lyrics({ id }: { id: string }) {
  const { t, lang, tier, songLanguages } = useApp();
  const online = useOnline();
  const { song } = useSong(id);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LrclibTrack[]>();
  const [status, setStatus] = useState<string>();
  const [searching, setSearching] = useState(false);
  const [text, setText] = useState('');
  const preferred: SongLanguage = songLanguages.includes(lang as SongLanguage) ? (lang as SongLanguage) : songLanguages[0];
  const [language, setLanguage] = useState<SongLanguage>(preferred);
  const [languageChosen, setLanguageChosen] = useState(false);
  const [chosen, setChosen] = useState<LrclibTrack>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  // Fill the form once the song is loaded.
  const loaded = song?.id;
  useEffect(() => {
    if (!song) return;
    setQuery([song.title, song.artist].filter(Boolean).join(' '));
    if (song.lyrics) {
      setText(song.lyrics.text);
      setLanguage(song.lyrics.language);
      setLanguageChosen(true);
    }
  }, [loaded]);

  if (song === undefined) return <p className="muted">{t('app.loading')}</p>;
  if (song === null) return <p>{t('player.notFound')}</p>;

  const changeText = (value: string) => {
    setText(value);
    if (!languageChosen) setLanguage(detectSongLanguage(value, preferred, songLanguages));
  };

  const search = async () => {
    if (!query.trim()) return;
    setSearching(true);
    setStatus(t('lyrics.searching'));
    setResults(undefined);
    try {
      const found = rankResults(await searchLrclib(query), song.durationS).slice(0, 8);
      setResults(found);
      setStatus(found.length ? t('lyrics.results', { count: found.length, length: formatClock(song.durationS) }) : t('lyrics.noResults'));
    } catch (e) {
      setStatus(e instanceof LrclibRateLimitError ? t('lyrics.rateLimited', { seconds: e.retryAfterSeconds }) : t('lyrics.searchFailed', { error: (e as Error).message }));
    } finally {
      setSearching(false);
    }
  };

  const use = (track: LrclibTrack) => {
    setChosen(track);
    changeText(lyricsOf(track));
    setStatus(t('lyrics.chosen', { name: `${track.trackName} — ${track.artistName}` }));
  };

  const save = async () => {
    if (!cleanLyrics(text).lines.length) return setError(t('lyrics.empty'));
    setSaving(true);
    setError(undefined);
    try {
      const fromLrclib = chosen && text === lyricsOf(chosen);
      await saveLyrics(
        id,
        { text, source: fromLrclib ? 'lrclib' : 'manual', lrclibId: fromLrclib ? chosen.id : undefined, language, synced: cleanLyrics(text).synced, updatedAt: Date.now() },
        tier,
      );
      navigate(isPlayable(song) ? { name: 'player', id } : { name: 'process', id });
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!confirm(t('lyrics.removeConfirm', { title: song.title }))) return;
    await saveLyrics(id, undefined, tier);
    navigate({ name: 'player', id });
  };

  return (
    <section aria-labelledby="lyrics-title">
      <h1 id="lyrics-title">
        {t('lyrics.title')}: {song.title}
      </h1>
      <p className="muted">{t('lyrics.intro')}</p>

      <form
        className="card"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <label className="field">
          <span>{t('lyrics.searchLabel')}</span>
          <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="buttons">
          <button type="submit" className="primary" disabled={searching || !query.trim() || !online}>
            {t('lyrics.search')}
          </button>
          <a className="button" href={lrclibSearchPageUrl(query)} target="_blank" rel="noopener noreferrer">
            {t('lyrics.openSite')}
          </a>
          <a className="button" href={webLyricsSearchUrl(query, language === 'pt-BR' || lang === 'pt-BR')} target="_blank" rel="noopener noreferrer">
            {t('lyrics.searchWeb')}
          </a>
        </div>
        <p className="muted small">{online ? t('lyrics.searchPrivacy') : t('offline.search')}</p>
        {results && results.length > 0 && <p className="small">{t('lyrics.translationHint')}</p>}
        {status && (
          <p role="status" aria-live="polite">
            {status}
          </p>
        )}
        {results && results.length > 0 && (
          <ul className="results">
            {results.map((track) => {
              const off = Math.abs(track.duration - song.durationS) > 3;
              return (
                <li key={track.id} className={chosen?.id === track.id ? 'chosen' : undefined}>
                  <span className="result-main">
                    <strong>
                      {track.trackName} — {track.artistName}
                    </strong>
                    <span className="muted small">
                      {track.albumName ?? t('lyrics.unknownAlbum')} · {formatClock(track.duration)}
                      {off && ` (${t('lyrics.differentLength')})`}
                      {track.syncedLyrics && <span className="badge">{t('lyrics.synced')}</span>}
                    </span>
                  </span>
                  <button type="button" onClick={() => use(track)} disabled={!lyricsOf(track)}>
                    {t('lyrics.use')}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </form>

      {!song.lyrics && <DraftFromAudio song={song} language={language} onDraft={changeText} />}

      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className="field">
          <span>{t('lyrics.text')}</span>
          <textarea id="lyrics-text" rows={12} value={text} onChange={(e) => changeText(e.target.value)} spellCheck={false} />
        </label>
        <label className="field">
          <span>{t('lyrics.language')}</span>
          <select
            value={language}
            onChange={(e) => {
              setLanguage(e.target.value as SongLanguage);
              setLanguageChosen(true);
            }}
          >
            {SONG_LANGUAGES.filter((code) => songLanguages.includes(code) || code === language).map((code) => (
              <option key={code} value={code}>
                {LANGUAGES[code].name}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="buttons">
          <button type="submit" className="primary big" disabled={saving}>
            {t('lyrics.save')}
          </button>
          {song.lyrics && (
            <button type="button" className="quiet" onClick={() => void remove()} disabled={saving}>
              {t('lyrics.remove')}
            </button>
          )}
          <a className="button quiet" href={href(isPlayable(song) ? { name: 'player', id } : { name: 'process', id })}>
            {t('action.cancel')}
          </a>
          {song.lyrics && (
            <a className="button quiet" href={href({ name: 'check', id })}>
              {t('check.link')}
            </a>
          )}
          {song.files.timing && (
            <a className="button quiet" href={href({ name: 'edit', id })}>
              {t('edit.link')}
            </a>
          )}
        </div>
      </form>
    </section>
  );
}
