// A project's twin being issued (`#projects/<id>/twin` until it is live), in conversation with Athena:
// her question with its suggestions, the document taking shape place by place (her pieces in pencil until
// the person keeps them, theirs in ink), the slip her question needs, and the dress rehearsal on a Notion
// practice page, each draft marked as the person or not. Going live is signed in the trusted frame.
// The person answers her in the question box; nothing is sent to anyone while it is set up.

import { useMemo, useState } from "react";
import * as api from "../../lib/api";
import type { MissionTurn, Piece, SpaceSummary, TwinDetail } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { useAskHandler, useLumen, usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { openSheet, sign, type HeadSpec } from "../shell/state";
import type { PanelDef, Prompt } from "../shell/types";
import { beginSetup, rehearse, sayToTwin, useConverse, useRehearsal } from "./converse";
import { channelLevel, channelName, PLACES, placeName } from "./format";
import { Chip, nameIn, Problem, ToProject, Turn } from "./parts";
import { Slip } from "./Slips";
import { change, keepTwin } from "./store";

// ---------- a new twin ----------

export function NewTwin({ project }: { project: SpaceSummary }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const start = async (need: string) => {
    const words = need.trim();
    if (!words || busy) return;
    setBusy(true);
    setProblem("");
    try {
      const made = await api.createTwin(project.id);
      if (!made?.id) throw new Error(t("twins.problem.unreachable"));
      keepTwin(made);
      void sayToTwin(made.id, { text: words }, words);
    } catch (e) {
      setProblem(reasonOf(e, t("twins.problem.unreachable")));
      setBusy(false);
    }
  };
  useAskHandler((q) => {
    void start(q);
    return true;
  });
  usePrompts(null);
  const head = useMemo<HeadSpec>(() => ({ kicker: [project.name, t("twins.new")], title: t("twins.new.title"), tools: <ToProject project={project} /> }), [project]);
  useStageHead(head);
  const panels: PanelDef[] = [
    {
      id: "need",
      title: t("twins.new.panel"),
      sub: t("twins.new.sub"),
      span: 8,
      rows: 2,
      state: "ready",
      focusable: false,
      body: (
        <form
          className="lm-tw-form"
          onSubmit={(e) => {
            e.preventDefault();
            void start(text);
          }}
        >
          <p>{t("twins.new.how")}</p>
          <label>
            <span>{t("twins.new.label")}</span>
            <textarea className="lm-tw-input" rows={4} value={text} placeholder={t("twins.new.placeholder")} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="lm-tw-acts">
            <button type="submit" className="lm-btn" data-primary="" disabled={busy || !text.trim()}>
              {busy ? t("twins.new.making") : t("twins.new.go")}
            </button>
            <span className="lm-tw-note">{t("twins.new.box")}</span>
          </div>
          <Problem text={problem} />
        </form>
      ),
    },
    {
      id: "steps",
      title: t("twins.new.steps"),
      span: 4,
      rows: 2,
      state: "ready",
      focusable: false,
      body: (
        <ol className="lm-tw-steps">
          {PLACES.map((p) => (
            <li key={p}>{placeName(p)}</li>
          ))}
        </ol>
      ),
    },
  ];
  return <PanelGrid panels={panels} label={t("twins.twin")} />;
}

// ---------- a twin being set up ----------

/** The mission it rehearses: the person's own, else her suggested one. */
function goalOf(twin: TwinDetail): string {
  const missions = twin.pieces.filter((p) => p.place === "mission");
  const yours = missions.filter((p) => p.origin === "you").at(-1);
  if (yours) return yours.label;
  if (twin.ask?.place === "mission" && twin.ask.panel !== "rehearsal" && twin.ask.suggestions[0]) return twin.ask.suggestions[0];
  return missions.at(-1)?.label ?? "";
}

export function SetupView({ twin }: { twin: TwinDetail }) {
  const { project } = useLumen();
  const busy = useConverse((s) => s.busy && s.twinId === twin.id);
  const problem = useConverse((s) => (s.twinId === twin.id ? s.problem : ""));
  const failed = useConverse((s) => (s.twinId === twin.id ? s.failed : null));
  const ask = twin.ask;
  const name = nameIn(project, twin);

  const head = useMemo<HeadSpec>(
    () => ({ kicker: [project?.name ?? "", name, t("twins.readiness", { n: twin.readiness })], title: busy ? t("twins.setup.thinking") : (ask?.text ?? (twin.ready ? t("twins.setup.ready") : t("twins.setup.title"))), tools: project ? <ToProject project={project} /> : null }),
    [project, name, twin.readiness, busy, ask?.text, twin.ready],
  );
  useStageHead(head);
  const prompts = useMemo<Prompt[]>(() => (ask?.suggestions ?? []).map((s) => ({ label: s, run: () => sayToTwin(twin.id, { text: "", choice: s }, s) })), [ask?.suggestions, twin.id]);
  usePrompts(prompts.length ? prompts : null);
  useAskHandler((q) => {
    void sayToTwin(twin.id, { text: q }, q);
    return true;
  });

  const panels: PanelDef[] = [
    {
      id: "ask",
      title: t("twins.setup.ask"),
      span: 3,
      state: problem ? "error" : busy ? "loading" : "ready",
      wait: t("twins.setup.thinking"),
      problem,
      retry: failed ? () => void sayToTwin(twin.id, failed.body, failed.words) : undefined,
      focusable: false,
      body: (
        <div className="lm-tw-ask">
          <p className="lm-tw-lead">{ask?.text ?? (twin.ready ? t("twins.setup.ready") : t("twins.setup.none"))}</p>
          {ask?.suggestions.length ? (
            <div className="lm-tw-acts" role="group" aria-label={t("twins.setup.suggestions")}>
              {ask.suggestions.map((s) => (
                <button key={s} type="button" className="lm-btn" disabled={busy} onClick={() => void sayToTwin(twin.id, { text: "", choice: s }, s)}>
                  {s}
                </button>
              ))}
            </div>
          ) : null}
          {ask || twin.ready ? (
            <p className="lm-tw-note">{t("twins.setup.box")}</p>
          ) : (
            <div className="lm-tw-acts">
              <button type="button" className="lm-btn" data-primary="" disabled={busy} onClick={() => beginSetup(twin.id)}>
                {t("twins.setup.begin")}
              </button>
            </div>
          )}
        </div>
      ),
    },
    {
      id: "document",
      title: t("twins.doc.title"),
      sub: t("twins.doc.sub"),
      span: ask?.panel ? 5 : 9,
      rows: 2,
      state: twin.pieces.length ? "ready" : "empty",
      empty: t("twins.doc.empty"),
      body: <Document twin={twin} />,
      more: () => <Document twin={twin} />,
    },
    // Her slip stands beside the document only while her question opens one.
    ...(ask?.panel
      ? [
          {
            id: "slip",
            title: t("twins.slip.title", { place: placeName(ask.place) }),
            span: 4,
            rows: 2,
            state: "ready" as const,
            body: <Slip twin={twin} />,
            more: () => <Slip twin={twin} />,
          },
        ]
      : []),
    {
      id: "rehearsal",
      title: t("twins.reh.title"),
      sub: t("twins.reh.sub"),
      span: 3,
      state: "ready",
      body: <RehearsalCard twin={twin} />,
      more: () => <RehearsalFull twin={twin} />,
    },
  ];
  return <PanelGrid panels={panels} label={t("twins.twin")} />;
}

/** The document: each place with its pieces; her pencil kept or dropped by the person. */
function Document({ twin }: { twin: TwinDetail }) {
  const [problem, setProblem] = useState("");
  const keep = async (p: Piece, ink: boolean) => setProblem(await change(() => (ink ? api.twinConfirm(twin.id, [p.id]) : api.twinDrop(twin.id, [p.id]))));
  return (
    <div className="lm-tw-doc">
      {PLACES.map((place) => {
        const pieces = twin.pieces.filter((p) => p.place === place);
        const cover = twin.coverage?.[place];
        return (
          <section key={place} className="lm-tw-place" data-covered={cover === 1 ? "" : undefined} aria-label={placeName(place)}>
            <h4>
              {placeName(place)}
              <small>{cover === "skipped" ? t("twins.cover.skipped") : cover === 1 ? t("twins.cover.full") : cover === 0.5 ? t("twins.cover.half") : t("twins.cover.none")}</small>
            </h4>
            {pieces.map((p) => (
              <div key={p.id} className="lm-tw-piece" data-origin={p.origin} data-confirmed={p.confirmed ? "" : undefined}>
                <span>
                  <b>{p.label}</b>
                  {p.detail ? <small>{p.detail}</small> : null}
                </span>
                {p.origin === "athena" && !p.confirmed ? (
                  <span className="lm-tw-acts">
                    <button type="button" className="lm-link" onClick={() => void keep(p, true)}>
                      {t("twins.piece.keep")}
                    </button>
                    <button type="button" className="lm-link" onClick={() => void keep(p, false)}>
                      {t("twins.piece.drop")}
                    </button>
                  </span>
                ) : (
                  <Chip tone="quiet">{p.origin === "you" ? t("twins.piece.yours") : t("twins.piece.kept")}</Chip>
                )}
              </div>
            ))}
          </section>
        );
      })}
      <Problem text={problem} />
    </div>
  );
}

/** The rehearsal's turns: those streaming now, else the one kept on the twin. */
function useTurns(twin: TwinDetail): { turns: MissionTurn[]; running: boolean; problem: string } {
  const live = useRehearsal((s) => (s.twinId === twin.id ? s : null));
  if (live?.running) return { turns: live.turns, running: true, problem: "" };
  return { turns: twin.rehearsal?.turns ?? [], running: false, problem: live?.problem ?? "" };
}

/** Going live, held in the trusted frame: what it speaks on and at what level. */
function issue(twin: TwinDetail, simulated: boolean) {
  const id = `twin-live:${twin.id}`;
  const name = twin.name || t("twins.unnamed");
  sign({
    id,
    title: t("twins.live.title", { name }),
    meta: t("twins.live.meta"),
    fields: twin.channels.map((c) => [channelName(c.kind), channelLevel(c)] as [string, string]),
    checks: [{ text: t("twins.live.writes") }, { text: t("twins.live.rule") }, { text: t("twins.live.pause") }],
    action: t("twins.live.action"),
    simulated,
    onSign: async () => {
      keepTwin(await api.twinGoLive(twin.id));
      return t("twins.live.signed", { name });
    },
  });
  openSheet(id);
}

function RehearsalCard({ twin }: { twin: TwinDetail }) {
  const { turns, running, problem } = useTurns(twin);
  const [goal, setGoal] = useState(goalOf(twin));
  const engine = useMain((s) => s.engine);
  const drafts = turns.filter((x) => x.side === "twin");
  const marked = drafts.filter((x) => x.mark).length;
  const canLive = twin.ready && drafts.length > 0 && !running;
  if (!twin.ready && !twin.rehearsal)
    return (
      <div className="lm-tw-ask">
        <p className="lm-tw-note">{t("twins.reh.notYet", { n: twin.readiness })}</p>
      </div>
    );
  return (
    <div className="lm-tw-ask">
      {drafts.length ? <p>{t("twins.reh.count", { n: drafts.length, marked })}</p> : null}
      {!drafts.length || running ? (
        <label>
          <span>{t("twins.reh.goal")}</span>
          <input className="lm-tw-input" value={goal} disabled={running} onChange={(e) => setGoal(e.target.value)} />
        </label>
      ) : null}
      <div className="lm-tw-acts">
        <button type="button" className="lm-btn" disabled={running || !goal.trim()} onClick={() => void rehearse(twin.id, goal.trim())}>
          {running ? t("twins.reh.running") : drafts.length ? t("twins.reh.again") : t("twins.reh.go")}
        </button>
        {canLive ? (
          <button type="button" className="lm-btn" data-primary="" onClick={() => issue(twin, !!engine?.simulated)}>
            {t("twins.live.go")}
          </button>
        ) : null}
      </div>
      <Problem text={problem} />
    </div>
  );
}

function RehearsalFull({ twin }: { twin: TwinDetail }) {
  const { turns, running } = useTurns(twin);
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const mark = async (turn: MissionTurn, m: "me" | "not_me" | "edited", edited?: string) => {
    setProblem(await change(() => api.twinMark(twin.id, { turn: turn.id, mark: m, ...(edited ? { edited_text: edited } : {}) })));
    setEditing(null);
  };
  return (
    <div className="lm-tw-editor">
      <p className="lm-tw-note">{t("twins.reh.how")}</p>
      {running ? (
        <p className="lm-wait" role="status">
          {t("twins.reh.running")}
        </p>
      ) : null}
      <ol className="lm-tw-turns">
        {turns.map((turn) => (
          <Turn
            key={turn.id}
            turn={turn}
            actions={
              turn.side === "twin" && !running ? (
                editing === turn.id ? (
                  <>
                    <textarea className="lm-tw-input" aria-label={t("twins.reh.edit")} rows={3} value={text} onChange={(e) => setText(e.target.value)} />
                    <button type="button" className="lm-btn" disabled={!text.trim()} onClick={() => void mark(turn, text.trim() === turn.text.trim() ? "me" : "edited", text.trim())}>
                      {t("twins.reh.save")}
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="lm-btn" aria-pressed={turn.mark === "me"} onClick={() => void mark(turn, "me")}>
                      {t("twins.mark.me")}
                    </button>
                    <button type="button" className="lm-btn" aria-pressed={turn.mark === "not_me"} onClick={() => void mark(turn, "not_me")}>
                      {t("twins.mark.not_me")}
                    </button>
                    <button
                      type="button"
                      className="lm-btn"
                      onClick={() => {
                        setEditing(turn.id);
                        setText(turn.edited_text ?? turn.text);
                      }}
                    >
                      {t("twins.reh.edit")}
                    </button>
                  </>
                )
              ) : null
            }
          />
        ))}
      </ol>
      <Problem text={problem} />
    </div>
  );
}
