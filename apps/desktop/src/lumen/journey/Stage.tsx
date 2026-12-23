// The build-up on the stage (DESIGN.md "1 Build-up", ADR 0092): one sentence becomes a project, question
// by question, while the blueprint redraws. `#start` asks for the sentence; `#build/<id>` is a build-up
// before its project exists; `#p/<id>/build` shows the build-up a project came from. Every build-up uses
// the center layout: the question in front, the blueprint behind it (an interview's wings, or a wide
// intake's panel beside the blueprint's wing). B opens the blueprint whole beside Athena's full picture.

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import * as api from "../../lib/api";
import { DaemonError } from "../../lib/daemon";
import { BUILDUP_SENTENCE_MAX, type BuildUp, type BuildUpSigned, type KindPayload, type Question, type SpaceSummary } from "../../lib/contract";
import { lumenRoute } from "../../main/route";
import { reasonOf, useMain } from "../../main/store";
import { motionStilled } from "../../ui/look";
import { comma } from "../locale/format";
import { t } from "../locale/t";
import { useAskHandler, useKeyHandler, useLumen, usePrompts, useStageHead } from "../shell/api";
import { phaseLabel } from "../shell/Head";
import { closeSheet, focusPanel, unfocus, useLayers, type HeadSpec } from "../shell/state";
import type { Prompt, StageProps } from "../shell/types";
import { say } from "../shell/words";
import { adoptItem, AdoptReady, useFolder } from "../openwork/onboard";
import { wordedBuildUp } from "../openwork/words";
import { line } from "../voice/lines";
import { Answers, answerWords } from "./Answers";
import { AskPanel, counts, Ready, Then, Ways } from "./Ask";
import { Blueprint, BP_PANEL } from "./Blueprint";
import { Discard } from "./Discard";
import { QuestionCard } from "./Card";
import { PictureColumn, Understanding, type FacetKey } from "./Picture";
import { kindKeysHandler, useJourneyRegistry } from "./registry";
import { answersOf, counted, currentQuestion, optionLabel, optionOf, previewed, questionsNow, served, type Shown } from "./rules";
import {
  answerQuestion,
  assumeFor,
  decideFor,
  decideRest,
  dismissFailure,
  openBuildUp,
  readBuildUp,
  refreshBuildUp,
  startBuildUp,
  useSession,
} from "./session";
import { attr } from "./parts";
import { accessItem, admit, morph, signId } from "./sign";

/** The stage owner's component: which build-up the address names, or the sentence that starts one. */
export function BuildStage({ project }: StageProps) {
  const route = useMain((s) => s.route);
  if (route.view === "buildup") return route.id ? <Session key={route.id} id={route.id} /> : <Start />;
  if (project) return <ProjectBuild key={project.id} project={project} />;
  return <Start />;
}

// ---------- #start: one sentence ----------

function Start({ grows }: { grows?: SpaceSummary }) {
  const navigate = useMain((s) => s.navigate);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ reason: string; planned: boolean } | null>(null);
  const head = useMemo(
    () => ({
      kicker: [grows?.name ?? t("journey.newProject"), phaseLabel("build")],
      title: grows ? t("journey.start.growTitle", { name: grows.name }) : t("journey.start.title"),
    }),
    [grows],
  );
  useStageHead(head);
  usePrompts(useMemo<Prompt[]>(() => [], []));
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const sentence = text.trim();
    if (!sentence || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const b = await startBuildUp(sentence, grows?.id);
      navigate({ view: "buildup", id: b.id });
      void readBuildUp();
    } catch (err) {
      if (api.isNotBuilt(err)) setProblem({ reason: err.reason, planned: true });
      else setProblem({ reason: reasonOf(err, t("journey.unreachable")), planned: false });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="jr-start">
      <form className="jr-startf" onSubmit={(e) => void submit(e)} aria-label={t("journey.start.label")}>
        <label className="jr-hello" htmlFor="jr-sentence">
          {grows ? t("journey.start.growHello") : t("journey.start.hello")}
        </label>
        <div className="jr-box">
          <textarea
            id="jr-sentence"
            ref={ref}
            rows={2}
            value={text}
            maxLength={BUILDUP_SENTENCE_MAX}
            placeholder={t("journey.start.placeholder")}
            disabled={busy}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
          />
        </div>
        <p className="jr-hint">{t("journey.start.hint")}</p>
        <div className="jr-yn">
          <button type="submit" className="jr-go" disabled={busy || !text.trim()}>
            {busy ? t("journey.start.starting") : t("journey.start.go")}
          </button>
        </div>
        {problem ? problem.planned ? <Planned reason={problem.reason} /> : <Problem reason={problem.reason} retry={() => void submit()} /> : null}
      </form>
    </div>
  );
}

function Planned({ reason }: { reason: string }) {
  return (
    <div className="jr-planned" role="status">
      <span className="jr-tag">{t("journey.planned")}</span>
      <p>{reason}</p>
    </div>
  );
}

function Problem({ reason, retry, settings }: { reason: string; retry?: () => void; settings?: boolean }) {
  const navigate = useMain((s) => s.navigate);
  return (
    <div className="jr-problem" role="alert">
      <p>{reason}</p>
      <div className="jr-yn">
        {retry ? (
          <button type="button" className="jr-btn" onClick={retry}>
            {t("journey.retry")}
          </button>
        ) : null}
        {settings ? (
          <button type="button" className="jr-btn" onClick={() => navigate({ view: "settings", item: "engine" })}>
            {t("journey.openSettings")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

// ---------- #p/<id>/build: the build-up a project came from ----------

function ProjectBuild({ project }: { project: SpaceSummary }) {
  const [found, setFound] = useState<{ id: string | null; problem?: string; planned?: string } | null>(null);
  const [grow, setGrow] = useState(false);
  const [again, setAgain] = useState(0);
  // A growth still open goes on; else the build-up the project was signed from, which its workspace spec
  // names (the daemon lists only unsigned ones). Whatever the calls do, even throw before they answer,
  // ends in a state on screen; a project left while it reads keeps its answer out.
  useEffect(() => {
    let live = true;
    const signedFrom = () =>
      project.built_up
        ? api.spaceWorkspace(project.id).then(
            (spec) => spec.buildup_id,
            (e: unknown) => {
              if (e instanceof DaemonError && e.error === "unknown_ref") return null;
              throw e;
            },
          )
        : Promise.resolve(null);
    Promise.resolve()
      .then(() => Promise.all([api.buildUps(), signedFrom()]))
      .then(
        ([list, signed]) => {
          if (!live) return;
          const open = (list ?? []).filter((b) => b.state !== "signed" && b.grows === project.id).sort((a, b) => b.updated.localeCompare(a.updated));
          setFound({ id: open[0]?.id ?? signed });
        },
        (e: unknown) => {
          if (live) setFound(api.isNotBuilt(e) ? { id: null, planned: e.reason } : { id: null, problem: reasonOf(e, t("journey.unreachable")) });
        },
      );
    return () => {
      live = false;
    };
  }, [project.id, project.built_up, again]);
  const reread = useCallback(() => {
    setFound(null);
    setAgain((n) => n + 1);
  }, []);
  const head = useMemo(() => ({ kicker: [project.name, phaseLabel("build")], title: project.brief || project.name }), [project]);
  if (grow) return <Start grows={project} />;
  if (found?.id) return <Session key={found.id} id={found.id} project={project} onGrow={() => setGrow(true)} onDiscarded={reread} />;
  if (!found) return <Waiting words={t("journey.reading")} head={head} />;
  return (
    <div className="jr-start">
      <Head spec={head} />
      <div className="jr-startf">
        {found.planned ? <Planned reason={found.planned} /> : found.problem ? <Problem reason={found.problem} retry={reread} /> : <p className="jr-hint">{t("journey.project.none")}</p>}
        <div className="jr-yn">
          <button type="button" className="jr-go" onClick={() => setGrow(true)}>
            {t("journey.project.grow")}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The stage's head while this branch owns it. A parent passing null would run its effect after its
 * child's and take the head back, so the branch that owns the head renders this and the others do not.
 */
function Head({ spec }: { spec: HeadSpec }) {
  useStageHead(spec);
  return null;
}

function Waiting({ words, head }: { words: string; head?: HeadSpec }) {
  return (
    <div className="jr-stage" data-layout="loading">
      {head ? <Head spec={head} /> : null}
      <section className="jr-ask" data-state="loading" aria-busy="true">
        <span className="jr-wait" role="status">
          {words}
        </span>
      </section>
      <section className="jr-bp" data-state="loading" aria-hidden="true" />
    </div>
  );
}

// ---------- #build/<id>: a build-up ----------

/** What a project's Build-up phase adds to the build-up it shows. */
interface InProject {
  project?: SpaceSummary;
  /** Grow the project again, from one that is signed. */
  onGrow?: () => void;
  /** The growth on screen was discarded. */
  onDiscarded?: () => void;
}

function Session({ id, project, onGrow, onDiscarded }: { id: string } & InProject) {
  const s = useSession();
  useEffect(() => {
    void openBuildUp(id);
  }, [id]);
  const head = useMemo(() => ({ kicker: [project?.name ?? t("journey.newProject"), phaseLabel("build")], title: project?.name ?? t("journey.newProject") }), [project]);
  const b = s.buildup && s.buildup.id === id ? s.buildup : null;
  const navigate = useMain((x) => x.navigate);
  // A signed build-up opened by its own address shows where its project keeps it.
  const done = !project && b?.state === "signed" && b.space_id ? b.space_id : null;
  useEffect(() => {
    if (done && useMain.getState().spaces.some((x) => x.id === done)) navigate(lumenRoute(done, "build"));
  }, [done, navigate]);
  if (s.status === "planned") {
    return (
      <div className="jr-start">
        <Head spec={head} />
        <div className="jr-startf">
          <Planned reason={s.planned} />
        </div>
      </div>
    );
  }
  if (s.status === "problem") {
    return (
      <div className="jr-start">
        <Head spec={head} />
        <div className="jr-startf">
          <Problem reason={s.problem} retry={() => void openBuildUp(id)} />
        </div>
      </div>
    );
  }
  if (!b) return <Waiting words={t("journey.reading")} head={head} />;
  // a folder's fixed lines, in the reader's words
  return <Journey b={wordedBuildUp(b)} project={project} onGrow={onGrow} onDiscarded={onDiscarded} />;
}

function Journey({ b, project, onGrow, onDiscarded }: { b: BuildUp } & InProject) {
  const lm = useLumen();
  const navigate = useMain((s) => s.navigate);
  const spaces = useMain((s) => s.spaces);
  const busy = useSession((s) => s.busy);
  const reading = useSession((s) => s.reading);
  const stopped = useSession((s) => s.stopped);
  const engineStopped = useSession((s) => s.engineStopped);
  const failed = useSession((s) => s.failed);
  const planned = useSession((s) => s.planned);
  const wideIntakes = useJourneyRegistry((s) => s.wide);
  const whole = useLayers((s) => s.focused === BP_PANEL);
  const stageRef = useRef<HTMLDivElement>(null);
  const plan = b.plan;
  const wide = !!plan && !!wideIntakes[plan.intake];
  const grown = b.grows ? spaces.find((x) => x.id === b.grows) : project;
  const signed = b.state === "signed";

  const [reopened, setReopened] = useState<string | null>(null);
  const [pv, setPv] = useState<{ q: string; values: string[] } | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);

  const a = answersOf(b);
  const qs = plan ? questionsNow(plan, a) : [];
  const next = currentQuestion(b);
  const q: Question | null = (reopened ? qs.find((x) => x.id === reopened) : null) ?? (signed ? null : next);
  const numbered = plan ? counted(plan, a, !!b?.adopts) : [];
  const index = q ? numbered.indexOf(q) + 1 : 0;
  const rest = qs.filter((x) => !(x.id in a) && x !== q);

  const shown: Shown = useMemo(() => (pv ? previewed(b, pv.q, pv.values) : served(b)), [b, pv]);
  const pvOption = pv && plan ? (optionOf(plan.questions.find((x) => x.id === pv.q)!, pv.values[0] ?? "") ?? null) : null;

  // A new revision clears the preview and the reopened answer it settled.
  useEffect(() => {
    setPv(null);
    setNoteOpen(false);
  }, [b.rev]);

  // ----- the head -----
  const head = useMemo(
    () => ({
      kicker: [grown?.name ?? t("journey.newProject"), phaseLabel("build"), ...(b.simulated ? [t("journey.simulated")] : [])],
      // a build-up that grows a project keeps the project's name; a new one takes its plan's title
      title: grown ? grown.name : (plan?.title ?? t("journey.newProject")),
    }),
    [grown, b.simulated, plan?.title],
  );
  useStageHead(head);

  // ----- what the last answer changed: the parts pulse, the lens rests on the first one added -----
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const seenRev = useRef(b.rev);
  useEffect(() => {
    if (b.rev === seenRev.current) return;
    seenRev.current = b.rev;
    const last = b.last;
    if (!last) return;
    setFresh(new Set([...last.added, ...last.changed]));
    const tm = setTimeout(() => setFresh(new Set()), 1600);
    const added = last.added[0];
    let rest: ReturnType<typeof setTimeout> | undefined;
    if (added && !motionStilled()) {
      // after the reflow has placed it
      rest = setTimeout(() => {
        const el = stageRef.current?.querySelector(`[data-part="${attr(added)}"]`);
        if (el) {
          void lm.look(el, `+ ${b.blueprint.parts.find((p) => p.id === added)?.label ?? ""}`, { ms: 650 });
          setTimeout(() => lm.rest(), 1700);
        }
      }, 620);
    }
    return () => {
      clearTimeout(tm);
      if (rest) clearTimeout(rest);
    };
  }, [b.rev, b.last, b.blueprint.parts, lm]);

  // ----- the signature: held while nothing is left to ask, withdrawn when an answer reopens -----
  const onSigned = useCallback(
    (s: BuildUpSigned) => {
      admit(s.space);
      useSession.setState({ buildup: s.buildup });
      void say(b.adopts ? t("openwork.sign.done") : t("journey.sign.done")); // her line asking for it is done with
      morph(stageRef.current, motionStilled());
      unfocus();
      setTimeout(() => {
        closeSheet();
        navigate(lumenRoute(s.space.id, "use"));
      }, 700);
    },
    [navigate, b.adopts],
  );
  const folder = useFolder(b.adopts);
  const item = useMemo(() => {
    if (next || reopened) return null;
    const stale = () => void refreshBuildUp();
    return b.adopts ? adoptItem(b, folder, onSigned, stale, grown?.name) : accessItem(b, onSigned, stale, grown?.name);
  }, [b, folder, next, reopened, onSigned, grown?.name]);
  const sid = signId(b);
  useEffect(() => {
    if (item) lm.sign(item);
    else lm.unsign(sid);
  }, [item, sid, lm]);
  useEffect(() => () => lm.unsign(sid), [sid, lm]);
  const readySaid = useRef(false);
  useEffect(() => {
    if (!item || readySaid.current) return;
    readySaid.current = true;
    const parts = b.blueprint.parts;
    void say(
      line("journey.say.ready", {
        panels: t("journey.ready.panels", { n: parts.filter((p) => p.role === "tile").length }),
        sources: t("journey.ready.sources", { n: parts.filter((p) => p.role === "source").length }),
      }),
      { opening: true },
    );
  }, [item, b.blueprint.parts]);

  // ----- answering -----
  const lineFor = (question: Question, values: string[]) => {
    const o = optionOf(question, values[0] ?? "");
    if (question.kind === "multi" || values.length > 1) return t("journey.say.selected", { n: values.length });
    return o?.says || t("journey.say.noted", { name: optionLabel(question, values[0] ?? "") });
  };
  const after = (done: BuildUp | null, line: (x: BuildUp) => string) => {
    if (!done) return;
    setReopened(null);
    void say(line(done));
  };
  const onAnswer = (values: string[], payload?: KindPayload) => {
    if (!q) return;
    const question = q;
    void answerQuestion(question, values, payload).then((done) =>
      after(done, (x) => {
        const pruned = x.last?.pruned ?? [];
        const said = lineFor(question, values);
        return pruned.length
          ? `${said} ${t("journey.say.pruned", { list: pruned.map((id) => plan?.questions.find((y) => y.id === id)?.short ?? id).join(comma()) })}`
          : said;
      }),
    );
  };
  const onDecide = () => {
    if (!q) return;
    const question = q;
    void decideFor(question).then((done) =>
      after(done, (x) => {
        const ans = x.answers.find((y) => y.question === question.id);
        return t("journey.say.athena", { name: ans ? answerWords(question, ans) : "", because: question.because });
      }),
    );
  };
  const onAssume = () => {
    if (!q) return;
    const question = q;
    void assumeFor(question).then((done) =>
      after(done, (x) => {
        const ans = x.answers.find((y) => y.question === question.id);
        return t("journey.say.assumed", { name: ans ? answerWords(question, ans) : "" });
      }),
    );
  };
  const onOwn = (text: string) => {
    if (!q) return;
    void readBuildUp({ question: q.id, text }, text).then(() => setReopened(null));
  };
  const onRest = useCallback(() => {
    const before = useSession.getState().buildup?.answers.length ?? 0;
    void decideRest().then((done) => {
      if (!done) return;
      setReopened(null);
      void say(line("journey.say.rest", { n: Math.max(0, done.answers.length - before) }));
    });
  }, []);
  const reopen = (x: Question) => {
    setReopened(x.id);
    setPv(null);
    setNoteOpen(false);
    unfocus();
    void say(line("journey.say.reopen", { name: x.short || x.ask }));
  };

  // ----- the whole blueprint (L1) -----
  const setWhole = useCallback((on: boolean, at?: FacetKey | "profile") => {
    if (on) {
      focusPanel(BP_PANEL);
      if (at) requestAnimationFrame(() => document.querySelector(`.jr-bpcol [data-k="${at}"]`)?.scrollIntoView({ block: "start" }));
    } else unfocus();
  }, []);

  // ----- the dock: prompts, words typed there, keys -----
  const prompts = useMemo<Prompt[]>(() => {
    const list: Prompt[] = [];
    if (next && !signed) list.push({ label: t("journey.prompt.rest"), run: onRest });
    list.push({
      label: t("journey.prompt.why"),
      run: () => void say(line("journey.say.why", { n: numbered.length || plan?.budget.ceiling || 0 })),
    });
    list.push({
      label: t("journey.prompt.access"),
      run: () => {
        const src = b.blueprint.parts.filter((p) => p.role === "source").map((p) => p.label);
        void say(src.length ? line("journey.say.access", { list: src.join(comma()) }) : line("journey.say.accessNone"));
      },
    });
    if (plan && !b.adopts) list.push({ label: t("journey.prompt.profile"), run: () => setWhole(true, "profile") });
    if (signed && b.space_id) list.push({ label: t("journey.prompt.open"), run: () => navigate(lumenRoute(b.space_id!, "use")) });
    return list;
  }, [next, signed, onRest, numbered.length, plan, b, setWhole, navigate]);
  usePrompts(prompts);

  useAskHandler(async (text) => {
    if (signed) return false;
    if (q) await readBuildUp({ question: q.id, text }, text);
    else await readBuildUp({ text }, text);
    return true;
  });

  useKeyHandler((e) => {
    if (e.key === "b" || e.key === "B") {
      setWhole(!whole);
      return true;
    }
    if (whole) {
      if (e.key === "Enter") {
        setWhole(false);
        return true;
      }
      return /^[0-9]$/.test(e.key);
    }
    if (!q || useSession.getState().busy) return /^[0-9]$/.test(e.key);
    return kindKeysHandler()?.(e) ?? false;
  });

  // ----- drawing -----
  const understanding = <Understanding b={b} shown={shown} option={pvOption} onOpen={(k) => setWhole(true, k)} />;
  const preview = (qid: string) => (values: string[] | null) => setPv(values ? { q: qid, values } : null);

  let card;
  if (!plan) {
    card = stopped ? (
      <Problem reason={stopped} retry={() => void readBuildUp()} settings={engineStopped} />
    ) : planned ? (
      <Planned reason={planned} />
    ) : (
      <div className="jr-reading">
        <q dir="auto">{b.sentence}</q>
        <span className="jr-wait" role="status">
          {reading ? t("journey.readingRequest") : t("journey.reading")}
        </span>
        {!reading ? (
          <button type="button" className="jr-btn" onClick={() => void readBuildUp()}>
            {t("journey.readAgain")}
          </button>
        ) : null}
      </div>
    );
  } else if (q) {
    card = (
      <QuestionCard
        key={q.id}
        b={b}
        q={q}
        index={index}
        total={numbered.length}
        reopened={!!reopened}
        busy={!!busy || reading}
        preview={preview(q.id)}
        answer={onAnswer}
        ownWords={onOwn}
        noteOpen={noteOpen}
        setNoteOpen={setNoteOpen}
      />
    );
  } else card = b.adopts ? <AdoptReady b={b} wide={wide} /> : <Ready b={b} wide={wide} />;

  const failure =
    failed && (!failed.question || failed.question === q?.id) ? (
      <div className="jr-failed" role="alert" data-planned={failed.planned ? "" : undefined}>
        {failed.planned ? <span className="jr-tag">{t("journey.planned")}</span> : null}
        <span>{failed.reason}</span>
        <button type="button" className="jr-mini" onClick={dismissFailure}>
          {t("journey.dismiss")}
        </button>
      </div>
    ) : null;

  const { answered, total } = counts(b);
  const askPanel = whole ? null : (
    <AskPanel
      b={b}
      wide={wide}
      head={b.simulated ? <span className="jr-tag" title={t("journey.simulatedTitle")}>{t("journey.simulated")}</span> : null}
      answers={
        wide ? (
          <Answers b={b} compact reopened={reopened} onReopen={reopen} />
        ) : (
          // the narrowest stage folds the left wing away: the answers then ride with the question
          <div className="jr-narrowonly">
            <Answers b={b} compact reopened={reopened} onReopen={reopen} />
          </div>
        )
      }
      onBlueprint={() => setWhole(true)}
      foot={
        signed ? (
          onGrow && project?.phase !== "closed" ? (
            <button type="button" className="jr-btn" onClick={onGrow}>
              {t("journey.project.grow")}
            </button>
          ) : undefined
        ) : (
          <>
            {plan ? (
              <>
                <Ways q={q} busy={!!busy || reading} reopened={!!reopened} onDecide={onDecide} onAssume={onAssume} onOwn={() => setNoteOpen(!noteOpen)} onKeep={() => setReopened(null)} />
                <Then rest={rest} />
              </>
            ) : null}
            <Discard b={b} onGone={onDiscarded ?? (() => navigate({ view: "home" }))} />
          </>
        )
      }
    >
      {failure}
      {card}
    </AskPanel>
  );

  return (
    <div
      ref={stageRef}
      className="jr-stage"
      data-layout={whole ? "whole" : wide ? "wide" : "interview"}
      data-intake={plan?.intake ?? "interview"}
      data-answered={answered}
      data-total={total}
    >
      {!wide && !whole ? <i className="jr-backdrop" aria-hidden="true" /> : null}
      {!wide && !whole ? (
        <aside className="jr-left" aria-label={t("journey.left")}>
          {understanding}
          <section className="jr-said">
            <h6>{t("journey.youAsked")}</h6>
            <div className="jr-seed" title={b.sentence}>
              <q dir="auto">{b.sentence}</q>
              <small>{t("journey.you")}</small>
            </div>
            {plan ? (
              <>
                <h6>{t("journey.yourAnswers")}</h6>
                <Answers b={b} compact={false} reopened={reopened} onReopen={reopen} />
              </>
            ) : null}
          </section>
        </aside>
      ) : null}
      {askPanel}
      <Blueprint
        b={b}
        shown={shown}
        whole={whole}
        fresh={fresh}
        onWhole={(on) => setWhole(on)}
        top={whole ? undefined : wide ? understanding : <div className="jr-narrowonly">{understanding}</div>}
        picture={<PictureColumn b={b} shown={shown} option={pvOption} />}
      />
      {whole ? (
        <button type="button" className="jr-pill" onClick={() => setWhole(false)}>
          <span aria-hidden="true">↙</span>
          <span className="jr-pill__t">{q ? t("journey.pill.question", { ask: q.ask }) : t("journey.pill.summary")}</span>
          <kbd>B</kbd>
        </button>
      ) : null}
    </div>
  );
}
