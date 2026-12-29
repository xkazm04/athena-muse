// What she and the app wear right now: the person's choices as they are kept. What is only tried on lies over them
// and never comes through here (tried.ts).

import { useShallow } from "zustand/react/shallow";
import { useMain } from "../../main/store";
import { useStand } from "../athenas/shelf";
import { resolvePrefs, useClockTurn, useLocalPrefs, type LumenPrefs } from "../prefs";

/** The choices, and the same object until one of them is another one: settings that come back as they were chosen
 *  draw nothing again. `form` is the one who was chosen, also while somebody else has to stand there for her
 *  (lumen/athenas/known.ts, `standOf`): whoever wears her is drawn again when that changes. */
export function useKept(): LumenPrefs {
  useClockTurn();
  const local = useLocalPrefs((s) => s.local);
  const session = useLocalPrefs((s) => s.session);
  const kept = useMain(useShallow((s) => resolvePrefs(s.settings, local, session)));
  useStand(kept.form);
  return kept;
}

/** Their clock decides the light. */
export function useByClock(): boolean {
  const chosen = useLocalPrefs((s) => s.session.palette !== undefined);
  return useMain((s) => s.settings?.look?.light_by === "clock") && !chosen;
}
