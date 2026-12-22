// The setup's voice adapter (ADR 0090, 3; ADR 0096): how the tone step reaches voice on this computer and on
// the ChatGPT plan, through lib/api.ts's voice functions and the one voice store (lumen/voice/status.ts).
//
// Talking and hearing are stored once, in the voice (ADR 0069): the tone step stores the tone, and the
// daemon's seam (`tone.set_voice`) writes speaking, the voice, the pace and what hears the person into the
// voice's own choice. Talking "text only" is speaking off, "summaries" and "talk with me" are speaking on
// (on this computer unless ChatGPT already speaks); hearing "on this computer" is `on_device`, "your ChatGPT
// plan" is `chatgpt`, "type only" is `off`. How much she says aloud, her delivery and the hold key stay the
// tone's own rows. Your computer's own speech service has no engine, so it is shown as planned.

import * as api from "../../lib/api";
import type { VoiceDirection } from "../../lib/contract";
import { t } from "../locale/t";
import { chooseVoice, installSide, loadVoice, removeSide, useVoiceStatus } from "../voice/status";

export type { VoiceBody, VoiceDirection, VoiceEngine, VoiceStatus } from "../../lib/contract";
export { loadVoice };
export { useVoiceStatus as useVoice };

export const installVoice = (side: VoiceDirection, size_mb: number) => installSide(side, size_mb);
export const cancelVoice = (side: VoiceDirection) => removeSide(side);

/** The side's state in words, or "" when it is ready to use. */
export function sideWhy(side: VoiceDirection): string {
  const { status, why } = useVoiceStatus.getState();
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
  const before = useVoiceStatus.getState().status;
  const differs = !!before && ((!!voice && voice !== before.voice) || rate !== before.rate);
  if (differs) await chooseVoice({ ...(voice ? { voice } : {}), rate });
  try {
    return await api.say(text, signal);
  } finally {
    if (differs && before) await chooseVoice({ ...(before.voice ? { voice: before.voice } : {}), rate: before.rate }).catch(() => undefined);
  }
}
