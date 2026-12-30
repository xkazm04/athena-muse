// Her words read out (ADR 0096). When speaking is on and ready, a reply of hers is read as it settles: the
// turn streamed from `/run`, or a line a stage says. Only her own words in her voice are read: never the
// person's question, the sheet, a card, a twin's draft, or anything typed in a field. Within her words,
// what should not be heard is held back and stays on screen only: a quoted message or draft (a `>` line, a
// long quotation), code, an address, and anything shaped like a key or a token. The tone's `detail` says how
// much is read: the first sentence, a short part, or all of it.
//
// Her spoken line comes first (voicelines): when a reply has one (a line of the window's own with its voice
// line, or her turn's `spoken`), that line is what is heard, already as long as the tone's detail asks, and
// her text stays whole on screen. Without one, her text is read as above: the fallback, as before.
//
// On this computer each line (a sentence or two, as docs/features/voice.md advises) goes to `POST /voice/say`
// while the one before it plays. On the ChatGPT plan, only while conversation is on, the lines go one at a
// time to a speak session; at `exact: false` the sound stops at once and the line is marked.
//
// One voice at a time (player.ts): a new reply, a sample, or the person holding to talk stops the reading.

import { create } from "zustand";
import * as api from "../../lib/api";
import { DaemonError } from "../../lib/daemon";
import { VOICE_SAY_MAX, type TalkDetail } from "../../lib/contract";
import { useMain } from "../../main/store";
import { t } from "../locale/t";
import { spokenOf, useHere, useVoice as useWords, type VoiceState } from "../shell/words";
import { onConversation, useConversation } from "./conversation";
import { claim, playBlob, stopSound } from "./player";
import { openSession, silentTrack, SessionEnded, type Session } from "./realtime";
import { reasonOf, useVoiceStatus } from "./status";

export type LineState = "waiting" | "read" | "skipped" | "inexact";
export interface ReadLine {
  text: string;
  state: LineState;
  why?: string;
  /** With a reading sentence by sentence: which one of the text it is. */
  of?: number;
}

export type ReadPhase = "idle" | "making" | "reading" | "done" | "stopped" | "refused";

export interface ReadState {
  phase: ReadPhase;
  /** The reply this reading is of (the words store's `seq`). */
  seq: number;
  lines: ReadLine[];
  /** The line that is heard, or was last; -1 before the first. */
  now: number;
  /** Part of the reply is on screen only (a quote, a draft, code, a key). */
  heldBack: boolean;
  /** refused: why */
  reason: string;
  /** What is heard: her spoken line, or her text read as the fallback. */
  heard: "spoken" | "text";
}

const NONE: ReadState = { phase: "idle", seq: 0, lines: [], now: -1, heldBack: false, reason: "", heard: "text" };

export const useReading = create<ReadState>()(() => ({ ...NONE }));

// ---------- what may be read ----------

const FENCE = /```[\s\S]*?(?:```|$)/g;
const INLINE_CODE = /`[^`\n]*`/g;
const ADDRESS = /\bhttps?:\/\/\S+|\bwww\.\S+|\b[\w.+-]+@[\w-]+\.[\w.-]+\b/gi;
const SECRET =
  /\b(?:sk|pk|rk)-[\w-]{8,}|\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{8,}|\bgithub_pat_\w{8,}|\bxox[abprs]-[\w-]{8,}|\bAKIA[0-9A-Z]{12,}|\bAIza[\w-]{20,}|\beyJ[\w-]{10,}\.[\w-]+(?:\.[\w-]*)?/g;
/** A long run of letters and digits with no space: a key, a hash, an id. */
const TOKEN = /(?<![\w/+=-])(?=[\w/+=-]*\d)(?=[\w/+=-]*[A-Za-z])[\w/+=-]{24,}(?![\w/+=-])/g;
const QUOTED_LINE = /^[ \t]*>.*$/gm;
/** A quotation long enough to be a message or a draft rather than a phrase. */
const LONG_QUOTE = /[“"«„][^”"»“\n]{60,}[”"»“]/g;

/** Her words as they may be heard, and whether anything was held back. */
export function speakable(text: string): { text: string; heldBack: boolean } {
  let held = false;
  let out = text;
  for (const pattern of [FENCE, QUOTED_LINE, LONG_QUOTE, INLINE_CODE, ADDRESS, SECRET, TOKEN]) {
    out = out.replace(pattern, () => {
      held = true;
      return " ";
    });
  }
  out = out
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/^[ \t]*(?:[-*•]|\d+[.)])[ \t]+/gm, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
  return { text: out, heldBack: held };
}

/** The sentences of a text as the daemon counts them (lab/plain.py): not after a number or a title ("Dr. Hallam"), not before a small letter. */
export function wholeSentences(text: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (const m of text.matchAll(/(?:(?<![\d.])(?<!\b(?:Dr|MUDr|Mr|Mrs|Ms|Prof|Ing|Mgr|St|Nr|vs|e\.g|i\.e))\.|[!?…])+["'”’»)]*(?=\s+[^\sa-z]|\s*$)|[。？！؟]/g)) {
    out.push(text.slice(from, m.index + m[0].length).trim());
    from = m.index + m[0].length;
  }
  const rest = text.slice(from).trim();
  return rest ? [...out, rest] : out;
}

/** The sentences of a text: a stop, a question or an exclamation followed by a space or a new line. */
export function sentences(text: string): string[] {
  const out: string[] = [];
  const ends = /[.!?…]+["')\]”’]*(?=\s)|\n+/g;
  let from = 0;
  for (const m of text.matchAll(ends)) {
    const to = m.index + m[0].length;
    const s = text.slice(from, to).trim();
    if (s) out.push(s);
    from = to;
  }
  const rest = text.slice(from).trim();
  if (rest) out.push(rest);
  return out;
}

/** How much of a reply is read, by the tone's `detail`: the first sentence, a short part, or all of it. */
export function portion(text: string, detail: TalkDetail): string {
  const all = sentences(text);
  if (detail === "full") return all.join(" ");
  if (detail === "gist") return all[0] ?? "";
  const kept: string[] = [];
  for (const s of all) {
    if (kept.length >= 2 || (kept.length && kept.join(" ").length + s.length > 280)) break;
    kept.push(s);
  }
  return kept.join(" ");
}

/** The lines sent to be spoken: a sentence or two each, none longer than a `say` may hold. */
export function linesOf(text: string, room = 240): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const s of sentences(text)) {
    for (const piece of split(s, Math.min(VOICE_SAY_MAX, 1000))) {
      if (cur && cur.length + 1 + piece.length > room) {
        lines.push(cur);
        cur = piece;
      } else cur = cur ? `${cur} ${piece}` : piece;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function split(s: string, most: number): string[] {
  if (s.length <= most) return [s];
  const cut = Math.max(s.lastIndexOf(", ", most), s.lastIndexOf(" ", most));
  const at = cut > most / 2 ? cut + 1 : most;
  return [s.slice(0, at).trim(), ...split(s.slice(at).trim(), most)];
}

// ---------- reading ----------

let reading: AbortController | null = null;
/** The last reply's sound on this computer, kept in memory only for Replay; dropped with the next reply. */
let made = new Map<string, Blob>();
let madeFor = 0;

const set = (s: Partial<ReadState>) => useReading.setState(s);

function mark(i: number, state: LineState, why?: string): void {
  const lines = useReading.getState().lines.map((l, j) => (j === i ? { ...l, state, ...(why ? { why } : {}) } : l));
  set({ lines });
}

/** Whether her words can be read now: speaking on and ready, and on ChatGPT only while conversation is on. */
export function canRead(): boolean {
  const s = useVoiceStatus.getState().status?.speak;
  if (!s || s.engine === "off" || s.state !== "ready") return false;
  return s.engine !== "chatgpt" || useConversation.getState().on;
}

/** What is said aloud of a reply: its spoken line when it has one, else its text by the tone's detail. */
export function heardOf(text: string, spoken = ""): { lines: string[]; heldBack: boolean; heard: ReadState["heard"] } {
  // The spoken line is held to the same rules as her text, though it should hold nothing to hold back.
  const said = speakable(spoken);
  if (said.text) return { lines: linesOf(said.text), heldBack: said.heldBack, heard: "spoken" };
  const detail = useMain.getState().settings?.tone?.talking?.detail ?? "short";
  const { text: clean, heldBack } = speakable(text);
  return { lines: linesOf(portion(clean, detail)), heldBack, heard: "text" };
}

/** Reads a short text of hers sentence by sentence, so something can move with it (`now`, and each line's `of`): all of it, or
 *  its first sentence where only the gist is wanted, unless `whole` was asked for. `seq` is below 0: it is no reply of her talk. */
export function readSentences(seq: number, text: string, whole = false): Promise<void> {
  const all = wholeSentences(text).map(speakable);
  const gist = !whole && useMain.getState().settings?.tone?.talking?.detail === "gist";
  const lines = all.flatMap((s, of) => (s.text && !(gist && of) ? [{ text: s.text, of }] : []));
  return readLines(seq, { lines, heldBack: all.some((s) => s.heldBack), heard: "text" });
}

/** Reads the reply numbered `seq`: its spoken line when it has one, else `text`; whatever read before stops. */
export function readReply(seq: number, text: string, spoken = ""): Promise<void> {
  const { lines, ...rest } = heardOf(text, spoken);
  return readLines(seq, { lines: lines.map((l) => ({ text: l })), ...rest });
}

async function readLines(seq: number, { lines: all, heldBack, heard }: { lines: { text: string; of?: number }[]; heldBack: boolean; heard: ReadState["heard"] }): Promise<void> {
  stopReading("idle");
  const engine = useVoiceStatus.getState().status?.speak.engine;
  if (!engine || engine === "off") return;
  const lines = all.map((l) => l.text);
  if (seq !== madeFor) {
    made = new Map();
    madeFor = seq;
  }
  set({ phase: "making", seq, lines: all.map((l) => ({ ...l, state: "waiting" })), now: -1, heldBack, reason: "", heard });
  if (!lines.length) return set({ phase: "done" });
  const ctl = new AbortController();
  reading = ctl;
  // Another sound, or the person holding to talk, takes the voice: this reading stops where it is.
  const release = claim(() => {
    ctl.abort();
    if (reading === ctl) {
      reading = null;
      set({ phase: "stopped" });
    }
  });
  try {
    if (engine === "chatgpt") await readOnChatgpt(lines, ctl.signal);
    else await readHere(lines, ctl.signal);
    if (!ctl.signal.aborted && useReading.getState().phase !== "refused") set({ phase: "done" });
  } finally {
    release();
    if (reading === ctl) reading = null;
  }
}

async function readHere(lines: string[], signal: AbortSignal): Promise<void> {
  const make = (line: string): Promise<Blob> => {
    const kept = made.get(line);
    if (kept) return Promise.resolve(kept);
    return api.say(line, signal).then((b) => {
      made.set(line, b);
      return b;
    });
  };
  let next: Promise<Blob> | null = make(lines[0]!);
  next.catch(() => undefined);
  for (let i = 0; i < lines.length; i++) {
    if (signal.aborted) return;
    let blob: Blob;
    try {
      blob = await next!;
    } catch (e) {
      if (signal.aborted) return;
      // A line the voice cannot read (another alphabet) is skipped and marked; a voice that cannot run stops.
      if (e instanceof DaemonError && e.status === 400) {
        mark(i, "skipped", e.reason);
        next = i + 1 < lines.length ? make(lines[i + 1]!) : null;
        next?.catch(() => undefined);
        continue;
      }
      return set({ phase: "refused", reason: reasonOf(e, t("voice.read.failed")) });
    }
    if (signal.aborted) return;
    // The next line is made while this one plays.
    next = i + 1 < lines.length ? make(lines[i + 1]!) : null;
    next?.catch(() => undefined);
    set({ phase: "reading", now: i });
    const played = await playBlob(blob, signal, false).catch(() => "failed" as const);
    if (played === "failed") return set({ phase: "refused", reason: t("voice.read.cannotPlay") });
    if (played === "stopped") return;
    mark(i, "read");
  }
}

// ---------- ChatGPT's voice ----------

interface Speaking {
  session: Session;
  audio: HTMLAudioElement;
  silence: { stop: () => void };
}

let speaking: Speaking | null = null;
let opening: Promise<Speaking> | null = null;

/** The speak session, opened if there is none. */
function speakSession(): Promise<Speaking> {
  if (speaking && !speaking.session.ended) return Promise.resolve(speaking);
  opening ??= (async () => {
    const silence = silentTrack();
    const audio = new Audio();
    audio.autoplay = true;
    try {
      const session = await openSession("speak", silence.track, silence.stream, (stream) => {
        audio.srcObject = stream;
        void audio.play().catch(() => undefined);
      });
      const mine: Speaking = { session, audio, silence };
      session.onNote((n) => {
        if (n.what === "ended" && speaking === mine) endSpeaking();
      });
      speaking = mine;
      return mine;
    } catch (e) {
      silence.stop();
      throw e;
    }
  })().finally(() => {
    opening = null;
  });
  return opening;
}

/** Ends the speak session: the sound stops at once. */
export function endSpeaking(): void {
  const s = speaking;
  speaking = null;
  if (!s) return;
  s.audio.muted = true;
  s.audio.pause();
  s.silence.stop();
  void s.session.close();
}

/** Seconds a line may take to be said, from its length: 1,200 characters took up to 66 s (measured). */
const saidWithin = (line: string) => 15000 + line.length * 80;

async function readOnChatgpt(lines: string[], signal: AbortSignal): Promise<void> {
  signal.addEventListener("abort", endSpeaking);
  for (let i = 0; i < lines.length; i++) {
    if (signal.aborted) return;
    try {
      const s = await speakSession();
      if (signal.aborted) return;
      s.audio.muted = false;
      set({ phase: "reading", now: i });
      const { say_id } = await api.sayInVoiceSession(s.session.id, lines[i]!);
      const note = await s.session.next("said", saidWithin(lines[i]!), (n) => n.say_id === say_id);
      if (signal.aborted) return;
      if (!note) return set({ phase: "refused", reason: t("voice.chatgpt.noAnswer") });
      if (note.what === "ended") return set({ phase: "refused", reason: note.reason || t("voice.chatgpt.ended") });
      if (note.exact === false) {
        // It did not say her words as written: the sound stops now, the line shows, the next line opens anew.
        endSpeaking();
        mark(i, "inexact", t("voice.read.inexact"));
        continue;
      }
      mark(i, "read");
    } catch (e) {
      if (signal.aborted) return;
      return set({ phase: "refused", reason: e instanceof SessionEnded ? e.reason || t("voice.chatgpt.ended") : reasonOf(e, t("voice.read.failed")) });
    }
  }
}

// ---------- the person's controls ----------

/** Stop: the reading ends where it is. */
export function stopReading(to: ReadPhase = "stopped"): void {
  const was = reading;
  reading = null;
  if (was) {
    was.abort();
    stopSound();
  }
  const phase = useReading.getState().phase;
  if (was || phase === "making" || phase === "reading") set({ phase: to === "idle" ? "idle" : "stopped" });
}

/** Replay: the reply read again from its start. */
export function replay(): void {
  const s = useWords.getState();
  if (s.full) void readReply(s.seq, s.full, spokenOf(s));
}

// ---------- following her words ----------

let started = 0;

/** A turn's reply that settled while the person had left its project waits to be read there. */
function waits({ from, where }: VoiceState): boolean {
  const here = useHere.getState().id;
  return from !== undefined && where !== null && where !== here && from !== here;
}

/** Reads each reply of hers as it settles while speaking is on; returns the stop. */
export function followReplies(): () => void {
  started++;
  const mine = started;
  // A reply still being typed as the following starts (a stage's first line, said before the shell's own
  // effects run) is read once it settles; one already settled is not read again.
  const now = useWords.getState();
  let last = now.speaking ? now.seq - 1 : now.seq;
  const follow = (s: VoiceState) => {
    if (mine !== started) return;
    // Her next reply begins: the one before it stops being read. What a stage reads (below 0) is that stage's to stop.
    if (reading && useReading.getState().seq >= 0 && useReading.getState().seq !== s.seq) stopReading("idle");
    if (s.speaking || s.seq === last || !s.full || s.failed || s.why || waits(s)) return;
    last = s.seq;
    if (canRead()) void readReply(s.seq, s.full, spokenOf(s));
  };
  const offWords = useWords.subscribe(follow);
  const offHere = useHere.subscribe(() => follow(useWords.getState()));
  const offTalk = onConversation((on) => {
    if (on) {
      if (useVoiceStatus.getState().status?.speak.engine === "chatgpt") void speakSession().catch(() => undefined);
    } else {
      stopReading("idle");
      endSpeaking();
    }
  });
  return () => {
    offWords();
    offHere();
    offTalk();
    stopReading("idle");
    endSpeaking();
  };
}

export function resetReading(): void {
  stopReading("idle");
  endSpeaking();
  made = new Map();
  madeFor = 0;
  useReading.setState({ ...NONE });
}
