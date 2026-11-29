/**
 * Alignment check for the benchmark: plays the song (instrumental + guide vocal, or the
 * original mix when separation was skipped) and highlights each aligned word as it is sung.
 * Timing comes from AudioContext.currentTime corrected for output latency, inside
 * requestAnimationFrame, the same rule the Phase 3 player follows. Diagnostic only, no polish.
 */

import { StemPlayer } from '../player/stem-player';
import { spanIndexAt, wordState, type WordState } from '../player/timeline';
import type { AlignedWord } from '../workers/protocol';

export interface CheckAudio {
  sampleRate: number;
  /** Instrumental (or the full mix) and the optional vocal stem, each [left, right]. */
  main: [Float32Array, Float32Array];
  vocals?: [Float32Array, Float32Array];
}

export interface CheckElements {
  section: HTMLElement;
  play: HTMLButtonElement;
  vocal: HTMLInputElement;
  offset: HTMLInputElement;
  time: HTMLElement;
  lyrics: HTMLElement;
}

const LOW_CONFIDENCE = 0.3;

export class LyricsCheck {
  private player?: StemPlayer;
  private frame = 0;
  private current = -2;
  private spans: HTMLSpanElement[] = [];
  private lines: HTMLElement[] = [];
  private states: WordState[] = [];

  constructor(
    private readonly el: CheckElements,
    private readonly audio: CheckAudio,
    private readonly words: AlignedWord[],
  ) {
    this.render();
    el.play.onclick = () => (this.player?.isPlaying ? this.pause() : void this.play());
    el.vocal.disabled = !audio.vocals;
    el.vocal.oninput = () => this.player?.setVocalVolume(Number(el.vocal.value) / 100);
    el.offset.oninput = () => this.player && (this.player.offsetMs = Number(el.offset.value) || 0);
    el.section.hidden = false;
    this.update(0);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.player?.dispose();
    this.el.lyrics.replaceChildren();
    this.el.section.hidden = true;
    this.el.play.onclick = null;
    this.el.vocal.oninput = null;
    this.el.offset.oninput = null;
  }

  private render(): void {
    const container = this.el.lyrics;
    container.replaceChildren();
    let lineEl: HTMLElement | undefined;
    let lineNo = -1;
    this.words.forEach((word, i) => {
      if (word.line !== lineNo || !lineEl) {
        lineNo = word.line;
        lineEl = document.createElement('p');
        lineEl.className = 'line';
        container.append(lineEl);
      } else {
        lineEl.append(' ');
      }
      this.lines[i] = lineEl;
      const span = document.createElement('span');
      span.className = 'word future' + (word.confidence < LOW_CONFIDENCE ? ' low' : '');
      span.textContent = word.text;
      span.title = `${word.start.toFixed(2)}–${word.end.toFixed(2)} s, confidence ${word.confidence.toFixed(2)}`;
      span.onclick = () => this.seek(Math.max(0, word.start - 1));
      lineEl.append(span);
      this.spans.push(span);
      this.states.push('future');
    });
  }

  private ensurePlayer(): StemPlayer {
    if (!this.player) {
      const { sampleRate, main, vocals } = this.audio;
      this.player = new StemPlayer({ sampleRate, channels: main }, vocals && { sampleRate, channels: vocals });
      this.player.setVocalVolume(Number(this.el.vocal.value) / 100);
      this.player.offsetMs = Number(this.el.offset.value) || 0;
      this.player.onEnded = () => this.stopped();
    }
    return this.player;
  }

  private async play(): Promise<void> {
    await this.ensurePlayer().play();
    this.el.play.textContent = 'Pause';
    this.tick();
  }

  private pause(): void {
    this.player?.pause();
    this.stopped();
  }

  private stopped(): void {
    cancelAnimationFrame(this.frame);
    this.el.play.textContent = 'Play';
    this.update(this.player?.currentTime() ?? 0);
  }

  private seek(t: number): void {
    const player = this.ensurePlayer();
    player.seek(t);
    if (!player.isPlaying) this.update(t);
  }

  private tick = (): void => {
    if (!this.player?.isPlaying) return;
    this.update(this.player.currentTime());
    this.frame = requestAnimationFrame(this.tick);
  };

  private update(t: number): void {
    const index = spanIndexAt(this.words, t);
    const word = this.words[index];
    this.el.time.textContent = `${formatTime(t)}${word ? ` — “${word.text}” at ${word.start.toFixed(2)} s, confidence ${word.confidence.toFixed(2)}` : ''}`;
    // Only touch the DOM for words whose state changed.
    const full = this.current === -2 || Math.abs(index - this.current) > 50;
    const from = full ? 0 : Math.max(0, Math.min(index, this.current) - 1);
    const to = full ? this.words.length - 1 : Math.min(this.words.length - 1, Math.max(index, this.current) + 1);
    for (let i = from; i <= to; i++) {
      const state = wordState(this.words, i, index, t);
      if (state === this.states[i]) continue;
      this.spans[i].classList.replace(this.states[i], state);
      this.states[i] = state;
    }
    if (index >= 0 && (this.current < 0 || this.lines[index] !== this.lines[this.current])) this.scrollTo(this.lines[index]);
    this.current = index;
  }

  private scrollTo(line: HTMLElement): void {
    const container = this.el.lyrics;
    // .lyrics is position: relative, so offsetTop is measured from the container.
    const target = line.offsetTop - container.clientHeight / 2 + line.clientHeight / 2;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    container.scrollTo({ top: Math.max(0, target), behavior: reduce ? 'auto' : 'smooth' });
  }
}

function formatTime(t: number): string {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}
