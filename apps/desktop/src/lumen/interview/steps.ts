// The questions of a build-up as steps of her talk (lumen/talk), and an answer of that talk as the daemon keeps it.
// Data to data: nothing here sends or draws.

import type { Answer, BuildUp, Question } from "../../lib/contract";
import { onboards, optionOf, questionsNow, answersOf } from "../journey/rules";
import { comma } from "../locale/format";
import { t } from "../locale/t";
import type { Given, Option, Step, Turn, Value } from "../talk";

/** Fewer places than this are no scale, but things to choose from; more do not fit on one line. */
const STOPS = [3, 9] as const;
/** So many words more than the option they picked, and they told something beside it. */
const BESIDE = 3;

/** This build-up is a talk. Work in a folder, a question with material to touch, and one that is signed are not. */
export const talks = (b: BuildUp | null | undefined): boolean =>
  !!b && b.state !== "signed" && !onboards(b) && !b.place && !b.plan?.questions.some((q) => q.material);

export const openQuestion = (b: BuildUp): Question | undefined => (b.plan && b.current ? b.plan.questions.find((q) => q.id === b.current) : undefined);

const isScale = (q: Question): boolean => q.kind === "scale" && q.options.length >= STOPS[0] && q.options.length <= STOPS[1] && !q.options.some((o) => o.locked);

const optionsOf = (q: Question): Option[] =>
  q.options.map((o) => ({
    id: o.value,
    title: o.label,
    ...(o.detail ? { sub: o.detail } : {}),
    ...(o.short ? { words: [o.short] } : {}),
    ...(o.locked ? { closed: o.locked } : {}),
    ...(o.required ? { always: true as const } : {}),
  }));

/** What she says before a question: what she understood of the words before it, or what she goes on with. */
function saysBefore(b: BuildUp, q: Question, again: boolean): string | undefined {
  if (again) {
    const line = b.carry.find((c) => c.question === q.id)?.line;
    return line ? t("interview.before", { line }) : undefined;
  }
  if (b.says) return b.says;
  const last = b.answers.find((a) => a.question === b.last?.question);
  const asked = last && b.plan?.questions.find((x) => x.id === last.question);
  if (!last || !asked || last.source !== "assumed" || !last.values.length) return undefined;
  return t("interview.goesOn", { what: last.values.map((v) => optionOf(asked, v)?.label ?? v).join(comma()) });
}

export function stepOf(b: BuildUp, q: Question, again = false): Step {
  const says = saysBefore(b, q, again);
  const base = {
    id: q.id,
    ...(says ? { says } : {}),
    ask: q.kind === "assume" && q.statement ? `${q.statement} ${q.ask}` : q.ask,
    why: q.because || q.why,
    changes: q.why,
    own: true,
    can: { later: false },
  };
  const [first] = q.suggest;
  if (q.kind === "words") return { ...base, answer: q.options.length ? { as: "one", options: optionsOf(q) } : { as: "words" } };
  if (q.kind === "assume" && first && q.options.length <= 2) {
    const other = q.options.find((o) => o.value !== first);
    return { ...base, answer: { as: "yes", yes: optionOf(q, first)?.label, ...(other ? { no: other.label } : { reason: "no" as const }), suggest: "yes" } };
  }
  if (q.kind === "multi") return { ...base, answer: { as: "several", options: optionsOf(q), suggest: q.suggest } };
  if (isScale(q)) {
    const at = q.options.findIndex((o) => o.value === first);
    const [from = q.options[0]!.label, to = q.options.at(-1)!.label] = q.ends ?? [];
    return { ...base, answer: { as: "scale", ends: [from, to], stops: q.options.length, names: q.options.map((o) => o.label), ...(at >= 0 ? { suggest: at } : {}) } };
  }
  return { ...base, answer: { as: "one", options: optionsOf(q), ...(first ? { suggest: first } : {}) } };
}

/** An answer that is kept already, as a turn of the talk. */
function givenOf(q: Question, step: Step, a: Answer): Given {
  const by = a.source === "athena" ? "her" : a.note ? "words" : "hand";
  const [v] = a.values;
  const words = a.note ? { text: a.note } : {};
  const value = ((): Value => {
    if (v === undefined) return a.note ? { as: "words", text: a.note } : { as: "open", how: a.source === "athena" ? "decide" : "unknown" };
    if (step.answer.as === "several") return { as: "several", ids: a.values };
    if (step.answer.as === "scale") return { as: "scale", at: q.options.findIndex((o) => o.value === v) };
    if (step.answer.as === "yes") return { as: "yes", yes: v === q.suggest[0] };
    return { as: "one", id: v };
  })();
  return { value, by, ...words };
}

/** What was said so far. `until`: only what came before this question. */
export function turnsOf(b: BuildUp, until?: string): Turn[] {
  if (!b.plan) return [];
  const out: Turn[] = [];
  for (const q of questionsNow(b.plan, answersOf(b))) {
    if (q.id === until) break;
    const a = b.answers.find((x) => x.question === q.id);
    if (!a) continue;
    const step = stepOf(b, q, true);
    out.push({ step, given: givenOf(q, step, a) });
  }
  return out;
}

/** What the daemon is asked to do with an answer. */
export type Act = { do: "pick"; values: string[] } | { do: "say"; text: string } | { do: "decide" } | { do: "assume" };

const count = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Their words hold more than the name of what they chose, so she reads them whole and nothing in them is lost. */
const tellsMore = (text: string | undefined, picked: readonly string[]): text is string =>
  !!text && (/\p{N}/u.test(text) && count(text) > 1 ? !picked.some((p) => p.includes(text)) : count(text) > count(picked.join(" ")) + BESIDE);

export function actOf(q: Question, { value, text }: Given): Act {
  const pick = (values: string[]): Act => {
    const titles = values.map((v) => optionOf(q, v)?.label ?? "");
    return tellsMore(text, titles) ? { do: "say", text } : { do: "pick", values };
  };
  switch (value.as) {
    case "words":
      return { do: "say", text: value.text };
    case "one":
      return pick([value.id]);
    case "several":
      return pick([...value.ids]);
    case "scale":
      return pick([q.options[value.at]!.value]);
    case "yes": {
      const other = q.options.find((o) => o.value !== q.suggest[0]);
      if (value.yes) return pick([q.suggest[0]!]);
      if (value.reason) return { do: "say", text: value.reason };
      return other ? pick([other.value]) : { do: "say", text: t("talk.no") };
    }
    case "open":
      return value.how === "decide" ? { do: "decide" } : { do: "assume" };
    default:
      return { do: "decide" };
  }
}
