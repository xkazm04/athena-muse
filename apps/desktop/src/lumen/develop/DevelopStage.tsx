// The Develop stage (DESIGN.md "3 Develop", ADR 0081, ADR 0094): what came of a delivered project, with
// its receipts; grow, reuse or close, Athena's suggestion marked with why; What I'll remember, with a
// switch to forget each; and one signature for the path and the memory together. It reads
// GET /spaces/{id}/outcome and /develop, signs through POST /develop, and starts a grown project's next
// build-up through POST /buildups (shown as planned while that route answers 501). A project not yet
// delivered says so and offers the delivery; a closed one shows its archive as it was signed.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import * as api from "../../lib/api";
import type { DevelopAnswer, DevelopPath, DevelopView, KeepDecision, KeepItem, Outcome, SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { reasonOf, useMain } from "../../main/store";
import { semicolon } from "../locale/format";
import { worded } from "../locale/said";
import { t } from "../locale/t";
import { useLumen, usePrompts, useStageHead } from "../shell/api";
import { phaseLabel } from "../shell/Head";
import { PanelGrid } from "../shell/Panel";
import type { HeadSpec } from "../shell/state";
import type { PanelDef, Prompt, SignItem, StageProps } from "../shell/types";
import { line } from "../voice/lines";
import { jumped, setSigned, useLoad, useSigned, type GrowNext, type Signed } from "./load";
import { decisionLine, Memory, MemoryColumn, OutcomeBand, OutcomeColumn, PATHS, Paths, PathsColumn, pathLabel } from "./parts";
import "./develop.css";

/** One signature per project: a project signed earlier in the session keeps its receipt on the sheet. */
const signId = (spaceId: string) => `develop:${spaceId}`;

/** A tall window gives the paths and the memory three rows to the outcome's one, as the prototype's
 *  proportions; a short one two, so the stage fits without scrolling at 1280 x 720. */
const TALL = "(min-height: 960px)";
function useTall(): boolean {
  return useSyncExternalStore(
    (on) => {
      if (typeof window.matchMedia !== "function") return () => undefined;
      const m = window.matchMedia(TALL);
      m.addEventListener("change", on);
      return () => m.removeEventListener("change", on);
    },
    () => typeof window.matchMedia === "function" && window.matchMedia(TALL).matches,
  );
}

/**
 * Where a headline's words end, as an offset from its centre (the lens's `offset`): past its last letter
 * in its own reading direction, at the upper part of its last line, as the prototype's lens stands at the
 * end of "All 1,184 scans drafted". Where that point would leave `within` (an English headline ends at the
 * panel's edge on an Arabic page), the lens stands at the line's other end, where the page reads on.
 */
function headlineEnd(el: HTMLElement, within: HTMLElement, gap = 16): [number, number] {
  const box = el.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(el);
  // the lines shown: a headline clamped to two lines still has boxes for the lines it hides
  const lines = typeof range.getClientRects === "function" ? [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0 && r.top + r.height / 2 <= box.bottom) : [];
  const last = lines[lines.length - 1] ?? box;
  const room = within.getBoundingClientRect();
  const after = getComputedStyle(el).direction === "rtl" ? last.left - gap : last.right + gap;
  const before = getComputedStyle(el).direction === "rtl" ? last.right + gap : last.left - gap;
  const x = after > room.left + 2 * gap && after < room.right - 2 * gap ? after : before;
  const y = last.top + last.height * 0.3;
  return [x - (box.left + box.width / 2), y - (box.top + box.height / 2)];
}

export function DevelopStage({ project }: StageProps) {
  const signed = useSigned((s) => (project ? s.by[project.id] : undefined));
  if (!project) return <PanelGrid panels={[]} />;
  if (project.phase !== "delivered" && project.phase !== "closed") {
    if (signed?.answer.path === "grow") return <Grown project={project} signed={signed} />;
    return <NotDelivered project={project} />;
  }
  return <Delivered key={project.id} project={project} />;
}

// ---------- not delivered yet ----------

function NotDelivered({ project }: { project: SpaceSummary }) {
  const lm = useLumen();
  const loadSpaces = useMain((s) => s.loadSpaces);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const head = useMemo<HeadSpec>(() => ({ kicker: [project.name, phaseLabel("develop")], title: t("develop.active.title") }), [project.name]);
  useStageHead(head);
  usePrompts(null);
  const deliver = async () => {
    setBusy(true);
    setProblem("");
    try {
      await api.setPhase(project.id, "delivered");
      await loadSpaces();
    } catch (e) {
      setProblem(reasonOf(e, t("develop.active.problem")));
    } finally {
      setBusy(false);
    }
  };
  const panels: PanelDef[] = [
    {
      id: "not-delivered",
      title: t("develop.active.panel"),
      span: 12,
      state: problem ? "error" : "empty",
      empty: t("develop.active.empty", { name: project.name }),
      problem,
      retry: () => void deliver(),
      focusable: false,
      body: (
        <div className="lm-dv-actions">
          <button type="button" className="lm-btn lm-dv-primary" onClick={() => void deliver()} disabled={busy}>
            {busy ? t("develop.active.delivering") : t("develop.active.deliver", { name: project.name })}
          </button>
          <button type="button" className="lm-btn" onClick={() => lm.go("use")}>
            {t("develop.toUse")}
          </button>
        </div>
      ),
    },
  ];
  return <PanelGrid panels={panels} label={t("develop.panels")} />;
}

// ---------- grown again ----------

function Grown({ project, signed }: { project: SpaceSummary; signed: Signed }) {
  const lm = useLumen();
  const head = useMemo<HeadSpec>(() => ({ kicker: [project.name, phaseLabel("develop"), t("develop.stamp.grow")], title: t("develop.grown.title", { name: project.name }) }), [project.name]);
  useStageHead(head);
  usePrompts(null);
  const next = signed.next ?? { state: "starting" };
  const panels: PanelDef[] = [
    {
      id: "grown",
      title: t("develop.grown.panel"),
      tag: next.state === "planned" ? t("develop.planned") : undefined,
      span: 12,
      state: next.state === "problem" ? "partial" : "ready",
      partial: next.state === "problem" ? next.reason : undefined,
      focusable: false,
      body: (
        <div className="lm-dv-grown">
          <p className="lm-dv-lead">
            {signed.answer.kept.dropped.length
              ? t("develop.grown.line", { name: project.name, n: signed.answer.kept.dropped.length })
              : t("develop.grown.all", { name: project.name })}
          </p>
          <NextBuildUp next={next} onOpen={() => lm.go("build")} />
          <div className="lm-dv-actions">
            <button type="button" className="lm-btn" onClick={() => lm.go("use")}>
              {t("develop.toUse")}
            </button>
          </div>
        </div>
      ),
    },
  ];
  return <PanelGrid panels={panels} label={t("develop.panels")} />;
}

function NextBuildUp({ next, onOpen }: { next: GrowNext; onOpen: () => void }) {
  if (next.state === "starting")
    return (
      <p className="lm-wait" role="status">
        {t("develop.next.starting")}
      </p>
    );
  if (next.state === "started")
    return (
      <p className="lm-dv-note">
        {t("develop.next.started")}
        <button type="button" className="lm-link" onClick={onOpen}>
          {t("develop.next.open")}
        </button>
      </p>
    );
  if (next.state === "planned")
    return (
      <p className="lm-dv-note" data-planned="">
        <b>{t("develop.planned")}</b>
        {t("develop.next.planned", { reason: next.reason })}
      </p>
    );
  return null;
}

// ---------- delivered or closed ----------

function Delivered({ project }: { project: SpaceSummary }) {
  const lm = useLumen();
  const loadSpaces = useMain((s) => s.loadSpaces);
  const id = project.id;
  const archived = project.phase === "closed";
  const [outcome, reloadOutcome] = useLoad<Outcome>(() => api.spaceOutcome(id), `outcome:${id}`, true, t("develop.out.problem"));
  const [develop, reloadView] = useLoad<DevelopView>(() => api.spaceDevelop(id), `develop:${id}`, true, t("develop.view.problem"));
  const view = develop.state === "ready" ? develop.data : null;
  const out = outcome.state === "ready" ? outcome.data : null;
  const [chosen, setChosen] = useState<DevelopPath | null>(null);
  const [forget, setForget] = useState<Record<string, boolean>>({});
  const [after, setAfter] = useState<DevelopAnswer | null>(null);
  const seeded = useRef<string>("");

  // The suggestion is chosen first; What I'll remember starts at Athena's suggestion for each item, and a
  // reload keeps the person's own calls for the items still listed.
  useEffect(() => {
    if (!view) return;
    setChosen((c) => c ?? view.signed?.path ?? view.suggest);
    if (seeded.current === `${view.space_id}:${view.rev}`) return;
    seeded.current = `${view.space_id}:${view.rev}`;
    setForget((was) => {
      const next: Record<string, boolean> = {};
      for (const i of view.review.items) next[i.memory.id] = i.memory.id in was ? was[i.memory.id]! : i.suggest === "drop";
      // her decisions start kept; one forgotten at an earlier signature stays forgotten
      for (const d of view.review.decisions ?? []) if (!d.fixed) next[d.id] = d.forgotten || (d.id in was ? was[d.id]! : false);
      return next;
    });
  }, [view]);

  const path: DevelopPath = chosen ?? view?.suggest ?? "grow";
  const items = useMemo<KeepItem[]>(() => view?.review.items ?? [], [view]);
  const dropped = items.filter((i) => forget[i.memory.id]);
  // the answers she would forget with this signature (a card or a rule is never forgotten)
  const decisions = useMemo<KeepDecision[]>(() => view?.review.decisions ?? [], [view]);
  const unsaid = decisions.filter((d) => !d.fixed && !d.forgotten && forget[d.id]);
  const answers = decisions.filter((d) => !d.fixed && !d.forgotten).length;
  // The conversation is one switch, and the list holds only its newest exchanges: switched off, all of
  // them go, and the daemon is told how many the person was shown.
  const talk = items.filter((i) => i.memory.kind !== "fact");
  const allTalk = talk.length > 0 && talk.every((i) => forget[i.memory.id]);
  const unlisted = allTalk ? view!.review.episodes - talk.length : 0;

  // The showcase's time jump: only where the engine is scripted, once per project, never under calm motion.
  const [jump, setJump] = useState(false);
  useEffect(() => {
    if (!out?.simulated || jumped.has(id) || lm.stilled()) return;
    jumped.add(id);
    setJump(true);
    const timer = window.setTimeout(() => setJump(false), 1600);
    return () => window.clearTimeout(timer);
  }, [out?.simulated, id, lm]);

  // She presents the outcome as a whole, the lens at the headline's end and her reply clear of the panel; then
  // her suggestion, the lens on the card's corner and the reply clear of the three paths (the prototype's).
  // Choosing a path or signing ends it: what she says next is about that.
  const intro = useRef({ id: "", live: false });
  useEffect(() => {
    if (!out || !view || intro.current.id === id) return;
    const me = { id, live: true };
    intro.current = me;
    // the suggestion carries the daemon's words and keeps the readout; a signed path has its voice line
    const suggest = view.signed ? line("develop.say.signed", { path: pathLabel(view.signed.path) }) : t("develop.say.suggest", { path: pathLabel(view.suggest), because: view.because });
    void (async () => {
      const panel = document.querySelector<HTMLElement>('[data-lm-panel="outcome"]');
      const big = panel?.querySelector<HTMLElement>(".lm-dv-big");
      if (panel && big?.offsetWidth) await lm.look(big, undefined, { offset: headlineEnd(big, panel), clear: panel });
      if (me.live) await lm.say(`${out.headline}. ${out.line}`, { opening: true });
      if (!me.live) return;
      const card = document.querySelector<HTMLElement>(".lm-dv-path[aria-pressed='true']");
      const cards = document.querySelector<HTMLElement>(".lm-dv-paths");
      if (card?.offsetWidth) await lm.look(card, undefined, { offset: [2 - card.offsetWidth / 2, 2 - card.offsetHeight / 2], clear: cards });
      if (me.live) await lm.say(suggest, { opening: true });
      if (me.live) lm.rest();
    })();
  }, [out, view, id, lm]);
  useEffect(
    () => () => {
      intro.current.live = false;
    },
    [],
  );
  const choose = (p: DevelopPath) => {
    intro.current.live = false;
    setChosen(p);
    if (view) void lm.say(p === view.suggest ? view.because : view.why[p]);
  };

  // The one signature: the path chosen and the memory calls, held for the trusted frame while open.
  const signItem = useMemo<SignItem | null>(() => {
    if (!view || archived || view.signed) return null;
    const sig = view.signatures[path];
    const kept = items.length + answers - dropped.length - unsaid.length;
    const gone = dropped.length + unsaid.length + unlisted;
    return {
      id: signId(id),
      title: sig.title,
      meta: t("develop.sign.meta", { path: pathLabel(path) }),
      fields: [...sig.fields.map((f) => [f.label, f.value] as [string, string]), [t("develop.sign.memories"), t("develop.sign.memories.value", { kept, dropped: gone })]],
      checks: [
        ...sig.checks.map((text) => ({ text })),
        ...(gone ? [{ text: t("develop.sign.forget", { n: gone }), warn: true }] : []),
      ],
      action: t(path === "grow" ? "develop.sign.hold.grow" : path === "reuse" ? "develop.sign.hold.reuse" : "develop.sign.hold.close"),
      simulated: view.simulated,
      onSign: async () => {
        let answer: DevelopAnswer;
        try {
          answer = await api.develop(id, {
            path,
            rev: view.rev,
            drop: [...dropped.map((i) => i.memory.id), ...unsaid.map((d) => d.id)],
            revs: Object.fromEntries([...dropped.map((i) => [i.memory.id, i.rev]), ...unsaid.map((d) => [d.id, d.rev])]),
            ...(allTalk ? { drop_exchanges: view.review.episodes } : {}),
          });
        } catch (e) {
          if (e instanceof DaemonError && e.error === "review_stale") {
            reloadView();
            throw new Error(t("develop.stale"));
          }
          throw e;
        }
        intro.current.live = false;
        setAfter(answer);
        if (answer.path === "grow") {
          setSigned(id, { answer, next: { state: "starting" } });
          void startNext(project, answer);
        } else {
          reloadView();
          reloadOutcome();
        }
        void loadSpaces();
        const words = line(answer.path === "grow" ? "develop.signed.grow" : answer.path === "reuse" ? "develop.signed.reuse" : "develop.signed.close", { name: project.name });
        void lm.say(words);
        return words.text;
      },
    };
  }, [view, archived, path, items, dropped, unsaid, answers, allTalk, unlisted, id, project, reloadView, reloadOutcome, loadSpaces, lm]);

  useEffect(() => {
    if (signItem) lm.sign(signItem);
    else lm.unsign(signId(id));
  }, [signItem, id, lm]);
  useEffect(() => () => lm.unsign(signId(id)), [id, lm]);

  const head = useMemo<HeadSpec>(
    () => ({
      kicker: [project.name, phaseLabel("develop"), archived ? t("phase.develop.closed") : t("phase.develop.delivered")],
      title: archived ? t("develop.title.closed", { name: project.name }) : t("develop.title", { name: project.name }),
      tools: view ? (
        <span className="lm-chip" title={view.basis === "buildup" ? t("develop.basis.buildup.from") : t("develop.basis.history.from")}>
          {view.basis === "buildup" ? t("develop.basis.buildup") : t("develop.basis.history")}
        </span>
      ) : null,
    }),
    [project.name, archived, view],
  );
  useStageHead(head);

  const prompts = useMemo<Prompt[] | null>(() => {
    if (!view) return null;
    return [
      { label: t("develop.prompt.compare"), run: () => lm.say(PATHS.map((p) => `${pathLabel(p)}: ${view.why[p]}`).join(" ")) },
      {
        label: t("develop.prompt.forget"),
        run: () =>
          lm.say(
            dropped.length + unsaid.length
              ? line("develop.say.forget", { lines: [...unsaid.map(decisionLine), ...dropped.map((i) => i.memory.line)].join(semicolon()) })
              : line("develop.say.forgetNone"),
          ),
        when: () => !archived,
      },
      { label: t("develop.prompt.receipts"), run: () => lm.focus("outcome"), when: () => (out?.receipts.length ?? 0) > 0 },
      { label: t("develop.prompt.use"), run: () => lm.go("use") },
    ];
  }, [view, dropped, unsaid, archived, out, lm]);
  usePrompts(prompts);

  const rows = useTall() ? 3 : 2;
  const panels: PanelDef[] = [
    outcomePanel(outcome, reloadOutcome),
    { ...pathsPanel(project, develop, reloadView, path, choose, archived, after), rows },
    {
      ...memoryPanel(
        develop,
        reloadView,
        items,
        decisions,
        forget,
        archived ? null : (mid) => setForget((f) => ({ ...f, [mid]: !f[mid] })),
        archived ? null : (ids, off) => setForget((f) => ({ ...f, ...Object.fromEntries(ids.map((i) => [i, off])) })),
        path,
        archived,
      ),
      rows,
    },
  ];
  return (
    <PanelGrid panels={panels} label={t("develop.panels")}>
      {jump ? (
        <div className="lm-dv-jump" aria-hidden="true">
          <b>{t("develop.jump")}</b>
          <span>{t("develop.jump.sub")}</span>
        </div>
      ) : null}
    </PanelGrid>
  );
}

/** Grow's next step: a build-up that grows this project; while build-ups answer 501 it is planned. */
async function startNext(project: SpaceSummary, answer: DevelopAnswer): Promise<void> {
  let next: GrowNext;
  try {
    const b = await api.startBuildUp({ sentence: t("develop.grow.sentence", { name: project.name }), grows: project.id });
    next = { state: "started", id: b.id };
  } catch (e) {
    next = api.isNotBuilt(e) ? { state: "planned", reason: e.reason } : { state: "problem", reason: reasonOf(e, t("develop.next.problem")) };
  }
  setSigned(project.id, { answer, next });
}

type Read<T> = ReturnType<typeof useLoad<T>>[0];

function outcomePanel(outcome: Read<Outcome>, retry: () => void): PanelDef {
  const base = { id: "outcome", title: t("develop.out.title"), span: 12, rows: 1 } as const;
  if (outcome.state === "reading") return { ...base, state: "loading", wait: t("develop.out.reading") };
  if (outcome.state === "problem") return { ...base, state: "error", problem: outcome.reason, retry, focusable: false };
  const o = outcome.data;
  return {
    ...base,
    sub: t("develop.out.sub"),
    tag: o.simulated ? t("develop.simulated") : undefined,
    state: o.missing.length ? "partial" : "ready",
    // With no fact at all, the band lists what is missing itself; otherwise the note says how much.
    partial: t("develop.out.partial", { n: o.missing.length }),
    body: <OutcomeBand outcome={o} />,
    more: () => <OutcomeColumn outcome={o} />,
    pointAs: t("develop.out.title"),
  };
}

function pathsPanel(
  project: SpaceSummary,
  develop: Read<DevelopView>,
  retry: () => void,
  chosen: DevelopPath,
  choose: (p: DevelopPath) => void,
  archived: boolean,
  after: DevelopAnswer | null,
): PanelDef {
  const base = { id: "paths", title: t("develop.paths.title", { name: project.name }), sub: t("develop.paths.sub"), span: 8, rows: 2 } as const;
  if (develop.state === "reading") return { ...base, state: "loading", wait: t("develop.paths.reading") };
  if (develop.state === "problem") return { ...base, state: "error", problem: develop.reason, retry, focusable: false };
  const v = develop.data;
  const done = after && after.path !== "grow" ? <AfterSign answer={after} /> : undefined;
  return {
    ...base,
    state: v.missing.length ? "partial" : "ready",
    partial: v.missing.join(" "),
    body: <Paths view={v} chosen={chosen} onChoose={choose} locked={archived ? t("develop.closed.locked") : null} after={done} />,
    more: () => <PathsColumn view={v} chosen={chosen} />,
    pointAs: base.title,
  };
}

/** What this window's signature did: what closing stopped, and the playbook a reuse saved. */
function AfterSign({ answer: sent }: { answer: DevelopAnswer }) {
  const answer = worded(sent);
  return (
    <div className="lm-dv-after">
      {answer.playbook ? <p>{t("develop.after.playbook", { title: answer.playbook.title })}</p> : null}
      {answer.retention?.stopped.length ? (
        <ul className="lm-dv-list">
          {answer.retention.stopped.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function memoryPanel(
  develop: Read<DevelopView>,
  retry: () => void,
  items: KeepItem[],
  decisions: KeepDecision[],
  forget: Record<string, boolean>,
  toggle: ((id: string) => void) | null,
  setMany: ((ids: string[], off: boolean) => void) | null,
  chosen: DevelopPath,
  archived: boolean,
): PanelDef {
  const base = { id: "memory", title: t("develop.mem.title"), sub: archived ? t("develop.mem.sub.archived") : t("develop.mem.sub"), span: 4, rows: 2 } as const;
  if (develop.state === "reading") return { ...base, state: "loading", wait: t("develop.mem.reading") };
  if (develop.state === "problem") return { ...base, state: "error", problem: develop.reason, retry, focusable: false };
  if (!items.length && !decisions.length) return { ...base, state: "empty", empty: t("develop.mem.none"), focusable: false };
  return {
    ...base,
    state: "ready",
    body: <Memory items={items} exchanges={develop.data.review.episodes} decisions={decisions} forget={forget} onToggle={toggle} onSetMany={setMany} chosen={chosen} archived={archived} />,
    more: () => <MemoryColumn days={develop.data.review.episode_days} answers={decisions.some((d) => d.source === "answer")} />,
    pointAs: base.title,
  };
}
