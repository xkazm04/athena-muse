// Her book (ADR 0024, ADR 0099): the conversation in one project (the active one unless the person picks
// another, or core), page by page, newest first; one layer down an exchange whole: what was asked, each
// step she took, her answer, what it took and what it cost (est.). Beside it what waits on the person
// there, what was decided, and what running her cost, month by month. An ask in the box below goes to the
// book's project, and the pages are read again when a turn ends there. `#athena/p3` opens page 3,
// `#athena/costs` the costs, `#athena/waiting` the signature sheet, `#athena/report` the project's report.

import { useEffect, useMemo, useRef, useState } from "react";
import type { LivePart } from "../../athena/store";
import * as api from "../../lib/api";
import { CORE, type Card, type GlobalSpend, type LedgerPage, type SpaceSummary, type Turn } from "../../lib/contract";
import { useMain } from "../../main/store";
import { exchangesOf, type Exchange } from "../../spread/model";
import { Prose } from "../../ui/Prose";
import { apartWords, billedFigure, callCost } from "../locale/cost";
import { said, titleOf } from "../locale/said";
import { isolated, t } from "../locale/t";
import { useAskHandler, usePrompts, useStageHead } from "../shell/api";
import { withRefs, usePending } from "../shell/Dock";
import { PanelGrid } from "../shell/Panel";
import { drill, focusPanel, openSheet, useLayers, type HeadSpec } from "../shell/state";
import type { PanelDef, StageProps } from "../shell/types";
import { byPerson, runTurn } from "../shell/turn";
import { ago, firstLine, stamp, usd, useRead } from "./load";
import { Fit, Whose } from "./parts";

/** The months of cost the book reads. */
export const COST_MONTHS = 6;
/** The calls the costs page lists. */
export const COST_CALLS = 50;

/** A step she took, in words. */
export function stepOf(p: LivePart, label: (cardId: string) => string | undefined): string {
  switch (p.kind) {
    case "text":
      return t("places.book.step.wrote");
    case "tool":
      return p.label;
    case "card": {
      const what = label(p.id);
      return what ? t("places.book.step.card.what", { what }) : t("places.book.step.card");
    }
    case "blocks":
      return t("places.book.step.parts", { n: p.shown.blocks.length });
    default:
      return t("places.book.step.unknown");
  }
}

/** Her answer's words: the text parts, in order. */
const answerOf = (parts: readonly LivePart[]): string =>
  parts
    .flatMap((p) => (p.kind === "text" ? [p.text] : []))
    .join("\n\n")
    .trim();

export function BookPlace({ step }: StageProps) {
  const active = useMain((s) => s.active);
  const spaces = useMain((s) => s.spaces);
  const navigate = useMain((s) => s.navigate);
  const [picked, setPicked] = useState<string | null>(null);
  const whose = picked ?? active;
  const project = spaces.find((s) => s.id === whose) ?? null;
  const ref = project?.id ?? CORE;
  const done = useMain((s) => (s.turnDone.space === ref ? s.turnDone.n : 0));
  const [turns, retryTurns, turnsStale] = useRead<Turn[]>(() => api.conversation(ref), `${ref}:${done}`, t("places.book.problem"));
  const xs = useMemo(() => (turns.state === "ready" ? exchangesOf(turns.data) : []), [turns]);
  const name = project?.name ?? t("places.core");

  const head = useMemo<HeadSpec>(() => ({ kicker: [t("places.book"), name], title: t("places.book.title", { name }) }), [name]);
  useStageHead(head);
  const prompts = useMemo(() => [{ label: t("places.book.prompt.last") }, { label: t("places.book.prompt.next") }], []);
  usePrompts(prompts);
  // an ask here goes to the book's project
  useAskHandler((words, refs) => {
    const q = withRefs(words, refs.map((r) => r.label));
    if (q) void runTurn(q, project?.id, { typed: true });
    return true;
  });

  // `#athena/<page>`: a page of the conversation, the costs, the signature sheet, or the report
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!step || handled.current === step) return;
    if (step === "costs") {
      handled.current = step;
      focusPanel("costs");
    } else if (step === "waiting") {
      handled.current = step;
      openSheet();
    } else if (step === "report" && project) {
      handled.current = step;
      navigate({ view: "lumen", id: project.id, phase: "use" });
    } else if (/^p\d+$/.test(step) && turns.state === "ready") {
      handled.current = step;
      const x = xs.find((e) => e.key === step);
      if (x) drill(t("places.book.page", { n: x.num }), <Page x={x} />, "pages");
    }
  }, [step, turns.state, xs, project, navigate]);
  const record = useLayers((s) => s.record);
  useEffect(() => {
    if (!record && handled.current && /^p\d+$/.test(handled.current)) {
      handled.current = null;
      if (useMain.getState().route.view === "athena") navigate({ view: "athena" });
    }
  }, [record, navigate]);

  const newest = [...xs].reverse();
  const pages: PanelDef = {
    id: "pages",
    title: t("places.book.pages"),
    sub: xs.length ? t("places.book.pages.n", { n: xs.length }) : undefined,
    span: 8,
    rows: 2,
    focusable: false,
    state: turns.state === "reading" ? "loading" : turns.state === "problem" ? "error" : turnsStale ? "partial" : xs.length ? "ready" : "empty",
    wait: t("places.book.reading"),
    problem: turns.state === "problem" ? turns.reason : undefined,
    partial: turnsStale,
    retry: retryTurns,
    empty: t("places.book.none", { name }),
    body: (
      <div className="lm-pl-stack">
        <Fit className="lm-rows">
        {newest.map((x) => (
          <button key={x.key} type="button" className="lm-row lm-pl-page" data-ref={t("places.book.page", { n: x.num })} onClick={() => navigate({ view: "athena", page: x.key })}>
            <span>
              <b>{firstLine(x.person?.text) || t("places.book.unasked")}</b>
              <small>{pageLine(x)}</small>
            </span>
            <span className="lm-pl-meta">{t("places.book.page", { n: x.num })}</span>
          </button>
        ))}
        </Fit>
      </div>
    ),
  };

  const waiting = useWaiting(project);
  const decided = useDecided(ref);
  const costs = useCosts(project);
  return <PanelGrid panels={[pages, waiting, decided, costs, whosePanel(project, spaces, setPicked)]} label={t("places.book.panels")} />;
}

/** Why a reply ended early; the person's own Stop is said as it was when they pressed it. */
function stoppedLine(x: Exchange): string {
  const why = said(x.stopped ?? "", x.reply?.stopped_code);
  return x.reply && byPerson(x.reply) ? why : t("places.book.stopped", { why });
}

function pageLine(x: Exchange): string {
  const answer = firstLine(answerOf(x.parts));
  const when = ago(x.reply?.created ?? x.person?.created);
  if (x.stopped !== undefined) return [stoppedLine(x), when].filter(Boolean).join(" · ");
  if (x.unanswered) return [t("places.book.unanswered"), when].filter(Boolean).join(" · ");
  const cost = x.reply?.cost_usd !== undefined ? t("places.book.cost", { cost: usd(x.reply.cost_usd) }) : "";
  return [answer, when, cost].filter(Boolean).join(" · ");
}

/** One exchange, whole. */
function Page({ x }: { x: Exchange }) {
  const waiting = useMain((s) => s.waiting);
  const resolved = useMain((s) => s.resolved);
  const label = (id: string) => [...waiting, ...resolved].find((c) => c.id === id)?.label;
  const answer = answerOf(x.parts);
  const steps = x.parts.filter((p) => p.kind !== "text" || p.text.trim());
  const reply = x.reply;
  return (
    <div className="lm-pl-stack lm-pl-exchange">
      {x.person ? (
        <section aria-label={t("places.book.asked")}>
          <small className="lm-pl-label">{t("places.book.asked")}</small>
          <p className="lm-pl-pre" dir="auto">{x.person.text}</p>
        </section>
      ) : null}
      {steps.length ? (
        <section aria-label={t("places.book.did")}>
          <small className="lm-pl-label">{t("places.book.did")}</small>
          <ol className="lm-pl-list">
            {steps.map((p, i) => (
              <li key={i}>{stepOf(p, label)}</li>
            ))}
          </ol>
        </section>
      ) : null}
      {answer ? (
        <section aria-label={t("places.book.answer")}>
          <small className="lm-pl-label">{t("places.book.answer")}</small>
          <Prose text={answer} className="lm-pl-prose" />
        </section>
      ) : null}
      {x.stopped !== undefined ? <p className={x.reply && byPerson(x.reply) ? "lm-pl-meta" : "lm-pl-refusal"}>{stoppedLine(x)}</p> : null}
      {x.unanswered ? <p className="lm-pl-meta">{t("places.book.unanswered")}</p> : null}
      {reply ? (
        <p className="lm-pl-meta">
          {[
            stamp(reply.created),
            reply.duration_ms !== undefined ? t("places.book.took", { s: Math.round(reply.duration_ms / 100) / 10 }) : "",
            reply.cost_usd !== undefined ? t("places.book.cost", { cost: usd(reply.cost_usd) }) : "",
            reply.app ? t("places.book.app", { app: reply.app }) : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      ) : null}
    </div>
  );
}

function useWaiting(project: SpaceSummary | null): PanelDef {
  const spaces = useMain((s) => s.spaces);
  const all = usePending(null);
  const cards: Card[] = all.cards.filter((c) => c.space_id === (project?.id ?? CORE));
  return {
    id: "waiting",
    title: t("places.home.waiting"),
    span: 4,
    focusable: false,
    state: cards.length ? "ready" : "empty",
    empty: t("places.book.waiting.none"),
    body: (
      <div className="lm-pl-stack">
        <ul className="lm-pl-list">
          {cards.slice(0, 4).map((c) => (
            <li key={c.id}>
              <bdi>{titleOf(c)}</bdi>
              <small dir="auto">{spaces.find((s) => s.id === c.space_id)?.name ?? t("places.core")}</small>
            </li>
          ))}
        </ul>
        <div className="lm-pl-actions">
          <button type="button" className="lm-btn" data-primary="" onClick={() => openSheet(cards[0]?.id)}>
            {t("places.home.waiting.open")}
          </button>
        </div>
      </div>
    ),
  };
}

const VERDICT_WORD: Record<Card["state"], "places.book.approved" | "places.book.declined" | "places.book.superseded" | "places.book.waitingWord"> = {
  approved: "places.book.approved",
  declined: "places.book.declined",
  superseded: "places.book.superseded",
  waiting: "places.book.waitingWord",
};

function useDecided(ref: string): PanelDef {
  const resolved = useMain((s) => s.resolved);
  const cards = resolved.filter((c) => c.space_id === ref);
  return {
    id: "decided",
    title: t("places.book.decided"),
    span: 4,
    focusable: false,
    state: cards.length ? "ready" : "empty",
    empty: t("places.book.decided.none"),
    body: (
      <ul className="lm-pl-list">
        {cards.map((c) => (
          <li key={c.id}>
            <bdi>{titleOf(c)}</bdi>
            <small>
              {t(VERDICT_WORD[c.state])}
              {c.resolved ? ` · ${ago(c.resolved)}` : ""}
              {c.outcome ? ` · ${isolated(c.outcome)}` : ""}
            </small>
          </li>
        ))}
      </ul>
    ),
  };
}

function useCosts(project: SpaceSummary | null): PanelDef {
  const ref = project?.id ?? CORE;
  const done = useMain((s) => s.turnDone.n);
  const [ledger, retry] = useRead<[LedgerPage, GlobalSpend]>(() => Promise.all([api.ledger(COST_CALLS, ref, COST_MONTHS), api.globalSpend()]), `${ref}:${done}`, t("places.book.costs.problem"));
  const [page, spend] = ledger.state === "ready" ? ledger.data : [null, null];
  return {
    id: "costs",
    title: t("places.book.costs"),
    sub: page ? t("places.book.costs.sub", { n: page.totals.calls }) : undefined,
    span: 6,
    state: ledger.state === "reading" ? "loading" : ledger.state === "problem" ? "error" : page?.totals.calls ? "ready" : "empty",
    wait: t("panel.reading"),
    problem: ledger.state === "problem" ? ledger.reason : undefined,
    retry,
    empty: t("places.book.costs.none"),
    body: page ? (
      <div className="lm-pl-stack">
        <span className="lm-figure">{billedFigure(page.totals)}</span>
        <p className="lm-pl-meta">{t("places.book.costs.all", { n: page.totals.calls })}</p>
        {apartWords(page.totals) ? <p className="lm-pl-meta">{apartWords(page.totals)}</p> : null}
      </div>
    ) : null,
    more: () =>
      page ? (
        <div className="lm-pl-stack">
          <p className="lm-lead">{t("places.book.costs.lead")}</p>
          {page.months?.length ? (
            <ul className="lm-pl-list">
              {page.months.map((m) => (
                <li key={m.month}>
                  {m.month} · {billedFigure(m)}
                  <small>
                    {t("places.book.costs.calls", { n: m.calls })}
                    {apartWords(m) ? ` · ${apartWords(m)}` : ""}
                  </small>
                </li>
              ))}
            </ul>
          ) : null}
          <ul className="lm-pl-list">
            {page.rows.map((r) => (
              <li key={r.id}>
                {r.surface} · {r.model || r.engine}
                <small>
                  {ago(r.ts)} · {callCost(r, spend?.metered ?? [])}
                  {r.ok ? "" : ` · ${r.error ?? t("places.book.costs.failed")}`}
                </small>
              </li>
            ))}
          </ul>
        </div>
      ) : null,
  };
}

function whosePanel(project: SpaceSummary | null, spaces: SpaceSummary[], pick: (id: string) => void): PanelDef {
  return {
    id: "whose",
    title: t("places.book.whose"),
    span: 6,
    focusable: false,
    state: "ready",
    body: (
      <div className="lm-pl-stack">
        <Whose label={t("places.book.whose")} current={project?.id ?? CORE} spaces={spaces} pick={pick} />
        <p className="lm-pl-meta lm-pl-clamp">{t("places.book.whose.line")}</p>
      </div>
    ),
  };
}
