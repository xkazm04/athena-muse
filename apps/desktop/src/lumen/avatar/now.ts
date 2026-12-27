// What she and the app wear right now: the person's choices, with what they are only trying on over them.

import { useMain } from "../../main/store";
import { resolvePrefs, useLocalPrefs, useTrying, type LumenPrefs } from "../prefs";

export interface Now {
  /** As they are kept. */
  kept: LumenPrefs;
  /** As the window shows them. */
  seen: LumenPrefs;
  /** Their clock decides the light. */
  byClock: boolean;
}

export function useNow(): Now {
  const settings = useMain((s) => s.settings);
  const { local, session } = useLocalPrefs();
  const kept = resolvePrefs(settings, local, session);
  return { kept, seen: { ...kept, ...useTrying() }, byClock: settings?.look?.light_by === "clock" && session.palette === undefined };
}
