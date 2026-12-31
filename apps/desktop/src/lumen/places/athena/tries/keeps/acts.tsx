// What can be done with a thing she keeps, the same in every way to show them: put right, held always, taken back, given
// away or forgotten (../../facts.tsx), taken into the talk with her, and pointed at as anything else in the window is. And
// what goes with a project, and with what she knows of the person.

import { memo, type ReactNode, useEffect, useRef, useState } from "react";
import * as api from "../../../../../lib/api";
import { CORE, MEMORY_TEXT_MAX, type MemoryConflicts, type MemoryRow, type SpaceSummary } from "../../../../../lib/contract";
import { reasonOf, useMain } from "../../../../../main/store";
import { addRef, writeAsk } from "../../../../shell/state";
import { t } from "../../../../locale/t";
import { Refusal, Switch } from "../../../parts";
import { Always, Gone, More, PutRight, SaidRows, useRows } from "../../facts";
import { act, changedHere, goTo, openPlace, usePlaces, useStill } from "../../kit";
import { byPage } from "../../store";
import { TidyHabit } from "../../Tidy";
import { ago, originOf, whoFinds } from "../../words";
import { readConflicts } from "../../You";

/** Which project a fact is kept for, by its name. */
export function usePlaceOf(): (fact: MemoryRow) => string {
  const places = usePlaces();
  return (f) => places.find((p) => p.id === f.space_id)?.name ?? "";
}

/** What a thing is called where it is pointed at: its words, and the project where that is not said by the place. */
export const refOf = (fact: MemoryRow, place = ""): string => (place ? `${place}: ${fact.line}` : fact.line);

/** One of them, open: put right where it stands, or talked about with her. */
export function Opened({ fact, place = "", onDone }: { fact: MemoryRow; place?: string; onDone: () => void }) {
  return (
    <div className="lm-keeps-open" data-fact={fact.id}>
      <PutRight fact={fact} onDone={onDone} />
      <button type="button" className="lm-ath-do" data-hers="" onClick={() => (addRef({ label: refOf(fact, place), el: null, id: fact.id }), writeAsk())}>
        {t("keeps.talk")}
      </button>
    </div>
  );
}

interface ThingProps {
  fact: MemoryRow;
  open: boolean;
  onOpen: (id: string | null) => void;
  place: string;
}
const Thing = memo(function Thing({ fact, open, onOpen, place }: ThingProps) {
  const spaces = useMain((s) => s.spaces);
  const from = useStill(() => [place, originOf(fact), whoFinds(fact, spaces)?.mark].filter(Boolean).join(" · "));
  if (open)
    return (
      <li data-open="">
        <Opened fact={fact} place={place} onDone={() => onOpen(null)} />
      </li>
    );
  return (
    <li data-always={fact.always || undefined} data-ref={refOf(fact, place)}>
      <button type="button" data-fact={fact.id} aria-expanded={false} onClick={() => onOpen(fact.id)}>
        <span dir="auto">{fact.line}</span>
        <small>{from}</small>
      </button>
    </li>
  );
});

/** Some of them, as they are read: more come with each press. One is open at a time; `open` says which, where the page does. */
const STEP = 60;
export function Things({ facts, label, placeOf, open: told, onOpen }: { facts: readonly MemoryRow[]; label: string; placeOf?: (fact: MemoryRow) => string; open?: string | null; onOpen?: (id: string | null) => void }) {
  const [own, setOwn] = useState<string | null>(null);
  const [n, setN] = useState(STEP);
  const [open, setOpen] = told === undefined || !onOpen ? [own, setOwn] : [told, onOpen];
  return (
    <>
      <ul className="lm-keeps-things" aria-label={label}>
        {facts.slice(0, n).map((f) => (
          <Thing key={f.id} fact={f} place={placeOf?.(f) ?? ""} open={open === f.id} onOpen={setOpen} />
        ))}
      </ul>
      {facts.length > n ? (
        <button type="button" className="lm-ath-do" onClick={() => setN(n + STEP)}>
          {t("athena.more", { n: facts.length - n })}
        </button>
      ) : null}
    </>
  );
}

/** One field: it finds what is typed, and where a thing can be told, keeps it in the same words. */
export function Find({ typed, onType, label, space }: { typed: string; onType: (words: string) => void; label: string; space?: string }) {
  const [busy, setBusy] = useState(false);
  const tell = async () => {
    const text = typed.trim();
    if (!text || busy || space === undefined) return;
    setBusy(true);
    if (await act(() => api.addMemory(space, text), t("athena.said.kept"))) onType("");
    setBusy(false);
  };
  return (
    <span className="lm-keeps-find">
      <input
        type="search"
        dir={typed ? "auto" : undefined}
        aria-label={label}
        placeholder={label}
        maxLength={MEMORY_TEXT_MAX}
        value={typed}
        onChange={(e) => onType(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape" || !typed) return;
          e.preventDefault();
          e.stopPropagation();
          onType("");
        }}
      />
      {space !== undefined && typed.trim() ? (
        <button type="button" className="lm-ath-do" disabled={busy} onClick={() => void tell()}>
          {t("athena.tell")}
        </button>
      ) : null}
    </span>
  );
}

/** What was said with these words in it, each leading to its day. */
export function SaidWith({ space, words }: { space: string; words: string }) {
  const said = useRows(space, "episode", words, { on: words !== "", step: 12 });
  if (!words || !said.data?.rows.length) return said.problem ? <Refusal text={said.problem} /> : null;
  return (
    <section className="lm-keeps-part">
      <h3>{t("athena.talk")}</h3>
      <SaidRows rows={said.data.rows} />
      <More part={said} />
    </section>
  );
}

/** What goes with a project: to it, to what was said there last, whether what counts everywhere counts there too, and
 *  what always holds in it and was let go. */
export function OfProject({ project, children }: { project: SpaceSummary; children?: ReactNode }) {
  const last = useRows(project.id, "episode", "", { step: 1 });
  const facts = useRows(project.id, "fact", "", { step: 1 });
  const loadSpaces = useMain((s) => s.loadSpaces);
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  const on = project.core_recall !== false;
  const said = last.data?.rows[0];
  const when = useStill(() => (said ? ago(said.created) : ""));
  const core = (facts.data?.standing ?? []).filter((f) => f.space_id === CORE);
  const { used = 0, of = 0 } = facts.data?.room ?? {};
  const recall = async () => {
    setBusy(true);
    await act(() => api.setCoreRecall(project.id, !on).then(loadSpaces).then(changedHere), "");
    if (live.current) setBusy(false);
  };
  return (
    <>
      <div className="lm-ath-deeds">
        <button type="button" className="lm-ath-do" data-hers="" onClick={() => openPlace(project)}>
          {t("athena.project.open")}
        </button>
        {said ? (
          <button type="button" className="lm-ath-do" data-hers="" onClick={() => goTo({ in: "days", id: byPage()(Date.parse(said.created)), turn: said.turn_id })}>
            {t("athena.project.last", { when })}
          </button>
        ) : null}
      </div>
      {children}
      <section className="lm-keeps-part">
        {used ? (
          <p className="lm-ath-room">
            <meter min={0} max={of} value={used} aria-hidden="true" />
            {t("keeps.room", { n: Math.max(0, of - used) })}
          </p>
        ) : null}
        <Switch on={on} busy={busy} label={t("athena.project.recall")} sub={t(on ? "athena.project.recall.on" : "athena.project.recall.off")} onToggle={() => void recall()} />
        {on && core.length ? (
          <>
            <h3>{t("athena.project.core")}</h3>
            <Always standing={core} />
          </>
        ) : null}
      </section>
      <Gone space={project.id} />
    </>
  );
}

/** What goes with what she knows of the person: that she tidies it, what another computer holds otherwise, and what was let go. */
export function OfYou() {
  return (
    <>
      <Elsewhere />
      <Gone space={CORE} />
      <TidyHabit />
    </>
  );
}

function Elsewhere() {
  const rev = useMain((s) => s.memoryRev);
  const [held, setHeld] = useState<MemoryConflicts | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let live = true;
    readConflicts().then(
      (all) => live && (setHeld(all), setProblem("")),
      (e: unknown) => live && setProblem(reasonOf(e, t("athena.elsewhere.problem"))),
    );
    return () => void (live = false);
  }, [rev]);
  if (problem) return <Refusal text={problem} />;
  if (!held?.total) return null;
  return (
    <section className="lm-ath-gone">
      <h3>{t("athena.elsewhere", { n: held.total })}</h3>
      <ul>
        {held.conflicts.map((c) => (
          <li key={`${c.peer_id}:${c.id}`}>
            <span>
              <span dir="auto">{c.ours ?? c.id}</span>{" "}
              <small>{c.withdrawn ? t(c.withdrawn === "deleted" ? "athena.elsewhere.deleted" : "athena.elsewhere.corrected") : t("athena.elsewhere.theirs", { words: c.theirs ?? "" })}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** From one page of a table to the next. */
export function Pager({ of, onPage }: { of: { page: number; pages: number }; onPage: (page: number) => void }) {
  if (of.pages < 2) return null;
  return (
    <span className="lm-keeps-pager">
      <button type="button" aria-label={t("keeps.page.before")} disabled={!of.page} onClick={() => onPage(of.page - 1)} />
      <button type="button" aria-label={t("keeps.page.after")} disabled={of.page >= of.pages - 1} onClick={() => onPage(of.page + 1)} />
    </span>
  );
}
