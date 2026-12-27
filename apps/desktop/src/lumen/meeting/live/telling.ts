// Words nobody recorded, said by her quick voice: a worker makes them sentence by sentence, and the player says
// each as soon as the one before it has ended.
//
// A telling always comes to an end. When nothing can be made, or not in time, it ends with "none", and her words
// are only written; what was already heard is not said again.

import type { Flow, Piece, SayEnd, SayHow, Sound, VoiceId } from "../types";
import { accentOf } from "./files";
import type { FromVoice, Said, ToVoice } from "./messages";
import { sentences } from "./sentences";

/** ms anybody waits for her first sentence, and for the next one. A long sentence takes a slow computer a while. */
const FIRST = 8000;
const NEXT = 20000;

interface Telling {
  id: number;
  how: SayHow;
  sentences: string[];
  /** What is made, by its place; `given` of them are with the player, or were skipped. */
  made: Map<number, Said>;
  given: number;
  /** Sentences without a sound, before the first one that has one. */
  silent: Piece[];
  /** Null until something can be heard. */
  flow: Flow | null;
  timer: ReturnType<typeof setTimeout> | undefined;
  end(how: SayEnd): void;
}

export interface TellerTools {
  sound: Pick<Sound, "flow" | "cut">;
  voice(message: ToVoice): void;
  trouble(why: string): void;
  /** She begins or ends, so her state may be another one. */
  changed(): void;
}

export interface Teller {
  /** `ready`: resolves when the worker has all it needs for this voice. */
  tell(text: string, how: SayHow, voice: VoiceId, ready: Promise<unknown>): Promise<SayEnd>;
  /** Quiet, now, also for what is still being made. */
  hush(): void;
  /** A sentence has come from the worker. */
  said(m: Extract<FromVoice, { t: "said" }>): void;
  /** There will be no more sentences: the worker is gone. */
  broken(): void;
  readonly on: boolean;
  /** All words of what is heard now; null when that was recorded, or nothing is heard. */
  words(): readonly string[] | null;
}

const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);

export function createTeller({ sound, voice: send, trouble, changed }: TellerTools): Teller {
  let now: Telling | null = null;
  let ids = 0;

  /** Whatever happens, it is over once. */
  function finish(me: Telling, how: SayEnd) {
    if (now !== me) return;
    now = null;
    clearTimeout(me.timer);
    send({ t: "cut", say: me.id });
    changed();
    me.end(how);
  }

  /** Nothing more is coming: what the player has is said to its end. */
  function close(me: Telling) {
    clearTimeout(me.timer);
    if (me.flow) me.flow.end();
    else finish(me, "none");
  }

  function await_(me: Telling, ms: number) {
    clearTimeout(me.timer);
    me.timer = setTimeout(() => {
      trouble("a sentence took too long");
      send({ t: "cut", say: me.id });
      close(me);
    }, ms);
  }

  function give(me: Telling, said: Said, text: string) {
    if (said.empty) {
      // its words are still told, or those after it would come up in the wrong place
      const piece: Piece = { text, y: null, ms: 0, ph: "", at: [0], w: wordsOf(text).map(() => [0, 0] as const), c: [] };
      if (me.flow) me.flow.add(piece);
      else me.silent.push(piece);
      return;
    }
    if (!me.flow) {
      me.flow = sound.flow({ ...me.how, end: (how) => finish(me, how) });
      me.silent.forEach((piece) => me.flow!.add(piece));
      changed();
    }
    me.flow.add({ text, y: said.y, ms: said.ms, ph: said.sounds, at: said.times, w: said.words, c: [] });
  }

  function hush() {
    const me = now;
    if (!me) return;
    if (me.flow?.on) sound.cut(); // the player tells that it was cut
    finish(me, "cut");
  }

  return {
    tell(text, how, voice, ready) {
      hush();
      return new Promise((end) => {
        const me: Telling = { id: ++ids, how, sentences: sentences(text), made: new Map(), given: 0, silent: [], flow: null, timer: undefined, end };
        now = me;
        if (!me.sentences.length) return finish(me, "none");
        await_(me, FIRST);
        ready.then(
          () => {
            if (now !== me) return;
            me.sentences.forEach((sentence, k) => send({ t: "say", say: me.id, k, text: sentence, voice, accent: accentOf(voice) }));
          },
          (e: unknown) => {
            if (now !== me) return;
            trouble(String(e));
            finish(me, "none");
          },
        );
      });
    },
    hush,
    said(m) {
      const me = now;
      if (!me || m.say !== me.id) return;
      if (m.empty && m.why) trouble(m.why);
      me.made.set(m.k, m);
      for (let next = me.made.get(me.given); next && now === me; next = me.made.get(me.given)) {
        me.made.delete(me.given);
        give(me, next, me.sentences[me.given++]!);
      }
      if (now !== me) return;
      if (me.given === me.sentences.length) close(me);
      else await_(me, NEXT);
    },
    broken: () => now && close(now),
    get on() {
      return !!now;
    },
    words: () => (now?.flow?.on ? now.sentences.flatMap(wordsOf) : null),
  };
}
