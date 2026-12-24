// What a part's renderer needs beyond its block and value: the project, the report it stands on (or the
// reply she showed it in), and the moves the workspace offers. The Use stage provides it around each
// panel's body, column and record, so a renderer registered with `registerBlock(kind, ...)` reads it.

import { createContext, useContext } from "react";
import type { ReportView } from "../../lib/contract";

export interface PartScope {
  spaceId: string;
  /** Where the part stands: the project's report, or a reply of hers (ADR 0022). */
  on: "report" | "reply";
  /** The report it stands on, or the one on screen beside her reply. */
  view: ReportView | null;
  /** The panel it is drawn in, for threads from its figure to its records. */
  panelId: string;
  /** Read the report again (a verdict changed what a part counts). */
  reload: () => void;
  /** On a need's page, her words for it: a cap she set is said beside a total (use/totals.ts). */
  need?: string;
}

export const PartContext = createContext<PartScope | null>(null);

export function usePart(): PartScope {
  const scope = useContext(PartContext);
  if (!scope) throw new Error("a report part is drawn inside the Use stage");
  return scope;
}
