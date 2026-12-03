/**
 * Plays a song from one main buffer (instrumental, or the original in lyrics-only mode) plus an
 * optional guide-vocal buffer with its own gain. The song position comes from
 * AudioContext.currentTime corrected for output latency and a user offset (BRIEF §9): read it
 * inside requestAnimationFrame, never from timers.
 */

import { startPlaybackSession, stopPlaybackSession } from './audio-session';
import { songPosition } from './timeline';

export interface PcmSource {
  sampleRate: number;
  channels: Float32Array[];
}

export class StemPlayer {
  readonly context: AudioContext;
  private readonly main: AudioBuffer;
  private readonly vocals?: AudioBuffer;
  private readonly vocalGain: GainNode;
  private readonly mainGain: GainNode;
  private sources: AudioBufferSourceNode[] = [];
  private startedAt = 0;
  private startOffset = 0;
  private position = 0;
  private playing = false;
  /** Extra delay in ms, e.g. for Bluetooth speakers (Phase 3 control). */
  offsetMs = 0;
  onEnded?: () => void;

  constructor(main: PcmSource | AudioBuffer, vocals?: PcmSource | AudioBuffer) {
    this.context = new AudioContext({ latencyHint: 'playback' });
    this.main = main instanceof AudioBuffer ? main : this.toBuffer(main);
    this.vocals = vocals ? (vocals instanceof AudioBuffer ? vocals : this.toBuffer(vocals)) : undefined;
    this.vocalGain = this.context.createGain();
    this.vocalGain.connect(this.context.destination);
    this.mainGain = this.context.createGain();
    this.mainGain.connect(this.context.destination);
  }

  /** Decodes an encoded file (e.g. the original MP3) into a buffer for playback. */
  static async decodeFile(blob: Blob): Promise<AudioBuffer> {
    const Ctx = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    return new Ctx(2, 1, 44100).decodeAudioData(await blob.arrayBuffer());
  }

  private toBuffer(source: PcmSource): AudioBuffer {
    const channels = source.channels.length >= 2 ? source.channels.slice(0, 2) : [source.channels[0], source.channels[0]];
    const buffer = this.context.createBuffer(2, channels[0].length, source.sampleRate);
    channels.forEach((ch, i) => buffer.copyToChannel(ch as Float32Array<ArrayBuffer>, i));
    return buffer;
  }

  get duration(): number {
    return this.main.duration;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get hasVocals(): boolean {
    return !!this.vocals;
  }

  setVocalVolume(volume: number): void {
    this.vocalGain.gain.value = Math.max(0, Math.min(1, volume));
  }

  /** Volume of the main buffer (instrumental, or the original): 0 plays the guide vocal alone. */
  setMainVolume(volume: number): void {
    this.mainGain.gain.value = Math.max(0, Math.min(1, volume));
  }

  /** Position of the audio being heard, in seconds (for the time display and seek bar). */
  currentTime(): number {
    if (!this.playing) return this.position;
    const latency = this.context.outputLatency || this.context.baseLatency || 0;
    return Math.max(0, Math.min(this.duration, songPosition(this.context.currentTime, this.startedAt, this.startOffset, latency, 0)));
  }

  /**
   * The time the lyrics should show: the audio position minus the user's offset (positive offset
   * = lyrics later, for speakers that delay the sound). Applies while paused too.
   */
  lyricsTime(): number {
    return this.currentTime() - this.offsetMs / 1000;
  }

  /** Must be called from a user gesture the first time (autoplay rules). */
  async play(from = this.position): Promise<void> {
    startPlaybackSession(); // first, while still inside the user's tap (iOS silent switch)
    await this.context.resume();
    this.stopSources();
    const at = this.context.currentTime + 0.05;
    const offset = Math.max(0, Math.min(from, this.duration));
    const start = (buffer: AudioBuffer, destination: AudioNode) => {
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(destination);
      source.start(at, Math.min(offset, buffer.duration));
      this.sources.push(source);
      return source;
    };
    const main = start(this.main, this.mainGain);
    if (this.vocals) start(this.vocals, this.vocalGain);
    main.onended = () => {
      if (this.sources[0] !== main) return;
      this.playing = false;
      this.position = 0;
      this.stopSources();
      stopPlaybackSession();
      this.onEnded?.();
    };
    this.startedAt = at;
    this.startOffset = offset;
    this.playing = true;
  }

  pause(): void {
    if (!this.playing) return;
    this.position = this.currentTime();
    this.playing = false;
    this.stopSources();
    stopPlaybackSession();
  }

  seek(t: number): void {
    const target = Math.max(0, Math.min(t, this.duration));
    if (this.playing) void this.play(target);
    else this.position = target;
  }

  private stopSources(): void {
    for (const source of this.sources.splice(0)) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        /* never started */
      }
      source.disconnect();
    }
  }

  dispose(): void {
    this.stopSources();
    if (this.playing) stopPlaybackSession();
    this.playing = false;
    void this.context.close();
  }
}
