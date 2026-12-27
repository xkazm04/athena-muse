// Her voice (ADR 0113): the lines that were recorded in advance and the sentences that are made just now,
// one player for both. It tells every word when it is heard, how loud she is and what shape the sound has, and
// it has the small sounds of the page.
//
// She speaks one thing at a time. A line ends however it goes: without a sound card, in a window nobody
// looks at, or when the sound is taken away in the middle of it, it runs in silence in its own time, and its
// words are still told.

import { claim } from "../../voice/player";
import type { Flow, Piece, SayEnd, SayHow, Sound, Track, VoiceId } from "../types";
import { lineClock, type LineClock } from "./clock";
import { type Desk, openDesk } from "./desk";
import { createMouth, samplesOf, type Samples } from "./mouth";
import { FIRST_VOICE, recordings as shipped, type Recording, type Recordings } from "./recordings";
import * as tones from "./tones";

export interface SoundHow {
  voice?: VoiceId;
  muted?: boolean;
  /** Where the recorded lines come from: the app's own packs. */
  recordings?: Recordings;
}

/** Silence the coder of the clips puts in front: 1105 samples at 24 kHz, measured in Chrome on 25 clips of all
 *  five voices. A decoder that takes it away itself gives back a clip of the right length. */
const CODER_LEAD = 46;
/** Time to hand a sound to the sound card before it is due. */
const SOON = 30;
/** A word is told a little before it is heard: the eye takes longer to find it than the ear. */
const EARLY = 60;
/** The breath between two sentences made just now, and after half a one (it ended with a comma). */
const BREATH = 240;
const HALF_BREATH = 60;
/** How often a line looks after itself where nobody draws it: a hidden window has no pictures. */
const LOOK = 50;
/** So many clips stay ready as samples; about 14 MB. */
const KEPT = 24;
const MADE_HZ = 24000;

/** Speech that can be played. */
interface Clip extends Samples {
  buffer: AudioBuffer;
}

/** One thing she says: a recorded line, or the sentences of a flow, of which the running one is `track`. */
interface Saying {
  id: string;
  how: SayHow;
  /** All its words so far, and how many of them came before the running piece. */
  text: string[];
  before: number;
  track: Track;
  ms: number;
  /** The next word and the next cue of the running piece. */
  word: number;
  cue: number;
  samples: Samples | null;
  /** Null while nothing runs: a clip is still decoded, or the next sentence is still made. */
  clock: LineClock | null;
  source: AudioBufferSourceNode | null;
  gain: GainNode | null;
  /** The running piece has been heard to its end. */
  over(): void;
  done(how: "done" | "cut"): void;
  release(): void;
}

const NOTHING: Track = { ph: "", at: [], w: [], c: [] };
const small = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");

export function createSound({ voice: first = FIRST_VOICE, muted: quiet = false, recordings = shipped }: SoundHow = {}): Sound {
  let desk: Desk | null = null;
  let voice = first;
  let muted = quiet;
  let saying: Saying | null = null;
  let lately: string[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;
  const mouth = createMouth();
  const ready = new Map<string, Clip>();

  // ---------- one thing at a time

  function begin(id: string, how: SayHow, over: () => void, done: Saying["done"]): Saying {
    cut();
    const me: Saying = { id, how, text: [], before: 0, track: NOTHING, ms: 0, word: 0, cue: 0, samples: null, clock: null, source: null, gain: null, over, done, release: () => undefined };
    saying = me;
    me.release = claim(() => saying === me && cut());
    timer = setInterval(look, LOOK);
    return me;
  }

  function finish(how: "done" | "cut") {
    const me = saying;
    if (!me) return;
    saying = null;
    clearInterval(timer);
    me.release();
    me.done(how);
  }

  function cut() {
    const me = saying;
    if (!me) return;
    if (me.gain && me.source && desk) {
      // she lets go of the word instead of dropping it, and is at full height again for the next one
      const now = desk.ac.currentTime;
      me.gain.gain.setValueAtTime(1, now);
      me.gain.gain.linearRampToValueAtTime(0, now + 0.07);
      me.source.stop(now + 0.09);
      desk.level(0.1);
    }
    finish("cut");
  }

  /** The words of a piece join what she says now, and what she has said lately. */
  function words(me: Saying, list: readonly string[]) {
    me.before = me.text.length;
    me.text.push(...list);
    lately.push(...list.map(small).filter(Boolean));
    if (lately.length > 120) lately = lately.slice(-80);
  }

  /** Lets a piece run, in `wait` milliseconds. */
  function play(me: Saying, track: Track, ms: number, clip: Clip | null, wait: number) {
    Object.assign(me, { track, ms, word: 0, cue: 0, samples: clip, source: null, gain: null });
    const ac = clip && desk?.on ? desk.ac : null;
    me.clock = lineClock(ac, wait);
    if (!clip || !ac || !desk) return;
    me.source = ac.createBufferSource();
    me.source.buffer = clip.buffer;
    me.gain = ac.createGain();
    me.source.connect(me.gain).connect(desk.voice);
    me.source.start(ac.currentTime + wait / 1000, clip.lead / 1000);
  }

  // ---------- where the running piece is

  /** Tells the words that have come, and ends what has ended. Milliseconds into the piece, or null. */
  function look(): number | null {
    const me = saying;
    if (!me?.clock) return null;
    const at = me.clock.at() - (me.source && desk ? desk.latency : 0);
    if (me.clock.silent && me.source) {
      me.source.stop(); // or it would go on in the middle of a later line, when the sound card comes back
      me.source = me.gain = null;
    }
    while (me.word < me.track.w.length && at >= me.track.w[me.word]![0] - EARLY) {
      const word = me.word++;
      me.how.word?.(me.before + word);
      if (me.track.c[me.cue] === word) me.how.cue?.(me.cue++);
      if (saying !== me) return null; // whoever was told has stopped her
    }
    if (at < me.ms) return at;
    me.clock = null;
    me.over();
    return null;
  }

  // ---------- recorded lines

  async function clipOf(key: string, line: Recording): Promise<Clip | null> {
    if (!desk?.on) return null;
    const kept = ready.get(key);
    if (kept) return kept;
    try {
      const buffer = await desk.ac.decodeAudioData(line.mp3());
      const longer = buffer.duration * 1000 - line.ms > 20;
      const made = { buffer, ...samplesOf(buffer.getChannelData(0), buffer.sampleRate, longer ? CODER_LEAD : 0) };
      ready.set(key, made);
      if (ready.size > KEPT) ready.delete(ready.keys().next().value!);
      return made;
    } catch {
      return null; // the words still come, in their time
    }
  }

  async function say(id: string, how: SayHow = {}): Promise<SayEnd> {
    const line = recordings.get(id, voice);
    if (!line) {
      cut();
      return "none";
    }
    let done!: (how: SayEnd) => void;
    const ended = new Promise<SayEnd>((r) => (done = r));
    const me = begin(id, how, () => finish("done"), done);
    const key = `${voice}/${id}`; // of now: another voice may be chosen while the clip is decoded
    words(me, line.text);
    await desk?.wake();
    const clip = await clipOf(key, line);
    if (saying === me) play(me, line, line.ms, clip, (how.lead ?? 0) + SOON);
    return ended;
  }

  // ---------- sentences made just now: each is played as soon as the one before it has ended

  function flow(how: Parameters<Sound["flow"]>[0]): Flow {
    const pieces: { piece: Piece; clip: Clip | null }[] = [];
    let k = -1;
    let quietSince = 0;
    let complete = false;

    const next = () => {
      const coming = pieces[k + 1];
      if (!coming) return void (complete && finish("done"));
      const { piece, clip } = coming;
      const before = pieces[k++]?.piece;
      const pause = /[,;:–—-]$/.test(before?.text ?? "") ? HALF_BREATH : BREATH;
      const wait = before ? Math.max(0, pause - (performance.now() - quietSince)) : (how.lead ?? 0) + SOON;
      words(me, piece.text.split(/\s+/).filter(Boolean));
      play(me, { ph: piece.ph, at: piece.at, w: piece.w, c: [] }, piece.ms, clip, wait);
      how.part?.(k, piece, me.before);
    };
    const over = () => {
      quietSince = performance.now();
      next();
    };
    const me = begin("live", how, over, (end) => how.end?.(end));

    return {
      add(piece) {
        if (saying !== me) return;
        pieces.push({ piece, clip: piece.y && desk?.on ? fresh(desk, piece.y) : null });
        if (!me.clock) next();
      },
      end() {
        complete = true;
        if (saying === me && !me.clock) next();
      },
      get on() {
        return saying === me;
      },
    };
  }

  function fresh({ ac }: Desk, y: Float32Array): Clip {
    const buffer = ac.createBuffer(1, y.length, MADE_HZ);
    buffer.copyToChannel(y, 0);
    return { buffer, ...samplesOf(y, MADE_HZ) };
  }

  const heard = (me: Saying) => Math.min(me.text.length, me.before + me.word);
  const audible = () => (desk?.on ? desk : null);

  return {
    start() {
      if (desk) void desk.wake();
      else desk = openDesk(muted);
    },
    get ready() {
      return !!desk?.on;
    },
    get muted() {
      return muted;
    },
    set muted(on) {
      muted = on;
      desk?.mute(on);
    },
    get voice() {
      return voice;
    },
    set voice(id) {
      voice = id;
    },
    load: (pack) => recordings.load(pack),
    has: (id, of = voice) => !!recordings.get(id, of),
    say,
    flow,
    cut,
    dip: (on) => desk?.dip(on),
    get busy() {
      return !!saying;
    },
    progress: () => saying && { id: saying.id, text: saying.text, heard: heard(saying) },
    get lately() {
      return lately;
    },
    tap: () => desk?.tap() ?? null,
    frame() {
      const t = look();
      const me = saying;
      if (t === null || !me) {
        mouth.rest();
        return { t: null, loud: 0, wave: mouth.wave, talking: false, track: null };
      }
      const loud = mouth.read(me.source ? me.samples : null, me.track, t, me.ms);
      return { t, loud, wave: mouth.wave, talking: t > 0, track: me.track };
    },
    tick: (strength = 0.3, hz = 1180) => void (audible() && tones.tick(desk!, strength, hz)),
    pluck: (height = 0.5, strength = 0.5) => void (audible() && tones.pluck(desk!, height, strength)),
    chord: (hz, strength = 0.05, attack = 0.8, decay = 3.2, step = 0.07) => void (audible() && tones.chord(desk!, hz, strength, attack, decay, step)),
    dispose() {
      cut();
      desk?.close();
      desk = null;
      ready.clear();
      recordings.drop();
    },
  };
}
