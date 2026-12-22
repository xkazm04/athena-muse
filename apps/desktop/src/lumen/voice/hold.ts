// Hold to talk (ADR 0096): the person holds the key the tone keeps (Right Ctrl until changed) or presses and
// holds the dock's microphone; letting go writes down what they said and puts it in the question box. The
// words wait there for the person to send: speaking never sends, never signs, never answers a card.
//
// On this computer the hold is recorded here as a 16 kHz mono WAV and sent to `POST /voice/hear` (Whisper).
// On the ChatGPT plan a `hear` session listens, and only while conversation is on (conversation.ts).
// Escape, or any other key while the hold key is down, cancels: nothing is sent, nothing is kept.

import { create } from "zustand";
import * as api from "../../lib/api";
import { VOICE_HEAR_MAX_S } from "../../lib/contract";
import { t } from "../locale/t";
import { useConversation } from "./conversation";
import { stopSound } from "./player";
import { MicError, openMic, type MicProblem, type OpenMic, type Take } from "./recorder";
import { openSession, SessionEnded, silentTrack, type Session } from "./realtime";
import { reasonOf, useVoiceStatus } from "./status";
import { recordingOf, secondsOf } from "./wav";

export type HearPhase = "idle" | "opening" | "listening" | "hearing" | "refused";
export type HoldVia = "key" | "button";
/** What a refusal offers: the download of the side, the setup's tone step, or turning conversation on. */
export type HearOffer = "install" | "setup" | "conversation" | null;

export interface HearState {
  phase: HearPhase;
  via: HoldVia | null;
  /** 0 to 1, while listening */
  level: number;
  /** seconds held, while listening */
  seconds: number;
  /** refused: why, in the daemon's words or the window's */
  reason: string;
  offer: HearOffer;
  /** the words heard last, for the question box; a new `seq` for each */
  heard: { text: string; seq: number };
}

const IDLE = { phase: "idle", via: null, level: 0, seconds: 0, reason: "", offer: null } as const;

export const useHear = create<HearState>()(() => ({ ...IDLE, heard: { text: "", seq: 0 } }));

/** A hold shorter than this held nothing worth sending. */
export const SHORTEST_S = 0.3;
/** The longest a ChatGPT session takes to tell what it heard: 2.6 to 3.1 s were seen. */
export const HEARD_MS = 15000;

const MIC_WORDS: Record<MicProblem, Parameters<typeof t>[0]> = {
  denied: "voice.mic.denied",
  none: "voice.mic.none",
  busy: "voice.mic.busy",
  unavailable: "voice.mic.unavailable",
  failed: "voice.mic.failed",
};

export type Can = { ok: true } | { ok: false; why: string; offer: HearOffer; quiet: boolean };

/** Whether the person can hold to talk now, and if not, why and what would fix it. */
export function canHear(): Can {
  const { status, why } = useVoiceStatus.getState();
  if (!status) return { ok: false, why: why || t("voice.unread"), offer: null, quiet: true };
  const s = status.hear;
  if (s.engine === "off") return { ok: false, why: t("voice.hear.off"), offer: "setup", quiet: true };
  if (s.state === "refused") return { ok: false, why: s.reason ?? t("voice.hear.refused"), offer: null, quiet: false };
  if (s.state === "absent")
    return { ok: false, why: s.reason ?? (s.size_mb ? t("voice.hear.absent", { n: s.size_mb }) : t("voice.hear.absentNoSize")), offer: s.size_mb ? "install" : null, quiet: false };
  if (s.state === "installing") return { ok: false, why: t("voice.hear.installing", { n: s.progress ?? 0 }), offer: null, quiet: false };
  if (s.state !== "ready") return { ok: false, why: s.reason ?? t("voice.hear.broken"), offer: null, quiet: false };
  if (s.engine === "chatgpt" && !useConversation.getState().on) return { ok: false, why: t("voice.chatgpt.off"), offer: "conversation", quiet: false };
  return { ok: true };
}

interface Hold {
  gen: number;
  take: Take | null;
  session: Session | null;
  started: number;
  timer: ReturnType<typeof setTimeout> | null;
}

let generation = 0;
let hold: Hold | null = null;
/** Let go before the microphone (or ChatGPT's connection) was ready. */
let released = false;
let mic: OpenMic = openMic;

/** For tests: a stand-in microphone. */
export function setMicForTest(open: OpenMic | null): void {
  mic = open ?? openMic;
}

const set = (s: Partial<HearState>) => useHear.setState(s);
const refuse = (reason: string, offer: HearOffer = null) => set({ ...IDLE, phase: "refused", reason, offer });

function problem(e: unknown, fallback: string): string {
  if (e instanceof MicError) return t(MIC_WORDS[e.kind]);
  if (e instanceof SessionEnded) return e.reason || t("voice.chatgpt.ended");
  return reasonOf(e, fallback);
}

/** True while a hold is opening, listening or being written down. */
export function holding(): boolean {
  const p = useHear.getState().phase;
  return p === "opening" || p === "listening" || p === "hearing";
}

/** The person starts holding. A side that cannot hear says why; the key alone says nothing while hearing is off. */
export async function beginHold(via: HoldVia): Promise<void> {
  if (holding()) return;
  const can = canHear();
  if (!can.ok) {
    if (!(via === "key" && can.quiet)) refuse(can.why, can.offer);
    return;
  }
  stopSound(); // she never talks over the person, or into the microphone
  const gen = ++generation;
  released = false;
  const mine: Hold = { gen, take: null, session: null, started: 0, timer: null };
  hold = mine;
  set({ ...IDLE, phase: "opening", via });
  const chatgpt = useVoiceStatus.getState().status?.hear.engine === "chatgpt";
  try {
    const onLevel = (level: number) => {
      if (hold !== mine || useHear.getState().phase !== "listening") return;
      set({ level, seconds: (performance.now() - mine.started) / 1000 });
    };
    mine.take = await mic(onLevel, !chatgpt);
    if (hold !== mine) return mine.take.cancel();
    if (chatgpt) {
      const track = mine.take.stream.getAudioTracks()[0];
      if (!track) throw new MicError("none");
      mine.session = await openSession("hear", track, mine.take.stream);
      if (hold !== mine) return void (await mine.session.close());
      // Words spoken before the connection was up are lost: a hold let go by then is not sent.
      if (released) {
        drop(mine);
        refuse(t("voice.chatgpt.tooSoon"));
        return;
      }
    }
    mine.started = performance.now();
    mine.timer = setTimeout(() => void finishHold(), VOICE_HEAR_MAX_S * 1000 - 250);
    set({ phase: "listening" });
    if (released) await finishHold();
  } catch (e) {
    if (hold !== mine) return;
    drop(mine);
    refuse(problem(e, t("voice.hear.failed")));
  }
}

/** Closes what a hold opened, nothing kept. */
function drop(h: Hold): void {
  if (hold === h) hold = null;
  if (h.timer) clearTimeout(h.timer);
  h.take?.cancel();
  void h.session?.close();
}

/** The person lets go: what they said is written down and put in the question box. */
export async function finishHold(): Promise<void> {
  const phase = useHear.getState().phase;
  if (phase === "opening") {
    released = true;
    return;
  }
  const h = hold;
  if (phase !== "listening" || !h || !h.take) return;
  hold = null;
  if (h.timer) clearTimeout(h.timer);
  set({ phase: "hearing", level: 0 });
  if (h.session) return heardFromChatgpt(h, h.session, h.take);
  const { chunks, hz } = h.take.stop();
  if (secondsOf(chunks, hz) < SHORTEST_S) return refuse(t("voice.hear.tooShort"));
  try {
    const heard = await api.hear(recordingOf(chunks, hz));
    if (h.gen !== generation) return;
    if (heard?.heard && heard.text) put(heard.text);
    else refuse(heard?.sound ? t("voice.hear.noWords") : t("voice.hear.nothing"));
  } catch (e) {
    if (h.gen === generation) refuse(problem(e, t("voice.hear.failed")));
  }
}

async function heardFromChatgpt(h: Hold, session: Session, take: Take): Promise<void> {
  // Silence goes on until `heard` comes; the microphone itself is closed now.
  const silence = silentTrack();
  try {
    const sender = session.pc.getSenders().find((s) => s.track?.kind === "audio");
    await sender?.replaceTrack(silence.track);
    take.cancel();
    await api.finishVoiceSession(session.id);
    const note = await session.next("heard", HEARD_MS);
    if (h.gen !== generation) return;
    if (note?.what === "heard" && note.text) {
      put(note.text);
      // A session that breaks off can tell `heard`, then `ended` with a reason: the words stay, the reason shows.
      const end = await session.next("ended", 3000);
      if (end?.reason && h.gen === generation) refuse(end.reason);
    } else if (note?.what === "heard") refuse(t("voice.hear.nothing"));
    else if (note?.what === "ended") refuse(note.reason || t("voice.chatgpt.ended"));
    else refuse(t("voice.chatgpt.noAnswer"));
  } catch (e) {
    if (h.gen === generation) refuse(problem(e, t("voice.hear.failed")));
  } finally {
    take.cancel();
    silence.stop();
    void session.close();
  }
}

function put(text: string): void {
  const heard = useHear.getState().heard;
  set({ ...IDLE, heard: { text, seq: heard.seq + 1 } });
}

/** Escape, or another key with the hold key: ends the hold, nothing sent. True when there was one to end. */
export function cancelHold(): boolean {
  const s = useHear.getState();
  if (s.phase === "idle") return false;
  generation++;
  if (hold) drop(hold);
  released = false;
  set({ ...IDLE });
  return true;
}

export function resetHold(): void {
  cancelHold();
  useHear.setState({ ...IDLE, heard: { text: "", seq: 0 } });
}
