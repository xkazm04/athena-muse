// What Athena keeps (ADR 0039, ADR 0099): a project's memory, or core's, whose facts a project recalls by match.
// The facts and the exchanges, newest first, each with where it came from; one layer down every word of it
// is read and can be changed (the list holds only a line), it can be forgotten (restorable for a day, from Forgotten), a project's fact made core and a core
// fact moved back into a project. A fact can be told in the person's own words. A project says whether
// core's facts reach it; core lists what a paired computer holds otherwise. What was kept from the talk
// outside any project says who else finds it: nobody, or the one project it was about (ADR NEXT-pa). It
// reads again whenever a memory changes (`memory_changed`) or a turn ends.

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import * as api from "../../lib/api";
import { DaemonError } from "../../lib/daemon";
import { CORE, MEMORY_TEXT_MAX, type ForgottenRow, type MemoryConflicts, type MemoryDetail, type MemoryKind, type MemoryPage, type MemoryRow, type SpaceSummary } from "../../lib/contract";
import { isClosed, reasonOf, useMain } from "../../main/store";
import { t, type MessageKey } from "../locale/t";
import { usePrompts, useStageHead } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import { back, drill, type HeadSpec } from "../shell/state";
import type { PanelDef, Prompt, StageProps } from "../shell/types";
import { ago, stamp, useRead, type Load } from "./load";
import { Fit, Hold, Refusal, Switch, Whose } from "./parts";
import { Missing } from "./project/ProjectPlace";

/** The most rows one list reads (the daemon's MEMORY_LIMIT_MAX). */
export const MEMORY_PAGE = 200;

const BY: Record<NonNullable<MemoryRow["by"]>, MessageKey> = {
  person: "places.mem.by.person",
  athena: "places.mem.by.athena",
  twin: "places.mem.by.twin",
  agent: "places.mem.by.agent",
  device: "places.mem.by.device",
};

/** Where a memory came from, and when: "you told her · 3 days ago". */
export function originOf(row: MemoryRow): string {
  const by = row.by ? (row.by === "device" && row.device ? t("places.mem.by.device.named", { device: row.device }) : t(BY[row.by])) : "";
  const when = ago(row.created);
  const edited = row.edited ? t("places.mem.edited") : "";
  return [by, when, edited].filter(Boolean).join(" · ");
}

/** Who else finds what was kept from the talk outside any project: in a few words for the list, and whole.
 *  Null for any other memory. */
export function whoFinds(row: MemoryRow, spaces: readonly SpaceSummary[]): { mark: string; who: string; whole: string } | null {
  if (row.personal) return { mark: t("partner.mem.personal"), who: t("partner.mem.personal.who"), whole: t("partner.mem.personal.whole") };
  if (row.about === undefined) return null;
  const name = spaces.find((s) => s.id === row.about)?.name ?? t("partner.mem.project");
  return { mark: t("partner.mem.about", { name }), who: t("partner.mem.about.who"), whole: t("partner.mem.about.whole", { name }) };
}

/** What paired computers hold otherwise. A daemon running without its pairing layer has no such route
 *  and nothing to compare, so its 404 reads as none. */
export async function readConflicts(): Promise<MemoryConflicts> {
  try {
    return await api.memoryConflicts();
  } catch (e) {
    if (e instanceof DaemonError && e.status === 404) return { conflicts: [], total: 0 };
    throw e;
  }
}

export function MemoryPlace({ project, step }: StageProps) {
  const spacesLoad = useMain((s) => s.spacesLoad);
  const spacesProblem = useMain((s) => s.spacesProblem);
  const loadSpaces = useMain((s) => s.loadSpaces);
  const core = step === "core" || step === null;
  if (core) return <Kept key="core" project={null} />;
  if (project) return <Kept key={project.id} project={project} />;
  return <Missing reading={spacesLoad !== "ready" && spacesLoad !== "problem"} problem={spacesLoad === "problem" ? spacesProblem : ""} retry={() => void loadSpaces()} id={step ?? ""} />;
}

function Kept({ project }: { project: SpaceSummary | null }) {
  const ref = project?.id ?? CORE;
  const rev = useMain((s) => s.memoryRev);
  const spaces = useMain((s) => s.spaces);
  const key = `${ref}:${rev}`;
  const [facts, retryFacts, factsStale] = useRead<MemoryPage>(() => api.memory(ref, "fact", MEMORY_PAGE), key, t("places.mem.problem"));
  const [episodes, retryEpisodes, episodesStale] = useRead<MemoryPage>(() => api.memory(ref, "episode", MEMORY_PAGE), key, t("places.mem.problem"));
  const [gone, retryGone] = useRead<ForgottenRow[]>(() => api.forgotten(ref), key, t("places.mem.forgotten.problem"));
  const [conflicts, retryConflicts] = useRead<MemoryConflicts>(readConflicts, key, t("places.mem.conflicts.problem"), !project);
  const reload = () => {
    retryFacts();
    retryEpisodes();
    retryGone();
  };

  const name = project?.name ?? t("places.core");
  const head = useMemo<HeadSpec>(
    () => ({
      kicker: [name, t("places.memory")],
      title: project ? t("places.mem.title", { name }) : t("places.mem.title.core"),
    }),
    [name, project],
  );
  useStageHead(head);
  const prompts = useMemo<Prompt[]>(() => [{ label: t("places.mem.prompt.know") }, { label: t("places.mem.prompt.forget") }], []);
  usePrompts(prompts);

  const factsPanel = listPanel({
    id: "facts",
    kind: "fact",
    load: facts,
    stale: factsStale,
    retry: retryFacts,
    spaces,
    span: 7,
    open: (row) => drill(t("places.mem.fact"), <Detail spaceRef={ref} project={project} row={row} spaces={spaces} onDone={reload} />, "facts"),
    head: <Tell spaceRef={ref} onKept={reload} />,
  });
  const episodesPanel = listPanel({
    id: "episodes",
    kind: "episode",
    load: episodes,
    stale: episodesStale,
    retry: retryEpisodes,
    spaces,
    span: 5,
    open: (row) => drill(t("places.mem.episode"), <Detail spaceRef={ref} project={project} row={row} spaces={spaces} onDone={reload} />, "episodes"),
  });

  const forgotten: PanelDef = {
    id: "forgotten",
    title: t("places.mem.forgotten"),
    sub: gone.state === "ready" && gone.data.length ? t("places.mem.forgotten.n", { n: gone.data.length }) : undefined,
    span: 4,
    state: gone.state === "reading" ? "loading" : gone.state === "problem" ? "error" : gone.data.length ? "ready" : "empty",
    wait: t("panel.reading"),
    problem: gone.state === "problem" ? gone.reason : undefined,
    retry: retryGone,
    empty: t("places.mem.forgotten.none"),
    body: gone.state === "ready" ? <Forgotten rows={gone.data} spaceRef={ref} onRestored={reload} /> : null,
  };

  const panels: PanelDef[] = [factsPanel, episodesPanel, forgotten];
  if (project) panels.push(recallPanel(project));
  else
    panels.push({
      id: "conflicts",
      title: t("places.mem.conflicts"),
      span: 4,
      state: conflicts.state === "reading" ? "loading" : conflicts.state === "problem" ? "error" : conflicts.data.total ? "ready" : "empty",
      wait: t("panel.reading"),
      problem: conflicts.state === "problem" ? conflicts.reason : undefined,
      retry: retryConflicts,
      empty: t("places.mem.conflicts.none"),
      body:
        conflicts.state === "ready" ? (
          <ul className="lm-pl-list">
            {conflicts.data.conflicts.map((c) => (
              <li key={`${c.peer_id}:${c.id}`}>
                {c.ours ?? c.id}
                <small>{c.withdrawn ? t(c.withdrawn === "deleted" ? "places.mem.conflict.deleted" : "places.mem.conflict.corrected") : t("places.mem.conflict.theirs", { words: c.theirs ?? "" })}</small>
              </li>
            ))}
          </ul>
        ) : null,
    });
  panels.push(whosePanel(project, spaces));
  return <PanelGrid panels={panels} label={t("places.mem.panels")} />;
}

interface ListSpec {
  id: string;
  kind: MemoryKind;
  load: Load<MemoryPage>;
  stale: string;
  retry: () => void;
  spaces: readonly SpaceSummary[];
  span: number;
  open: (row: MemoryRow) => void;
  head?: ReactNode;
}

function listPanel({ id, kind, load, stale, retry, spaces, span, open, head }: ListSpec): PanelDef {
  const fact = kind === "fact";
  const page = load.state === "ready" ? load.data : null;
  return {
    id,
    title: fact ? t("places.mem.facts") : t("places.mem.episodes"),
    sub: page ? (page.showing < page.total ? t("places.mem.showing", { n: page.showing, total: page.total }) : t(fact ? "places.memory.facts.n" : "places.memory.episodes.n", { n: page.total })) : undefined,
    span,
    rows: 2,
    focusable: false,
    state: load.state === "reading" ? "loading" : load.state === "problem" ? "error" : stale ? "partial" : page?.rows.length || head ? "ready" : "empty",
    wait: t("panel.reading"),
    problem: load.state === "problem" ? load.reason : undefined,
    partial: stale,
    retry,
    empty: fact ? t("places.mem.facts.none") : t("places.mem.episodes.none"),
    body: (
      <div className="lm-pl-stack">
        {head}
        {page?.rows.length ? (
          <Fit className="lm-rows">
            {page.rows.map((r) => (
              <button key={r.id} type="button" className="lm-row lm-pl-mem" data-ref={r.line} onClick={() => open(r)}>
                <span>
                  <b>{r.line}</b>
                  <small>{originOf(r)}</small>
                  <Found by={whoFinds(r, spaces)} />
                </span>
              </button>
            ))}
          </Fit>
        ) : head ? (
          <p className="lm-pl-meta">{fact ? t("places.mem.facts.none") : t("places.mem.episodes.none")}</p>
        ) : null}
      </div>
    ),
  };
}

/** Whose a memory is, on its row, and who else finds it. */
function Found({ by }: { by: ReturnType<typeof whoFinds> }) {
  return by ? (
    <small className="lm-pl-found">
      <span className="lm-tag" dir="auto">
        {by.mark}
      </span>
      {by.who}
    </small>
  ) : null;
}

/** A fact in the person's own words. */
function Tell({ spaceRef, onKept }: { spaceRef: string; onKept: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const words = text.trim();
    if (!words || busy) return;
    setBusy(true);
    setRefusal("");
    try {
      await api.addMemory(spaceRef, words);
      setText("");
      onKept();
    } catch (err) {
      setRefusal(reasonOf(err, t("places.mem.tell.problem")));
    }
    setBusy(false);
  };
  return (
    <form className="lm-pl-inline" onSubmit={(e) => void submit(e)}>
      <label className="lm-pl-label" htmlFor="lm-pl-tell">
        {t("places.mem.tell")}
      </label>
      <div>
        <input
          id="lm-pl-tell"
          className="lm-pl-input"
          value={text}
          maxLength={MEMORY_TEXT_MAX}
          autoComplete="off"
          disabled={busy}
          placeholder={t("places.mem.tell.placeholder")}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="lm-btn" disabled={busy || !text.trim()}>
          {busy ? t("places.keeping") : t("places.keep")}
        </button>
      </div>
      <Refusal text={refusal} />
    </form>
  );
}

/** How tall the words are drawn: about as many rows as they take, and it scrolls past twelve. */
const rowsFor = (words: string) => Math.min(12, Math.max(4, words.split("\n").reduce((n, line) => n + Math.ceil((line.length || 1) / 50), 1)));

/** One memory one layer down: its words, where it came from, and what the person may do with it. */
function Detail({ spaceRef, project, row, spaces, onDone }: { spaceRef: string; project: SpaceSummary | null; row: MemoryRow; spaces: SpaceSummary[]; onDone: () => void }) {
  // The list holds a line, cut: the words edited are the whole memory, and nothing is saved before it.
  const [whole, reread] = useRead<MemoryDetail>(() => api.memoryDetail(spaceRef, row.id), `${spaceRef}:${row.id}`, t("places.mem.whole.problem"));
  const [draft, setDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const read = whole.state === "ready";
  const base = saved ?? (read ? whole.data.text.replace(/\r\n?/g, "\n") : row.line);
  const words = draft ?? base;
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const [done, setDone] = useState("");
  const [also, setAlso] = useState(false);
  const exchange = whole.state === "ready" ? whole.data.exchange : undefined;
  const open = spaces.filter((s) => !isClosed(s)); // no fact is moved into a closed project
  const [to, setTo] = useState(open[0]?.id ?? "");
  const fact = row.kind === "fact";
  const found = whoFinds(row, spaces);

  const act = async (what: () => Promise<unknown>, said: string, fallback: string, leave = false) => {
    setBusy(true);
    setRefusal("");
    try {
      await what();
      setDone(said);
      onDone();
      if (leave) back();
    } catch (e) {
      setRefusal(reasonOf(e, fallback));
    }
    setBusy(false);
  };

  return (
    <div className="lm-pl-stack">
      <dl className="lm-fields">
        <div>
          <dt>{t("places.mem.f.from")}</dt>
          <dd>{originOf(row) || t("places.mem.f.unknown")}</dd>
        </div>
        <div>
          <dt>{t("places.mem.f.kept")}</dt>
          <dd>{stamp(row.created)}</dd>
        </div>
        {found ? (
          <div>
            <dt>{t("partner.mem.f.who")}</dt>
            <dd>{found.whole}</dd>
          </div>
        ) : null}
        {row.read ? (
          <div>
            <dt>{t("places.mem.f.read")}</dt>
            <dd>{row.read}</dd>
          </div>
        ) : null}
      </dl>
      <label className="lm-pl-field">
        <span className="lm-pl-label">{t("places.mem.words")}</span>
        <textarea
          className="lm-pl-input"
          dir="auto"
          rows={rowsFor(words)}
          maxLength={MEMORY_TEXT_MAX}
          value={words}
          disabled={busy || !read}
          onChange={(e) => setDraft(e.target.value)}
        />
      </label>
      {whole.state === "reading" ? <p className="lm-pl-meta">{t("places.mem.whole.reading")}</p> : null}
      {whole.state === "problem" ? (
        <div className="lm-pl-actions">
          <Refusal text={whole.reason} />
          <button type="button" className="lm-btn" onClick={reread}>
            {t("places.mem.whole.again")}
          </button>
        </div>
      ) : null}
      {exchange ? <Switch on={also} busy={busy} label={t("places.mem.forget.exchange")} sub={exchange.line} onToggle={() => setAlso((v) => !v)} /> : null}
      <p className="lm-pl-meta">{t("places.mem.forget.stays")}</p>
      <div className="lm-pl-actions">
        <button
          type="button"
          className="lm-btn"
          data-primary=""
          disabled={busy || !read || !words.trim() || words.trim() === base.trim()}
          onClick={() =>
            void act(
              async () => {
                await api.editMemory(spaceRef, row.id, words.trim());
                setSaved(words.trim());
                setDraft(null);
              },
              t("places.mem.saved"),
              t("places.mem.edit.problem"),
            )
          }
        >
          {t("places.mem.save")}
        </button>
        <Hold label={t("places.mem.forget")} disabled={busy} onDone={() => act(() => api.deleteMemory(spaceRef, row.id, also && !!exchange), t("places.mem.forgot"), t("places.mem.forget.problem"), true)} />
      </div>
      {fact && project ? (
        <div className="lm-pl-actions">
          <button
            type="button"
            className="lm-btn"
            disabled={busy}
            onClick={() => void act(() => api.makeCore(project.id, row.id), t("places.mem.cored"), t("places.mem.core.problem"), true)}
          >
            {t("places.mem.core")}
          </button>
          <small className="lm-pl-meta">{t("places.mem.core.help")}</small>
        </div>
      ) : null}
      {fact && !project && open.length ? (
        <div className="lm-pl-inline">
          <label className="lm-pl-label" htmlFor="lm-pl-move">
            {t("places.mem.move")}
          </label>
          <div>
            <select id="lm-pl-move" className="lm-pl-input" value={to} disabled={busy} onChange={(e) => setTo(e.target.value)}>
              {open.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <button type="button" className="lm-btn" disabled={busy || !to} onClick={() => void act(() => api.moveMemory(row.id, to), t("places.mem.moved"), t("places.mem.move.problem"), true)}>
              {t("places.mem.move.do")}
            </button>
          </div>
        </div>
      ) : null}
      {done ? (
        <p className="lm-pl-meta" role="status">
          {done}
        </p>
      ) : null}
      <Refusal text={refusal} />
    </div>
  );
}

function Forgotten({ rows, spaceRef, onRestored }: { rows: ForgottenRow[]; spaceRef: string; onRestored: () => void }) {
  const [refusal, setRefusal] = useState("");
  const [busy, setBusy] = useState("");
  const restore = async (id: string) => {
    setBusy(id);
    setRefusal("");
    try {
      await api.restoreMemory(spaceRef, id);
      onRestored();
    } catch (e) {
      setRefusal(reasonOf(e, t("places.mem.restore.problem")));
    }
    setBusy("");
  };
  return (
    <div className="lm-pl-stack">
      <ul className="lm-pl-list">
        {rows.map((r) => (
          <li key={r.id} className="lm-pl-gone">
            <span>
              {r.line}
              <small>{t("places.mem.until", { when: ago(r.restore_until) })}</small>
            </span>
            <button type="button" className="lm-btn" disabled={busy === r.id} onClick={() => void restore(r.id)}>
              {t("places.mem.restore")}
            </button>
          </li>
        ))}
      </ul>
      <Refusal text={refusal} />
    </div>
  );
}

function recallPanel(project: SpaceSummary): PanelDef {
  return {
    id: "recall",
    title: t("places.recall"),
    span: 4,
    focusable: false,
    state: "ready",
    body: <Recall project={project} />,
  };
}

function Recall({ project }: { project: SpaceSummary }) {
  const loadSpaces = useMain((s) => s.loadSpaces);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState("");
  const on = project.core_recall !== false;
  const toggle = async () => {
    setBusy(true);
    setRefusal("");
    try {
      await api.setCoreRecall(project.id, !on);
      await loadSpaces();
    } catch (e) {
      setRefusal(reasonOf(e, t("places.recall.problem")));
    }
    setBusy(false);
  };
  return (
    <div className="lm-pl-stack">
      <Switch on={on} busy={busy} label={t("places.recall")} sub={on ? t("places.recall.on") : t("places.recall.off")} onToggle={() => void toggle()} />
      <p className="lm-pl-meta">{t("places.recall.help")}</p>
      <Refusal text={refusal} />
    </div>
  );
}

/** Every other memory: core's, and each project's. */
function whosePanel(project: SpaceSummary | null, spaces: SpaceSummary[]): PanelDef {
  const navigate = useMain.getState().navigate;
  return {
    id: "whose",
    title: t("places.mem.whose"),
    span: 4,
    focusable: false,
    state: "ready",
    body: (
      <div className="lm-pl-stack">
        <Whose label={t("places.mem.whose")} current={project?.id ?? CORE} spaces={spaces} pick={(id) => navigate(id === CORE ? { view: "core" } : { view: "memory", id })} />
        <p className="lm-pl-meta lm-pl-clamp">{t("places.mem.whose.line")}</p>
      </div>
    ),
  };
}
