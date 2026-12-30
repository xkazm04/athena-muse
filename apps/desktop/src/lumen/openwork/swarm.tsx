// A swarm in the work view (docs/concepts/swarms): offered on a goal, its plan read and signed, what each
// agent does while it works, her decisions and questions, and the chapters it hands over. One panel, opened
// from the goal and from a line above the runs; it stands off the overview, which has no room for a plan.

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { AgentRun, Goal, Roadmap, SpaceSummary, Swarm, SwarmAnswer, SwarmChapter, SwarmPiece, UsageSetting } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { clockOf, lengthOf, numberFormat, stampOf } from "../locale/format";
import { said } from "../locale/said";
import { isolated, t, useLocale } from "../locale/t";
import { focusPanel, openSheet, sign, unsign } from "../shell/state";
import type { PanelDef } from "../shell/types";
import { Ask, Findings } from "./question";
import { PieceRow } from "./swarmpiece";
import { Computers, Limits, planItem, planSignId, TestWays, tokenWords, type Change } from "./swarmplan";
import { accepted, atWork, going, isIn, kept, pieceNamed, shownOf, stoppable, swarmOf, useSwarms, withoutPiece, type SwarmsHandle } from "./swarms";
import "./swarm.css";

/** The panel these stand in. */
export const SWARM = "swarm";

/** What a goal's row says and offers of swarms. */
export interface GoalSwarm {
  acts: { id: string; label: string; go: () => void; off?: boolean }[];
  note?: string;
  refused?: string;
}

/** Where it stands, in one sentence (its reason, if it has one, is said after it). */
export function standing(s: Swarm): string {
  const all = kept(s);
  const at = { done: all.filter(isIn).length, total: all.length };
  if (s.status === "working") {
    const n = all.filter(atWork).length;
    return n ? t("swarm.is.working", { n, ...at }) : t("swarm.is.between", at);
  }
  if (s.status === "asking" || s.status === "paused") return t(`swarm.is.${s.status}`, at);
  if (s.status === "handed_over") {
    const n = s.chapters.filter((c) => c.run || c.findings?.length).length;
    return n ? t("swarm.is.handed_over", { n }) : t("swarm.is.handed_over.none");
  }
  return t(`swarm.is.${s.status}`);
}

const NO_RUNS: readonly AgentRun[] = [];

const whyOf = (s: Swarm): string => (s.reason ? said(s.reason, s.reason_code) : "");

export function useSwarmPanel({
  project,
  plan,
  closed,
  settings,
  runs = NO_RUNS,
}: {
  project: SpaceSummary;
  /** null while the roadmap is not read. */
  plan: Roadmap | null;
  closed: boolean;
  settings?: readonly UsageSetting[];
  /** null while the runs are not read; left out where nothing runs. */
  runs?: readonly AgentRun[] | null;
}): { panel: PanelDef; line: ReactNode; ofGoal: (goal: Goal) => GoalSwarm | null; questions?: PanelDef } {
  // without a folder there is nothing to build in: a swarm looks something up instead
  const asks = !!plan && !plan.folder;
  const handle = useSwarms(project.id, !!plan);
  const { load, reload, took } = handle;
  const [picked, setPicked] = useState<string | null>(null);
  const [giving, setGiving] = useState<string | null>(null);
  const [notGiven, setNotGiven] = useState<{ goal: string; why: string } | null>(null);
  const simulated = useMain((s) => !!s.engine?.simulated);
  const locale = useLocale();
  const list = load.state === "ready" ? load.data.swarms : [];
  const shown = shownOf(list, picked);
  const goalOf = (s: Swarm) => plan?.goals.find((g) => g.id === s.goal);

  const open = (s: Swarm) => {
    setPicked(s.id);
    focusPanel(SWARM);
  };
  const give = (goal: Goal) => {
    setGiving(goal.id);
    setNotGiven(null);
    api
      .draftSwarm(project.id, { goal: goal.id })
      .then(
        ({ swarm }) => {
          took(swarm);
          open(swarm);
        },
        (e: unknown) => {
          setNotGiven({ goal: goal.id, why: reasonOf(e, t("swarm.refused")) });
          reload();
        },
      )
      .finally(() => setGiving(null));
  };

  // the plan waits on the trusted frame as long as it waits here: read whole, and signed there
  const waits = closed ? undefined : list.find((s) => s.status === "to_sign");
  const goalName = waits ? goalOf(waits)?.title : undefined;
  const item = useMemo(
    () => (waits ? planItem(waits, { project: project.name, goal: goalName, simulated }, took, reload) : null),
    // the locale words it again
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [waits, project.name, goalName, simulated, took, reload, locale],
  );
  useEffect(() => {
    if (item) sign(item);
  }, [item]);
  const signId = item?.id;
  useEffect(() => (signId ? () => unsign(signId) : undefined), [signId]);

  const ofGoal = (goal: Goal): GoalSwarm | null => {
    const refused = notGiven?.goal === goal.id ? notGiven.why : undefined;
    const may = goal.status === "queued" && !closed;
    if (load.state === "problem") return may ? { acts: [], note: t("swarm.goal.notRead", { why: load.reason }) } : null;
    if (load.state !== "ready") return null;
    const mine = swarmOf(load.data.swarms, goal);
    const acts: GoalSwarm["acts"] = mine ? [{ id: "open", label: t("swarm.goal.open"), go: () => open(mine) }] : [];
    if (!may || (mine && going(mine))) return acts.length || refused ? { acts, refused } : null;
    if (load.data.able) return { acts: [{ id: "give", label: giving === goal.id ? t("swarm.goal.giving") : t("swarm.goal.give"), go: () => give(goal), off: giving !== null }, ...acts], refused };
    const { reason, reason_code } = load.data;
    return { acts, note: reason ? t("swarm.goal.notAble", { why: said(reason, reason_code) }) : t("swarm.goal.notAble.bare"), refused };
  };

  const goal = shown && goalOf(shown);
  const again = shown && goal && load.state === "ready" && load.data.able && !list.some(going) && (shown.status === "failed" || shown.status === "stopped") && goal.status === "queued" && !closed ? () => give(goal) : undefined;
  const panel: PanelDef = {
    id: SWARM,
    title: t("swarm.title"),
    sub: shown ? isolated(shown.title) : undefined,
    tag: shown && simulated ? t("swarm.simulated") : undefined,
    spare: true,
    ...(load.state === "problem"
      ? { state: "error", problem: load.reason, retry: reload }
      : shown
        ? { state: "ready" }
        : load.state === "reading" && plan
          ? { state: "loading", wait: t("swarm.reading") }
          : { state: "empty", empty: t(asks ? "swarm.question.none" : "swarm.none") }),
    body: shown ? <Watched key={shown.id} swarm={shown} handle={handle} closed={closed} runs={runs} /> : undefined,
    more: shown ? () => <Beside key={shown.id} swarm={shown} handle={handle} closed={closed} settings={settings} others={list.filter((s) => s.id !== shown.id)} pick={setPicked} again={again} /> : undefined,
  };

  const above = line(load, list, reload, open);
  const questions: PanelDef | undefined = asks
    ? {
        id: "questions",
        title: t("swarm.question"),
        ...(load.state === "reading" ? { state: "loading", wait: t("swarm.reading") } : load.state === "none" ? { state: "empty", empty: t("swarm.question.none") } : { state: "ready" }),
        body:
          load.state === "ready" || load.state === "problem" ? (
            <div className="ow-stack">
              {above}
              {load.state === "ready" && !closed && !list.some(going) ? (
                <Ask
                  space={project.id}
                  able={load.data}
                  asked={(swarm) => {
                    took(swarm);
                    open(swarm);
                  }}
                />
              ) : null}
              <Over swarms={list.filter((s) => !going(s))} open={open} none={load.state === "ready" && !list.length && closed} />
            </div>
          ) : undefined,
      }
    : undefined;
  return { panel, line: above, ofGoal, questions };
}

/** What was looked up before, the newest first. */
function Over({ swarms, open, none }: { swarms: readonly Swarm[]; open: (s: Swarm) => void; none: boolean }) {
  if (!swarms.length) return none ? <p className="ow-none">{t("swarm.question.none")}</p> : null;
  return (
    <ul className="ow-list ow-asked">
      {swarms.map((s) => (
        <li key={s.id}>
          <button type="button" className="lm-link" aria-label={t("swarm.others.open", { name: s.title })} onClick={() => open(s)}>
            <span dir="auto">{s.title}</span>
          </button>
          <small>
            {stampOf(s.created)} · {standing(s)}
          </small>
        </li>
      ))}
    </ul>
  );
}

/** Above the runs: the swarm that goes, or that its list could not be read. One that is over is found on its goal,
 *  and its chapters among the runs. */
function line(load: SwarmsHandle["load"], list: readonly Swarm[], reload: () => void, open: (s: Swarm) => void): ReactNode {
  if (load.state === "problem")
    return (
      <p className="ow-warn">
        {t("swarm.problem")} {load.reason === t("swarm.problem") ? null : <span dir="auto">{load.reason}</span>}{" "}
        <button type="button" className="lm-link" onClick={reload}>
          {t("panel.retry")}
        </button>
      </p>
    );
  const s = list.find(going);
  if (!s) return null;
  return (
    <div className="ow-offer">
      <p dir="auto">
        <b>{s.title}</b>
      </p>
      <p>{standing(s)}</p>
      <button type="button" className="ow-mini" onClick={() => open(s)}>
        {t("swarm.line.open")}
      </button>
    </div>
  );
}

/** One change to a swarm at a time, with why it was refused. */
function useActs(handle: SwarmsHandle) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  const { took, reload } = handle;
  const act = useCallback(
    async (doing: Promise<SwarmAnswer>): Promise<boolean> => {
      setBusy(true);
      setRefused("");
      try {
        took((await doing).swarm);
        return true;
      } catch (e) {
        setRefused(reasonOf(e, t("swarm.refused")));
        reload(); // what stands, not what was tried
        return false;
      } finally {
        setBusy(false);
      }
    },
    [took, reload],
  );
  return { busy, refused, act };
}

function Refusal({ why }: { why: string }) {
  return why ? (
    <p className="ow-warn" role="alert" dir="auto">
      {why}
    </p>
  ) : null;
}

/** The panel itself: where it stands, a question, and the pieces chapter by chapter. */
function Watched({ swarm: s, handle, closed, runs }: { swarm: Swarm; handle: SwarmsHandle; closed: boolean; runs: readonly AgentRun[] | null }) {
  const { busy, refused, act } = useActs(handle);
  const why = whyOf(s);
  const editable = s.status === "to_sign" && !closed;
  const planned = editable || s.status === "to_sign" || s.status === "drafting";
  const change: Change = (body) => act(api.changeSwarm(s.id, body));
  const edit = (p: SwarmPiece) =>
    editable
      ? {
          busy,
          save: (next: SwarmPiece) => change({ pieces: s.pieces.map((x) => (x.id === p.id ? next : x)) }),
          remove: () => void change(withoutPiece(s, p.id)),
        }
      : undefined;
  const pieces = planned ? s.pieces : kept(s);
  const rest = pieces.filter((p) => !s.chapters.some((c) => c.id === p.chapter));
  const dropped = planned ? [] : s.pieces.filter((p) => p.status === "dropped");
  const rows = (some: readonly SwarmPiece[]) => (
    <ul className="ow-runs">
      {some.map((p) => (
        <PieceRow key={p.id} swarm={s} piece={p} edit={edit(p)} />
      ))}
    </ul>
  );
  return (
    <div className="ow-stack ow-swarm" data-lm-stay="">
      <p className="ow-line ow-standing" role="status">
        {standing(s)}
        {why ? (
          <>
            {" "}
            <span dir="auto">{why}</span>
          </>
        ) : null}
      </p>
      <Refusal why={refused} />
      {s.question && s.status === "asking" ? <Question swarm={s} closed={closed} busy={busy} answer={(option) => void act(api.answerSwarm(s.id, { question: s.question!.id, option }))} /> : null}
      {s.chapters.map((c, i) => {
        const mine = pieces.filter((p) => p.chapter === c.id);
        return (
          <section key={c.id} className="ow-chapter">
            <h4 dir="auto">{t("swarm.chapter", { n: i + 1, title: c.title })}</h4>
            {c.what ? (
              // with findings it is the answer, no longer what the chapter was to be
              <p className={c.findings?.length ? "ow-line" : "ow-meta"} dir="auto">
                {c.what}
              </p>
            ) : null}
            {planned || (going(s) && !c.run) ? null : <Handed space={s.space_id} chapter={c} went={mine.some(isIn)} runs={runs} />}
            {mine.length ? rows(mine) : null}
          </section>
        );
      })}
      {rest.length ? (
        <section className="ow-chapter">
          {s.chapters.length ? <h4>{t("swarm.chapter.rest")}</h4> : null}
          {rows(rest)}
        </section>
      ) : null}
      {dropped.length ? (
        <section className="ow-chapter">
          <h4>{t("swarm.dropped")}</h4>
          <ul className="ow-list">
            {dropped.map((p) => (
              <li key={p.id}>
                <span dir="auto">{p.title}</span>
                <small dir="auto">{p.reason ? said(p.reason, p.reason_code) : (s.decisions.filter((d) => d.what === "drop" && d.piece === p.id).at(-1)?.why ?? t("swarm.dropped.noWhy"))}</small>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Question({ swarm: s, closed, busy, answer }: { swarm: Swarm; closed: boolean; busy: boolean; answer: (option: number) => void }) {
  const q = s.question!;
  const about = q.piece ? pieceNamed(s, q.piece) : undefined;
  return (
    <section className="ow-offer" aria-label={t("swarm.ask")}>
      <h4>{t("swarm.ask")}</h4>
      <p dir="auto">{said(q.text, q.text_code)}</p>
      {about ? <p className="ow-meta">{t("swarm.ask.about", { name: about.title })}</p> : null}
      {closed ? null : (
        <span className="ow-acts">
          {q.options.map((words, i) => (
            <button key={i} type="button" className="ow-mini ow-option" dir="auto" disabled={busy} onClick={() => answer(i)}>
              {said(words, q.options_code[i])}
            </button>
          ))}
        </span>
      )}
    </section>
  );
}

/** What became of a chapter: its run's own card, or the findings it kept. */
function Handed({ space, chapter: c, went, runs }: { space: string; chapter: SwarmChapter; went: boolean; runs: readonly AgentRun[] | null }) {
  if (c.findings?.length) return <Findings space={space} ids={c.findings} />;
  if (!c.run) return <p className="ow-meta">{t(went ? "swarm.over.not" : "swarm.over.empty")}</p>;
  if (!runs) return <p className="ow-warn">{t("swarm.over.notRead")}</p>;
  const run = runs.find((r) => r.id === c.run);
  if (!run) return <p className="ow-meta">{t("swarm.over.gone")}</p>;
  if (run.status === "done") return <p className="ow-line">{t(run.by_word ? "swarm.over.done.word" : "swarm.over.done")}</p>;
  if (run.status !== "review") return <p className="ow-meta">{t("swarm.over.other", { status: t(`openwork.runs.status.${run.status}`) })}</p>;
  if (!run.card || run.merging) return <p className="ow-meta">{t("swarm.over.preparing")}</p>;
  return (
    <>
      <p className="ow-line">{t("swarm.over.waits")}</p>
      <button type="button" className="ow-mini" onClick={() => openSheet(run.card)}>
        {t("openwork.act.merge")}
      </button>
    </>
  );
}

/** The column: before the signature what it allows; afterwards what it used, how to stop it and what she decided. */
function Beside({
  swarm: s,
  handle,
  closed,
  settings,
  others,
  pick,
  again,
}: {
  swarm: Swarm;
  handle: SwarmsHandle;
  closed: boolean;
  settings?: readonly UsageSetting[];
  others: readonly Swarm[];
  pick: (id: string) => void;
  again?: () => void;
}) {
  const { busy, refused, act } = useActs(handle);
  const change: Change = (body) => act(api.changeSwarm(s.id, body));
  const stop = (hand_over: boolean) => act(api.stopSwarm(s.id, { hand_over }));
  const planned = s.status === "to_sign" || s.status === "drafting";
  return (
    <div className="ow-stack ow-beside">
      <Refusal why={refused} />
      {s.red_before?.length ? (
        <div>
          <p className="ow-warn">{t("swarm.red_before", { n: s.red_before.length })}</p>
          {s.red_before.map((command) => (
            <p key={command} className="ow-meta" dir="ltr">
              <code>{command}</code>
            </p>
          ))}
        </div>
      ) : null}
      {s.status === "to_sign" ? (
        <>
          {s.alone ? <p className="ow-warn">{t("swarm.alone", { why: isolated(said(s.alone, s.alone_code)) })}</p> : null}
          <Limits swarm={s} settings={settings} fixed={closed} busy={busy} change={change} />
          <TestWays swarm={s} fixed={closed} busy={busy} change={change} />
          <Computers swarm={s} fixed={closed} busy={busy} change={change} />
        </>
      ) : null}
      {planned && !closed ? (
        <span className="ow-acts">
          {s.status === "to_sign" ? (
            <button type="button" className="lm-btn" disabled={busy} onClick={() => openSheet(planSignId(s))}>
              {t("swarm.sign.review")}
            </button>
          ) : null}
          <button type="button" className="ow-mini" disabled={busy} onClick={() => void stop(false)}>
            {t("swarm.discard")}
          </button>
        </span>
      ) : null}
      {planned ? null : (
        <>
          <Use swarm={s} />
          {stoppable(s) && !closed ? <Stop n={s.pieces.filter(isIn).length} busy={busy} stop={stop} /> : null}
          {again ? (
            <button type="button" className="ow-mini" onClick={again}>
              {t("swarm.again")}
            </button>
          ) : null}
          <Decisions swarm={s} />
        </>
      )}
      {others.length ? (
        <section className="ow-stack">
          <h5>{t("swarm.others")}</h5>
          <ul className="ow-list">
            {others.map((o) => (
              <li key={o.id}>
                <button type="button" className="lm-link" aria-label={t("swarm.others.open", { name: o.title })} onClick={() => pick(o.id)}>
                  <span dir="auto">{o.title}</span>
                </button>
                <small>
                  {stampOf(o.created)} · {standing(o)}
                </small>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

const share = (n: number, of: number): string => `${of > 0 ? Math.min(100, Math.max(0, (n / of) * 100)) : 0}%`;

function Use({ swarm: s }: { swarm: Swarm }) {
  const { used, limits } = s;
  const number = (n: number) => numberFormat().format(n);
  const live = going(s);
  const took = accepted(s).length;
  const spent = used.tokens - (used.assumed ?? 0);
  const words = { used: tokenWords(spent), max: tokenWords(limits.tokens_max) };
  return (
    <section className="ow-stack">
      <h5>{t("swarm.use")}</h5>
      <div className="ow-spent">
        <span>{t("swarm.use.tokens")}</span>
        <i className="ow-meter ow-meter--held" aria-hidden="true" data-near={used.tokens + used.held >= limits.tokens_max ? "" : undefined}>
          <i style={{ inlineSize: share(used.tokens, limits.tokens_max) }} />
          {live && used.held ? <i data-held="" style={{ inlineSize: share(Math.min(used.held, limits.tokens_max - used.tokens), limits.tokens_max) }} /> : null}
        </i>
        <small>{live ? t("swarm.use.tokens.said", { ...words, held: tokenWords(used.held) }) : t("swarm.use.tokens.over", words)}</small>
        {used.assumed ? <small>{t("swarm.use.tokens.assumed", { tokens: tokenWords(used.assumed) })}</small> : null}
      </div>
      <dl className="ow-how">
        <dt>{t("swarm.use.time")}</dt>
        <dd>{t("swarm.use.of", { used: lengthOf(used.minutes), max: lengthOf(limits.minutes_max) })}</dd>
        <dt>{t("swarm.use.tries")}</dt>
        <dd>{t("swarm.use.of", { used: number(used.tries), max: number(limits.tries_max) })}</dd>
        {live ? (
          <>
            <dt>{t("swarm.use.agents")}</dt>
            <dd>
              {[t("swarm.sign.agents.here", { n: limits.workers }), ...s.devices.filter((d) => d.chosen).map((d) => t("swarm.sign.agents.there", { n: d.workers, name: d.name }))].map((w) => (
                <span key={w} className="ow-oneper">
                  {w}
                </span>
              ))}
            </dd>
          </>
        ) : (
          <>
            <dt>{t("swarm.use.each")}</dt>
            <dd>{took ? t("swarm.use.each.said", { n: took, tokens: tokenWords(spent / took) }) : t("swarm.use.each.none")}</dd>
          </>
        )}
      </dl>
    </section>
  );
}

/** Stop asks once, and only what there is to ask: whether what is in is handed over. */
function Stop({ n, busy, stop }: { n: number; busy: boolean; stop: (hand_over: boolean) => Promise<boolean> }) {
  const [asking, setAsking] = useState(false);
  const words = n ? t("swarm.stop.ask", { n }) : t("swarm.stop.askNone");
  return (
    <div className="ow-stack">
      <button type="button" className="ow-mini" aria-expanded={asking} disabled={busy} onClick={() => setAsking(!asking)}>
        {t("swarm.stop")}
      </button>
      {asking ? (
        <div className="ow-offer" role="group" aria-label={words}>
          <p>{words}</p>
          <span className="ow-acts">
            {n ? (
              <button type="button" className="ow-mini" disabled={busy} onClick={() => void stop(true)}>
                {t("swarm.stop.hand")}
              </button>
            ) : null}
            <button type="button" className="ow-mini" disabled={busy} onClick={() => void stop(false)}>
              {t(n ? "swarm.stop.drop" : "swarm.stop.yes")}
            </button>
            <button type="button" className="ow-mini" onClick={() => setAsking(false)}>
              {t("swarm.stop.no")}
            </button>
          </span>
        </div>
      ) : null}
    </div>
  );
}

/** Lines of a test, as they stand in the file. */
function Lines({ label, text }: { label: string; text?: string }) {
  if (!text) return null;
  return (
    <>
      <small>{label}</small>
      <pre className="ow-lines" dir="ltr">
        {text}
      </pre>
    </>
  );
}

function Decisions({ swarm: s }: { swarm: Swarm }) {
  return (
    <section className="ow-stack">
      <h5>{t("swarm.did")}</h5>
      {s.decisions.length ? (
        <ol className="ow-list">
          {s.decisions.map((d, i) => (
            <li key={i}>
              <span>
                {t(`swarm.did.${d.what}`)}: <bdi>{pieceNamed(s, d.piece)?.title ?? t("swarm.piece.gone")}</bdi>
              </span>
              <span dir="auto">{said(d.why, d.why_code)}</span>
              {d.before !== undefined || d.after !== undefined ? (
                <details>
                  <summary>{t("swarm.did.lines")}</summary>
                  <Lines label={t("swarm.did.before")} text={d.before} />
                  <Lines label={t("swarm.did.after")} text={d.after} />
                </details>
              ) : null}
              <small>
                <time dateTime={d.at} title={stampOf(d.at)}>
                  {clockOf(d.at)}
                </time>
              </small>
            </li>
          ))}
        </ol>
      ) : (
        <p className="ow-meta">{t("swarm.did.none")}</p>
      )}
    </section>
  );
}
