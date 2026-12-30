// A scripted engine for tests and the browser walk, never for the product: it answers the build-up
// routes from a golden plan, with the part rules of ADR 0080 §3 (rules.ts), the way the engine track's
// scripted engine will. Everything it serves is labelled simulated.

import type {
  Answer,
  AnswerBody,
  AnswerSource,
  BlueprintLink,
  BlueprintPart,
  BuildUp,
  BuildUpAbandoned,
  BuildUpChange,
  BuildUpEvent,
  BuildUpPlan,
  BuildUpSigned,
  NewBuildUpBody,
  PartState,
  Question,
  WorkspaceSpec,
} from "../../../lib/contract";
import { answersOf, evaluate, pruned, questionsNow } from "../rules";
import { GOLDEN, SENTENCES } from "./golden";

const AT = "2026-12-21T09:00:00.000Z";

export class FakeError extends Error {
  constructor(
    readonly status: number,
    readonly error: string,
    readonly reason: string,
  ) {
    super(reason);
  }
}

export interface FakeOptions {
  plans?: readonly BuildUpPlan[];
  sentences?: readonly string[];
  /** The questions are a talk (lumen/interview). Without it the first one has something to touch, so the stage asks. */
  talk?: boolean;
  /** Words she narrates while she reads. */
  reading?: string;
}

/** The plan a sentence replays: the example it is, else the one whose words it shares most. */
export function planFor(sentence: string, plans: readonly BuildUpPlan[] = GOLDEN, sentences: readonly string[] = SENTENCES): BuildUpPlan {
  const i = sentences.indexOf(sentence.trim());
  if (i >= 0 && plans[i]) return plans[i];
  const words = new Set(sentence.toLowerCase().split(/\W+/).filter((w) => w.length > 3));
  let best = 0;
  let score = -1;
  plans.forEach((p, n) => {
    const s = `${p.request} ${p.title} ${sentences[n] ?? ""}`.toLowerCase().split(/\W+/).filter((w) => words.has(w)).length;
    if (s > score) [best, score] = [n, s];
  });
  return plans[best]!;
}

export class FakeEngine {
  private readonly all = new Map<string, BuildUp>();
  private readonly specs = new Map<string, WorkspaceSpec>();
  private n = 0;
  private turns = 0;
  constructor(private readonly opts: FakeOptions = {}) {}

  /** As the daemon lists them: the ones not signed, the last touched first. */
  list(): BuildUp[] {
    return [...this.all.values()]
      .reverse()
      .filter((b) => b.state !== "signed")
      .sort((a, b) => b.updated.localeCompare(a.updated));
  }

  abandon(id: string): BuildUpAbandoned {
    if (this.get(id).state === "signed") throw new FakeError(400, "bad_request", "this build-up is signed: it is how the project was made");
    this.all.delete(id);
    return { id, abandoned: true };
  }

  workspace(spaceId: string): WorkspaceSpec {
    const spec = this.specs.get(spaceId);
    if (!spec) throw new FakeError(404, "unknown_ref", "this project was not built up from a sentence, so it has no workspace spec");
    return spec;
  }

  private open(id: string): BuildUp {
    const b = this.get(id);
    if (b.state === "signed") throw new FakeError(400, "bad_request", "this build-up is signed; grow the project to change it");
    return b;
  }

  get(id: string): BuildUp {
    const b = this.all.get(id);
    if (!b) throw new FakeError(404, "not_found", "No such build-up.");
    return b;
  }

  /** One she has read already, with its questions on the stage. */
  read(sentence: string): BuildUp {
    const { id } = this.start({ sentence });
    this.say(id, {});
    return this.get(id);
  }

  start(body: NewBuildUpBody): BuildUp {
    const id = `bld_fake${++this.n}`;
    const b: BuildUp = {
      id,
      sentence: body.sentence,
      state: "reading",
      rev: 1,
      answers: [],
      blueprint: { parts: [], links: [] },
      carry: [],
      ...(body.grows ? { grows: body.grows } : {}),
      engine: "claude_code",
      simulated: true,
      created: AT,
      updated: AT,
    };
    this.all.set(id, b);
    return b;
  }

  /** The say stream: the plan read from the sentence, own words taken as an answer, or a correction. */
  say(id: string, body: { question?: string; text?: string; profile?: BuildUpPlan["profile"] }): BuildUpEvent[] {
    let b = this.open(id);
    const turn = `turn_fake${++this.turns}`;
    let seq = 0;
    const ev: BuildUpEvent[] = [{ type: "start", turn_id: turn, engine: b.engine, simulated: true, seq: ++seq }];
    const words = (s: string) => s.split(/(?<= )/).forEach((delta) => ev.push({ type: "text", delta, turn_id: turn, seq: ++seq }));
    if (!b.plan) {
      const read = planFor(b.sentence, this.opts.plans, this.opts.sentences);
      const plan = this.opts.talk ? read : { ...read, questions: read.questions.map((q, i) => (i ? q : { ...q, material: q.material ?? { items: [] } })) };
      words(this.opts.reading ?? `I can already picture part of it. ${plan.questions.length} questions fill in the rest; hover an option to preview it.`);
      b = this.put({ ...b, plan }, null);
    } else if (body.question && body.text) {
      const q = this.question(b, body.question);
      words(`I read that as ${q.options.find((o) => o.value === q.suggest[0])?.label ?? q.suggest[0]}, and keep your words with it.`);
      b = this.answered(b, q, q.suggest, "note", { note: body.text });
    } else if (body.profile) {
      words("I read it again with that correction, and kept the answers that still fit.");
      b = this.put({ ...b, plan: { ...b.plan, profile: body.profile } }, null);
    } else if (body.text) {
      words("Noted. I keep reading it that way.");
      b = this.put({ ...b }, null);
    }
    ev.push({ type: "buildup", buildup: b, turn_id: turn, seq: ++seq });
    ev.push({ type: "done", turn_id: turn, waiting: false, seq: ++seq });
    return ev;
  }

  answer(id: string, question: string, body: AnswerBody): BuildUp {
    const b = this.open(id);
    const q = this.question(b, question);
    return this.answered(b, q, body.values, "you", body.note ? { note: body.note, payload: body.payload } : { payload: body.payload });
  }

  decide(id: string, question: string): BuildUp {
    const b = this.open(id);
    const q = this.question(b, question);
    return this.answered(b, q, q.suggest, "athena", {});
  }

  notSure(id: string, question: string): BuildUp {
    const b = this.open(id);
    const q = this.question(b, question);
    return this.answered(b, q, q.suggest, "assumed", {});
  }

  rest(id: string): BuildUp {
    let b = this.open(id);
    for (;;) {
      const q = this.next(b);
      if (!q) return b;
      b = this.answered(b, q, q.suggest, "athena", {});
    }
  }

  sign(id: string, rev: number, twin?: false): BuildUpSigned {
    const b = this.get(id);
    if (!b.signature || b.state !== "ready") throw new FakeError(409, "conflict", "Nothing is ready to sign.");
    if (rev !== b.rev) throw new FakeError(409, "review_stale", "The build-up changed since you read it.");
    const space_id = b.grows ?? `sp_fake${this.n}`;
    const signed: BuildUp = { ...b, state: "signed", space_id, rev: b.rev + 1, updated: AT };
    this.all.set(id, signed);
    const plan = b.plan!;
    const workspace: WorkspaceSpec = {
      space_id,
      buildup_id: id,
      signed: AT,
      title: plan.title,
      intake: plan.intake,
      archetype: plan.archetype,
      blueprint: signed.blueprint,
      grants: b.signature.grants,
      gates: plan.gates,
      locks: plan.locks,
      develop: plan.develop,
      carry: signed.carry,
      done: plan.done,
    };
    this.specs.set(space_id, workspace);
    return {
      buildup: signed,
      space: { id: space_id, name: plan.title, brief: b.sentence, apps: [], hue: 210, created: AT, updated: AT, counts: { episodes: 0, facts: 0 }, built_up: true },
      workspace,
      // the twin its paper proposes is made with it, unless the person left it out
      ...(plan.twin && twin !== false ? { twin: `twn_fake${this.n}` } : {}),
    };
  }

  // ---------- the rules ----------

  private question(b: BuildUp, id: string): Question {
    const q = b.plan?.questions.find((x) => x.id === id);
    if (!q) throw new FakeError(404, "not_found", "No such question.");
    return q;
  }

  private next(b: BuildUp): Question | null {
    const a = answersOf(b);
    return b.plan ? (questionsNow(b.plan, a).find((q) => !(q.id in a)) ?? null) : null;
  }

  private answered(b: BuildUp, q: Question, values: string[], source: AnswerSource, extra: Pick<Answer, "note" | "payload">): BuildUp {
    const plan = b.plan!;
    const before = new Set(b.blueprint.parts.filter((p) => p.state !== "ghost").map((p) => p.id));
    const had = answersOf(b);
    const mine: Answer = { question: q.id, values: [...values], source, at: AT, ...(extra.note ? { note: extra.note } : {}), ...(extra.payload ? { payload: extra.payload } : {}) };
    const list = [...b.answers.filter((a) => a.question !== q.id), mine];
    const keep = pruned(plan, Object.fromEntries(list.map((a) => [a.question, a.values])));
    const answers = plan.questions.map((x) => list.find((a) => a.question === x.id && x.id in keep)).filter((a): a is Answer => !!a);
    const gone = Object.keys(had).filter((k) => k !== q.id && !(k in keep));
    const next = this.put({ ...b, answers }, null);
    const after = new Set(next.blueprint.parts.filter((p) => p.state !== "ghost").map((p) => p.id));
    return this.put(next, {
      question: q.id,
      added: [...after].filter((x) => !before.has(x)),
      dropped: [...before].filter((x) => !after.has(x)),
      changed: [],
      pruned: gone,
    });
  }

  /** The build-up with everything derived from its plan and answers; one revision later. */
  private put(b: BuildUp, last: BuildUp["last"] | null): BuildUp {
    const plan = b.plan;
    if (!plan) return b;
    const a = answersOf(b);
    const on = evaluate(plan, a);
    const sourceOf = new Map<string, AnswerSource>();
    for (const ans of b.answers) {
      const q = plan.questions.find((x) => x.id === ans.question);
      for (const v of ans.values) for (const id of q?.options.find((o) => o.value === v)?.adds ?? []) sourceOf.set(id, ans.source);
    }
    const parts: BlueprintPart[] = [...on.values()].map((p) => {
      let state: PartState = "set";
      if (p.gate && p.role === "output") state = "needs_signature";
      else if (sourceOf.get(p.id) === "assumed") state = "assumed";
      return { ...p, state };
    });
    // the first sketch: what the outcome's suggestion would add, as question marks until it is answered
    const outcome = plan.questions.find((x) => x.module === "outcome");
    if (outcome && !(outcome.id in a)) {
      const ids = outcome.options.find((o) => o.value === outcome.suggest[0])?.adds ?? [];
      for (const p of plan.parts) if (ids.includes(p.id) && !on.has(p.id)) parts.push({ ...p, state: "ghost" });
      parts.sort((x, y) => plan.parts.findIndex((p) => p.id === x.id) - plan.parts.findIndex((p) => p.id === y.id));
    }
    const next = this.next({ ...b, answers: b.answers });
    const qs = questionsNow(plan, a);
    const got = qs.filter((q) => q.id in a).length;
    const sources = parts.filter((p) => p.role === "source" && p.state !== "ghost");
    const tiles = parts.filter((p) => p.role === "tile" && p.state !== "ghost");
    const outs = parts.filter((p) => p.role === "output");
    const ready = !next;
    const rev = b.rev + 1;
    const out: BuildUp = {
      ...b,
      rev,
      state: ready ? "ready" : "asking",
      ...(next ? { current: next.id } : { current: undefined }),
      blueprint: { parts, links: linksOf(parts) },
      picture: {
        need: plan.request,
        get: outs.filter((p) => p.state !== "ghost").map((p) => p.label),
        does: tiles.map((p) => p.label),
        decide: [...outs.filter((p) => p.gate).map((p) => p.label), ...plan.gates].filter((x, i, l) => l.indexOf(x) === i).slice(0, 4),
        behind: plan.locks,
        understanding: Math.round(12 + (88 * got) / Math.max(1, qs.length)),
      },
      carry: b.answers.filter((x) => x.note).map((x) => ({ question: x.question, line: x.note! })),
      updated: AT,
    };
    if (!next) delete out.current;
    if (last) out.last = last;
    else delete out.last;
    if (ready) {
      out.signature = {
        grants: sources.filter((p) => p.kind !== "you").map((p) => ({ part: p.id, label: p.label, kind: p.kind ?? "app", access: "read" as const })),
        checks: ["Read-only: nothing is written to these sources", "Nothing is sent without your signature"],
        assumptions: b.answers
          .filter((x) => x.source === "assumed")
          .map((x) => {
            const q = plan.questions.find((y) => y.id === x.question)!;
            return { question: x.question, line: `${q.short ?? q.ask}: ${x.values.map((v) => q.options.find((o) => o.value === v)?.label ?? v).join(", ")}` };
          }),
        gates: plan.gates,
        rev,
      };
    } else delete out.signature;
    // what each option would change, while the build-up asks (the engine track's `previews`)
    const previews: Record<string, Record<string, BuildUpChange>> = {};
    if (!ready) {
      const base = new Set(on.keys());
      for (const q of qs) {
        if (q.kind === "multi") continue;
        previews[q.id] = Object.fromEntries(
          q.options.map((o) => {
            const nx = evaluate(plan, { ...a, [q.id]: [o.value] });
            return [o.value, { question: q.id, added: [...nx.keys()].filter((x) => !base.has(x)), dropped: [...base].filter((x) => !nx.has(x)), changed: [], pruned: [] }];
          }),
        );
      }
    }
    const served = out as BuildUp & { previews?: typeof previews };
    if (ready) delete served.previews;
    else served.previews = previews;
    this.all.set(b.id, out);
    return out;
  }
}

/** Each source feeds a panel and each panel what you get, spread evenly: a plausible drawing, not a plan's. */
function linksOf(parts: BlueprintPart[]): BlueprintLink[] {
  const src = parts.filter((p) => p.role === "source");
  const tiles = parts.filter((p) => p.role === "tile");
  const outs = parts.filter((p) => p.role === "output");
  const links: BlueprintLink[] = [];
  if (tiles.length) {
    src.forEach((s, i) => links.push({ from: s.id, to: tiles[i % tiles.length]!.id, ...(s.state === "ghost" ? { state: "ghost" as const } : {}) }));
    if (outs.length) tiles.forEach((x, i) => links.push({ from: x.id, to: outs[Math.min(outs.length - 1, Math.floor((i * outs.length) / tiles.length))]!.id }));
  }
  return links;
}
