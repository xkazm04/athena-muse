// The setup's voice adapter: how the tone step reaches voice on this computer and on the ChatGPT plan
// (ADR 0069, built on main). Main's routes and shapes are named here, not in lib/contract.ts: this branch
// still carries the older /voice stubs, which answer 501 (planned), and has no /settings/voice or
// /voice/say at all (404). Either way the reason is kept and shown, and nothing plays or downloads. At the
// Director's merge these types are main's VoiceStatus, VoiceSide, VoiceName and VoiceBody, and these calls
// can move into lib/api.ts as they stand.
//
// What the setup maps onto it (ADR 0090, 3): talking "text only" is speaking off, "summaries" and "talk with
// me" are speaking on this computer (how much she says aloud stays a tone field); the voice and the speed
// are `voice` and `rate`; hearing "on this computer" is `on_device`, "your ChatGPT plan" is `chatgpt`,
// "type only" is `off`, and a system speech service has no engine, so it is shown as planned.

import { create } from "zustand";
import { DaemonError, request, requestBlob } from "../../lib/daemon";
import { t } from "../locale/t";
import { notBuilt, reasonOf } from "./daemon";

export type VoiceEngine = "off" | "on_device" | "chatgpt";
export type VoiceState = "off" | "absent" | "installing" | "ready" | "broken" | "refused";
export type VoiceDirection = "hear" | "speak";

export interface VoiceSide {
  engine: VoiceEngine;
  state: VoiceState;
  reason?: string;
  size_mb?: number;
  progress?: number;
}

export interface VoiceName {
  id: string;
  label: string;
}

export interface VoiceStatus {
  hear: VoiceSide;
  speak: VoiceSide;
  voice: string;
  voices: VoiceName[];
  rate: number;
}

export interface VoiceBody {
  hear?: VoiceEngine;
  speak?: VoiceEngine;
  voice?: string;
  rate?: number;
}

/** Main's routes (contract.ts ROUTES there: voice, settings_voice, voice_install, voice_say). */
export const VOICE_ROUTES = {
  status: "/voice",
  settings: "/settings/voice",
  install: "/voice/install",
  say: "/voice/say",
} as const;

export const readVoice = () => request<VoiceStatus>("GET", VOICE_ROUTES.status);
export const setVoice = (body: VoiceBody) => request<VoiceStatus>("POST", VOICE_ROUTES.settings, body);
export const installVoice = (side: VoiceDirection, size_mb: number) => request<VoiceStatus>("POST", VOICE_ROUTES.install, { side, size_mb });
export const cancelVoice = (side: VoiceDirection) => request<VoiceStatus>("DELETE", `${VOICE_ROUTES.install}?side=${side}`);
export const sayVoice = (text: string, signal?: AbortSignal) => requestBlob("POST", VOICE_ROUTES.say, { text }, signal);

/** Why voice cannot be reached in this build: the planned stub's reason (501), or a route that is not here (404). */
export function voiceAbsent(e: unknown): string | null {
  const why = notBuilt(e);
  if (why) return why;
  return e instanceof DaemonError && e.status === 404 ? t("setup.voice.notHere") : null;
}

/** A status that reads as one: anything else (an older stub's answer) counts as not here. */
function isStatus(v: unknown): v is VoiceStatus {
  const s = v as VoiceStatus | null;
  return !!s && typeof s === "object" && !!s.hear && !!s.speak && typeof s.hear.engine === "string" && typeof s.speak.engine === "string" && Array.isArray(s.voices);
}

interface VoiceData {
  status: VoiceStatus | null;
  /** set while voice cannot be reached: the reason shown beside every voice choice */
  why: string;
  loaded: boolean;
}

export const useVoice = create<VoiceData>(() => ({ status: null, why: "", loaded: false }));

export async function loadVoice(): Promise<void> {
  try {
    const s = await readVoice();
    if (isStatus(s)) useVoice.setState({ status: s, why: "", loaded: true });
    else useVoice.setState({ status: null, why: t("setup.voice.notHere"), loaded: true });
  } catch (e) {
    useVoice.setState({ status: null, why: voiceAbsent(e) ?? reasonOf(e, t("setup.voice.unread")), loaded: true });
  }
}

/** Stores a voice choice. Voice that is not in this build changes nothing and says nothing more; a refusal throws. */
export async function applyVoice(body: VoiceBody): Promise<void> {
  try {
    const s = await setVoice(body);
    if (isStatus(s)) useVoice.setState({ status: s, why: "" });
  } catch (e) {
    const why = voiceAbsent(e);
    if (why) {
      useVoice.setState({ why });
      return;
    }
    throw e;
  }
}

/** The side's state in words, or "" when it is ready to use. */
export function sideWhy(side: VoiceDirection): string {
  const { status, why } = useVoice.getState();
  if (!status) return why || t("setup.voice.unread");
  const s = status[side];
  if (s.engine === "off") return side === "speak" ? t("setup.voice.speakOff") : "";
  if (s.state === "ready") return "";
  if (s.state === "absent") return s.reason ?? (s.size_mb ? t("setup.voice.absent", { n: s.size_mb }) : t("setup.voice.absentNoSize"));
  if (s.state === "installing") return t("setup.voice.installing", { n: s.progress ?? 0 });
  return s.reason ?? t("setup.voice.broken");
}

/**
 * One sample in a voice and at a speed the person has not chosen yet: the choice is set for the sample
 * and put back as it was, so playing never changes what is stored.
 */
export async function sampleVoice(text: string, voice: string | undefined, rate: number, signal?: AbortSignal): Promise<Blob> {
  const before = useVoice.getState().status;
  const want: VoiceBody = { ...(voice ? { voice } : {}), rate };
  const differs = !!before && ((!!voice && voice !== before.voice) || rate !== before.rate);
  if (differs) await setVoice(want);
  try {
    return await sayVoice(text, signal);
  } finally {
    if (differs && before) await setVoice({ ...(before.voice ? { voice: before.voice } : {}), rate: before.rate }).catch(() => undefined);
  }
}
