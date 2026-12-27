// Her words, spoken and on the page. A line she knows is played from its recording and every word comes up
// at the moment it is heard. Words nobody recorded, or not as they stand on the page today, are said by her quick
// voice, if this computer has it. Otherwise she writes them, word by word, and the line moves with her.
//
// The person may speak over her at any time. She stops, and what follows depends on how much was heard: a
// question is asked again when less than most of it was heard, anything else is said again once or let go.

import { t, translate, type MessageKey, type Vars } from "../../locale/t";
import type { Interrupted, SayEnd } from "../types";
import type { LineId, Meet } from "./meet";

export interface SpeakHow {
  /** Quiet before it, and after it. */
  lead?: number;
  hold?: number;
  tag?: string;
  /** A word came on which something appears. */
  cue?: (k: number) => void;
  word?: (i: number) => unknown;
  /** It is the question that is being asked: she comes back to it. */
  question?: boolean;
  /** She may say it while something holds her: it belongs to what the person said in between. */
  aside?: boolean;
  /** Never said twice, however little of it was heard. */
  once?: boolean;
  /** Its sound is what is meant, whatever language the page speaks: the recording plays, and the words on the
   *  page keep step with it. */
  sample?: boolean;
}

/** What she comes back to after something else was said. */
interface Standing {
  line: LineId | null;
  text: string;
  tag?: string;
}

export interface Mouth {
  /** A line she knows. */
  speak(id: LineId, how?: SpeakHow): Promise<SayEnd>;
  /** Words made now. */
  tell(text: string, how?: SpeakHow): Promise<SayEnd>;
  /** Words with a name or a number in them; `else` is said in their place when she could only write them. */
  say(id: MessageKey, vars: Vars, or: LineId, how?: SpeakHow): Promise<SayEnd>;
  /** The question once more, aloud. */
  again(): Promise<void>;
  /** The question stands on the page again; if it was not half heard, she asks it once more. While she is saying
   *  something else, that comes first, and brings the question back by itself. */
  back(): void;
  /** From now on this is how she puts the question she comes back to: what it began with has been seen. */
  shorten(id: LineId): void;
  /** A line stands on the page as if it had been heard already. */
  show(id: LineId): void;
  /** Her words leave the page. */
  off(): void;
  /** Quiet, now. */
  cut(): void;
  /** Lets go of the question she would come back to. */
  forget(): void;
  /** Somebody spoke over her: what of it was heard (`Live`). */
  broken(what: Interrupted): void;
  /** What she is saying does not matter any more: she goes on after it instead of saying it again. */
  drop(): void;
  /** Something she was telling them when they spoke over her, and little of it was heard. */
  readonly left: boolean;
  /** Says that again, from the sentence in which she stopped where she can. */
  resume(): Promise<void>;
  /** She is speaking or writing right now. */
  readonly busy: boolean;
  /** When she last fell silent (performance.now()). */
  readonly silent: number;
  /** She has said this line already. */
  had(id: LineId): boolean;
  /** It was recorded in the voice she has, with the words it has today. */
  recorded(id: LineId): boolean;
}

/** While something is said aloud: which word is heard, and which mark was reached. */
interface Telling {
  lead?: number;
  word: (i: number) => void;
  cue: (k: number) => void;
}
/** Says it again; so many of its words were heard before. */
type Resumed = (heard: number) => Promise<SayEnd>;

/** A line's words, and the ones on which something appears. */
export function wordsOf(raw: string): { words: string[]; cues: number[] } {
  const cues: number[] = [];
  const words = raw
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((w, i) => {
      if (!w.startsWith("^")) return w;
      cues.push(i);
      return w.slice(1);
    });
  return { words, cues };
}

export const lineKey = (id: LineId): MessageKey => `meet.line.${id}` as MessageKey;
/** What she says, as it stands on the page. */
export const lineText = (id: LineId): string => t(lineKey(id)).replace(/\^/g, "");
/** What she says when it is heard: always the English one. */
const heardText = (id: LineId): string => translate("en", lineKey(id));

/** Less than this heard, and she comes back to it. */
const MOST = 0.6;

/** How long a written word stands alone before the next one comes. */
const WRITE_MS = 86;
const WRITE_PAUSE_MS = 260;

export function createMouth(m: Meet): Mouth {
  const { sound, live, scene } = m.out;
  const said = new Set<LineId>();
  let standing: Standing | null = null;
  /** The question was cut off before most of it was heard. */
  let missed = false;
  /** She was spoken over in these words (the caption's number). */
  let broke: { n: number; what: Interrupted } | null = null;
  let left: (() => Promise<SayEnd>) | null = null;
  let dropped = false;
  let writing = 0;
  let cuts = 0;
  let silent = performance.now();
  /** What her words on the page are: the question, or something else. */
  let shows: "question" | "other" | null = null;

  const pause = (how: SpeakHow) => (how.aside ? m.run.nap : m.run.wait);

  /** Puts words on the page; none of them is heard yet, unless they only come back. */
  function put(words: readonly string[], how: { heard?: boolean; tag?: string; question?: boolean }): number {
    const { heard, caption } = m.view.getState();
    // what they have said stays for its moment beside her answer
    if (heard && !heard.done) m.ears.unsay();
    const n = (caption?.n ?? 0) + 1;
    m.view.setState({ caption: { n, words, lit: how.heard ? words.length : 0, off: false, ...(how.tag ? { tag: how.tag } : {}) } });
    shows = how.question ? "question" : "other";
    scene.stage.to({ veil: 1 });
    return n;
  }
  function lit(n: number, count: number): void {
    const c = m.view.getState().caption;
    if (!c || c.n !== n || c.lit >= count) return;
    m.view.setState({ caption: { ...c, lit: count } });
  }
  const mine = (n: number) => m.view.getState().caption?.n === n;
  const hush = () => {
    sound.cut();
    live.hush();
  };
  const recorded = (id: LineId) => sound.has(id) && m.out.recorded(id) === heardText(id);

  /** Word by word, and the line moves with it. */
  async function write(n: number, words: readonly string[], cues: readonly number[], how: SpeakHow): Promise<SayEnd> {
    const quiet = pause(how);
    const uncut = cuts;
    writing += 1;
    try {
      if (how.lead) await quiet(how.lead);
      const { w } = m.out.page.size();
      for (let i = 0; i < words.length; i++) {
        if (!mine(n)) return "cut";
        if (cuts !== uncut) {
          lit(n, words.length);
          return "cut";
        }
        lit(n, i + 1);
        how.word?.(i);
        const k = cues.indexOf(i);
        if (k >= 0) how.cue?.(k);
        scene.line.hit(w * (0.36 + 0.28 * Math.random()), 2.2, 26);
        sound.tick(0.16, 760 + 240 * Math.random());
        await quiet(/[.?!,،؟]$/.test(words[i]!) ? WRITE_PAUSE_MS : WRITE_MS);
      }
      // time to read it to the end
      if (cuts === uncut) await quiet(900 + words.join(" ").length * 34);
      return "done";
    } finally {
      writing -= 1;
      silent = performance.now();
    }
  }

  /** She was spoken over. Says what is to be done with the rest. */
  async function cutOff({ part, heard }: Interrupted, how: SpeakHow, tries: number, resumed: Resumed): Promise<"over" | "again"> {
    if (part < MOST) {
      if (how.question) missed = true;
      else left = () => resumed(heard ? heard.split(" ").length : 0);
    }
    if (how.question || how.aside || how.once) return "over";
    await m.run.gate();
    return dropped || part >= MOST || tries > 1 ? "over" : "again";
  }

  async function out(
    words: readonly string[],
    cues: readonly number[],
    how: SpeakHow,
    aloud: ((h: Telling) => Promise<SayEnd>) | null,
    resumed: Resumed,
  ): Promise<SayEnd> {
    if (!how.aside) await m.run.gate();
    for (let tries = 0; ; tries++) {
      dropped = false;
      // words that can only be written end whatever she was saying: what stands on the page is what is heard
      if (!aloud) hush();
      const n = put(words, { tag: how.tag, question: how.question });
      if (how.question) missed = false;
      const cued = new Set<number>();
      const cue = (k: number) => {
        if (cued.has(k)) return;
        cued.add(k);
        how.cue?.(k);
      };
      const end: SayEnd = aloud
        ? await m.run.keep(
            aloud({
              lead: how.lead,
              word: (i) => {
                lit(n, i + 1);
                how.word?.(i);
              },
              cue,
            }),
          )
        : "none";
      if (end === "none") return write(n, words, cues, { ...how, cue });
      silent = performance.now();
      if (end === "cut" && broke?.n === n) {
        if ((await cutOff(broke.what, how, tries, resumed)) === "again") continue;
        return end;
      }
      lit(n, words.length);
      if (how.hold) await pause(how)(how.hold);
      return end;
    }
  }

  const mouth: Mouth = {
    async speak(id, how = {}) {
      const { words, cues } = wordsOf(t(lineKey(id)));
      if (how.question) standing = { line: id, text: words.join(" "), ...(how.tag ? { tag: how.tag } : {}) };
      said.add(id);
      // "take your time" takes nothing away
      if (id !== "g.wait") left = null;
      // as many words as the recording has: another language says the same with more of them, or with fewer
      const share = words.length / heardText(id).split(" ").length;
      const aloud = (m.out.spoken() || how.sample) && recorded(id)
        ? (h: Telling) => sound.say(id, share === 1 ? h : { ...h, word: (i) => h.word(Math.ceil((i + 1) * share) - 1) })
        : m.out.spoken() && live.speaks
          ? (h: Telling) =>
              live.tell(words.join(" "), {
                ...h,
                word: (i) => {
                  h.word(i);
                  const k = cues.indexOf(i);
                  if (k >= 0) h.cue(k);
                },
              })
          : null;
      return out(words, cues, how, aloud, () => mouth.speak(id, { once: true }));
    },
    async tell(text, how = {}) {
      const { words } = wordsOf(text);
      if (how.question) standing = { line: null, text: words.join(" "), ...(how.tag ? { tag: how.tag } : {}) };
      left = null;
      const aloud = m.out.spoken() && live.speaks ? (h: Telling) => live.tell(words.join(" "), h) : null;
      return out(words, [], how, aloud, (heard) => mouth.tell(words.slice(sentenceAt(words, heard)).join(" "), { once: true, ...(how.tag ? { tag: how.tag } : {}) }));
    },
    async say(id, vars, or, how = {}) {
      return m.out.spoken() && !live.speaks ? mouth.speak(or, how) : mouth.tell(t(id, vars), how);
    },
    async again() {
      const q = standing;
      if (!q) return;
      const how: SpeakHow = { question: true, ...(q.tag ? { tag: q.tag } : {}) };
      if (!q.line) await mouth.tell(q.text, how);
      else await mouth.speak(m.kept.quick ? shortOf(q.line) : q.line, how);
    },
    back() {
      if (!standing || (mouth.busy && shows !== "question")) return;
      if (missed) {
        missed = false;
        void m.run.quiet(mouth.again());
        return;
      }
      if (shows === "question") {
        // it may have been put aside for a moment, or not have come to its end
        const c = m.view.getState().caption;
        if (c && (c.off || c.lit < c.words.length)) m.view.setState({ caption: { ...c, off: false, lit: c.words.length } });
        return;
      }
      put(standing.text.split(" "), { heard: true, tag: standing.tag, question: true });
    },
    shorten(id) {
      if (standing) standing = { ...standing, line: id, text: lineText(id) };
    },
    show(id) {
      put(wordsOf(t(lineKey(id))).words, { heard: true });
    },
    off() {
      const c = m.view.getState().caption;
      if (c && !c.off) m.view.setState({ caption: { ...c, off: true } });
      scene.stage.to({ veil: 0 });
    },
    cut() {
      cuts += 1;
      hush();
    },
    forget() {
      standing = null;
      missed = false;
    },
    broken(what) {
      broke = { n: m.view.getState().caption?.n ?? 0, what };
    },
    drop() {
      dropped = true;
    },
    get left() {
      return left !== null;
    },
    async resume() {
      const again = left;
      left = null;
      await again?.();
    },
    get busy() {
      return sound.busy || live.telling || writing > 0;
    },
    get silent() {
      return silent;
    },
    had: (id) => said.has(id),
    recorded,
  };
  return mouth;
}

/** Where the sentence begins in which this word stands. */
export function sentenceAt(words: readonly string[], word: number): number {
  let i = Math.min(word, words.length - 1);
  while (i > 0 && !/[.!?…]["”’)]*$/.test(words[i - 1]!)) i -= 1;
  return Math.max(0, i);
}

/** The short form of a line, where it has one. */
export function shortOf(id: LineId): LineId {
  const s = `${id}.s` as LineId;
  return t(lineKey(s)) === lineKey(s) ? id : s;
}
