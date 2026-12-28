// What she says about the ground, in a sentence: the same words are read at the bottom of it and heard by a screen reader.

import { t } from "../../../locale/t";
import type { Would } from "../would";

/** What an answer would do. */
export function wouldSay(would: Would): string {
  const n = { areas: would.areas.length, adds: would.adds.length, changes: would.changes.size, moves: would.moves.size, outs: would.outs.size, clashes: would.clashes.length, again: would.again.length };
  const said = (Object.keys(n) as (keyof typeof n)[]).flatMap((k) => (n[k] ? [t(`lab.says.would.${k}`, { n: n[k] })] : []));
  return said.length ? said.join(" ") : t("lab.says.would.none");
}
