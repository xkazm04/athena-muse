// The head above the panels: the kicker and the phase stepper on the first row, the question the stage
// answers with its tools and sources on the second (the prototype's `.head`). Where the kicker cannot
// hold all its items, whole items step aside from the end and the full line stays as its tooltip.

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { SpaceSummary } from "../../lib/contract";
import { comma, dateFormat } from "../locale/format";
import { inLetters, onLetters } from "../theme/letters";
import { t, type MessageKey } from "../locale/t";
import { wordsWait } from "../motion/arrive";
import { WordsLeave } from "../motion/CardLeaves";
import { settle } from "../motion/move";
import { Icon } from "./parts";
import { useHead } from "./state";
import type { Phase, StageStep } from "./types";

export interface StepperProps {
  /** A project's phases, or a stage's own steps (the setup's). */
  steps: readonly StageStep[];
  current: string | null;
  label: string;
  onStep: (id: string) => void;
  /** The key that opens each step, shown in its tooltip (B, U, D). */
  keys?: Record<string, string>;
  /** A project's own page beside its phases (ADR 0099): not a phase, so it has no number. */
  page?: { label: string; sub: string; current: boolean; onOpen: () => void };
}

export function Stepper({ steps, current, label, onStep, keys, page }: StepperProps) {
  return (
    <nav className="lm-stepper" aria-label={label}>
      {steps.map((s, i) => {
        const here = s.id === current;
        const done = !!s.done && !here;
        return (
          <button
            key={s.id}
            type="button"
            className="lm-step"
            aria-current={here ? "step" : undefined}
            data-done={done ? "" : undefined}
            title={keys?.[s.id] ? t("stepper.key", { name: s.label, key: keys[s.id]! }) : s.label}
            onClick={() => !here && onStep(s.id)}
          >
            <span className="lm-step__n" aria-hidden="true">
              {done ? "✓" : String(i + 1)}
            </span>
            <span className="lm-step__l">
              <b>{s.label}</b>
              {s.sub ? <small>{s.sub}</small> : null}
            </span>
          </button>
        );
      })}
      {page ? (
        <button
          type="button"
          className="lm-step lm-step--page"
          aria-current={page.current ? "page" : undefined}
          title={page.sub}
          onClick={() => !page.current && page.onOpen()}
        >
          <span className="lm-step__n" aria-hidden="true">
            {Icon.gear}
          </span>
          <span className="lm-step__l">
            <b>{page.label}</b>
          </span>
        </button>
      ) : null}
    </nav>
  );
}

/**
 * A title with its key words accented, as the daemon gave them (a plan's `title_key`, a report's
 * `question_key`): the first place they stand in the title, isolated so they keep their own direction
 * under Arabic. The title as it is when there are none or they are not in it.
 */
export function accented(title: string, key?: string | null): ReactNode {
  const at = key ? title.indexOf(key) : -1;
  if (!key || at < 0 || key === title) return title;
  return (
    <>
      {title.slice(0, at)}
      <bdi className="lm-title__key">{key}</bdi>
      {title.slice(at + key.length)}
    </>
  );
}

/** The day a head's facts are read on ("Tue 22 Dec"); empty when the stamp cannot be read. */
export function headDay(at: string | undefined): string {
  const d = at ? new Date(at) : null;
  return d && !Number.isNaN(d.getTime()) ? dateFormat({ weekday: "short", day: "numeric", month: "short" }).format(d) : "";
}

const PHASE_LABEL: Record<Phase, MessageKey> = { build: "phase.build", use: "phase.use", develop: "phase.develop" };
export const phaseLabel = (p: Phase) => t(PHASE_LABEL[p]);

/** An open-ended project's Use stage is its work view (use/LifeStage.tsx); one kept from a need has its own (openwork/own.tsx). */
export const onWorkView = (project: SpaceSummary): boolean => project.life === "open";

/** A project kept from a need to wait for the person (LIFECYCLE.md): it was never built up, and it is not
 *  delivered, so it has no Build-up and, while in use, no Develop. */
export const keptToWait = (project: SpaceSummary): boolean => project.kept_turn !== undefined && project.life !== "open";

/** How a project in use stands, from what is in it and not from its phase (ADR 0106): an open-ended one by
 *  the goals that are done, any other by whether something is there to use. One whose folder's onboarding
 *  nobody signed is not in use yet. */
export function howItStands(project: SpaceSummary): string {
  if (project.onboarding) return t("phase.use.unsigned");
  if (project.looked) return t(`many.group.${project.looked.group}`);
  if (!onWorkView(project)) return project.empty ? t("phase.use.empty") : t("phase.use.sub");
  const { done, of: n } = project.goals ?? { done: 0, of: 0 };
  return n ? t("phase.use.goals", { done, n }) : t("phase.use.noGoals");
}

/**
 * A project's phases, bound to its own: an open project has been set up; delivered and closed are past Use.
 * One that is worked on without an end has no Develop step while it is in use, unless that is where the
 * person is (its own page offers the way there, to deliver and archive it).
 */
export function projectSteps(project: SpaceSummary | null, current: Phase | null = null): StageStep[] {
  const life = project?.phase ?? "active";
  const set = !!project && !project.onboarding;
  const use = project && life !== "active" ? t("phase.use.done") : set ? howItStands(project) : t("phase.use.next");
  const steps: StageStep[] = [
    { id: "build", label: t("phase.build"), sub: set ? t("phase.build.done") : t("phase.build.sub"), done: set },
    { id: "use", label: t("phase.use"), sub: use, done: life !== "active" },
    {
      id: "develop",
      label: t("phase.develop"),
      sub: life === "closed" ? t("phase.develop.closed") : life === "delivered" ? t("phase.develop.delivered") : t("phase.develop.sub"),
      done: life === "closed",
    },
  ];
  const endless = !!project && (onWorkView(project) || keptToWait(project)) && life === "active" && current !== "develop";
  const kept = !!project && keptToWait(project) && current !== "build";
  return steps.filter((s) => !(endless && s.id === "develop") && !(kept && s.id === "build"));
}

/** Where a project opens when the address names no phase. */
export function defaultPhase(project: SpaceSummary | null): Phase {
  return project?.phase === "delivered" || project?.phase === "closed" ? "develop" : "use";
}

/** Sources beside the question at standard letters; the rest are counted, so the question keeps its line. */
const SOURCES_SHOWN = 3;

/** Fewer as the letters grow: each chip is wider, and the question's own letters are too. */
function useSourcesShown(): number {
  const now = () => Math.max(1, Math.floor(SOURCES_SHOWN / inLetters(1)));
  const [shown, setShown] = useState(now);
  useLayoutEffect(() => {
    setShown(now());
    return onLetters(() => setShown(now()));
  }, []);
  return shown;
}

/** The head; `look` is the Look chip a need's or a project's own stages carry beside their tools (ADR NEXT-a). */
export function Head({ stepper, fallback, look }: { stepper: StepperProps | null; fallback: { kicker: string[]; title: string }; look?: ReactNode }) {
  const spec = useHead((s) => s.spec);
  const kicker = spec?.kicker ?? fallback.kicker;
  const title = spec?.title ?? fallback.title;
  const titleText = spec?.titleText ?? (typeof title === "string" ? title : undefined);
  // On a page that stays, words that change come up in their place; with a page that comes they are its first part.
  const head = useRef<HTMLDivElement>(null);
  const sourcesShown = useSourcesShown();
  const said = useRef<Record<string, string | undefined>>({});
  const words: Record<string, string | undefined> = { ".lm-kicker": kicker.join("·"), ".lm-title": titleText, ".lm-tools": spec?.tools ? "there" : "", ".lm-sources": spec?.sources?.length ? "there" : "" };
  const key = JSON.stringify(words);
  useLayoutEffect(() => {
    const before = said.current;
    said.current = JSON.parse(key) as typeof before;
    const other = Object.entries(said.current).filter(([part, now]) => part in before && before[part] !== now);
    settle(other.flatMap(([part]) => head.current?.querySelector<HTMLElement>(part) ?? []), [0, 5], { delay: wordsWait() });
  }, [key]);
  return (
    <div ref={head} className="lm-head">
      <WordsLeave now={titleText ?? ""} of={() => head.current?.querySelector<HTMLElement>(".lm-title:not([data-left])") ?? null} />
      <div className="lm-hrow">
        <div className="lm-kicker" title={kicker.join(" · ")}>
          {kicker.map((k, i) => (
            <span key={i} dir="auto">
              {i === 0 ? <b>{k}</b> : k}
            </span>
          ))}
        </div>
        {stepper ? <Stepper {...stepper} /> : null}
      </div>
      {/* The title may be data (a project's brief, in its own language): it takes its direction from its words. */}
      <h1 className="lm-title" title={titleText} dir={typeof title === "string" || spec?.titleData ? "auto" : undefined}>
        {title}
      </h1>
      {spec?.tools || look ? (
        <div className="lm-tools">
          {look}
          {spec?.tools}
        </div>
      ) : null}
      {spec?.sources?.length ? (
        <div className="lm-sources">
          {spec.sources.slice(0, sourcesShown).map((s) => (
            <span key={s.id} className="lm-src" data-s={s.state} title={s.meta}>
              <i aria-hidden="true" />
              <bdi>{s.label}</bdi>
            </span>
          ))}
          {spec.sources.length > sourcesShown ? (
            <span className="lm-src lm-src--more" title={spec.sources.slice(sourcesShown).map((s) => s.label).join(comma())}>
              {t("head.sources.more", { n: spec.sources.length - sourcesShown })}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
