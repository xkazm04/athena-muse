// What she answers at home (ADR 0117): a sheet that hangs from the line under her, in place of what hangs there. It
// stays until it is put away; what she answers in a project waits in that project.

import { useEffect } from "react";
import { create } from "zustand";
import { typingIn } from "../../ui/keys";
import { t } from "../locale/t";
import { VoiceSlot } from "../shell/Voice";
import { useAway, useVoice } from "../shell/words";

/** The last reply that was put away, or left behind when home was left. */
const usePutAway = create<{ seq: number }>()(() => ({ seq: 0 }));
const putAway = () => usePutAway.setState({ seq: useVoice.getState().seq });

/** Words of hers that belong here stand, and were not put away. */
export function useReplyHere(): boolean {
  const away = useAway();
  const some = useVoice((s) => s.full !== "" || s.you !== null);
  const seq = useVoice((s) => s.seq);
  const gone = usePutAway((s) => s.seq);
  // what was said on another page before is not said again here
  useEffect(() => {
    if (!useVoice.getState().speaking) putAway();
    return putAway;
  }, []);
  return some && !away && seq !== gone;
}

export function Reply() {
  // Escape puts it away, once the keyboard's owner (shell/keys.ts) has stepped back nothing
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !typingIn(e.target)) putAway();
    };
    addEventListener("keydown", down);
    return () => removeEventListener("keydown", down);
  }, []);
  return (
    <section className="lm-hreply" aria-label={t("voice.bubble")}>
      <VoiceSlot />
      <button type="button" className="lm-hreply__x" aria-label={t("voice.hide")} title={t("voice.hide.title")} onClick={putAway}>
        <i aria-hidden="true" />
      </button>
    </section>
  );
}
