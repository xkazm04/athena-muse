// What is heard of her right now, for her lips and the line (ADR 0116). A reply is played by an ordinary audio
// element, and it stays that way: only a copy of its sound comes here. So when the copy cannot be had she is heard all
// the same, and her lips are still.

import type { VoiceNow } from "../meeting/types";
import { soundingNow } from "../voice/player";

const NUMBERS = 200;
const SILENT = new Float32Array(NUMBERS);
/** The loudest a voice gets, for the root of its mean square. */
const LOUD = 0.16;

type Copied = HTMLAudioElement & { captureStream?: () => MediaStream };

export class Heard {
  private context: AudioContext | null = null;
  private ear: AnalyserNode | null = null;
  private from: MediaStreamAudioSourceNode | null = null;
  private of: HTMLAudioElement | null = null;
  private samples = new Float32Array(1024);
  private readonly wave = new Float32Array(NUMBERS);

  /** Null while nothing of hers sounds. */
  now(): VoiceNow | null {
    const audio = soundingNow();
    if (audio !== this.of) this.follow(audio);
    if (!audio || audio.paused) return null;
    const { ear } = this;
    if (!ear) return { t: audio.currentTime, loud: 0, wave: SILENT, talking: true, track: null };
    ear.getFloatTimeDomainData(this.samples);
    let sum = 0;
    for (const v of this.samples) sum += v * v;
    const loud = Math.min(1, Math.sqrt(sum / this.samples.length) / LOUD);
    const step = this.samples.length / NUMBERS;
    for (let i = 0; i < NUMBERS; i++) this.wave[i] = Math.max(-1, Math.min(1, this.samples[Math.floor(i * step)]! * 3.2));
    return { t: audio.currentTime, loud, wave: this.wave, talking: true, track: null };
  }

  private follow(audio: HTMLAudioElement | null): void {
    this.from?.disconnect();
    this.from = null;
    this.ear = null;
    this.of = audio;
    if (!audio) return;
    try {
      const copy = (audio as Copied).captureStream?.();
      if (!copy?.getAudioTracks().length) {
        // its sound is not there yet: asked again with the first picture on which it plays
        if (copy && audio.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) this.of = null;
        return;
      }
      this.context ??= new AudioContext();
      this.ear = this.context.createAnalyser();
      this.ear.fftSize = this.samples.length;
      this.from = this.context.createMediaStreamSource(copy);
      this.from.connect(this.ear);
    } catch {
      this.ear = null;
    }
  }

  dispose(): void {
    this.follow(null);
    void this.context?.close().catch(() => undefined);
    this.context = null;
  }
}
