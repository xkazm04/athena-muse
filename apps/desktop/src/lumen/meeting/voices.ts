// The five voices of the meeting: the ones the app's own speaking has too (`GET /voice`), by their ids.

import type { MessageKey } from "../locale/t";
import type { VoiceId } from "./types";

export interface VoiceInfo {
  id: VoiceId;
  name: MessageKey;
  accent: MessageKey;
}

export const FIRST_VOICE: VoiceId = "af_heart";

export const VOICES: readonly VoiceInfo[] = [
  { id: "af_heart", name: "meet.voice.af_heart", accent: "meet.voice.american" },
  { id: "af_bella", name: "meet.voice.af_bella", accent: "meet.voice.american" },
  { id: "bf_emma", name: "meet.voice.bf_emma", accent: "meet.voice.british" },
  { id: "am_michael", name: "meet.voice.am_michael", accent: "meet.voice.american" },
  { id: "bm_george", name: "meet.voice.bm_george", accent: "meet.voice.british" },
];

export const isVoice = (v: unknown): v is VoiceId => VOICES.some((x) => x.id === v);
