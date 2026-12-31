// The voice as the window knows it (ADR 0069, ADR 0096): one store of `GET /voice`, kept by every answer
// and by the `voice` event, and read by the dock's hold to talk, her reply read out, the setup's tone
// step and Settings' Voice. A ChatGPT session's moments (`voice_session`) are handed to whoever listens for them.
//
// Nothing here chooses for the person: a side that cannot run says why and stays as it is (ADR 0069, 1).

import { create } from "zustand";
import * as api from "../../lib/api";
import type { AppEvent, LiveStatus, VoiceBody, VoiceDirection, VoiceNote, VoiceStatus } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { refusal } from "../locale/said";
import { t } from "../locale/t";

export interface VoiceKnown {
  status: VoiceStatus | null;
  /** Why the voice could not be read; "" once it was. */
  why: string;
  loaded: boolean;
}

export const useVoiceStatus = create<VoiceKnown>()(() => ({ status: null, why: "", loaded: false }));

/** A refusal in the daemon's own words, or the fallback when it gave none. */
export const reasonOf = (e: unknown, fallback: string): string => (e instanceof DaemonError && e.reason ? refusal(e, fallback) : fallback);

/** An answer that reads as a status: anything else is not taken. */
export function isStatus(v: unknown): v is VoiceStatus {
  const s = v as VoiceStatus | null | undefined;
  return !!s && typeof s === "object" && !!s.hear && !!s.speak && typeof s.hear.engine === "string" && typeof s.speak.engine === "string" && Array.isArray(s.voices);
}

/** Keeps a status from an answer or an event. */
export function takeStatus(s: unknown): void {
  if (!isStatus(s)) return;
  const { status, why, loaded } = useVoiceStatus.getState();
  // the same once more is no news: whoever shows it is not drawn again
  if (!loaded || why || JSON.stringify(status) !== JSON.stringify(s)) useVoiceStatus.setState({ status: s, why: "", loaded: true });
}

let reading: Promise<void> | null = null;

/**
 * Reads `GET /voice`; a second call while one is out waits for it. A read that fails keeps the last status
 * and says why beside it, so Settings can show it as possibly out of date.
 */
export function loadVoice(): Promise<void> {
  if (reading) return reading;
  reading = (async () => {
    try {
      const s = await api.voiceStatus();
      if (isStatus(s)) takeStatus(s);
      else useVoiceStatus.setState({ loaded: true, ...(useVoiceStatus.getState().status ? {} : { why: t("voice.unread") }) });
    } catch (e) {
      useVoiceStatus.setState({ why: reasonOf(e, t("voice.unread")), loaded: true });
    } finally {
      reading = null;
    }
  })();
  return reading;
}

/** Stores a choice; a refusal throws with the daemon's reason. */
export async function chooseVoice(body: VoiceBody): Promise<void> {
  takeStatus(await api.setVoice(body));
}

/** Starts the download of one side, at the size the person was shown. */
export async function installSide(side: VoiceDirection, size_mb: number): Promise<void> {
  takeStatus(await api.installVoice({ side, size_mb }));
}

/** Cancels a running download of one side, else removes its files. */
export async function removeSide(side: VoiceDirection): Promise<void> {
  takeStatus(await api.removeVoice(side));
}

// ---------- a session's moments ----------

const listeners = new Set<(note: VoiceNote) => void>();

/** Hears every `voice_session` moment until the returned function is called. */
export function onSessionNote(listen: (note: VoiceNote) => void): () => void {
  listeners.add(listen);
  return () => void listeners.delete(listen);
}

const live = new Set<(status: LiveStatus) => void>();

/** Hears of every change in the files a window hears and speaks with by itself (ADR 0112). */
export function onLiveStatus(listen: (status: LiveStatus) => void): () => void {
  live.add(listen);
  return () => void live.delete(listen);
}

/** The window's event stream hands the voice its two events here (main/store.ts, lumen/small/Small.tsx). */
export function voiceEvent(e: AppEvent): void {
  if (e.type === "voice") {
    if (e.voice) takeStatus(e.voice);
    if (e.live) for (const listen of [...live]) listen(e.live);
  } else if (e.type === "voice_session" && e.session) for (const listen of [...listeners]) listen(e.session);
}

/** For tests. */
export function resetVoiceStatus(): void {
  reading = null;
  useVoiceStatus.setState({ status: null, why: "", loaded: false });
  listeners.clear();
  live.clear();
}
