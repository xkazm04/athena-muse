// The roadmap on the stage: the person's priorities, reordered by dragging the handle or with the arrow
// keys on it, and under each its goals with where they stand. A goal opens in place to its "done when"
// and what may be done with it. Dragging follows the pointer itself: the shell's window takes HTML drag
// and drop for files.

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { Goal, Priority, Roadmap } from "../../lib/contract";
import { said as worded } from "../locale/said";
import { t } from "../locale/t";
import { openSheet } from "../shell/state";
import { ACTS, AFTER, goalsOf, moved, OWN_ACTS, queuedFrom, undropped, withKept, withStatus, type GoalAct, type Held } from "./model";
import type { RoadmapHandle } from "./data";
import type { GoalSwarm } from "./swarm";

export interface RoadmapProps {
  plan: Roadmap;
  handle: RoadmapHandle;
  closed: boolean;
  /** A run can be asked for now: agents run on this version, and the roadmap lets one start. */
  canRun: boolean;
  onRun: (goal: Goal) => void;
  /** A project with no folder: its goals are the person's, planned for a day and worked with her in a chat. */
  own?: { onWork: (goal: Goal) => void };
  /** Goals whose run waits for the signature, with its card; null while the runs are not read. Omitted
   *  where nothing runs. */
  waiting?: ReadonlyMap<string, string | undefined> | null;
  /** Goals with earlier work to go on from, each with the run that holds it. */
  kept?: ReadonlyMap<string, string>;
  /** Goals a run on another computer of the person holds: nothing is done with them here. */
  held?: ReadonlyMap<string, Held>;
  /** What several agents could do, or do, with a goal. */
  swarm?: (goal: Goal) => GoalSwarm | null;
  /** The goal a press on the project's page led to: it is opened and brought into sight. */
  led?: string;
}

/** So many goals whose work waits, and that were dropped, stand among the others; more are folded: the runs list each that
 *  waits, and a dropped one is looked for to take it up again. What is done is always folded. */
const WAITS_SHOWN = 3, DROPPED_SHOWN = 2;

export function RoadmapBody({ plan, handle, closed, canRun, onRun, own, waiting, kept, held, swarm, led }: RoadmapProps) {
  const [drag, setDrag] = useState<{ id: string; to: number } | null>(null);
  const [said, setSaid] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const from = drag ? plan.priorities.findIndex((p) => p.id === drag.id) : -1;
  const shown = drag ? moved(plan.priorities, from, drag.to) : plan.priorities;

  const put = (id: string, to: number) => {
    const at = plan.priorities.findIndex((p) => p.id === id);
    const next = moved(plan.priorities, at, to);
    if (next === plan.priorities) return;
    const n = next.findIndex((p) => p.id === id) + 1;
    setSaid(t("openwork.roadmap.moved", { name: plan.priorities[at]!.title, n, of: next.length }));
    void handle.save({ priorities: next }, true);
  };

  const onKey = (e: KeyboardEvent, id: string, i: number) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    e.stopPropagation();
    put(id, i + (e.key === "ArrowDown" ? 1 : -1));
  };

  const onDown = (e: ReactPointerEvent<HTMLButtonElement>, id: string, i: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.focus();
    let to = i;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const others = [...(list.current?.querySelectorAll<HTMLElement>(":scope > li") ?? [])].filter((li) => li.dataset.id !== id);
      const before = others.findIndex((li) => {
        const box = li.getBoundingClientRect();
        return ev.clientY < box.top + Math.min(box.height / 2, 24);
      });
      to = before < 0 ? others.length : before;
      setDrag({ id, to });
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setDrag(null);
      if (ev.type === "pointerup") put(id, to);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  return (
    <div className="ow-road" data-lm-stay="">
      <p className="ow-sr" role="status">
        {said}
      </p>
      {plan.draft_problem && !own ? (
        <p className="ow-meta" role="status" dir="auto">
          {worded(plan.draft_problem, plan.draft_problem_code)}
        </p>
      ) : null}
      <ol ref={list} className="ow-priorities" data-dragging={drag ? "" : undefined}>
        {shown.map((p, i) => (
          <PriorityItem
            key={p.id}
            priority={p}
            index={i}
            of={shown.length}
            plan={plan}
            handle={handle}
            closed={closed}
            canRun={canRun}
            onRun={onRun}
            own={own}
            waiting={waiting}
            kept={kept}
            held={held}
            swarm={swarm}
            led={led}
            dragged={drag?.id === p.id}
            onKey={(e) => onKey(e, p.id, i)}
            onDown={(e) => onDown(e, p.id, i)}
          />
        ))}
      </ol>
      {closed ? null : (
        <AddForm
          open={t("openwork.roadmap.addPriority")}
          fields={[t("openwork.roadmap.priorityName")]}
          busy={handle.saving}
          add={([title]) => handle.save({ priorities: [...plan.priorities, { id: "", title: title! }] })}
        />
      )}
    </div>
  );
}

function PriorityItem({
  priority,
  index,
  of,
  plan,
  handle,
  closed,
  canRun,
  onRun,
  own,
  waiting,
  kept,
  held,
  swarm,
  led,
  dragged,
  onKey,
  onDown,
}: RoadmapProps & {
  priority: Priority;
  index: number;
  of: number;
  dragged: boolean;
  onKey: (e: KeyboardEvent) => void;
  onDown: (e: ReactPointerEvent<HTMLButtonElement>) => void;
}) {
  const goals = goalsOf(plan, priority);
  const total = undropped(goals).length;
  const over = goals.filter((g) => g.status === "done"), dropped = goals.filter((g) => g.status === "dropped"), done = over.length;
  const waits = goals.filter((g) => g.status === "review"), folded = { review: waits.length > WAITS_SHOWN, dropped: dropped.length > DROPPED_SHOWN, done: true };
  const open = goals.filter((g) => !(g.status in folded && folded[g.status as keyof typeof folded]));
  const row = (g: Goal) => <GoalRow key={g.id} goal={g} plan={plan} handle={handle} closed={closed} canRun={canRun} onRun={onRun} own={own} waiting={waiting} kept={kept} held={held} swarm={swarm} led={led} />;
  const fold = (of: Goal[], words: string) => (of.length ? <Fold words={words} open={of.some((g) => g.id === led)}>{of.map(row)}</Fold> : null);
  return (
    <li className="ow-priority" data-id={priority.id} data-dragged={dragged ? "" : undefined}>
      <div className="ow-priority__head">
        {closed ? (
          <span className="ow-priority__n">{index + 1}</span>
        ) : (
          <button
            type="button"
            className="ow-grip"
            aria-label={t("openwork.roadmap.move", { name: priority.title, n: index + 1, of })}
            title={t("openwork.roadmap.move", { name: priority.title, n: index + 1, of })}
            onKeyDown={onKey}
            onPointerDown={onDown}
          >
            <span aria-hidden="true">⠿</span>
            <b>{index + 1}</b>
          </button>
        )}
        <span className="ow-priority__t" dir="auto" title={priority.why}>
          {priority.title}
        </span>
        {total ? <span className="ow-count">{t("openwork.roadmap.done", { done, total })}</span> : null}
        {!closed && !goals.length ? (
          <button type="button" className="lm-link" disabled={handle.saving} onClick={() => void handle.save({ priorities: plan.priorities.filter((p) => p.id !== priority.id) })}>
            {t("openwork.roadmap.remove")}
          </button>
        ) : null}
      </div>
      {goals.length ? (
        <>
          {open.length ? <ul className="ow-goals">{open.map(row)}</ul> : null}
          {folded.review ? fold(waits, t("openwork.roadmap.fold.waits", { n: waits.length })) : null}
          {fold(over, t("openwork.roadmap.fold.done", { n: done }))}
          {folded.dropped ? fold(dropped, t("openwork.roadmap.fold.dropped", { n: dropped.length })) : null}
        </>
      ) : (
        <p className="ow-none">{t("openwork.roadmap.noGoals")}</p>
      )}
      {closed ? null : (
        <AddForm
          open={t("openwork.roadmap.addGoal")}
          fields={[t("openwork.roadmap.goalName"), t("openwork.roadmap.doneWhen")]}
          busy={handle.saving}
          add={([title, done_when]) => handle.save({ goals: [...plan.goals, { id: "", priority: priority.id, title: title!, done_when: done_when!, status: "proposed" }] })}
        />
      )}
    </li>
  );
}

/** Goals that are looked for and not read each time: how many, and all of them on a press. */
function Fold({ words, open: led, children }: { words: string; open: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(led);
  useEffect(() => {
    if (led) setOpen(true);
  }, [led]);
  return (
    <div className="ow-fold">
      <button type="button" className="ow-fold__head" aria-expanded={open} onClick={() => setOpen(!open)}>{words}</button>
      {open ? <ul className="ow-goals">{children}</ul> : null}
    </div>
  );
}

function GoalRow({ goal, plan, handle, closed, canRun, onRun, own, waiting, kept, held: elsewhere, swarm, led }: RoadmapProps & { goal: Goal }) {
  const ref = useRef<HTMLLIElement>(null), here = goal.id === led;
  const [open, setOpen] = useState(here);
  useEffect(() => {
    if (!here) return;
    setOpen(true);
    ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [here]);
  const there = goal.status === "done" || goal.status === "dropped" ? undefined : elsewhere?.get(goal.id);
  const held = !!waiting?.has(goal.id);
  const card = waiting?.get(goal.id);
  const act = (a: GoalAct) => {
    if (a === "merge") openSheet(card);
    else if (a === "run") onRun(goal);
    else if (a === "work") own?.onWork(goal);
    else if (a === "remove") void handle.save({ goals: plan.goals.filter((g) => g.id !== goal.id) }, true);
    else if (a === "continue" || a === "startover") void handle.save({ goals: queuedFrom(plan.goals, goal.id, a === "continue" ? kept?.get(goal.id) : undefined) }, true);
    else void handle.save({ goals: withStatus(plan.goals, new Set([goal.id]), AFTER[a]) }, true);
  };
  // a run that waits for the signature holds its goal: its merge is the one thing to do with it
  const unread = waiting === null && goal.status === "review";
  const usual = ACTS[goal.status].filter((a) => a !== "run" || canRun);
  const acts: readonly GoalAct[] = closed || unread || there ? [] : held ? (card ? ["merge"] : []) : own ? OWN_ACTS[goal.status] : kept?.has(goal.id) ? withKept(usual) : usual;
  const several = open && !there ? swarm?.(goal) : null;

  return (
    <li ref={ref} className="ow-goal" data-status={goal.status} data-open={open ? "" : undefined} data-led={here ? "" : undefined}>
      <button type="button" className="ow-goal__head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="ow-goal__t" dir="auto">
          {goal.title}
        </span>
        {goal.by_her ? <small className="ow-hers">{t("openwork.roadmap.byHer")}</small> : null}
        <span className="ow-status" data-status={goal.status}>
          {own && goal.status === "queued" ? t("openwork.own.status.queued") : t(`openwork.status.${goal.status}`)}
        </span>
      </button>
      {there ? <p className="ow-meta ow-there">{t(`both.goal.${there.status}`, { name: there.name })}</p> : null}
      {open ? (
        <div className="ow-goal__body">
          <p>
            <b>{t("openwork.roadmap.doneWhen")}</b> <span dir="auto">{goal.done_when}</span>
          </p>
          {goal.by_her ? <p className="ow-meta">{t("openwork.roadmap.byHer.long")}</p> : null}
          {held ? <p className="ow-meta">{t("openwork.roadmap.waiting")}</p> : null}
          {goal.status === "queued" && goal.continues ? <p className="ow-meta">{t("openwork.roadmap.continues")}</p> : null}
          {plan.refills && goal.status === "dropped" && acts.includes("remove") ? <p className="ow-meta">{t("openwork.roadmap.keptAway")}</p> : null}
          {several?.note ? <p className="ow-meta">{several.note}</p> : null}
          {several?.refused ? (
            <p className="ow-warn" role="alert" dir="auto">
              {several.refused}
            </p>
          ) : null}
          {acts.length || several?.acts.length ? (
            <div className="ow-acts">
              {acts.map((a) => (
                <button key={a} type="button" className="ow-mini" onClick={() => act(a)}>
                  {actWord(a, !!own)}
                </button>
              ))}
              {several?.acts.map((a) => (
                <button key={a.id} type="button" className="ow-mini" disabled={a.off} onClick={a.go}>
                  {a.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** An act in words; a project with no folder plans its goals for a day rather than queueing them for a run. */
function actWord(a: GoalAct, own: boolean): string {
  if (a === "work") return t("openwork.own.act.work");
  if (own && (a === "queue" || a === "unqueue" || a === "requeue")) return t(`openwork.own.act.${a}`);
  return t(`openwork.act.${a}`);
}

/** A button that opens in place into one or two fields and keeps them until the daemon takes them. */
function AddForm({ open, fields, busy, add }: { open: string; fields: string[]; busy: boolean; add: (values: string[]) => Promise<boolean> }) {
  const [values, setValues] = useState<string[] | null>(null);
  const close = () => setValues(null);
  if (!values)
    return (
      <button type="button" className="lm-link ow-add" onClick={() => setValues(fields.map(() => ""))}>
        {open}
      </button>
    );
  const full = values.every((v) => v.trim());
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!full || busy) return;
    void add(values.map((v) => v.trim())).then((ok) => ok && close());
  };
  return (
    <form
      className="ow-form"
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        close();
      }}
    >
      {fields.map((label, i) => (
        <input
          key={label}
          className="lm-pl-input"
          aria-label={label}
          placeholder={label}
          maxLength={i === 0 ? 120 : 240}
          value={values[i]}
          autoFocus={i === 0}
          onChange={(e) => setValues(values.map((v, j) => (j === i ? e.target.value : v)))}
        />
      ))}
      <button type="submit" className="ow-mini" disabled={!full || busy}>
        {t("openwork.roadmap.add")}
      </button>
      <button type="button" className="ow-mini" onClick={close}>
        {t("openwork.roadmap.cancel")}
      </button>
    </form>
  );
}
