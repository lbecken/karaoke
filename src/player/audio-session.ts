/**
 * iOS mutes Web Audio when the ring/silent switch is on, unless the page's audio session is a
 * "playback" session like a music app's. Two ways to get one:
 *  - the Audio Session API (`navigator.audioSession.type = 'playback'`, recent WebKit);
 *  - otherwise, a silent looping <audio> element playing alongside: media elements switch the
 *    session to playback (the approach of the "unmute-ios-audio" libraries).
 * Both must start inside the user's tap, so call this synchronously from the play handler.
 */

import { encodeWav } from '../audio/pcm';
import { detectPlatform } from '../metrics/env';

let silentElement: HTMLAudioElement | undefined;

export function startPlaybackSession(): void {
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  try {
    if (nav.audioSession) nav.audioSession.type = 'playback';
  } catch {
    /* read-only in some versions */
  }
  if (!detectPlatform().isIOS) return;
  if (!silentElement) {
    const silence = encodeWav([new Float32Array(4410)], 44100); // 0.1 s
    silentElement = new Audio(URL.createObjectURL(new Blob([silence], { type: 'audio/wav' })));
    silentElement.loop = true;
    silentElement.setAttribute('playsinline', '');
    silentElement.volume = 0.01;
  }
  void silentElement.play().catch(() => undefined);
}

export function stopPlaybackSession(): void {
  silentElement?.pause();
}
