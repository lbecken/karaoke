import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ensureSyllables, wordProgress, type TimedSyllable, type TimingDoc } from '../../lyrics/timing';
import { ballAt, buildHops, displayAt, lineSchedule, type Display, type Hop } from '../../player/ball';
import type { StemPlayer } from '../../player/stem-player';
import { useApp } from '../context';

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Karaoke lyrics with a bouncing ball (Phase 3). The current line is shown large with the next
 * line below. Each syllable fills in as it is sung, and the ball lands on it at its onset. After a
 * long instrumental gap a 3-2-1 count-in leads into the next line.
 *
 * Line changes re-render through React (a few times a minute). Everything that moves every frame
 * (syllable fill, ball position, count-in number) is written straight to the DOM from the audio
 * clock inside requestAnimationFrame.
 */
export function LyricsView({ doc: raw, player, playing, seekTick }: { doc: TimingDoc; player?: StemPlayer; playing: boolean; seekTick: number }) {
  const { t } = useApp();
  const doc = useMemo(() => ensureSyllables(raw), [raw]);
  const slots = useMemo(() => lineSchedule(doc), [doc]);
  const [display, setDisplay] = useState<Display>(() => displayAt(doc, slots, 0));
  const displayRef = useRef(display);
  const view = useRef<HTMLDivElement>(null);
  const lineEl = useRef<HTMLParagraphElement>(null);
  const ball = useRef<HTMLDivElement>(null);
  const beatEl = useRef<HTMLSpanElement>(null);
  const sylEls = useRef<HTMLSpanElement[]>([]);
  const hops = useRef<Hop[]>([]);
  const lineTop = useRef(0);
  const frame = useRef(0);
  const reduced = useRef(reducedMotion());

  const line = display.line >= 0 ? doc.lines[display.line] : undefined;
  const syllables = useMemo<TimedSyllable[]>(() => (line ? line.words.flatMap((w) => w.syllables ?? [{ text: w.text, start: w.start, end: w.end }]) : []), [line]);

  // Measure syllable positions for the ball whenever the displayed line or the layout changes.
  useLayoutEffect(() => {
    const measure = () => {
      const container = view.current;
      const row = lineEl.current;
      if (!container || !row || !line || display.mode === 'rest') {
        hops.current = [];
        return;
      }
      const box = container.getBoundingClientRect();
      const xs = sylEls.current.slice(0, syllables.length).map((el) => {
        const r = el.getBoundingClientRect();
        return r.left - box.left + r.width / 2;
      });
      const firstLeft = (sylEls.current[0]?.getBoundingClientRect().left ?? box.left) - box.left;
      const fontSize = parseFloat(getComputedStyle(row).fontSize) || 32;
      const parkX = Math.max(fontSize * 0.3, firstLeft - fontSize * 0.9);
      lineTop.current = (sylEls.current[0]?.getBoundingClientRect().top ?? row.getBoundingClientRect().top) - box.top;
      hops.current = buildHops(slots[display.line], syllables.map((s) => s.start), xs, parkX, { scale: fontSize });
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (view.current) observer.observe(view.current);
    return () => observer.disconnect();
  }, [line, syllables, display.line, display.mode, slots]);

  const paint = useMemo(
    () => (time: number) => {
      const next = displayAt(doc, slots, time);
      const prev = displayRef.current;
      if (next.line !== prev.line || next.mode !== prev.mode || next.next !== prev.next) {
        displayRef.current = next;
        setDisplay(next);
        return; // the layout effect measures the new line; paint again next frame
      }
      if (beatEl.current) beatEl.current.textContent = next.mode === 'countin' && next.beat ? String(next.beat) : '';
      const current = next.line >= 0 ? doc.lines[next.line] : undefined;
      if (current) {
        let k = 0;
        for (const word of current.words) {
          for (const syl of word.syllables ?? [word]) {
            const el = sylEls.current[k++];
            if (el) el.style.setProperty('--fill', `${(wordProgress(syl, time) * 100).toFixed(1)}%`);
          }
        }
      }
      const el = ball.current;
      if (!el) return;
      if (next.mode === 'rest' || hops.current.length === 0) {
        el.style.opacity = '0';
        return;
      }
      const pos = ballAt(hops.current, time, reduced.current);
      el.style.opacity = '1';
      el.style.transform = `translate(${pos.x.toFixed(1)}px, ${(lineTop.current - pos.y).toFixed(1)}px)`;
    },
    [doc, slots],
  );

  useEffect(() => {
    if (!player) return;
    paint(player.lyricsTime());
    if (!playing) return;
    const loop = () => {
      paint(player.lyricsTime());
      frame.current = requestAnimationFrame(loop);
    };
    frame.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame.current);
  }, [player, playing, seekTick, paint]);

  // After a line change re-renders, paint the present moment at once (also when paused).
  useEffect(() => {
    if (player) paint(player.lyricsTime());
  }, [display, player, paint]);

  const next = doc.lines[display.next];
  const resting = display.mode === 'rest' || !line;
  sylEls.current = [];
  let k = 0;

  return (
    <div className={`lyrics-view${reduced.current ? ' reduced' : ''}`} lang={doc.language} ref={view}>
      {doc.timing === 'lrc' && <p className="muted small timing-note">{t('player.lrcTiming')}</p>}
      <div className="ball" ref={ball} aria-hidden="true" />
      <span className="beat" ref={beatEl} aria-hidden="true" />
      <p className={`line current${resting ? ' rest' : ''}`} key={resting ? 'rest' : `l${display.line}`} ref={lineEl}>
        {resting ? (
          <span aria-label={t('player.rest')}>♪</span>
        ) : (
          line.words.map((word, w) => (
            <span key={w} className="word">
              {(word.syllables ?? [{ text: word.text, start: word.start, end: word.end }]).map((syl, s) => {
                const index = k++;
                return (
                  <span key={s} className="syl" ref={(el) => void (el && (sylEls.current[index] = el))}>
                    {syl.text}
                  </span>
                );
              })}{' '}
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
