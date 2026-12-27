// The way of every sound she makes to the loudspeaker: her voice with a little of a small room around it, the
// small sounds of the page beside it, one limiter at the end. Opened by a touch or a key, never before: no
// window plays anything by itself.

export interface Desk {
  readonly ac: AudioContext;
  /** Where her sentences go in, and where the small sounds do. */
  readonly voice: GainNode;
  readonly small: GainNode;
  /** The sound card runs: what is played is heard. */
  readonly on: boolean;
  /** Milliseconds between playing something and hearing it. */
  readonly latency: number;
  /** Wakes a sound card that the window has put to sleep, and does not wait for it longer than a moment. */
  wake(): Promise<void>;
  mute(on: boolean): void;
  /** Quieter while somebody speaks over her, and back. */
  dip(on: boolean): void;
  /** Her voice at full height again from `after` seconds on. */
  level(after: number): void;
  /** Everything that is played, as a stream of its own. */
  tap(): MediaStream | null;
  close(): void;
}

const DIPPED = 0.2;

/** Eases a gain from wherever it stands now. */
function slide(gain: AudioParam, to: number, now: number, seconds: number) {
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(gain.value, now);
  gain.linearRampToValueAtTime(to, now + seconds);
}

/** A small room, so that she stands somewhere: 1.7 s of noise that gets darker as it dies away. */
function room(ac: AudioContext): AudioBuffer {
  const length = Math.round(ac.sampleRate * 1.7);
  const echo = ac.createBuffer(2, length, ac.sampleRate);
  for (let side = 0; side < 2; side++) {
    const y = echo.getChannelData(side);
    let dark = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      dark += (Math.random() * 2 - 1 - dark) * (0.42 - 0.34 * t);
      y[i] = dark * Math.pow(1 - t, 3.2) * (i < 500 ? i / 500 : 1);
    }
  }
  return echo;
}

/** Null where the window has no sound at all. */
export function openDesk(muted: boolean): Desk | null {
  let ac: AudioContext;
  try {
    ac = new AudioContext({ latencyHint: "interactive" });
  } catch {
    return null;
  }
  const gain = (value: number) => {
    const node = ac.createGain();
    node.gain.value = value;
    return node;
  };
  const out = gain(muted ? 0 : 1);
  const limit = ac.createDynamicsCompressor();
  limit.threshold.value = -8;
  limit.ratio.value = 6;
  out.connect(limit).connect(ac.destination);

  const hall = ac.createConvolver();
  hall.buffer = room(ac);
  hall.connect(gain(0.55)).connect(out);

  const voice = gain(1);
  voice.connect(out);
  voice.connect(gain(0.11)).connect(hall);
  const small = gain(0.8);
  small.connect(out);
  small.connect(gain(0.5)).connect(hall);

  let taken: MediaStreamAudioDestinationNode | null = null;
  return {
    ac,
    voice,
    small,
    get on() {
      return ac.state === "running";
    },
    get latency() {
      return Math.min(120, (ac.outputLatency || 0) * 1000);
    },
    async wake() {
      if (ac.state !== "suspended") return;
      await Promise.race([ac.resume().catch(() => undefined), new Promise((done) => setTimeout(done, 250))]);
    },
    mute: (on) => slide(out.gain, on ? 0 : 1, ac.currentTime, 0.12),
    // down within a syllable, so that somebody who speaks over her is heard at once; back a little slower
    dip: (on) => slide(voice.gain, on ? DIPPED : 1, ac.currentTime, on ? 0.06 : 0.2),
    level(after) {
      voice.gain.cancelScheduledValues(ac.currentTime + after);
      voice.gain.setValueAtTime(1, ac.currentTime + after);
    },
    tap() {
      if (!taken) {
        try {
          taken = ac.createMediaStreamDestination();
          limit.connect(taken);
        } catch {
          return null;
        }
      }
      return taken.stream;
    },
    close() {
      void ac.close().catch(() => undefined);
    },
  };
}
