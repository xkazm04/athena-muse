// A signed `twin_add` leads to the twin it made: once its receipt was seen and the sheet is closed, its setup opens in
// the project. A card set aside, declined or refused leads nowhere.

import { useEffect } from "react";
import { useMain } from "../../main/store";
import { useSheet } from "../shell/state";
import { openSetup } from "./converse";

export function useTwinAdded(): void {
  useEffect(() => {
    /** The proposals that stood on the sheet, each with its project: once signed, a card waits no longer. */
    const proposed = new Map<string, string>();
    return useSheet.subscribe((now, was) => {
      for (const c of useMain.getState().waiting) if (c.action === "twin_add") proposed.set(c.id, c.space_id);
      if (now.open || !was.open || !was.at) return;
      const run = was.runs[was.at];
      const space = proposed.get(was.at);
      if (space && run?.how === "sign" && run.status === "done") void openSetup(space);
    });
  }, []);
}
