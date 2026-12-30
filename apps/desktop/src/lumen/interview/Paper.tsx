// The paper at the end of the talk: what this is for, how it counts, what always waits for the person, and the one
// signature under it. It is there at once; how it counts follows while she writes it down. A part with more to it than
// one line opens as a view of its own, so nothing on it is ever small.

import { useState, type ReactNode } from "react";
import type { BuildUp, OwnSet } from "../../lib/contract";
import { andList, usdOf } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import { secretWords } from "../pages/frame/secret";
import { HoldButton } from "../shell/parts";
import { useEscape } from "./here";
import { PaperTwin } from "./PaperTwin";

export interface PaperProps {
  b: BuildUp;
  /** What holds in everything of this person, whatever the project. */
  standing?: readonly string[];
  /** Why the last signature was refused. */
  refused: string;
  onSign: () => Promise<unknown>;
  /** She asks one more thing. */
  onAsk: () => void;
  onAll: () => void;
  /** Goes home while she still writes. */
  onMeanwhile: () => void;
  /** Gives the talk up. */
  leave: ReactNode;
}

interface Part {
  key: MessageKey;
  lines: readonly string[];
}

/** Which field says that a thing is done, and from which day one that comes again counts, where the set says so. */
const says = (own: OwnSet | undefined): string[] =>
  (own?.kinds ?? []).flatMap((k) => {
    const named = (key: string | undefined) => k.fields.find((f) => f.key === key);
    const done = named(k.done), turns = k.fields.filter((f) => f.type === "rhythm"), firsts = turns.map((f) => named(f.begins));
    return [
      ...(done && !turns.length ? [t(done.type === "day" ? "interview.paper.done_on" : "interview.paper.done", { what: k.name, field: done.label })] : []),
      ...firsts.flatMap((f) => (f ? [t("interview.paper.begins", { what: k.name, field: f.label })] : [])),
    ];
  });

/** What stands on it, each part with its lines, in the order it matters to whoever signs. */
export function partsOf(b: BuildUp, standing: readonly string[] = []): Part[] {
  const s = b.signature;
  const parts: Part[] = [
    { key: "interview.paper.told", lines: (b.heard ?? []).map((h) => t("interview.paper.fact", { what: h.what, value: h.value })) },
    { key: "interview.paper.secret", lines: (s?.kept_from ?? []).map(secretWords) },
    { key: "interview.paper.counts", lines: [...(s?.worked ?? []), ...(s?.counts ?? []), ...(s ? says(b.plan?.own) : [])] },
    { key: "interview.paper.keeps", lines: s?.keeps?.length ? [andList(s.keeps)] : [] },
    { key: "interview.paper.reads", lines: b.blueprint.parts.filter((p) => p.role === "source").map((p) => p.label) },
    { key: "interview.paper.waits", lines: [...(s?.gates ?? b.plan?.gates ?? []), t("interview.paper.outside")] },
    { key: "interview.paper.always", lines: standing },
    { key: "interview.paper.readings", lines: s?.readings ?? [] },
    { key: "interview.paper.open", lines: [...(s?.assumptions ?? []).map((a) => a.line), ...(s?.usual ?? []), ...(s?.uncounted ?? [])] },
  ];
  if (s?.page_cost_usd !== undefined) parts.push({ key: "interview.paper.costs", lines: [t("interview.paper.cost", { usd: usdOf(s.page_cost_usd) })] });
  return parts.filter((p) => p.lines.length);
}

export function Paper({ b, standing, refused, onSign, onAsk, onAll, onMeanwhile, leave }: PaperProps) {
  const [open, setOpen] = useState<MessageKey | null>(null);
  const parts = partsOf(b, standing);
  const part = parts.find((p) => p.key === open);
  useEscape(part ? () => setOpen(null) : null);
  if (part) {
    return (
      <section className="lm-iv__told" aria-label={t(part.key)}>
        <header>
          <h1>{t(part.key)}</h1>
          <button type="button" className="lm-iv__back" autoFocus onClick={() => setOpen(null)}>
            {t("interview.paper.back")}
          </button>
        </header>
        <ul className="lm-iv__lines">
          {part.lines.map((line) => (
            <li key={line} dir="auto">
              {line}
            </li>
          ))}
        </ul>
      </section>
    );
  }
  const writes = !!b.drafting;
  return (
    <section className="lm-iv__paper" aria-label={t("interview.paper.title")}>
      <div className="lm-iv__for">
        <small>{t("interview.paper.for")}</small>
        <h1 dir="auto">{b.plan?.title}</h1>
        <p dir="auto">{b.picture?.need ?? b.plan?.request}</p>
        {b.current ? (
          <div className="lm-iv__sign">
            <p>{t("interview.paper.one")}</p>
            <button type="button" className="lm-iv__go" onClick={onAsk}>
              {t("interview.paper.answer")}
            </button>
          </div>
        ) : (
          <div className="lm-iv__sign">
            <HoldButton disabled={writes || !b.signature} onDone={onSign}>
              {t("interview.paper.sign")}
            </HoldButton>
            <p role="status">{t(writes ? "interview.paper.writes" : "interview.paper.signs")}</p>
            {writes ? (
              <p>
                {t("interview.paper.tells")}{" "}
                <button type="button" className="lm-iv__meanwhile" onClick={onMeanwhile}>
                  {t("interview.paper.meanwhile")}
                </button>
              </p>
            ) : null}
            {refused ? <p role="alert">{refused}</p> : null}
          </div>
        )}
        <div className="lm-iv__else">
          <button type="button" onClick={onAll}>
            {t("interview.paper.change")}
          </button>
          {leave}
        </div>
      </div>
      <ol className="lm-iv__index">
        {parts.map((p) => {
          const [first = ""] = p.lines;
          const more = p.lines.length - 1;
          return (
            <li key={p.key}>
              <button type="button" onClick={() => setOpen(p.key)}>
                <small>{t(p.key)}</small>
                {more > 0 ? <span>{t("interview.paper.more", { n: more })}</span> : null}
                <b dir="auto">{first}</b>
              </button>
            </li>
          );
        })}
        {b.plan?.twin ? (
          <li>
            <small>{t("interview.paper.twin")}</small>
            <PaperTwin b={b} twin={b.plan.twin} />
          </li>
        ) : null}
        {writes ? (
          <li className="lm-iv__coming" aria-hidden="true">
            <small>{t("interview.paper.counts")}</small>
            <i />
            <i />
          </li>
        ) : null}
      </ol>
    </section>
  );
}
