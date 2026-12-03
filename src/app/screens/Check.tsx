import { useEffect, useMemo, useState } from 'react';
import type { Scored } from '../../check/calibrate';
import type { Conflict } from '../../check/conflicts';
import { applyResolutions, makeResolution, type Choice, type Resolution } from '../../check/resolutions';
import { checkLyrics } from '../../check/transcript';
import { retrainCalibration } from '../../core/calibration';
import { putResolutions, songResolutions } from '../../core/corrections';
import { getSong } from '../../core/library';
import { isPlayable } from '../../core/song';
import { deleteTranscript } from '../../core/transcription';
import type { TranscriberChoice } from '../../core/transcriber';
import { cleanLyrics } from '../../lyrics/clean';
import type { TimingDoc } from '../../lyrics/timing';
import { saveLyrics } from '../actions';
import { startTranscription, useCalibration, usePartPlayer, useTimingDoc, useTranscriber, useTranscript, useTranscriptionJobs } from '../check-hooks';
import { LastRunProblem, modelName, TranscriberPicker, TranscriptionProgress, useBlockText } from '../components/CheckParts';
import { useApp } from '../context';
import { useJobs, useSong } from '../hooks';
import { formatClock } from '../i18n';
import { href } from '../router';

/** A decision the user has made on screen but not applied yet. */
interface Staged {
  choice: Choice;
  /** Typed text, for 'edited'. */
  edited?: string;
}

type PartPlayer = ReturnType<typeof usePartPlayer>;

export function Check({ id }: { id: string }) {
  const { t, bytes, lang, tier } = useApp();
  const { song, reload } = useSong(id);
  const job = useTranscriptionJobs().get(id);
  const alignJob = useJobs().get(id);
  const settingsChoice = useTranscriber();
  const [choice, setChoice] = useState<TranscriberChoice>();
  const current = choice ?? settingsChoice;
  const timing = useTimingDoc(song);
  const transcript = useTranscript(song);
  const { model } = useCalibration();
  const [resolutions, setResolutions] = useState<Resolution[]>();
  const [staged, setStaged] = useState<ReadonlyMap<string, Staged>>(new Map());
  const [applying, setApplying] = useState(false);
  const [message, setMessage] = useState<{ text: string; skipped?: string[] }>();
  const parts = usePartPlayer(song);
  const blocked = useBlockText(song);

  // The song record changes when a transcription starts or ends.
  const running = !!job;
  useEffect(reload, [reload, running]);
  useEffect(() => {
    let cancelled = false;
    void songResolutions(id).then((r) => !cancelled && setResolutions(r));
    return () => {
      cancelled = true;
    };
  }, [id]);

  const aligned = timing?.timing === 'aligned' && timing.language === song?.lyrics?.language;
  const result = useMemo(
    () => (aligned && timing && transcript && resolutions ? checkLyrics(timing, transcript, resolutions, model) : undefined),
    [aligned, timing, transcript, resolutions, model],
  );

  if (song === undefined) return <p className="muted">{t('app.loading')}</p>;
  if (song === null) return <p>{t('player.notFound')}</p>;

  const back = isPlayable(song) ? href({ name: 'player', id }) : href({ name: 'process', id });
  const header = (
    <>
      <h1 id="check-title">
        {t('check.title')}: {song.title}
      </h1>
      <p className="muted">{t('check.intro')}</p>
    </>
  );

  const start = async () => {
    setMessage(undefined);
    setStaged(new Map());
    try {
      await startTranscription(song, current, song.lyrics?.language ?? 'en', (size, name) => confirm(t('check.confirmDownload', { size: bytes(size), model: name })));
    } catch {
      /* the outcome is on the song record (LastRunProblem) */
    }
    reload();
  };

  const startCard = (
    <div className="card">
      <TranscriberPicker value={current} onChange={setChoice} />
      {blocked && <p className="muted">{blocked}</p>}
      <div className="buttons">
        <button type="button" className="primary" disabled={!!blocked} onClick={() => void start()}>
          {transcript ? t('check.runAgain') : t('check.start')}
        </button>
        {transcript && (
          <button
            type="button"
            className="quiet"
            onClick={async () => {
              if (!confirm(t('check.deleteConfirm'))) return;
              await deleteTranscript(id);
              setStaged(new Map());
              reload();
            }}
          >
            {t('check.delete')}
          </button>
        )}
      </div>
    </div>
  );

  let body;
  if (!song.lyrics) {
    body = (
      <p>
        <a className="button primary" href={href({ name: 'lyrics', id })}>
          {t('action.addLyrics')}
        </a>
      </p>
    );
  } else if (job) {
    body = <TranscriptionProgress job={job} />;
  } else if (alignJob || (!timing && song.stages.align?.status === 'running')) {
    body = (
      <p className="notice" role="status">
        {t('check.syncing')}
      </p>
    );
  } else if (song.files.timing && !timing) {
    body = <p className="muted">{t('app.loading')}</p>;
  } else if (!aligned) {
    // Without alignment there are no aligner confidences, which the ordering relies on.
    body = (
      <>
        <p className="notice warn">{t('check.needsAlignment')}</p>
        <div className="buttons">
          <a className="button" href={href({ name: 'process', id })}>
            {t('action.retrySync')}
          </a>
        </div>
      </>
    );
  } else if (transcript === undefined || resolutions === undefined) {
    body = <p className="muted">{t('app.loading')}</p>;
  } else if (!transcript || !result) {
    body = (
      <>
        <LastRunProblem song={song} />
        {startCard}
      </>
    );
  } else {
    const all = [...result.review, ...result.minor];
    const stage = (c: Conflict, s: Staged | undefined) =>
      setStaged((prev) => {
        const next = new Map(prev);
        if (s) next.set(c.id, s);
        else next.delete(c.id);
        return next;
      });

    const apply = async () => {
      if (!timing || !song.lyrics) return;
      setApplying(true);
      setMessage(undefined);
      try {
        const latest = await getSong(id);
        if (!latest?.lyrics || latest.lyrics.updatedAt !== song.lyrics.updatedAt) {
          setMessage({ text: t('check.lyricsChanged') });
          setStaged(new Map());
          reload();
          return;
        }
        const now = Date.now();
        const records: Resolution[] = [];
        for (const [conflictId, s] of staged) {
          const c = all.find((x) => x.id === conflictId);
          if (!c) continue;
          records.push(
            makeResolution(
              c,
              s.choice,
              {
                id: crypto.randomUUID(),
                songId: id,
                createdAt: now,
                language: latest.lyrics.language,
                transcriberModelId: transcript.modelId,
                alignerModelId: timing.modelId ?? latest.stages.align?.modelId ?? '',
                lyricsSource: latest.lyrics.source,
              },
              { edited: s.edited, score: c.score },
            ),
          );
        }
        const out = applyResolutions(latest.lyrics.text, timing.lines, records);
        // A decision that could not be applied is not stored: its conflict stays open for review.
        const skipped = new Set(out.skipped.map((s) => s.decision.id));
        const kept = records.filter((r) => !skipped.has(r.id));
        await putResolutions(kept);
        if (out.text !== latest.lyrics.text) {
          // One lyrics update, so alignment runs once; the transcript is kept (it depends on the audio only).
          await saveLyrics(id, { ...latest.lyrics, text: out.text, source: 'manual', synced: cleanLyrics(out.text).synced, updatedAt: Date.now() }, tier);
        }
        await retrainCalibration();
        setResolutions(await songResolutions(id));
        setStaged(new Map());
        setMessage({
          text: t('check.applied', { count: kept.length }),
          skipped: out.skipped.map((s) => `“${s.decision.lyricsWords.join(' ')}” → “${s.decision.finalText}”`),
        });
        reload();
      } catch (e) {
        setMessage({ text: t('app.error', { error: (e as Error).message }) });
      } finally {
        setApplying(false);
      }
    };

    const s = result.summary;
    body = (
      <>
        <div className="card">
          <p>{t('check.agreement', { percent: Math.round(s.agreement * 100) })}</p>
          {s.likelyWrongLyrics && (
            <p className="notice warn" role="alert">
              {t('check.wrongLyrics')}
            </p>
          )}
          <p className="muted small">
            {t('check.counts', { review: result.review.length, minor: result.minor.length })}
            {result.settled > 0 && ` ${t('check.settled', { count: result.settled })}`}
          </p>
          <p className="muted small">
            {t('check.heardBy', { model: modelName(transcript.modelId), date: new Date(transcript.createdAt).toLocaleDateString(lang) })}
          </p>
          {transcript.language !== song.lyrics.language && <p className="notice warn">{t('check.languageMismatch')}</p>}
        </div>

        {result.review.length === 0 && <p>{t('check.nothing')}</p>}
        <ol className="conflicts">
          {result.review.map((c) => (
            <ConflictItem key={c.id} conflict={c} doc={timing!} staged={staged.get(c.id)} onStage={(x) => stage(c, x)} parts={parts} />
          ))}
        </ol>

        {result.minor.length > 0 && (
          <details className="minor">
            <summary>{t('check.minor', { count: result.minor.length })}</summary>
            <p className="muted small">{t('check.minorHelp')}</p>
            <ol className="conflicts">
              {result.minor.map((c) => (
                <ConflictItem key={c.id} conflict={c} doc={timing!} staged={staged.get(c.id)} onStage={(x) => stage(c, x)} parts={parts} minor />
              ))}
            </ol>
          </details>
        )}

        <div className={`apply-bar${staged.size ? ' pinned' : ''}`}>
          <button type="button" className="primary big" disabled={staged.size === 0 || applying} onClick={() => void apply()}>
            {t('check.apply', { count: staged.size })}
          </button>
          <p className="muted small">{t('check.applyHelp')}</p>
        </div>

        <details className="card">
          <summary>{t('check.runAgain')}</summary>
          {startCard}
        </details>
      </>
    );
  }

  return (
    <section aria-labelledby="check-title" className="check">
      {header}
      {message && (
        <div className="notice" role="status" aria-live="polite">
          <p>{message.text}</p>
          {message.skipped && message.skipped.length > 0 && <p>{t('check.skipped', { list: message.skipped.join(', ') })}</p>}
        </div>
      )}
      {body}
      <div className="buttons">
        {song.lyrics && (
          <a className="button quiet" href={href({ name: 'lyrics', id })}>
            {t('action.editLyrics')}
          </a>
        )}
        <a className="button quiet" href={back}>
          {t('action.cancel')}
        </a>
      </div>
    </section>
  );
}

function ConflictItem({
  conflict: c,
  doc,
  staged,
  onStage,
  parts,
  minor,
}: {
  conflict: Scored<Conflict>;
  doc: TimingDoc;
  staged?: Staged;
  onStage: (s: Staged | undefined) => void;
  parts: PartPlayer;
  minor?: boolean;
}) {
  const { t } = useApp();
  const [editing, setEditing] = useState<string>();
  const line = doc.lines[c.ref.line];
  const words = line?.words.map((w) => w.text) ?? [];
  const heardText = c.heardWords.map((w) => w.text.trim()).filter(Boolean).join(' ');
  const lyricsText = c.lyricsWords.join(' ');
  const inputId = `edit-${c.id}`;

  const lineView = (
    <p className="conflict-line">
      {words.map((w, i) => {
        const inside = i >= c.ref.word && i < c.ref.word + c.ref.count;
        return (
          <span key={i}>
            {i > 0 && ' '}
            {c.ref.count === 0 && i === c.ref.word && (
              <>
                <InsertMark />{' '}
              </>
            )}
            {inside ? <mark>{w}</mark> : w}
          </span>
        );
      })}
      {c.ref.count === 0 && c.ref.word >= words.length && (
        <>
          {' '}
          <InsertMark />
        </>
      )}
    </p>
  );

  const stagedText = staged
    ? staged.choice === 'lyrics'
      ? t('check.willKeep')
      : staged.choice === 'ignored'
        ? t('check.willDismiss')
        : (() => {
            const text = staged.choice === 'heard' ? heardText : (staged.edited ?? '').trim();
            return text ? t('check.willChange', { text }) : t('check.willRemove');
          })()
    : undefined;

  const isPlaying = parts.playing === c.id;
  return (
    <li className={`conflict${staged ? ' staged' : ''}`}>
      <p className="muted small">{t('check.at', { time: formatClock(c.start) })}</p>
      {lineView}
      <p className="heard">{heardText ? t('check.heard', { words: heardText }) : t('check.heardNothing')}</p>
      {staged ? (
        <div className="decision" role="status">
          <span>{stagedText}</span>
          <button type="button" className="quiet small" onClick={() => onStage(undefined)}>
            {t('check.undo')}
          </button>
        </div>
      ) : editing !== undefined ? (
        <form
          className="edit-row"
          onSubmit={(e) => {
            e.preventDefault();
            onStage({ choice: 'edited', edited: editing });
            setEditing(undefined);
          }}
        >
          <label htmlFor={inputId}>{t('check.editLabel')}</label>
          <input id={inputId} type="text" value={editing} onChange={(e) => setEditing(e.target.value)} autoFocus />
          <button type="submit" className="small">
            {t('check.editDone')}
          </button>
          <button type="button" className="quiet small" onClick={() => setEditing(undefined)}>
            {t('action.cancel')}
          </button>
        </form>
      ) : (
        <div className="buttons conflict-actions">
          <button type="button" className="small" aria-pressed={isPlaying} onClick={() => (isPlaying ? parts.stop() : void parts.play(c.id, c.start, c.end))}>
            {isPlaying ? t('check.stop') : t('check.play')}
          </button>
          <button type="button" className="small" onClick={() => onStage({ choice: 'lyrics' })}>
            {t('check.keep')}
          </button>
          <button type="button" className="small" onClick={() => onStage({ choice: 'heard' })}>
            {t('check.useHeard')}
          </button>
          <button type="button" className="small" onClick={() => setEditing(lyricsText || heardText)}>
            {t('check.edit')}
          </button>
          {minor && (
            <button type="button" className="quiet small" onClick={() => onStage({ choice: 'ignored' })}>
              {t('check.dismiss')}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function InsertMark() {
  const { t } = useApp();
  return (
    <mark className="insert" title={t('check.insertHere')}>
      <span aria-hidden="true">+</span>
      <span className="visually-hidden">{t('check.insertHere')}</span>
    </mark>
  );
}
