// Test and walk fixture, not product data: golden path 4 (onsite-shortlist, the sort intake, a matrix
// blueprint) with its criteria question drawn by the sort kind. The cards, their reasons, the fairness
// rules and the evidence pairs are ported from the prototype's fictional hiring example (Forma). The
// golden options, values and adds are untouched, so the part rules still hold.

import type { BuildUpPlan, Question } from "../../../lib/contract";
import { GOLDEN } from "./golden";

const DETAIL: Record<string, string> = {
  systems: "Interfaces other teams rely on",
  code: "Tests that catch a regression",
  collab: "Works through disagreement",
  ownership: "Has run what they built",
};

const SHORT: Record<string, string> = { systems: "Systems", code: "Code", collab: "Teamwork", ownership: "Ownership" };

/** Athena's reason for where she put each card. */
const REASON: Record<string, string> = {
  systems: "Owns the billing API",
  code: "No QA before release",
  collab: "Five teams call it",
  ownership: "On-call from month 6",
};

export function sortPlan(): BuildUpPlan {
  const plan = JSON.parse(JSON.stringify(GOLDEN[3])) as BuildUpPlan;
  const q = plan.questions.find((x) => x.id === "criteria") as Question;
  q.kind = "sort";
  q.ask = "What matters for this role, and in what order?";
  q.why = "All five are read against this list, set before I read anyone. Order sets which gaps I ask first, never a score.";
  for (const o of q.options) {
    if (DETAIL[o.value]) o.detail = DETAIL[o.value];
    if (SHORT[o.value]) o.short = SHORT[o.value];
  }
  q.material = {
    items: q.options.filter((o) => !o.locked).map((o) => ({ id: o.value, label: o.label, detail: REASON[o.value] ?? "" })),
    buckets: ["must", "nice", "off"],
    extra: {
      suggest: { must: ["systems", "code"], nice: ["collab"], off: ["ownership"] },
      never: [
        { label: "Rank the people", why: "I organize; you decide" },
        { label: "Age, photo or school", why: "Never read or shown" },
        { label: "Culture fit", why: "Name the behaviour" },
      ],
      pairs: { systems: ["work", "notes"], code: ["work"], collab: ["notes"], ownership: ["refs", "notes"] },
    },
  };
  return plan;
}
