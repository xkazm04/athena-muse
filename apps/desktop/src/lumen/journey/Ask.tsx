// The panel that asks (DESIGN.md "The layout: center"): her words at its top, what the last answer
// changed in the blueprint (with Show), the question, and at its foot the three ways out and the
// questions still to come. Before the plan it reads the request; when nothing is left it is the summary
// that leads to the one signature.

import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { BuildUp, Question } from "../../lib/contract";
import { comma } from "../locale/format";
import { t } from "../locale/t";
import { Icon } from "../shell/parts";
import { openSheet } from "../shell/state";
import { VoiceSlot } from "../shell/Voice";
import { answersOf, counted, onboards } from "./rules";
import { signId } from "./sign";
import { FitLine } from "../use/fit";

/** Answered so far, of the questions that apply now. */
export function counts(b: BuildUp): { answered: number; total: number } {
  const plan = b.plan;
  if (!plan) return { answered: 0, total: 0 };
  const qs = counted(plan, answersOf(b), onboards(b));
  return { answered: qs.filter((q) => b.answers.some((a) => a.question === q.id)).length, total: qs.length };
}

/** What the last answer changed, in one line: "+ Critical path", "− Web search", or the part it changed. */
export function landedWords(b: BuildUp): string | null {
  const last = b.last;
  if (!last) return null;
  const label = (id: string) => b.blueprint.parts.find((p) => p.id === id)?.label ?? b.plan?.parts.find((p) => p.id === id)?.label ?? id;
  if (last.added[0]) return `+ ${label(last.added[0])}`;
  if (last.dropped[0]) return `− ${label(last.dropped[0])}`;
  if (last.changed[0]) return label(last.changed[0]);
  return null;
}

export function AskPanel({
  b,
  wide,
  head,
  answers,
  children,
  foot,
  onBlueprint,
}: {
  b: BuildUp;
  wide: boolean;
  /** Extra marks in the header (Simulated). */
  head?: ReactNode;
  /** Beside a wide intake the latest answers stay with the question. */
  answers?: ReactNode;
  children: ReactNode;
  foot?: ReactNode;
  onBlueprint: () => void;
}) {
  const { answered, total } = counts(b);
  const landed = landedWords(b);
  const pruned = b.last?.pruned ?? [];
  const prunedNames = pruned.map((id) => b.plan?.questions.find((q) => q.id === id)?.short ?? id);
  return (
    <section className="jr-ask" aria-label={t("journey.ask.title")} data-wide={wide ? "" : undefined}>
      <header className="jr-ph">
        <span className="jr-pt">{t("journey.ask.title")}</span>
        {wide ? (
          // the person's sentence beside the title steps aside whole when the head has no room for it
          <FitLine text={b.sentence} className="jr-seedh">
            <q dir="auto">{b.sentence}</q>
          </FitLine>
        ) : null}
        <span className="jr-sp" />
        {head}
        {total ? (
          <span className="jr-count" title={t("journey.ask.countTitle", { n: answered, total })}>
            {t("journey.ask.count", { n: answered, total })}
          </span>
        ) : null}
        <button type="button" className="jr-bpbtn" title={t("journey.ask.blueprintTitle")} aria-label={t("journey.ask.blueprintLabel")} onClick={onBlueprint}>
          {Icon.layers}
          <span>{t("journey.ask.blueprint")}</span>
        </button>
      </header>
      <div className="jr-askb">
        <div className="jr-voice">
          <VoiceSlot />
          {landed ? (
            <div className="jr-landed" role="status">
              <span className="jr-landed__ok" aria-hidden="true">
                ✓
              </span>
              <span>
                {t("journey.ask.landed")} <b>{landed}</b>
              </span>
              <button type="button" className="jr-show" onClick={onBlueprint}>
                {t("journey.ask.show")}
              </button>
            </div>
          ) : null}
          {prunedNames.length ? <p className="jr-pruned">{t("journey.ask.pruned", { list: prunedNames.join(comma()) })}</p> : null}
        </div>
        {answers}
        <div className="jr-cardwrap">{children}</div>
      </div>
      {foot ? <footer className="jr-askf">{foot}</footer> : null}
    </section>
  );
}

/** The three ways out of a question, and Keep my answer while one is reopened. */
export function Ways({
  q,
  busy,
  reopened,
  onDecide,
  onAssume,
  onOwn,
  onKeep,
}: {
  q: Question | null;
  busy: boolean;
  reopened: boolean;
  onDecide: () => void;
  onAssume: () => void;
  onOwn: () => void;
  onKeep: () => void;
}) {
  const off = !q || busy;
  return (
    <div className="jr-ways">
      <button type="button" className="jr-mini" disabled={off} title={t("journey.ways.decideTitle")} onClick={onDecide}>
        {t("journey.ways.decide")}
      </button>
      <button type="button" className="jr-mini" disabled={off} title={t("journey.ways.assumeTitle")} onClick={onAssume}>
        {t("journey.ways.assume")}
      </button>
      <button type="button" className="jr-mini" disabled={off} title={t("journey.ways.ownTitle")} onClick={onOwn}>
        {t("journey.ways.own")}
      </button>
      {reopened ? (
        <button type="button" className="jr-mini" onClick={onKeep}>
          {t("journey.ways.keep")}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Then: the questions still to come, one whole item each. The row is one line high and wraps, so the
 * items that do not fit fall below it out of sight and none is cut mid-word; the full list is the tooltip.
 */
export function Then({ rest }: { rest: Question[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const names = rest.map((q) => q.short || t(`journey.module.${q.module}`));
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    // an item that wrapped out of sight is hidden from assistive tech too, until there is room again
    const fit = () => {
      const top = el.getBoundingClientRect().top;
      for (const i of el.querySelectorAll<HTMLElement>("i")) i.toggleAttribute("data-out", i.getBoundingClientRect().top - top > 4);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rest]);
  if (!rest.length) return null;
  return (
    <div ref={ref} className="jr-then" title={`${t("journey.then")}: ${names.join(" · ")}`}>
      <span>{t("journey.then")}</span>
      {names.map((n, i) => (
        <i key={i}>{n}</i>
      ))}
    </div>
  );
}

/** Nothing left to ask: what will be built, what waits for the person, and the way to the signature. */
export function Ready({ b, wide }: { b: BuildUp; wide: boolean }) {
  const parts = b.blueprint.parts;
  const tiles = parts.filter((p) => p.role === "tile");
  const sources = parts.filter((p) => p.role === "source");
  const gated = parts.filter((p) => p.gate || p.state === "needs_signature");
  const n = (s: string) => b.answers.filter((a) => a.source === s).length;
  const built = b.state === "signed";
  return (
    <div className="jr-qcard jr-ready">
      <div className="jr-qhead">
        <div className="jr-qn">
          <span>{built ? t("journey.ready.built") : t("journey.ready.title")}</span>
        </div>
        <h3>{t("journey.ready.summary", { panels: t("journey.ready.panels", { n: tiles.length }), sources: t("journey.ready.sources", { n: sources.length }), gates: t("journey.ready.gates", { n: gated.length }) })}</h3>
        <p className="jr-why">
          {t("journey.ready.fromYou", { n: n("you") + n("note") + n("memory") })}
          {n("athena") ? `, ${t("journey.ready.byMe", { n: n("athena") })}` : ""}
          {n("assumed") ? `, ${t("journey.ready.assumed", { n: n("assumed") })}` : ""}.{built ? "" : ` ${wide ? t("journey.ready.changeAbove") : t("journey.ready.changeLeft")}`}
        </p>
      </div>
      <ol className="jr-steps">
        <li>
          <b>{built ? t("journey.ready.connected") : t("journey.ready.whenSign")}</b>
          <span>{t("journey.ready.access", { list: sources.map((s) => s.label).join(comma()) || t("journey.ready.nothing") })}</span>
        </li>
        <li>
          <b>{built ? t("journey.ready.builtStep") : t("journey.ready.then")}</b>
          <span>{t(built ? "journey.ready.made" : "journey.ready.builds", { n: tiles.length, list: tiles.map((x) => x.label).join(comma()) })}</span>
        </li>
        <li>
          <b>{t("journey.ready.always")}</b>
          <span>{gated.length ? t("journey.ready.asksFirst", { list: gated.map((x) => x.label).join(comma()) }) : t("journey.ready.nothingLeaves")}</span>
        </li>
      </ol>
      {b.carry.length ? (
        <ul className="jr-carry" aria-label={t("journey.ready.carry")}>
          {b.carry.map((c) => (
            <li key={c.question}>{c.line}</li>
          ))}
        </ul>
      ) : null}
      {built ? null : (
        <div className="jr-yn">
          <button type="button" className="jr-go" disabled={!b.signature} onClick={() => openSheet(signId(b))}>
            {b.signature ? t("journey.ready.build") : t("journey.ready.preparing")}
          </button>
        </div>
      )}
    </div>
  );
}
