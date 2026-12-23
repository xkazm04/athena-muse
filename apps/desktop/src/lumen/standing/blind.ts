// The daemon's word that a schedule may have stopped working (`routines.fetch.blind`): it used to list items
// and its last runs saw none. It is on the run's note; a skip after it says nothing about the page, so the
// last run that worked is read then.

import type { Phrase, Routine } from "../../lib/contract";
import { said } from "../locale/said";

const BLIND = "routines.fetch.blind";

export function blindOf(routine: Routine): string {
  const run = routine.last_run?.outcome === "skipped" ? routine.last_success : routine.last_run;
  const sentences = run?.note_code?.values.sentences;
  const all = Array.isArray(sentences) ? (sentences as Phrase[]) : [run?.note_code];
  const found = all.find((p) => p?.code === BLIND);
  return found ? said(run?.note ?? "", found) : "";
}
