// What she says and where she goes when the person asks to be taken through what something new touches. Her words are the ones
// she found it with; nothing is asked of a model. Pure.

import type { Lab, LabStep } from "../../../lib/contract";
import { t } from "../../locale/t";
import { wholeSentences } from "../../voice/readout";
import type { ImpactHow } from "../above/design";
import { calledIn, impactOf } from "../above/impact";

/** Reasons read aloud before the rest is only counted. */
const TOLD = 8;
/** The way through it as she tells it: what it comes to on all of the design, then each place with its reason, what cannot
 *  stay first, and at the end how many more there are and what she asks. One step for each sentence. */
export function tourOf(lab: Lab): { text: string; steps: LabStep[] } | null {
  const impact = impactOf(lab);
  if (!impact) return null;
  const order: readonly ImpactHow[] = ["clash", "changes", "again", "helps"];
  const hits = order.flatMap((how) => impact.hits.filter((h) => h.how === how));
  // where something has to be done, what only needs a look is counted
  const hard = hits.filter((h) => h.how === "clash" || h.how === "changes");
  const told = (hard.length ? hard : hits).slice(0, TOLD);
  const all: LabStep = { ids: [], near: "whole" };
  const parts: { words: string; step: LabStep }[] = [
    { words: impact.says, step: all },
    ...told.map((h) => ({ words: `${calledIn(lab, h.id) ?? ""}: ${h.why}`, step: { ids: [h.id], near: "near" } satisfies LabStep })),
    ...(hits.length > told.length ? [{ words: t("lab.wish.tour.more", { n: hits.length - told.length }), step: all }] : []),
    ...(impact.ask ? [{ words: impact.ask, step: all }] : []),
  ];
  let text = "";
  const steps: LabStep[] = [];
  for (const { words, step } of parts) {
    const said = words.trim();
    if (!said) continue;
    text = `${text} ${/[.!?…؟。]["'”’»)]*$/.test(said) ? said : `${said}.`}`.trim();
    // counted over all of it so far: where one sentence ends depends on what comes after it
    while (steps.length < wholeSentences(text).length) steps.push(step);
  }
  return { text, steps };
}
