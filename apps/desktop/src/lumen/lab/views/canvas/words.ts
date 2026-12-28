// What she says about the ground, in a sentence: the same words are read at the bottom of it and heard by a screen reader.

import type { Lab, LabAsk } from "../../../../lib/contract";
import { andList, comma } from "../../../locale/format";
import { isolated, t } from "../../../locale/t";
import { nameOf } from "../../model";
import type { Would } from "../would";

/** What an answer would do. */
export function wouldSay(would: Would): string {
  const n = { areas: would.areas.length, adds: would.adds.length, changes: would.changes.size, moves: would.moves.size, outs: would.outs.size, clashes: would.clashes.length, again: would.again.length };
  const said = (Object.keys(n) as (keyof typeof n)[]).flatMap((k) => (n[k] ? [t(`lab.says.would.${k}`, { n: n[k] })] : []));
  for (const k of would.also) said.push(t(`lab.says.would.${k}`));
  return said.length ? said.join(" ") : t("lab.says.would.none");
}

/** Names said one after the other before the rest is a number. */
const NAMED = 4;
/** Things by their names; of many the first ones and how many more. */
export function namesSay(lab: Lab, ids: readonly string[]): string {
  const names = ids.flatMap((id) => nameOf(lab, id) ?? []).map(isolated);
  return names.length <= NAMED + 1 ? andList(names) : `${names.slice(0, NAMED).join(comma())} ${t("lab.says.more", { n: names.length - NAMED })}`;
}

/** What is to be heard of the ground: what her question touches, what she would do all in all, and what she did by herself
 *  (`made`). What the person's own step brought is said by the stage. */
export function heardOf(lab: Lab, { offered, ask, made }: { offered: Would | null; ask: LabAsk | null; made: readonly string[] }): string {
  const [did, touches] = [namesSay(lab, made), ask ? namesSay(lab, ask.touches) : ""];
  return [did && t("lab.says.heard.made", { names: did }), offered ? t("lab.says.heard.offer", { what: wouldSay(offered) }) : touches && t("lab.says.heard.asks", { names: touches })].filter(Boolean).join(" ");
}
