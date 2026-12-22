// The first-run setup on Lumen's stage (DESIGN.md "First run: setting up Athena", ADR 0090): Athena's
// blueprint behind, one question in front, in the center layout. Engine (required), tone (optional),
// twin (optional, after the tone), then the summary. `#setup/<step>` names the phase; the greeting comes
// first on a first visit. B, the Blueprint button or the bar's chip give the blueprint the whole stage.

import { useEffect, useMemo, type ReactNode } from "react";
import { useMain } from "../../main/store";
import { markSkipped } from "../../main/firstRun";
import { t, useLocale } from "../locale/t";
import { useLumen, useKeyHandler, usePrompts, useStageHead } from "../shell/api";
import type { Prompt, StageProps, StageStep } from "../shell/types";
import { ARABIC, type ArabicStep } from "./arabic";
import { Hello, Layer, openLayer, Pill, QuestionCard, rememberShorts, Summary } from "./card";
import { loadSetup, useSetupData, cellOf } from "./daemon";
import { loadVoice } from "./voice";
import { cellLabel, engineLinks, engineParts, enginePhase } from "./engine";
import { bindLumen, currentStep, finishOrSave, speak, startRun, stepsOf, useRun } from "./run";
import { line } from "../voice/lines";
import { toneLinks, toneName, toneParts, tonePhase, dials } from "./tone";
import { Mirror, twinLinks, twinParts, twinPhase, chans } from "./twin";
import type { Mode, PartDef, PhaseDef } from "./types";
import { SETUP_PHASES, useWalk, type SetupPhase } from "./walk";
import { World } from "./world";
import "./setup.css";

export type View = "hello" | SetupPhase | "ready";

const PHASES: Record<SetupPhase, () => PhaseDef> = { engine: enginePhase, tone: tonePhase, twin: twinPhase };

/** Which view `#setup/<step>` opens: the greeting before anything was seen, the summary once the engine is in. */
export function viewOf(step: string | null, seen: boolean, engineDone: boolean): View {
  if (step === "tone" || step === "twin") return step;
  if (step === "ready") return "ready";
  if (step === "engine") return seen ? "engine" : "hello";
  return engineDone ? "ready" : seen ? "engine" : "hello";
}

/** The stepper's steps: each with what it holds now. */
export function setupSteps(): StageStep[] {
  const w = useWalk.getState().walk;
  return [
    { id: "engine", label: t("setup.engine"), sub: w.done.engine ? cellLabel(cellOf(w.a.engine.account)) : t("setup.required"), done: !!w.done.engine },
    { id: "tone", label: t("setup.tone"), sub: w.done.tone ? toneName(dials()) : t("setup.optional"), done: !!w.done.tone },
    {
      id: "twin",
      label: t("setup.twin"),
      sub: w.done.twin ? chans(false).map((c) => t(c === "chat" ? "setup.twin.ch.chat" : "setup.twin.ch.email")).join(" + ") : w.twinSkipped ? t("setup.ready.notNow") : t("setup.optional"),
      done: !!w.done.twin,
    },
    { id: "ready", label: t("setup.ready"), sub: w.done.engine ? t("setup.ready.yours") : t("setup.summary") },
  ];
}

/** A title with its emphasised word (`{em}` in the words). */
function emTitle(title: string, em: string): ReactNode {
  const [a, b] = title.split("{em}");
  return b === undefined ? (
    title
  ) : (
    <>
      {a}
      <em>{em}</em>
      {b}
    </>
  );
}

export function SetupStage({ step }: StageProps) {
  const lm = useLumen();
  bindLumen(lm);
  const walk = useWalk((s) => s.walk);
  const exposed = useWalk((s) => s.exposed);
  const layer = useWalk((s) => s.layer);
  useWalk((s) => s.pv);
  useWalk((s) => s.landed);
  useRun();
  useMain((s) => s.settings);
  useSetupData();
  const view = viewOf(step, walk.seen, !!walk.done.engine);
  const phase: SetupPhase | null = view === "hello" || view === "ready" ? null : view;
  const P = phase ? PHASES[phase]() : null;
  const mode: Mode = phase ?? "all";

  useEffect(() => {
    void loadSetup();
    void loadVoice();
  }, []);

  // A phase opened anew: from its first open question, or a review of every one when it is finished.
  useEffect(() => {
    if (!phase) {
      startRun(null, false);
      return;
    }
    const def = PHASES[phase]();
    const w = useWalk.getState().walk;
    const review = !!w.done[phase] && stepsOf(def).every((s) => w.a[phase][s.id] !== undefined);
    startRun(phase, review);
    const cur = currentStep(def);
    if (cur) void speak(def.hi(cur.id === stepsOf(def)[0]?.id && !review, cur));
    else void finishOrSave(def);
    useWalk.setState({ exposed: false, layer: null });
    // a new phase starts once; she speaks through the runner (`speak`), which reads the shell's api then
  }, [phase]);

  useEffect(() => {
    if (view !== "ready") return;
    useWalk.setState({ exposed: false, layer: null });
    void speak(walk.done.engine ? (walk.done.twin ? line("setup.ready.say.all") : line("setup.ready.say.one")) : line("setup.ready.say.first"));
    // said once when the summary opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // Leaving the setup withdraws what it held for a signature and was not signed.
  useEffect(
    () => () => {
      lm.unsign("lm-su-engine");
      lm.unsign("lm-su-twin");
      useWalk.setState({ exposed: false, layer: null, pv: null });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const arabic: ArabicStep = view === "hello" ? "hello" : view;
  const locale = useLocale();
  const head = useMemo(() => {
    const spec =
      view === "hello"
        ? { kicker: [t("setup.kicker"), t("setup.firstRun")], title: t("setup.hello.title"), em: t("setup.hello.title.em") }
        : view === "ready"
          ? walk.done.engine
            ? { kicker: [t("setup.kicker"), t("setup.firstRun"), t("setup.ready.yours")], title: t("setup.ready.title"), em: t("setup.ready.title.em") }
            : { kicker: [t("setup.kicker"), t("setup.firstRun"), t("setup.ready.needed")], title: t("setup.ready.titleFirst"), em: t("setup.ready.titleFirst.em") }
          : PHASES[view]().head;
    return {
      kicker: spec.kicker,
      title: emTitle(spec.title, spec.em),
      titleText: spec.title.replace("{em}", spec.em),
      // The Arabic beside the English, as a sign pairs two scripts; a page already in Arabic needs no second.
      tools:
        locale === "ar" ? undefined : (
          <span className="lm-su-ar" lang="ar" dir="rtl">
            {ARABIC.steps[arabic]}
          </span>
        ),
    };
  }, [view, arabic, walk.done.engine, locale]);
  useStageHead(head);

  const prompts: Prompt[] | null = useMemo(() => {
    if (view === "ready")
      return [
        ...(walk.done.engine ? [{ label: t("setup.ready.start"), run: () => startProject() }] : [{ label: t("setup.setUp"), run: () => lm.goSetup("engine") }]),
        ...(walk.done.twin ? [] : [{ label: t("setup.ready.twin"), run: () => openTwin() }]),
      ];
    if (view === "hello") return [{ label: t("setup.hello.begin"), run: () => begin() }];
    return P?.prompts ?? [];
    // the list changes with the view
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, walk.done.engine, walk.done.twin]);
  usePrompts(prompts);

  const begin = () => {
    useWalk.getState().set((w) => {
      w.seen = true;
    });
    if (step !== "engine") lm.goSetup("engine");
  };
  const skipAll = () => {
    markSkipped();
    useMain.getState().navigate({ view: "projects" });
  };
  /** The first project starts in the build-up, which took the old stage's place (ADR 0099). */
  const startProject = () => useMain.getState().navigate({ view: "buildup", id: null });
  const openTwin = () => {
    useWalk.getState().reset("twin");
    lm.goSetup("twin");
  };
  const change = (p: SetupPhase) => lm.goSetup(p);

  useKeyHandler((e) => {
    const target = e.target as Element | null;
    if (target?.closest?.("input, textarea, select")) return false;
    const s = useWalk.getState();
    if (e.key === "Escape" && s.layer) {
      useWalk.setState({ layer: s.layer.record ? { ...s.layer, record: null } : null });
      return true;
    }
    if (e.key === "b" || e.key === "B") {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      useWalk.setState({ exposed: !s.exposed, layer: null });
      return true;
    }
    if (s.exposed) {
      if (e.key === "Enter" || e.key === "Escape") {
        useWalk.setState({ exposed: false });
        return true;
      }
      return /^[1-9]$/.test(e.key);
    }
    if (e.key === "Escape" || useRun.getState().busy) return false;
    const card = document.querySelector(".lm-su-card");
    if (!card) return false;
    if (e.key === "Enter") {
      const go = card.querySelector<HTMLElement>("[data-enter]:not([disabled])");
      if (go) {
        go.click();
        return true;
      }
      return false;
    }
    if (/^[1-9]$/.test(e.key)) {
      const opts = [...card.querySelectorAll<HTMLElement>("[data-opt]:not([aria-disabled])")];
      opts[Number(e.key) - 1]?.click();
      return true;
    }
    return false;
  });

  if (P) rememberShorts(P.id, P.steps);
  for (const p of SETUP_PHASES) if (p !== phase) rememberShorts(p, PHASES[p]().steps);

  const parts: PartDef[] = [...engineParts(), ...toneParts(), ...twinParts()];
  const links = [...engineLinks(), ...toneLinks(), ...twinLinks()];
  const cur = P ? currentStep(P) : undefined;
  const pillText = view === "hello" ? t("setup.pill.hello") : cur ? t("setup.pill.question", { q: cur.q }) : t("setup.pill.summary");
  const layerBody = (() => {
    if (!layer) return null;
    const part = parts.find((p) => p.id === layer.from);
    if (part?.open) return part.open();
    const s = P?.steps.find((x) => x.id === layer.from);
    return (s?.more ?? P?.more)?.() ?? null;
  })();

  return (
    <div className="lm-su" data-layout="center" data-exposed={exposed ? "" : undefined} data-view={view}>
      <World
        mode={mode}
        parts={parts}
        links={links}
        center={!exposed}
        ghost={view === "hello"}
        view={phase === "twin" ? <Mirror /> : undefined}
        onOpen={(p) => openLayer(p.id, p.title)}
      />
      {view === "hello" ? <Hello onBegin={begin} onSkip={skipAll} /> : null}
      {view === "ready" ? <Summary onChange={change} onTwin={openTwin} onStart={startProject} onSkip={skipAll} /> : null}
      {P ? <QuestionCard P={P} /> : null}
      <Layer body={layerBody} />
      <Pill text={pillText} />
    </div>
  );
}
