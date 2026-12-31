// What she keeps, and how it is put right (ADR 0039, ADR 0137): one fact with where it came from and what held before;
// opened, every word of it, who else finds it, and all that can be done with it. A list of them is found by words and read
// page by page, however many there are; a new one is told in the person's own words where nothing like it is found.

import { type FormEvent, memo, type ReactNode, useEffect, useId, useRef, useState } from "react";
import * as api from "../../../lib/api";
import { type AlwaysRoom, CORE, type ForgottenRow, MEMORY_TEXT_MAX, type MemoryDetail, type MemoryKind, type MemoryPage, type MemoryRow, type SpaceSummary } from "../../../lib/contract";
import { isClosed, reasonOf, useMain } from "../../../main/store";
import { comma } from "../../locale/format";
import { t } from "../../locale/t";
import { Refusal } from "../parts";
import { ProjectPick } from "../ProjectPick";
import { act, goTo, usePlaces, useSaid, useStill, Waiting } from "./kit";
import { byPage, keep, type Part } from "./store";
import { ago, dated, originOf, stamped, whoFinds } from "./words";

/** So many rows stand at once, and so many come with each press for more. */
const ROWS = 40;
/** Of what was said there are so many among what a search finds. */
const SAID_ROWS = 12;
/** What is typed is looked for once it rests so long. */
const TYPED_MS = 180;
/** The most one reading answers. */
const READ_MOST = 200;

// ---------- one of them ----------

interface FactProps {
  fact: MemoryRow;
  open: boolean;
  /** Which one is open now; null: none. */
  onOpen: (id: string | null) => void;
  /** Said before where it comes from: the project it is kept for, where that is not known already. */
  of?: string;
}
/** One thing she knows: its words, where they come from and what held before. Pressed, it is put right where it stands. */
const Fact = memo(function Fact({ fact, open, onOpen, of = "" }: FactProps) {
  const spaces = useMain((s) => s.spaces);
  const from = useStill(() => [of, originOf(fact), whoFinds(fact, spaces)?.mark].filter(Boolean).join(" · "));
  return (
    <li className="lm-ath-fact" data-always={fact.always || undefined} data-open={open || undefined} data-fact={fact.id}>
      <button type="button" className="lm-ath-fact__line" aria-expanded={open} onClick={() => onOpen(open ? null : fact.id)}>
        <span dir="auto">{fact.line}</span>
      </button>
      {fact.was ? (
        <p className="lm-ath-fact__was">
          {t("athena.was")} <del dir="auto">{fact.was.line}</del>
        </p>
      ) : null}
      {open ? <PutRight fact={fact} onDone={() => onOpen(null)} /> : <p className="lm-ath-fact__from">{from}</p>}
    </li>
  );
});

/** A fact that always held may be a plain one after a change: there was no room for it. */
const heldOr = (held: boolean | undefined, words: string) => (after: unknown) => (held && !!after && typeof after === "object" && "kind" in after && !("always" in after) ? t("athena.said.lost") : words);

/** The whole of its words, to be put right; held always, taken back, given to a project or to all, or let go. */
export function PutRight({ fact, onDone }: { fact: MemoryRow; onDone: () => void }) {
  const [whole, setWhole] = useState<MemoryDetail | null>(null);
  const [words, setWords] = useState(fact.line);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState(0);
  const [moving, setMoving] = useState(false);
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const { space_id: space, id: mem } = fact;
  const spaces = useMain((s) => s.spaces);
  // the list holds a line, cut: nothing is written before every word was read
  useEffect(() => {
    let live = true;
    setWhy("");
    api.memoryDetail(space, mem).then(
      (detail) => {
        if (!live) return;
        const text = detail.text.replace(/\r\n?/g, "\n");
        setWhole({ ...detail, text });
        setWords(text);
        requestAnimationFrame(() => {
          field.current?.focus({ preventScroll: true });
          field.current?.setSelectionRange(text.length, text.length);
        });
      },
      (e: unknown) => live && setWhy(reasonOf(e, t("athena.act.problem"))),
    );
    return () => void (live = false);
  }, [space, mem, tries]);
  const run = async <T,>(what: () => Promise<T>, said: string | ((after: T) => string), back?: { label: string; run: () => Promise<unknown> }) => {
    setBusy(true);
    if (await act(what, said, back)) onDone();
    else setBusy(false);
  };
  const changed = whole !== null && words.trim() !== "" && words.trim() !== whole.text.trim();
  const keep = (e: FormEvent) => {
    e.preventDefault();
    if (changed) void run(() => api.editMemory(space, mem, words.trim()), heldOr(fact.always, t("athena.said.right")), { label: t("athena.said.right.back"), run: () => api.editMemory(space, mem, whole.text) });
  };
  const exchange = whole?.exchange;
  const forget = (both: boolean) =>
    void run(() => api.deleteMemory(space, mem, both), t(both ? "athena.said.gone.both" : "athena.said.gone"), {
      label: t("athena.gone.back"),
      run: async () => {
        if (both && exchange) await api.restoreMemory(space, exchange.id);
        return api.restoreMemory(space, mem);
      },
    });
  const plain = fact.kind === "fact";
  const who = whoFinds(fact, spaces);
  const origin = useStill(() => originOf(fact));
  const about = [
    [origin || t("athena.by.unknown"), stamped(fact.created)].join(comma()),
    fact.was ? t("athena.was.until", { day: dated(fact.was.until) }) : "",
    fact.read ? t("athena.read", { what: fact.read }) : "",
    who?.whole ?? "",
  ].filter(Boolean);
  return (
    <form
      className="lm-ath-right"
      onSubmit={keep}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          e.preventDefault();
          onDone();
        } else if (e.key === "Enter" && !e.shiftKey && e.target === field.current) keep(e);
      }}
    >
      <label className="lm-announce" htmlFor={id}>
        {t("athena.right")}
      </label>
      <textarea ref={field} id={id} dir="auto" rows={Math.min(12, 1 + Math.floor(words.length / 60) + (words.match(/\n/g)?.length ?? 0))} maxLength={MEMORY_TEXT_MAX} value={words} readOnly={whole === null || busy} onChange={(e) => setWords(e.target.value)} />
      <p className="lm-ath-fact__from">{about.join(" · ")}</p>
      {why ? (
        <div className="lm-ath-deeds">
          <Refusal text={why} />
          <button type="button" className="lm-ath-do" onClick={() => setTries((n) => n + 1)}>
            {t("athena.again")}
          </button>
        </div>
      ) : null}
      <div className="lm-ath-deeds">
        <button type="submit" className="lm-ath-do" data-first="" disabled={!changed || busy}>
          {t("athena.right.keep")}
        </button>
        {plain ? (
          <button type="button" className="lm-ath-do" disabled={busy} onClick={() => void run(() => api.holdMemory(space, mem, !fact.always), t(fact.always ? "athena.said.plain" : "athena.said.always"))}>
            {t(fact.always ? "athena.always.off" : "athena.always.on")}
          </button>
        ) : null}
        {fact.was && !fact.edited ? (
          <button type="button" className="lm-ath-do" disabled={busy} onClick={() => void run(() => api.undoMemory(space, mem), t("athena.said.undone"))}>
            {t("athena.was.back")}
          </button>
        ) : null}
        {plain && space !== CORE ? (
          <button type="button" className="lm-ath-do" disabled={busy} title={t("athena.core.why")} onClick={() => void run(() => api.makeCore(space, mem), heldOr(fact.always, t("athena.said.core")))}>
            {t("athena.core")}
          </button>
        ) : null}
        {plain && space === CORE && spaces.some((s) => !isClosed(s)) ? (
          <button type="button" className="lm-ath-do" aria-expanded={moving} disabled={busy} onClick={() => setMoving((m) => !m)}>
            {t("athena.move")}
          </button>
        ) : null}
        {fact.turn_id ? (
          <button type="button" className="lm-ath-do" data-hers="" onClick={() => goTo({ in: "days", id: byPage()(Date.parse(fact.created)), turn: fact.turn_id })}>
            {t("athena.then")}
          </button>
        ) : null}
        <button type="button" className="lm-ath-do" data-away="" disabled={busy} title={t("athena.gone.stays")} onClick={() => forget(false)}>
          {t("athena.gone.do")}
        </button>
        {exchange ? (
          <button type="button" className="lm-ath-do" data-away="" data-both="" disabled={busy} title={exchange.line} onClick={() => forget(true)}>
            {t("athena.gone.both")}
          </button>
        ) : null}
      </div>
      {moving ? <Move spaces={spaces} busy={busy} onMove={(to) => void run(() => api.moveMemory(mem, to), heldOr(fact.always, t("athena.said.moved")))} /> : null}
    </form>
  );
}

/** One of core's goes to a project. No fact is moved into a closed one. */
function Move({ spaces, busy, onMove }: { spaces: readonly SpaceSummary[]; busy: boolean; onMove: (to: string) => void }) {
  const open = spaces.filter((s) => !isClosed(s));
  const [to, setTo] = useState(open[0]?.id ?? "");
  return (
    <div className="lm-ath-deeds">
      <ProjectPick className="lm-ath-pick" aria-label={t("athena.move")} spaces={open} value={to} disabled={busy} onPick={setTo} />
      <button type="button" className="lm-ath-do" data-first="" disabled={busy || !to} onClick={() => onMove(to)}>
        {t("athena.move.do")}
      </button>
    </div>
  );
}

/** Which one is being put right; one at a time. */
export function Facts({ facts, label, of }: { facts: readonly MemoryRow[]; label: string; of?: (fact: MemoryRow) => string }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="lm-ath-facts" aria-label={label}>
      {facts.map((f) => (
        <Fact key={f.id} fact={f} of={of?.(f)} open={open === f.id} onOpen={setOpen} />
      ))}
    </ul>
  );
}

/** What holds always: what the two of them agreed on, and how much more there is room for. */
export function Always({ standing, room, none }: { standing: readonly MemoryRow[]; room?: AlwaysRoom; none?: string }) {
  if (!standing.length) return none ? <p className="lm-ath-quiet">{none}</p> : null;
  const facts = [...standing].sort((a, b) => b.created.localeCompare(a.created));
  return (
    <>
      <Facts facts={facts} label={t("athena.agreed")} />
      {room ? <Room {...room} /> : null}
    </>
  );
}
export function Room({ used, of }: AlwaysRoom) {
  const left = Math.max(0, of - used);
  return (
    <p className="lm-ath-room">
      <meter min={0} max={of} value={Math.min(used, of)} aria-label={t("athena.room", { n: left })} />
      <span aria-hidden="true">{t("athena.room", { n: left })}</span>
    </p>
  );
}

/** What she let go in the last day, which can still be there again. */
export function Gone({ space }: { space: string }) {
  const [rows, setRows] = useState<ForgottenRow[]>([]);
  const [problem, setProblem] = useState("");
  const rev = useRev(space);
  useStill(() => rows.map((r) => ago(r.restore_until)).join());
  useEffect(() => {
    let live = true;
    api.forgotten(space).then(
      (all) => live && (setRows((had) => keep(had, all)), setProblem("")),
      (e: unknown) => live && setProblem(reasonOf(e, t("athena.problem"))),
    );
    return () => void (live = false);
  }, [space, rev]);
  if (problem) return <Refusal text={problem} />;
  if (!rows.length) return null;
  return (
    <section className="lm-ath-gone">
      <h3>{t("athena.gone", { n: rows.length })}</h3>
      <ul>
        {rows.map((r) => (
          <li key={r.id}>
            <span>
              <span dir="auto">{r.line}</span> <small>{t("athena.gone.until", { when: ago(r.restore_until) })}</small>
            </span>
            <button type="button" className="lm-ath-do" onClick={() => void act(() => api.restoreMemory(space, r.id), heldOr(r.always, t("athena.said.back")))}>
              {t("athena.gone.back")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------- many of them ----------

/** Moves on whenever what is kept there changed, here or by herself; what core holds always stands in every project too. */
function useRev(space: string): string {
  const rev = useMain((s) => (space ? `${s.memoryRevs[space] ?? 0}:${s.memoryRevs[CORE] ?? 0}` : s.memoryRev));
  const turn = useMain((s) => s.turnDone.n);
  const changed = useSaid((s) => s.changed);
  return `${rev}:${turn}:${changed}`;
}

/** The rows of one space, or of every one, that hold all these words: the newest first, `more` reads on. */
export function useRows(space: string, kind: MemoryKind, words: string, { on = true, step = ROWS, everywhere = false } = {}): Part<MemoryPage> & { more: () => void; again: () => void } {
  const key = `${space}:${kind}:${words}:${everywhere}`;
  const [read, setRead] = useState<{ key: string; part: Part<MemoryPage> }>({ key, part: { data: null, problem: "" } });
  const [want, setWant] = useState({ key, n: step });
  const [tries, setTries] = useState(0);
  const n = want.key === key ? want.n : step;
  const rev = useRev(space);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const all = async () => {
      let page = await api.memory(space, kind, Math.min(READ_MOST, n), { words, everywhere });
      while (page.rows.length < Math.min(n, page.total)) {
        const next = await api.memory(space, kind, Math.min(READ_MOST, n - page.rows.length), { words, everywhere, before: page.rows[page.rows.length - 1]?.id });
        if (!next.rows.length) break;
        page = { ...page, rows: [...page.rows, ...next.rows] };
      }
      return page;
    };
    all().then(
      (now) =>
        live &&
        setRead((had) => {
          const was = had.key === key ? had.part : null;
          const data = keep(was?.data ?? null, now);
          return was && data === was.data && !was.problem ? had : { key, part: { data, problem: "" } };
        }),
      (e: unknown) => live && setRead((had) => ({ key, part: { data: had.key === key ? had.part.data : null, problem: reasonOf(e, t("athena.problem")) } })),
    );
    return () => void (live = false);
  }, [on, key, n, rev, tries]); // eslint-disable-line react-hooks/exhaustive-deps -- `key` holds all that is asked for
  const part = read.key === key ? read.part : { data: null, problem: "" };
  return { ...part, more: () => setWant({ key, n: n + step }), again: () => setTries((i) => i + 1) };
}

/** What is typed, and the same once it rests. */
export function useTyped(): [string, string, (words: string) => void] {
  const [typed, setTyped] = useState("");
  const [rests, setRests] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setRests(typed.trim()), typed.trim() ? TYPED_MS : 0);
    return () => clearTimeout(timer);
  }, [typed]);
  return [typed, rests, setTyped];
}

export function Find({ value, onChange, label }: { value: string; onChange: (words: string) => void; label: string }) {
  return (
    <input
      type="search"
      className="lm-ath-find"
      dir="auto"
      aria-label={label}
      placeholder={label}
      maxLength={MEMORY_TEXT_MAX}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !value) return;
        e.preventDefault();
        e.stopPropagation();
        onChange("");
      }}
    />
  );
}

export function More({ part }: { part: Part<MemoryPage> & { more: () => void } }) {
  const left = part.data ? part.data.total - part.data.rows.length : 0;
  if (left <= 0) return null;
  return (
    <div className="lm-ath-deeds">
      <button type="button" className="lm-ath-do" onClick={part.more}>
        {t("athena.more", { n: left })}
      </button>
    </div>
  );
}

interface KeptProps {
  space: string;
  label: string;
  none: string;
  /** What always holds there stands first. */
  always?: boolean;
  /** What stands before the list while nothing is looked for, and after it, given what holds there out of core. */
  children?: ReactNode;
  after?: (core: MemoryRow[]) => ReactNode;
}
/** All she keeps in one place: found by words, among what was said there too; told in the person's own words; and what was
 *  let go in the last day. What always holds stands by itself while nothing is looked for. */
export function Kept({ space, label, none, always, children, after }: KeptProps) {
  const [typed, words, setTyped] = useTyped();
  const facts = useRows(space, "fact", words);
  const said = useRows(space, "episode", words, { on: words !== "", step: SAID_ROWS });
  const [busy, setBusy] = useState(false);
  const rows = (facts.data?.rows ?? []).filter((f) => words || !f.always);
  const standing = facts.data?.standing ?? [];
  const tell = async () => {
    const text = typed.trim();
    if (!text || busy) return;
    setBusy(true);
    if (await act(() => api.addMemory(space, text), t("athena.said.kept"))) setTyped("");
    setBusy(false);
  };
  return (
    <>
      <div className="lm-ath-tell">
        <Find value={typed} onChange={setTyped} label={t("athena.find")} />
        {typed.trim() ? (
          <button type="button" className="lm-ath-do" data-first="" disabled={busy} onClick={() => void tell()}>
            {t("athena.tell")}
          </button>
        ) : null}
      </div>
      <div className="lm-ath-scroll">
        {!words && always ? <Always standing={standing.filter((f) => f.space_id === space)} room={facts.data?.room} /> : null}
        {words ? null : children}
        <Waiting part={facts} again={facts.again} />
        {facts.data && !rows.length && (words || !always || standing.every((f) => f.space_id !== space)) ? (
          <p className="lm-ath-quiet" role="status">
            {words ? t("athena.find.none") : none}
          </p>
        ) : null}
        <Facts facts={rows} label={label} />
        <More part={facts} />
        {!words && facts.data ? after?.(standing.filter((f) => f.space_id !== space)) : null}
        {words && said.data?.rows.length ? (
          <section className="lm-ath-part">
            <h3>{t("athena.talk")}</h3>
            <SaidRows rows={said.data.rows} />
            <More part={said} />
          </section>
        ) : null}
        {words ? <Waiting part={{ data: said.data ?? true, problem: said.problem }} again={said.again} /> : <Gone space={space} />}
      </div>
    </>
  );
}

/** What she keeps of what was said, each leading to its day. One whose words were kept without their turn opens here. */
export function SaidRows({ rows }: { rows: readonly MemoryRow[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const spaces = usePlaces();
  useStill(() => rows.map((r) => ago(r.created)).join());
  return (
    <ul className="lm-ath-lines">
      {rows.map((r) => (
        <li key={r.id}>
          <button
            type="button"
            className="lm-ath-line"
            aria-expanded={r.turn_id ? undefined : open === r.id}
            onClick={() => (r.turn_id ? goTo({ in: "days", id: byPage()(Date.parse(r.created)), turn: r.turn_id }) : setOpen(open === r.id ? null : r.id))}
          >
            <span dir="auto">{r.line}</span>
            <small>{[spaces.find((s) => s.id === r.space_id)?.name, ago(r.created)].filter(Boolean).join(" · ")}</small>
          </button>
          {open === r.id ? <PutRight fact={r} onDone={() => setOpen(null)} /> : null}
        </li>
      ))}
    </ul>
  );
}
