// In her words the whole name of a project, set in bold, opens it (ADR 0189).

import { useCallback, type ReactNode } from "react";
import { useMain } from "../../main/store";
import { NamedContext } from "../../ui/Prose";
import { openProject } from "../places/parts";

/** The project so named; null when there is none, or when two share the name. */
function openNamed(words: string): (() => void) | null {
  const name = words.toLocaleLowerCase();
  const found = useMain.getState().spaces.filter((s) => s.name.toLocaleLowerCase() === name);
  return found.length === 1 ? () => openProject(found[0]!) : null;
}

export function Named({ children }: { children: ReactNode }) {
  const names = useMain((s) => s.spaces.map((x) => x.name).join("\n")); // a new name may be one she has said already
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const open = useCallback(openNamed, [names]);
  return <NamedContext.Provider value={open}>{children}</NamedContext.Provider>;
}
