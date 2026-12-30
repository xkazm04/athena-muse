// How a place is touched, told by its form and not by its colour alone: the mark at the end of the light, and in the line that
// counts them.

import type { ImpactHow } from "../../design";

export type Mark = ImpactHow | "new" | "on" | "by" | "found" | "said" | "pick" | "here";
const FORM: Record<Exclude<Mark, "here">, string> = {
  clash: "M2 2L10 10M10 2L2 10",
  changes: "M6 2.4a3.6 3.6 0 1 0 .01 0Z",
  again: "M6 2a4 4 0 1 0 .01 0Z",
  helps: "M1.8 7.6L6 3L10.2 7.6",
  new: "M6 1.4V10.6M1.4 6H10.6",
  on: "M2 6H10M6.5 2.5L10 6L6.5 9.5",
  by: "M10 6H2M5.5 2.5L2 6L5.5 9.5",
  found: "M6 2.4a3.6 3.6 0 1 0 .01 0Z",
  said: "M6 2.4a3.6 3.6 0 1 0 .01 0Z",
  pick: "M6 2.4a3.6 3.6 0 1 0 .01 0Z",
};
const FULL = new Set<Mark>(["changes", "found", "said", "pick"]);

export function MarkOf({ kind }: { kind: Mark }) {
  // where the person stands has the ring the land draws
  if (kind === "here") return null;
  return (
    <svg className="lm-ab-mark" data-mark={kind} viewBox="0 0 12 12" aria-hidden="true">
      <path d={FORM[kind]} data-full={FULL.has(kind) ? "" : undefined} />
    </svg>
  );
}
