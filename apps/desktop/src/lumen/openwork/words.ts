// The onboarding's fixed lines in the reader's language. The daemon writes them in English inside the
// build-up's plan, as a model writes its own; each one the catalog holds under "openwork.onboard." is
// found by its English and said through t(). What was read from the folder (a feature's name, a command,
// a file) stays as it was written.

import type { BuildUp, BuildUpPlan, PlanPart, Question } from "../../lib/contract";
import { onboards } from "../journey/rules";
import { openwork } from "../locale/en.openwork";
import { t, type MessageKey } from "../locale/t";

const FIXED = new Map<string, MessageKey>(
  Object.entries(openwork)
    .filter(([key, words]) => key.startsWith("openwork.onboard.") && typeof words === "string")
    .map(([key, words]) => [words as string, key as MessageKey]),
);

export const fixed = (text: string): string => {
  const key = FIXED.get(text);
  return key ? t(key) : text;
};

const maybe = (text: string | undefined) => (text === undefined ? undefined : fixed(text));

function question(q: Question): Question {
  return {
    ...q,
    ask: fixed(q.ask),
    short: maybe(q.short),
    why: fixed(q.why),
    because: fixed(q.because),
    options: q.options.map((o) => ({
      ...o,
      label: fixed(o.label),
      detail: maybe(o.detail),
      changes: o.changes?.map((c) => ({ ...c, label: maybe(c.label) })),
    })),
  };
}

const part = <P extends PlanPart>(p: P): P => ({ ...p, label: fixed(p.label) });

const plan = (p: BuildUpPlan): BuildUpPlan => ({
  ...p,
  questions: p.questions.map(question),
  parts: p.parts.map(part),
  gates: p.gates.map(fixed),
  done: p.done.map(fixed),
});

/** The build-up of a folder's onboarding, or of an idea that gets one, as it is read; any other, as it is. */
export function wordedBuildUp(b: BuildUp): BuildUp {
  if (!onboards(b) || !b.plan) return b;
  const picture = b.picture;
  return {
    ...b,
    plan: plan(b.plan),
    blueprint: { ...b.blueprint, parts: b.blueprint.parts.map(part) },
    picture: picture && {
      ...picture,
      get: picture.get.map(fixed),
      when: maybe(picture.when),
      does: picture.does.map(fixed),
      decide: picture.decide.map(fixed),
      behind: picture.behind.map(fixed),
    },
  };
}
