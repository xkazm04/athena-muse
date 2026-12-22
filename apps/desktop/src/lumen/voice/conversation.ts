// Conversation on the ChatGPT plan (ADR 0096): when hearing or speaking is `chatgpt`, nothing goes to OpenAI
// until the person turns conversation on, here, in this window; it is off again at each start. While it is
// on, holding to talk hears through a ChatGPT session and her replies are read by ChatGPT's voice, a speak
// session kept open so the first line does not wait 2.5 to 4 s for one to open. What it costs is said beside
// the switch: no added price on the plan, its voice use counts against the plan, and the sound goes to OpenAI.

import { create } from "zustand";

export interface ConversationState {
  on: boolean;
}

export const useConversation = create<ConversationState>()(() => ({ on: false }));

const listeners = new Set<(on: boolean) => void>();

/** Hears each switch (the reader opens or ends its session). */
export function onConversation(listen: (on: boolean) => void): () => void {
  listeners.add(listen);
  return () => void listeners.delete(listen);
}

export function setConversation(on: boolean): void {
  if (useConversation.getState().on === on) return;
  useConversation.setState({ on });
  for (const listen of [...listeners]) listen(on);
}

/** Whether either side is on the ChatGPT plan, so the switch is offered at all. */
export function chatgptChosen(status: { hear: { engine: string }; speak: { engine: string } } | null): boolean {
  return !!status && (status.hear.engine === "chatgpt" || status.speak.engine === "chatgpt");
}

/** For tests: off, nobody listening. */
export function resetConversation(): void {
  useConversation.setState({ on: false });
}
