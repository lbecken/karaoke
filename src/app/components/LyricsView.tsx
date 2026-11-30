import { useEffect, useMemo, useRef, useState } from 'react';
import { positionAt, wordProgress, type LyricsPosition, type TimingDoc } from '../../lyrics/timing';
import type { StemPlayer } from '../../player/stem-player';
import { useApp } from '../context';

/**
 * Karaoke lyrics: the current line large, the next line below. Words fill in as they are sung,
 * with a sweep across the current word. Line changes re-render through React (a few times a
 * minute); the per-frame fill is written straight to CSS variables on the word elements.
 */
export function LyricsView({ doc, player, playing, seekTick }: { doc: TimingDoc; player?: StemPlayer; playing: boolean; seekTick: number }) {
  const { t } = useApp();
  const [pos, setPos] = useState<LyricsPosition>(() => positionAt(doc, 0));
  const words = useRef<HTMLSpanElement[]>([]);
  const frame = useRef(0);
  const posRef = useRef(pos);

  const paint = useMemo(
    () => (time: number) => {
      const next = positionAt(doc, time);
      const prev = posRef.current;
      if (next.current !== prev.current || next.next !== prev.next || next.resting !== prev.resting) {
        posRef.current = next;
        setPos(next);
      }
      const line = doc.lines[next.current];
      if (!line) return;
      line.words.forEach((word, i) => {
        const el = words.current[i];
        if (el) el.style.setProperty('--fill', `${(wordProgress(word, time) * 100).toFixed(1)}%`);
      });
    },
    [doc],
  );

  useEffect(() => {
    if (!player) return;
    paint(player.currentTime());
    if (!playing) return;
    const loop = () => {
      paint(player.currentTime());
      frame.current = requestAnimationFrame(loop);
    };
    frame.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame.current);
  }, [player, playing, seekTick, paint]);

  // After React re-renders a new current line, apply the fill for the present time at once.
  useEffect(() => {
    if (player) paint(player.currentTime());
  }, [pos.current, player, paint]);

  const current = doc.lines[pos.current];
  const next = doc.lines[pos.next];
  const showRest = pos.resting || !current;
  words.current = [];

  return (
    <div className="lyrics-view" lang={doc.language}>
      {doc.timing === 'lrc' && <p className="muted small timing-note">{t('player.lrcTiming')}</p>}
      <p className={`line current${showRest ? ' rest' : ''}`} key={showRest ? 'rest' : `l${pos.current}`}>
        {showRest ? (
          <span aria-label={t('player.rest')}>♪</span>
        ) : (
          current.words.map((word, i) => (
            <span key={i} className="word" ref={(el) => void (el && (words.current[i] = el))}>
              {word.text}{' '}
            </span>
          ))
        )}
      </p>
      <p className="line next" aria-label={t('player.upNext')}>
        {next ? next.text : ' '}
      </p>
    </div>
  );
}

/** Lyrics without timing (not synced yet, or sync failed): shown as text. */
export function StaticLyrics({ lines, language }: { lines: string[]; language: string }) {
  return (
    <div className="lyrics-static" lang={language} tabIndex={0}>
      {lines.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </div>
  );
}
