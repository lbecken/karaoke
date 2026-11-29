/**
 * Alignment check for the benchmark: plays the song (instrumental + guide vocal, or the
 * original mix when separation was skipped) and highlights each aligned word as it is sung.
 * Timing comes from AudioContext.currentTime corrected for output latency, inside
 * requestAnimationFrame, the same rule the Phase 3 player follows. Diagnostic only, no polish.
 */

import { songPosition, spanIndexAt, wordState, type WordState } from '../player/timeline';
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
  private context?: AudioContext;
  private buffers?: { main: AudioBuffer; vocals?: AudioBuffer };
  private sources: AudioBufferSourceNode[] = [];
  private vocalGain?: GainNode;
  private startedAt = 0;
  private startOffset = 0;
  private position = 0;
  private playing = false;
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
    el.play.onclick = () => (this.playing ? this.pause() : void this.play());
    el.vocal.disabled = !audio.vocals;
    el.vocal.oninput = () => this.vocalGain && (this.vocalGain.gain.value = Number(el.vocal.value) / 100);
    el.section.hidden = false;
    this.update(0);
  }

  dispose(): void {
    this.stopSources();
    cancelAnimationFrame(this.frame);
    void this.context?.close();
    this.el.lyrics.replaceChildren();
    this.el.section.hidden = true;
    this.el.play.onclick = null;
    this.el.vocal.oninput = null;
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
        this.lines[i] = lineEl;
      } else {
        this.lines[i] = lineEl;
        lineEl.append(' ');
      }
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

  private ensureAudio(): void {
    if (this.context) return;
    this.context = new AudioContext({ latencyHint: 'playback' });
    const toBuffer = ([left, right]: [Float32Array, Float32Array]) => {
      const buffer = this.context!.createBuffer(2, left.length, this.audio.sampleRate);
      buffer.copyToChannel(left as Float32Array<ArrayBuffer>, 0);
      buffer.copyToChannel(right as Float32Array<ArrayBuffer>, 1);
      return buffer;
    };
    this.buffers = { main: toBuffer(this.audio.main), vocals: this.audio.vocals && toBuffer(this.audio.vocals) };
    this.vocalGain = this.context.createGain();
    this.vocalGain.gain.value = Number(this.el.vocal.value) / 100;
    this.vocalGain.connect(this.context.destination);
  }

  private async play(from = this.position): Promise<void> {
    this.ensureAudio();
    const context = this.context!;
    await context.resume();
    this.stopSources();
    const start = (buffer: AudioBuffer, destination: AudioNode) => {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(destination);
      source.start(context.currentTime + 0.05, Math.min(from, buffer.duration));
      this.sources.push(source);
      return source;
    };
    const main = start(this.buffers!.main, context.destination);
    if (this.buffers!.vocals) start(this.buffers!.vocals, this.vocalGain!);
    main.onended = () => {
      if (this.sources[0] === main) this.pause(true);
    };
    this.startedAt = context.currentTime + 0.05;
    this.startOffset = from;
    this.playing = true;
    this.el.play.textContent = 'Pause';
    this.tick();
  }

  private pause(ended = false): void {
    this.position = ended ? 0 : this.now();
    this.playing = false;
    this.stopSources();
    cancelAnimationFrame(this.frame);
    this.el.play.textContent = 'Play';
    this.update(this.position);
  }

  private seek(t: number): void {
    this.position = t;
    if (this.playing) void this.play(t);
    else this.update(t);
  }

  private stopSources(): void {
    for (const source of this.sources.splice(0)) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        /* not started */
      }
      source.disconnect();
    }
  }

  private now(): number {
    if (!this.playing || !this.context) return this.position;
    const latency = this.context.outputLatency || this.context.baseLatency || 0;
    return Math.max(0, songPosition(this.context.currentTime, this.startedAt, this.startOffset, latency, Number(this.el.offset.value) || 0));
  }

  private tick = (): void => {
    this.update(this.now());
    if (this.playing) this.frame = requestAnimationFrame(this.tick);
  };

  private update(t: number): void {
    const index = spanIndexAt(this.words, t);
    const word = this.words[index];
    this.el.time.textContent = `${formatTime(t)}${word ? ` — “${word.text}” at ${word.start.toFixed(2)} s, confidence ${word.confidence.toFixed(2)}` : ''}`;
    // Only touch the DOM for words whose state changed.
    const from = Math.max(0, Math.min(index, this.current) - 1);
    const to = Math.min(this.words.length - 1, Math.max(index, this.current) + 1);
    const full = this.current === -2 || Math.abs(index - this.current) > 50;
    for (let i = full ? 0 : from; i <= (full ? this.words.length - 1 : to); i++) {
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
