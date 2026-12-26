// The build-up's rules as the window needs them (ADR 0080 §3): which questions apply, and what the
// blueprint would be for a set of answers. The daemon computes the blueprint it serves; the window uses
// the same rules only to preview an option before it is chosen (add, drop, change), never to decide.

import type {
  Answer,
  Blueprint,
  BlueprintPart,
  BuildUp,
  BuildUpChange,
  BuildUpPlan,
  Condition,
  PartChange,
  PlanPart,
  Question,
  QuestionOption,
} from "../../lib/contract";

/** Answers by question id, as option values (one but for multi). */
export type Answers = Record<string, string[]>;

export const answersOf = (b: BuildUp | null | undefined): Answers =>
  Object.fromEntries((b?.answers ?? []).map((a) => [a.question, a.values]));

export const answerTo = (b: BuildUp | null | undefined, question: string): Answer | undefined => b?.answers.find((a) => a.question === question);

/** A list holds when every condition does; one on an unanswered question does not. */
export function holds(conditions: readonly Condition[] | undefined, a: Answers): boolean {
  if (!conditions?.length) return true;
  return conditions.every((c) => {
    const v = a[c.question] ?? [];
    if (!v.length) return false;
    return c.op === "not" ? !v.includes(c.value) : v.includes(c.value);
  });
}

/** The questions that apply to these answers, in the plan's order. */
export const questionsNow = (plan: BuildUpPlan, a: Answers): Question[] => plan.questions.filter((q) => holds(q.when, a));

/** It sets up work in a folder: one that is there, or one its signature makes for an idea (ADR 0104). */
export const onboards = (b: BuildUp | null | undefined): boolean => !!(b?.adopts || b?.makes);

/**
 * The questions "n of m" counts. A folder's onboarding counts a follow-up from the start when the question
 * it follows is suggested that way (the consent after "no sandbox"), so the total does not grow by one on
 * the way; the person's own answer still decides.
 */
export const counted = (plan: BuildUpPlan, a: Answers, onboarding: boolean): Question[] =>
  questionsNow(plan, onboarding ? { ...Object.fromEntries(plan.questions.map((q) => [q.id, q.suggest])), ...a } : a);

/** Drops the answers whose question no longer applies, until nothing changes (a pruned answer may prune another). */
export function pruned(plan: BuildUpPlan, a: Answers): Answers {
  let out = { ...a };
  for (let pass = 0; pass < plan.questions.length; pass++) {
    const keep = Object.fromEntries(Object.entries(out).filter(([id]) => {
      const q = plan.questions.find((x) => x.id === id);
      return !q || holds(q.when, out);
    }));
    if (Object.keys(keep).length === Object.keys(out).length) return keep;
    out = keep;
  }
  return out;
}

export const optionOf = (q: Question, v: string): QuestionOption | undefined => q.options.find((o) => o.value === v);

/** An option's short words, else its label, else the value itself. */
export const optionLabel = (q: Question, v: string): string => {
  const o = optionOf(q, v);
  return o?.short || o?.label || v;
};

/** What the parts rules give for these answers: the parts that are on, each with the changes chosen options made. */
export function evaluate(plan: BuildUpPlan, answers: Answers): Map<string, PlanPart> {
  const a = pruned(plan, answers);
  const added = new Set(plan.questions.flatMap((q) => q.options.flatMap((o) => o.adds ?? [])));
  const on = new Map<string, PlanPart>();
  for (const p of plan.parts) if (p.when ? holds(p.when, a) : !added.has(p.id)) on.set(p.id, p);
  const byId = new Map(plan.parts.map((p) => [p.id, p]));
  for (const q of questionsNow(plan, a)) {
    for (const v of a[q.id] ?? []) {
      const o = optionOf(q, v);
      if (!o || o.locked) continue;
      for (const id of o.adds ?? []) {
        const p = byId.get(id);
        if (p) on.set(id, on.get(id) ?? p);
      }
      for (const id of o.drops ?? []) on.delete(id);
      for (const c of o.changes ?? []) {
        const p = on.get(c.part);
        if (p) on.set(c.part, applyChange(p, c));
      }
    }
  }
  // the plan's order, so a part keeps its place whatever answer brought it
  return new Map(plan.parts.filter((p) => on.has(p.id)).map((p) => [p.id, on.get(p.id)!]));
}

function applyChange(p: PlanPart, c: PartChange): PlanPart {
  return {
    ...p,
    ...(c.label !== undefined ? { label: c.label } : {}),
    ...(c.detail !== undefined ? { detail: c.detail } : {}),
    ...(c.gate !== undefined ? { gate: c.gate } : {}),
    ...(c.layout ? { layout: { ...p.layout, ...c.layout } } : {}),
  };
}

const sig = (p: PlanPart) => [p.label, p.detail ?? "", p.gate ? "g" : "", JSON.stringify(p.layout ?? {})].join("|");

/** A part on screen: as served, or as an option would leave it (`pv`), or on its way out (`gone`). */
export interface ShownPart extends BlueprintPart {
  pv?: "add" | "del" | "chg";
}

export interface Shown {
  parts: ShownPart[];
  links: Blueprint["links"];
  /** An option is being previewed. */
  preview: boolean;
}

/** The served blueprint. */
export const served = (b: BuildUp): Shown => ({ parts: b.blueprint.parts, links: b.blueprint.links, preview: false });

/**
 * What each option would change, as the daemon sends it while a build-up asks (the engine track's
 * addition to ADR 0080: `BuildUp.previews`, question id to option value to change). Mirrored here by name
 * until the contract on this branch carries it.
 */
export type OptionPreviews = Record<string, Record<string, BuildUpChange>>;
export const previewsOf = (b: BuildUp): OptionPreviews | undefined => (b as BuildUp & { previews?: OptionPreviews }).previews;

/** A part the preview brings in, dashed, where the plan puts it among the others. */
function placeNew(parts: ShownPart[], plan: BuildUpPlan, p: PlanPart): void {
  const at = plan.parts.findIndex((x) => x.id === p.id);
  const after = parts.findIndex((x) => plan.parts.findIndex((y) => y.id === x.id) > at);
  const part: ShownPart = { ...p, state: "ghost", pv: "add" };
  if (after < 0) parts.push(part);
  else parts.splice(after, 0, part);
}

/**
 * The served blueprint as `values` for `question` would leave it: parts it adds come in dashed (`add`),
 * parts it drops stay, marked (`del`), parts it changes are marked (`chg`). The daemon's own preview of
 * the option is used when it sent one; a selection it cannot have previewed (a set of choices in
 * progress, or no previews served) is read with the plan's own rules, so a preview never claims more
 * than the rules give.
 */
export function previewed(b: BuildUp, question: string, values: string[]): Shown {
  const plan = b.plan;
  if (!plan) return served(b);
  const q = plan.questions.find((x) => x.id === question);
  const change = q && q.kind !== "multi" && values.length === 1 ? previewsOf(b)?.[question]?.[values[0]!] : undefined;
  if (change) {
    const drop = new Set(change.dropped);
    const chg = new Set(change.changed);
    const parts: ShownPart[] = b.blueprint.parts.map((p) => (drop.has(p.id) ? { ...p, pv: "del" as const } : chg.has(p.id) ? { ...p, pv: "chg" as const } : p));
    const have = new Set(parts.filter((p) => p.state !== "ghost").map((p) => p.id));
    for (const id of change.added) {
      if (have.has(id)) continue;
      const p = plan.parts.find((x) => x.id === id);
      if (!p) continue;
      const i = parts.findIndex((x) => x.id === id);
      if (i >= 0) parts.splice(i, 1);
      placeNew(parts, plan, p);
    }
    return { parts, links: b.blueprint.links, preview: true };
  }
  const a = answersOf(b);
  const now = evaluate(plan, a);
  const next = evaluate(plan, { ...a, [question]: values });
  const parts: ShownPart[] = b.blueprint.parts.map((p) => {
    if (now.has(p.id) && !next.has(p.id)) return { ...p, pv: "del" as const };
    const n = next.get(p.id);
    const was = now.get(p.id);
    if (n && was && sig(n) !== sig(was)) return { ...p, ...n, state: p.state, pv: "chg" as const };
    return p;
  });
  const have = new Set(parts.map((p) => p.id));
  for (const [id, p] of next) if (!have.has(id) && !now.has(id)) placeNew(parts, plan, p);
  return { parts, links: b.blueprint.links, preview: true };
}

/** What a preview adds, drops and changes, by role, for the picture's facets and the panel's line. */
export function diffOf(shown: Shown): { add: ShownPart[]; del: ShownPart[]; chg: ShownPart[] } {
  return {
    add: shown.parts.filter((p) => p.pv === "add"),
    del: shown.parts.filter((p) => p.pv === "del"),
    chg: shown.parts.filter((p) => p.pv === "chg"),
  };
}

/** The question on screen: the daemon's `current`, else the first that applies and is unanswered. */
export function currentQuestion(b: BuildUp): Question | null {
  const plan = b.plan;
  if (!plan) return null;
  const a = answersOf(b);
  if (b.current) {
    const q = plan.questions.find((x) => x.id === b.current);
    if (q) return q;
  }
  return questionsNow(plan, a).find((q) => !(q.id in a)) ?? null;
}

/** Toggles a value in a multi answer; a required option never leaves. */
export function toggled(q: Question, list: readonly string[], v: string): string[] {
  if (optionOf(q, v)?.required) return [...list];
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

/** A multi answer always carries its required options. */
export const withRequired = (q: Question, list: readonly string[]): string[] => [
  ...new Set([...q.options.filter((o) => o.required).map((o) => o.value), ...list]),
];

/** The same answer, whatever the order. */
export const sameValues = (a: readonly string[] | undefined, b: readonly string[] | undefined): boolean =>
  JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...(b ?? [])].sort());

/** How well she understands the project, if the daemon has not said: weighted answers over the questions that apply. */
export function understanding(b: BuildUp): number {
  if (b.picture) return b.picture.understanding;
  const plan = b.plan;
  if (!plan) return 0;
  const qs = questionsNow(plan, answersOf(b));
  const w = { you: 1, note: 1, memory: 1, athena: 0.85, assumed: 0.55 } as const;
  const got = qs.reduce((s, q) => s + (w[answerTo(b, q.id)?.source ?? "you"] * (answerTo(b, q.id) ? 1 : 0)), 0);
  return Math.round(12 + (88 * got) / Math.max(1, qs.length));
}
