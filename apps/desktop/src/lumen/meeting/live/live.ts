// A conversation, live (ADRs 0114 and 0112): her ears, the voice that says what nobody recorded, and whose
// turn it is. This file only ties them together. What is heard is in ears.ts, room.ts and scribe.ts, whose turn
// it is in turns.ts, how long she waits in patience.ts, what she says now in telling.ts.
//
// Everything runs in this window, in three workers. No sound leaves the computer and none is kept, and nothing
// here signs or sends anything. A window that cannot run it (`can`) still has this object; it then does nothing.

import { MicError } from "../../voice/recorder";
import type { Live, LiveEvents, LiveState, LiveWorker, Near, Sound, VoiceId } from "../types";
import { accentOf, bookFiles, earsFiles, type Files, fromDaemon, scribeFiles, shipped, type Small, styleFile, voiceFiles } from "./files";
import { createHelper, type WorkerLike } from "./helper";
import { createLevel } from "./level";
import { type Accent, type FromEars, type FromScribe, type FromVoice, type Hints, type ToEars, type ToScribe, type ToVoice, whyOf } from "./messages";
import { type Mic, openMic, type OpenMic } from "./mic";
import { createTeller } from "./telling";
import { Turns } from "./turns";

/** What she needs of the window; a test gives its own. */
export interface LiveWindow {
  can(): boolean;
  worker(which: LiveWorker): WorkerLike;
  mic: OpenMic;
}

export interface LiveHow {
  /** Where the big files come from (the daemon), and the small ones (the app). */
  files?: Files;
  small?: Small;
  window?: LiveWindow;
}

const thisWindow: LiveWindow = {
  // the runtime waits for the graphics card inside WebAssembly, and not every browser can do that yet
  can: () => typeof Worker === "function" && typeof AudioWorkletNode === "function" && typeof navigator.mediaDevices?.getUserMedia === "function" && typeof WebAssembly === "object" && "Suspending" in WebAssembly,
  worker(which) {
    // written out three times, because the bundler finds a worker only like this
    if (which === "ears") return new Worker(new URL("./ears.worker.ts", import.meta.url), { type: "module" });
    if (which === "scribe") return new Worker(new URL("./scribe.worker.ts", import.meta.url), { type: "module" });
    return new Worker(new URL("./voice.worker.ts", import.meta.url), { type: "module" });
  },
  mic: openMic,
};

/** A question for names is answered in this time, or not at all. */
const NAMES_MS = 1500;

const buffers = (files: object): ArrayBuffer[] => Object.values(files).flatMap((f: ArrayBuffer | ArrayBuffer[]) => f);

export function createLive(sound: Sound, { files: from = fromDaemon, small = shipped, window = thisWindow }: LiveHow = {}): Live {
  const can = window.can();
  let mic: Mic | null = null;
  let opening: Promise<void> | null = null;
  let isDeaf = false;
  let thinking = 0;
  let state: LiveState = "off";
  let gone = false;
  const parts: Partial<Record<LiveWorker, number>> = {};
  /** The workers whose `ready` was told. She hears from the second one on, so nobody is told that twice. */
  const up = new Set<LiveWorker>();
  const loading: Partial<Record<"ears" | "voice", Promise<boolean>>> = {};
  const level = createLevel();
  /** Once the meeting is closed, not one more of the big files is fetched. */
  const files: Files = (part, name) => (gone ? Promise.reject(new Error("put away")) : from(part, name));

  // ---------- what the page is told

  const tells: { [K in keyof LiveEvents]?: Set<LiveEvents[K]> } = {};
  function tell<K extends keyof LiveEvents>(what: K, ...how: Parameters<LiveEvents[K]>) {
    if (gone) return;
    for (const listener of [...(tells[what] ?? [])]) {
      try {
        (listener as (...how: Parameters<LiveEvents[K]>) => void)(...how);
      } catch (e) {
        // a mistake of the page must not stop her ears in the middle of a sentence; it is still reported
        queueMicrotask(() => {
          throw e;
        });
      }
    }
  }

  const hears = () => up.has("ears") && up.has("scribe");

  /** A handful of states, each with a name a person can read. */
  function refresh() {
    const idle = thinking ? "thinking" : mic ? "listening" : "off";
    const now: LiveState = !mic ? (sound.busy ? "speaking" : idle) : isDeaf ? "deaf" : turns.hearing ? "hearing" : sound.busy ? "speaking" : hears() ? idle : "loading";
    if (now === state) return;
    const was = state;
    state = now;
    if (now === "speaking" || was === "speaking") ears.post({ t: "guard", on: now === "speaking" });
    tell("state", now, was);
  }

  // ---------- her three workers

  const ears = createHelper<ToEars, FromEars>(() => window.worker("ears"), heard, (why) => lostEars("ears", why));
  const scribe = createHelper<ToScribe, FromScribe>(() => window.worker("scribe"), written, (why) => lostEars("scribe", why));
  const maker = createHelper<ToVoice, FromVoice>(() => window.worker("voice"), (m) => teller.said(m), lostVoice);

  const teller = createTeller({ sound, voice: (m) => maker.post(m), trouble: (why) => tell("trouble", "voice", why), changed: refresh });
  const turns = new Turns({
    clock: () => performance.now(),
    her: sound,
    saying: () => teller.words(),
    stop() {
      sound.cut();
      teller.hush();
    },
    ears: (m) => ears.post(m),
    tell,
    changed: refresh,
  });

  function heard(m: Parameters<typeof turns.hear>[0]) {
    if (m.t === "trouble") return tell("trouble", "ears", m.why);
    if (m.t === "sound") {
      hearHer();
      level.hear(m.loud, m.wave, state === "hearing");
    }
    turns.hear(m);
  }

  function written(m: Exclude<FromScribe, { t: "ready" | "no" }>) {
    if (m.t === "words") return turns.read(m);
    if (m.t === "near") return asked.get(m.ask)?.(m.list.map(({ name, far }) => ({ n: name, d: far })));
    turns.failed(m.id);
    tell("trouble", "scribe", m.why);
  }

  /** One part of her: first its files, then its worker. */
  async function bring<F>(which: LiveWorker, coming: Promise<F>, start: (files: F) => Promise<void>): Promise<boolean> {
    try {
      const got = await coming;
      if (gone) return false; // closed meanwhile: a worker started now would never be put away
      await start(got);
    } catch (e) {
      tell("no", which, whyOf(e));
      return false;
    }
    parts[which] = 1;
    up.add(which);
    refresh();
    tell("load", { ...parts });
    tell("ready", which);
    return true;
  }
  const share = (which: LiveWorker) => (part: number) => {
    parts[which] = part;
    tell("load", { ...parts });
  };

  // ---------- her ears

  async function loadEars(): Promise<boolean> {
    ears.start();
    scribe.start();
    const way = new MessageChannel();
    ears.post({ t: "scribe", port: way.port1 }, [way.port1]);
    scribe.post({ t: "ears", port: way.port2 }, [way.port2]);
    linkMic();
    scribe.post({ t: "expect", ...hints });

    // the scribe's files follow as soon as those of the ears are here, while the ears are still being built
    const first = earsFiles(files, share("ears"));
    const second = first.catch(() => null).then(() => scribeFiles(files, small, share("scribe")));
    const both = await Promise.all([
      bring("ears", first, async (got) => {
        await ears.load({ t: "load", files: got }, buffers(got));
        ears.post({ t: "guard", on: state === "speaking" });
        if (mic && !isDeaf) ears.post({ t: "open" });
      }),
      bring("scribe", second, (got) => scribe.load({ t: "load", files: got }, buffers(got))),
    ]);
    if (both.every(Boolean)) return true;
    putEarsAway();
    return false;
  }

  function putEarsAway() {
    ears.end();
    scribe.end();
    up.delete("ears");
    up.delete("scribe");
    booked = null;
    delete loading.ears;
  }

  function lostEars(which: "ears" | "scribe", why: string) {
    putEarsAway();
    turns.forget();
    refresh();
    tell("no", which, why);
  }

  /** What the microphone hears goes to her ears, on a way of its own past the window. */
  function linkMic() {
    if (!mic || !ears.on) return;
    const way = new MessageChannel();
    mic.sendTo(way.port1);
    ears.post({ t: "mic", port: way.port2 }, [way.port2]);
  }

  /** What she plays goes there, too, as soon as there is something that plays. */
  function hearHer() {
    if (!mic || turns.reference) return;
    const hers = sound.tap();
    if (!hers) return;
    mic.hearHer(hers);
    turns.reference = true;
  }

  async function open() {
    const opened = await window.mic(() => close("gone"));
    if (gone) return opened.close();
    mic = opened;
    isDeaf = false;
    linkMic();
    hearHer();
    if (ears.ready) ears.post({ t: "open" });
    refresh();
    tell("mic", true);
  }

  function close(why?: string) {
    if (!mic) return;
    turns.forget();
    turns.reference = false;
    mic.close();
    mic = null;
    level.rest();
    ears.post({ t: "shut" });
    refresh();
    if (why === undefined) tell("mic", false);
    else tell("mic", false, why);
  }

  function deaf(on: boolean) {
    isDeaf = on;
    if (on) {
      turns.forget();
      level.rest();
    }
    if (mic) ears.post({ t: on ? "shut" : "open" });
    refresh();
  }

  // ---------- names, by their sound

  let hints: Hints = { names: [], short: [], person: false };
  /** The list of names and the dictionary are with the scribe; they are only needed for one question. */
  let booked: Promise<void> | null = null;
  const asked = new Map<number, (list: Near[]) => void>();
  let asks = 0;

  function giveNames(): Promise<void> {
    booked ??= Promise.all([small("names.json"), bookFiles(small, "us")]).then(
      ([list, book]) => scribe.post({ t: "names", list, book }, [list, ...buffers(book)]),
      (e: unknown) => {
        booked = null;
        throw e;
      },
    );
    return booked;
  }

  async function names(like: string, home: boolean): Promise<Near[]> {
    if (!hears()) return [];
    try {
      await giveNames();
    } catch (e) {
      tell("trouble", "scribe", whyOf(e));
      return [];
    }
    return new Promise((resolve) => {
      const ask = ++asks;
      const answer = (list: Near[]) => {
        clearTimeout(late);
        asked.delete(ask);
        resolve(list);
      };
      const late = setTimeout(() => answer([]), NAMES_MS);
      asked.set(ask, answer);
      scribe.post({ t: "near", ask, heard: like, home });
    });
  }

  // ---------- her quick voice

  const styles = new Map<VoiceId, Promise<void>>();
  const books = new Map<Accent, Promise<void>>();
  /** Names whose sound was given, also before there was a voice to say them. */
  const named = new Map<string, boolean>();

  async function loadVoice(): Promise<boolean> {
    await loading.ears; // her ears come first
    if (gone) return false;
    const voice = sound.voice;
    const accent = accentOf(voice);
    const coming = Promise.all([voiceFiles(files, share("voice")), styleFile(files, voice), bookFiles(small, accent)]);
    const ok = await bring("voice", coming, async ([got, style, book]) => {
      await maker.load({ t: "load", files: got, voice, style, accent, book }, [...buffers(got), style, ...buffers(book)]);
      styles.set(voice, Promise.resolve());
      books.set(accent, Promise.resolve());
      for (const [word, home] of named) maker.post({ t: "name", word, home });
    });
    if (!ok) putVoiceAway();
    return ok;
  }

  function putVoiceAway() {
    maker.end();
    up.delete("voice");
    styles.clear();
    books.clear();
    delete loading.voice;
  }

  function lostVoice(why: string) {
    putVoiceAway();
    teller.broken();
    tell("no", "voice", why);
  }

  /** Something the worker gets once; when it could not be had, it is tried again the next time. */
  function once<K>(all: Map<K, Promise<void>>, key: K, get: () => Promise<void>): Promise<void> {
    const have = all.get(key);
    if (have) return have;
    const coming = get();
    all.set(key, coming);
    coming.catch(() => all.delete(key));
    return coming;
  }
  /** Resolves when the worker can speak in this voice. */
  const dress = (voice: VoiceId) => {
    const accent = accentOf(voice);
    const style = once(styles, voice, async () => {
      const file = await styleFile(files, voice);
      maker.post({ t: "style", voice, style: file }, [file]);
    });
    const book = once(books, accent, async () => {
      const got = await bookFiles(small, accent);
      maker.post({ t: "book", accent, book: got }, buffers(got));
    });
    return Promise.all([style, book]);
  };

  return {
    can,
    get mic() {
      return !!mic;
    },
    get hears() {
      return hears();
    },
    get speaks() {
      return up.has("voice");
    },
    get state() {
      return state;
    },
    get turn() {
      return turns.taking;
    },
    get telling() {
      return teller.on;
    },
    on(what, listener) {
      const all = ((tells[what] as Set<typeof listener> | undefined) ??= new Set() as never) as Set<typeof listener>;
      all.add(listener);
      return () => void all.delete(listener);
    },
    load(what) {
      if (!can || gone) return Promise.resolve(false);
      return (loading[what] ??= what === "ears" ? loadEars() : loadVoice());
    },
    async open() {
      if (!can || gone) throw new MicError("unavailable");
      if (mic) return deaf(false);
      opening ??= open().finally(() => (opening = null));
      return opening;
    },
    close,
    deaf,
    expect(what) {
      turns.expected = what;
      hints = { names: what.names, short: what.short, person: !!what.person };
      scribe.post({ t: "expect", ...hints });
      if (hints.person && scribe.on) giveNames().catch((e: unknown) => tell("trouble", "scribe", whyOf(e)));
    },
    names,
    tell: (text, how = {}) => (maker.ready ? teller.tell(text, how, sound.voice, dress(sound.voice)) : Promise.resolve("none")),
    hush: () => teller.hush(),
    think(on) {
      thinking = Math.max(0, thinking + (on ? 1 : -1));
      refresh();
    },
    warm(voice) {
      if (maker.ready) dress(voice).catch((e: unknown) => tell("trouble", "voice", whyOf(e)));
    },
    name(word, home) {
      named.set(word, home);
      if (maker.ready) maker.post({ t: "name", word, home });
    },
    now() {
      if (!mic) refresh(); // with an open microphone every sound does that
      return level.now(!!mic && !isDeaf);
    },
    dispose() {
      teller.hush();
      close();
      gone = true;
      for (const answer of [...asked.values()]) answer([]);
      ears.end();
      scribe.end();
      maker.end();
    },
  };
}
