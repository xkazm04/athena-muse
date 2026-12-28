// What the three versions of her book share (ADR NEXT-sp): the words of a page and what can be done with it, one thing
// she did on her own, one thing she knows and how it is put right in its place, how the two of them work together, and
// the ways to teach her. Each version says where these stand; what they do is the same in all three.

import { type FormEvent, type ReactNode, type RefObject, type WheelEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import * as api from "../../../lib/api";
import { CORE, type AloneItem, type AloneKind, type ForgottenRow, type JournalDay, type MannerCheckins, MEMORY_TEXT_MAX, type MemoryRow, PERSON_NAME_MAX, TONE_DIAL_MAX, type WritingTone } from "../../../lib/contract";
import { reasonOf, useMain } from "../../../main/store";
import { typingIn } from "../../../ui/keys";
import { t, wordsDir } from "../../locale/t";
import { Hold, openProject, Refusal } from "../../places/parts";
import { CALM, DIALS, reply, toneName } from "../../setup/tone";
import { useAskHandler, useStageHead } from "../../shell/api";
import { type HeadSpec, useSheet, writeAsk } from "../../shell/state";
import type { StageProps } from "../../shell/types";
import { useProto } from "../kind";
import { came, type Day, dayKey, daysOf, found, isGoing, paragraphsOf } from "./model";
import { type BookState, byPage, dropDid, dropPage, earlierDid, followBook, loadBook, readChanged, useBook, writePage } from "./store";
import { inLetters, onLetters } from "../../theme/letters";
import { dayName, hourOfDay, originOf, whatOf, whenWord } from "./words";

// ---------- what a version stands on ----------

/** Everything a version reads: `days` by the calendar, for a list of them, and `leaves` by what the page of each tells, for
 *  wherever a page stands beside its day. */
export function useBookDays(now: number): BookState & { days: Map<string, Day>; leaves: Map<string, Day> } {
  const book = useBook();
  useEffect(followBook, []);
  const { pages, did, facts, gone, hours } = book;
  // the days change when something in them does, and at midnight
  const today = new Date(now).setHours(0, 0, 0, 0);
  const all = useMemo(
    () => {
      const told = { pages: pages.data?.rows ?? [], did: did.data?.rows ?? [], facts: facts.data?.rows ?? [], gone: gone.data ?? [] };
      return { days: daysOf(told, now), leaves: daysOf(told, now, byPage(hours.data)) };
    },
    [pages.data, did.data, facts.data, gone.data, hours.data, today], // eslint-disable-line react-hooks/exhaustive-deps -- `now` moves on by the minute
  );
  return { ...book, ...all };
}

/** The head for who hears it, what the question box says here, and an address of the old book: its pages, costs and
 *  report stand in the version there was, so that one opens for it without being chosen for good. */
export function useBookPlace({ step }: StageProps): void {
  useStageHead(useMemo<HeadSpec>(() => ({ kicker: [t("brand.name"), t("pp.book.title")], title: t("pp.book.title") }), []));
  useAskHandler(NOT_OURS, t("pp.book.ask"));
  useEffect(() => {
    if (step) showTalk();
  }, [step]);
}
const NOT_OURS = () => false;
const showTalk = () => useProto.setState(({ kinds }) => ({ kinds: { ...kinds, book: "now" } }));

/** The window's size, as large as the page is laid out, and how many times as large as standard its letters are. */
export function useSize(): { w: number; h: number; letters: number } {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight, letters: inLetters(1) });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const again = () => setSize(read());
    addEventListener("resize", again);
    const letters = onLetters(again);
    return () => (removeEventListener("resize", again), letters());
  }, []);
  return size;
}

/** Escape goes back one step, once nothing over the page wanted it. */
export function useEscape(back: (() => void) | null): void {
  const ref = useRef(back);
  ref.current = back;
  const on = back !== null;
  useEffect(() => {
    if (!on) return;
    const down = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || typingIn(e.target) || useSheet.getState().open) return;
      e.preventDefault();
      ref.current?.();
    };
    addEventListener("keydown", down);
    return () => removeEventListener("keydown", down);
  }, [on]);
}

/** The keyboard goes to what was opened. */
export function useVisit(): RefObject<HTMLElement> {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return ref;
}

/** Once it is closed the keyboard is back on what opened it, which was drawn anew meanwhile: `from` finds it. */
export function useReturn(open: boolean, from: RefObject<string>): void {
  const was = useRef(open);
  useEffect(() => {
    if (was.current && !open && from.current) document.querySelector<HTMLElement>(from.current)?.focus({ preventScroll: true });
    was.current = open;
  }, [open, from]);
}

/** So much of the wheel is one step; what was turned before a pause is forgotten; one step is seen before the next. */
const STEP_PX = 90;
const PAUSE_MS = 220;
const REST_MS = 320;
const LINE_PX = 34;

/** The wheel goes step by step, 1 or -1, but for a list under it that still has something to show that way. */
export function useSteps(step: (by: 1 | -1) => void): (e: WheelEvent) => void {
  const turned = useRef({ by: 0, at: 0, rests: 0 });
  return (e) => {
    const by = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (e.ctrlKey || scrolls(e.target as Element, e.currentTarget, by)) return;
    const w = turned.current;
    if (e.timeStamp < w.rests) return;
    if (e.timeStamp - w.at > PAUSE_MS) w.by = 0;
    w.at = e.timeStamp;
    w.by += e.deltaMode ? by * LINE_PX : by;
    if (Math.abs(w.by) < STEP_PX) return;
    const way = w.by > 0 ? 1 : -1;
    turned.current = { by: 0, at: e.timeStamp, rests: e.timeStamp + REST_MS };
    step(way);
  };
}
function scrolls(from: Element, to: Element, by: number): boolean {
  for (let el: Element | null = from; el && el !== to; el = el.parentElement) {
    const room = el.scrollHeight - el.clientHeight;
    if (room > 1 && getComputedStyle(el).overflowY === "auto" && (by > 0 ? el.scrollTop < room - 1 : el.scrollTop > 0)) return true;
  }
  return false;
}

// ---------- what was just done, and how it is taken back ----------

interface Said {
  words: string;
  /** What stands there again when it is pressed. */
  back?: { label: string; run: () => Promise<unknown> };
  problem?: boolean;
}
export const useSaid = create<{ said: Said | null }>()(() => ({ said: null }));
const say = (said: Said | null) => useSaid.setState({ said });

/** Does it, says what came of it, and reads again what it changed. */
async function act(run: () => Promise<unknown>, words: string, back?: Said["back"]): Promise<boolean> {
  try {
    await run();
    say(words ? { words, back } : null);
    await readChanged();
    return true;
  } catch (e) {
    say({ words: reasonOf(e, t("pp.book.act.problem")), problem: true });
    return false;
  }
}

/** The one line that says what was just done. It stays until something else is done, or the page is left. */
export function SaidLine() {
  const said = useSaid((s) => s.said);
  useEffect(() => () => say(null), []);
  return (
    <p className="lm-pp-book-said" role="status" data-problem={said?.problem || undefined}>
      {said ? (
        <>
          <span dir={wordsDir(said.words)}>{said.words}</span>
          {said.back ? (
            <button type="button" className="lm-pp-book-do" onClick={() => void act(said.back!.run, t("pp.book.said.back"))}>
              {said.back.label}
            </button>
          ) : null}
        </>
      ) : null}
    </p>
  );
}

// ---------- a part that is not there ----------

/** Why there is nothing to show yet: it is being read, or it could not be. Null once there is something. */
export function Waiting({ part }: { part: { data: unknown; problem: string } }): ReactNode {
  if (part.data !== null && !part.problem) return null;
  if (!part.problem) return <p className="lm-pp-book-quiet" aria-busy="true">{t("pp.book.reading")}</p>;
  return (
    <p className="lm-pp-book-quiet" role="alert">
      <span dir={wordsDir(part.problem)}>{part.problem}</span>{" "}
      <button type="button" className="lm-pp-book-do" onClick={loadBook}>
        {t("pp.book.again")}
      </button>
    </p>
  );
}

// ---------- her page ----------

export function PageWords({ page, short }: { page: JournalDay; short?: boolean }) {
  const all = paragraphsOf(page.page);
  return (
    <div className="lm-pp-book-words" data-long={page.page.length > 620 || undefined} data-short={short || undefined} dir="auto">
      {all.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
  );
}

/** The projects a page speaks of, each a door. One that is gone is not named. */
export function PageDoors({ ids }: { ids: readonly string[] }) {
  const spaces = useMain((s) => s.spaces);
  const all = ids.flatMap((id) => spaces.find((s) => s.id === id) ?? []);
  if (!all.length) return null;
  return (
    <ul className="lm-pp-book-doors" aria-label={t("pp.book.page.of")}>
      {all.map((s) => (
        <li key={s.id}>
          <button type="button" className="lm-pp-book-do" data-hers="" onClick={() => openProject(s)}>
            <bdi>{s.name}</bdi>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** What can be done with a page: she writes it again out of the same day, or it goes. */
export function PageDeeds({ day, there }: { day: string; there: boolean }) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => void (live.current = false);
  }, []);
  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    setWhy("");
    try {
      await what();
    } catch (e) {
      if (live.current) setWhy(reasonOf(e, t("pp.book.page.problem")));
    }
    if (live.current) setBusy(false);
  };
  return (
    <div className="lm-pp-book-deeds">
      <button type="button" className="lm-pp-book-do" disabled={busy} onClick={() => void run(() => writePage(day))}>
        {t(busy ? "pp.book.page.writing" : there ? "pp.book.page.again" : "pp.book.page.write")}
      </button>
      {there ? <Hold label={t("pp.book.page.drop")} disabled={busy} onDone={() => run(() => dropPage(day))} /> : null}
      <Refusal text={why} />
    </div>
  );
}

// ---------- what she did on her own ----------

/** The kinds, each a shape of its own: a moon for a night's work, a clock for a schedule, a drop for her memory, an arrow
 *  for a step into the world. */
const SHAPES: Record<AloneKind, string> = {
  run: "M13.6 10.9A5.9 5.9 0 0 1 6.2 2.6a5.9 5.9 0 1 0 7.4 8.3Z",
  schedule: "M8 2.2a5.8 5.8 0 1 0 0 11.6A5.8 5.8 0 0 0 8 2.2ZM8 4.9V8l2.1 1.5",
  memory: "M8 1.9c2.4 3 4.2 5 4.2 7.4a4.2 4.2 0 0 1-8.4 0C3.8 6.9 5.6 4.9 8 1.9Z",
  action: "M2.6 8h10M8.9 4.2 12.8 8l-3.9 3.8",
};
export function Shape({ kind }: { kind: AloneKind }) {
  return (
    <svg className="lm-pp-book-shape" viewBox="0 0 16 16" data-kind={kind} role="img" aria-label={t(`pp.book.kind.${kind}`)}>
      <title>{t(`pp.book.kind.${kind}`)}</title>
      <path d={SHAPES[kind]} />
    </svg>
  );
}

/** `on` is the day it stands under: one of the evening before says so. */
export function DidRow({ item, now, dated, on }: { item: AloneItem; now: number; dated?: boolean; on?: string }) {
  const day = dayKey(Date.parse(item.at));
  const project = useMain((s) => (item.space_id ? s.spaces.find((p) => p.id === item.space_id) : undefined));
  return (
    <li className="lm-pp-book-did" data-did={item.id} data-outcome={isGoing(item) ? "going" : item.outcome}>
      <Shape kind={item.kind} />
      <div>
        <p className="lm-pp-book-did__what" dir="auto">
          {whatOf(item)}
        </p>
        <p className="lm-pp-book-did__why">
          <time dateTime={item.at}>{dated ? whenWord(item.at, now) : on && day !== on ? t("pp.book.did.eve", { day: dayName(day, now), time: hourOfDay(item.at) }) : hourOfDay(item.at)}</time>
          {item.why ? <span dir="auto">{item.why}</span> : null}
          {project ? (
            <button type="button" className="lm-pp-book-do" data-hers="" onClick={() => openProject(project)}>
              <bdi>{project.name}</bdi>
            </button>
          ) : null}
          {item.undo ? (
            <button type="button" className="lm-pp-book-do" onClick={() => void act(() => api.undoMemory(item.undo!.space_id, item.undo!.mem_id).then(() => dropDid(item.id)), t("pp.book.said.undone"))}>
              {t("pp.book.did.undo")}
            </button>
          ) : null}
        </p>
      </div>
    </li>
  );
}

/** The things of many days, each day under its name, and the door to the ones before them. */
export function DidDays({ days, now, title }: { days: readonly Day[]; now: number; title: (key: string) => string }) {
  const did = useBook((s) => s.did);
  const [busy, setBusy] = useState(false);
  const [plain, setPlain] = useState(false);
  // a look that found nothing says little; it is there for who asks
  const shown = days.map((d) => ({ ...d, did: plain ? d.did : came(d.did) })).filter((d) => d.did.length);
  const idle = days.some((d) => d.did.some((i) => i.outcome === "nothing"));
  return (
    <>
      {shown.map((d) => (
        <section key={d.key} className="lm-pp-book-day">
          <h3>{title(d.key)}</h3>
          <ul>
            {d.did.map((i) => (
              <DidRow key={i.id} item={i} now={now} />
            ))}
          </ul>
        </section>
      ))}
      <Waiting part={did} />
      {did.data && !shown.length && !did.problem ? <p className="lm-pp-book-quiet">{t("pp.book.did.none")}</p> : null}
      <div className="lm-pp-book-deeds">
        {idle ? (
          <button type="button" className="lm-pp-book-do" aria-pressed={plain} onClick={() => setPlain((p) => !p)}>
            {t(plain ? "pp.book.did.idle.hide" : "pp.book.did.idle")}
          </button>
        ) : null}
        {did.data?.more ? (
          <button type="button" className="lm-pp-book-do" disabled={busy} onClick={() => (setBusy(true), void earlierDid().finally(() => setBusy(false)))}>
            {t(busy ? "pp.book.reading" : "pp.book.earlier")}
          </button>
        ) : null}
      </div>
    </>
  );
}

// ---------- what she knows of the person ----------

/** One thing she knows: its words, where they come from and what held before. Pressed, it is put right where it stands. */
export function Fact({ fact, open, onOpen }: { fact: MemoryRow; open: boolean; onOpen: (open: boolean) => void }) {
  return (
    <li className="lm-pp-book-fact" data-always={fact.always || undefined} data-open={open || undefined} data-fact={fact.id}>
      <button type="button" className="lm-pp-book-fact__line" aria-expanded={open} onClick={() => onOpen(!open)}>
        <span dir="auto">{fact.line}</span>
      </button>
      {fact.was ? (
        <p className="lm-pp-book-fact__was">
          {t("pp.book.was")} <del dir="auto">{fact.was.line}</del>
        </p>
      ) : null}
      {open ? <PutRight fact={fact} onDone={() => onOpen(false)} /> : <p className="lm-pp-book-fact__from">{originOf(fact)}</p>}
    </li>
  );
}

/** The whole of its words, to be put right; held always, taken back, or let go. */
function PutRight({ fact, onDone }: { fact: MemoryRow; onDone: () => void }) {
  const [whole, setWhole] = useState<string | null>(null);
  const [words, setWords] = useState(fact.line);
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const { space_id: space, id: mem } = fact;
  // the list holds a line, cut: nothing is written before every word was read
  useEffect(() => {
    let live = true;
    api.memoryDetail(space, mem).then(
      ({ text }) => {
        if (!live) return;
        const all = text.replace(/\r\n?/g, "\n");
        setWhole(all);
        setWords(all);
        requestAnimationFrame(() => {
          field.current?.focus({ preventScroll: true });
          field.current?.setSelectionRange(all.length, all.length);
        });
      },
      (e: unknown) => live && setWhy(reasonOf(e, t("pp.book.act.problem"))),
    );
    return () => void (live = false);
  }, [space, mem]);
  const run = async (what: () => Promise<unknown>, said: string, back?: Said["back"]) => {
    setBusy(true);
    if (await act(what, said, back)) onDone();
    else setBusy(false);
  };
  const changed = whole !== null && words.trim() !== "" && words.trim() !== whole.trim();
  const keep = (e: FormEvent) => {
    e.preventDefault();
    if (changed) void run(() => api.editMemory(space, mem, words.trim()), t("pp.book.said.right"), { label: t("pp.book.said.right.back"), run: () => api.editMemory(space, mem, whole) });
  };
  return (
    <form
      className="lm-pp-book-right"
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
        {t("pp.book.right")}
      </label>
      <textarea ref={field} id={id} dir="auto" rows={Math.min(6, 1 + Math.floor(words.length / 60) + (words.match(/\n/g)?.length ?? 0))} maxLength={MEMORY_TEXT_MAX} value={words} readOnly={whole === null || busy} onChange={(e) => setWords(e.target.value)} />
      <div className="lm-pp-book-deeds">
        <button type="submit" className="lm-pp-book-do" data-first="" disabled={!changed || busy}>
          {t("pp.book.right.keep")}
        </button>
        <button type="button" className="lm-pp-book-do" disabled={busy} onClick={() => void run(() => api.holdMemory(space, mem, !fact.always), t(fact.always ? "pp.book.said.plain" : "pp.book.said.always"))}>
          {t(fact.always ? "pp.book.always.off" : "pp.book.always.on")}
        </button>
        {fact.was && !fact.edited ? (
          <button type="button" className="lm-pp-book-do" disabled={busy} onClick={() => void run(() => api.undoMemory(space, mem), t("pp.book.said.undone"))}>
            {t("pp.book.was.back")}
          </button>
        ) : null}
        <button type="button" className="lm-pp-book-do" data-away="" disabled={busy} onClick={() => void run(() => api.deleteMemory(space, mem), t("pp.book.said.gone"), { label: t("pp.book.gone.back"), run: () => api.restoreMemory(space, mem) })}>
          {t("pp.book.gone.do")}
        </button>
      </div>
      <Refusal text={why} />
    </form>
  );
}

/** Which one is being put right; one at a time. */
export function Facts({ facts, first, label }: { facts: readonly MemoryRow[]; first?: string | null; label: string }) {
  const [open, setOpen] = useState<string | null>(first ?? null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (first) [...(list.current?.children ?? [])].find((li) => (li as HTMLElement).dataset.fact === first)?.scrollIntoView?.({ block: "center" });
  }, [first]);
  return (
    <ul ref={list} className="lm-pp-book-facts" aria-label={label}>
      {facts.map((f) => (
        <Fact key={f.id} fact={f} open={open === f.id} onOpen={(on) => setOpen(on ? f.id : null)} />
      ))}
    </ul>
  );
}

/** What she let go in the last day, which can still be there again. */
export function Gone({ rows }: { rows: readonly ForgottenRow[] }) {
  if (!rows.length) return null;
  return (
    <section className="lm-pp-book-gone">
      <h3>{t("pp.book.gone", { n: rows.length })}</h3>
      <ul>
        {rows.map((r) => (
          <li key={r.id}>
            <span dir="auto">{r.line}</span>
            <button type="button" className="lm-pp-book-do" onClick={() => void act(() => api.restoreMemory(CORE, r.id), t("pp.book.said.back"))}>
              {t("pp.book.gone.back")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** So many are found without a search. */
const FIND_FROM = 10;

const NONE: readonly string[] = [];

/** All she knows, but what holds always, which stands by itself: the newest first, with a search once there are many.
 *  `but`: these stand beside it already, and are among what is found. */
export function Known({ first, but = NONE }: { first?: string | null; but?: readonly string[] }) {
  const { data, problem } = useBook((s) => s.facts);
  const gone = useBook((s) => s.gone.data);
  const [query, setQuery] = useState("");
  const plain = (data?.rows ?? []).filter((f) => !f.always);
  const shown = query.trim() ? found(plain, query) : plain.filter((f) => !but.includes(f.id));
  return (
    <>
      {plain.length > FIND_FROM ? (
        <input type="search" className="lm-pp-book-find" dir="auto" aria-label={t("pp.book.find")} placeholder={t("pp.book.find")} value={query} onChange={(e) => setQuery(e.target.value)} />
      ) : null}
      <Waiting part={{ data, problem }} />
      {data && !plain.length ? <p className="lm-pp-book-quiet">{t("pp.book.you.none")}</p> : null}
      {plain.length && !shown.length ? <p className="lm-pp-book-quiet" role="status">{t("pp.book.find.none")}</p> : null}
      <Facts key={first ?? ""} facts={shown} first={first} label={t("pp.book.you")} />
      <Gone rows={gone ?? []} />
      <div className="lm-pp-book-deeds">
        <button type="button" className="lm-pp-book-do" onClick={() => useMain.getState().navigate({ view: "core" })}>
          {data && data.total > data.showing ? t("pp.book.you.all.n", { n: data.total }) : t("pp.book.you.all")}
        </button>
      </div>
    </>
  );
}

/** What holds always: what the two of them agreed on. */
export function Agreed({ first }: { first?: string | null }) {
  const facts = useBook((s) => s.facts);
  const all = facts.data?.standing ?? [];
  if (!facts.data) return <Waiting part={facts} />;
  return all.length ? <Facts key={first ?? ""} facts={all} first={first} label={t("pp.book.agreed")} /> : <p className="lm-pp-book-quiet">{t("pp.book.agreed.none")}</p>;
}

// ---------- how she is with the person ----------

const FIRSTS: readonly MannerCheckins[] = ["off", "sometimes", "often"];
/** A dial that is still being moved is not stored at each step of it. */
const SETTLES_MS = 450;

/** How she writes: by its name, by what she would say, and by its four dials. What is moved is stored by itself. */
export function Manner() {
  const view = useMain((s) => s.settings);
  const putSettings = useMain((s) => s.putSettings);
  const stored = view?.tone?.writing ?? CALM;
  const [moved, setMoved] = useState<WritingTone | null>(null);
  const [why, setWhy] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const store = useCallback(
    async (writing: WritingTone) => {
      try {
        putSettings(await api.setTone({ writing }));
        setWhy("");
      } catch (e) {
        setWhy(reasonOf(e, t("pp.book.act.problem")));
      }
      setMoved(null);
    },
    [putSettings],
  );
  const d = moved ?? stored;
  if (!view) return <Waiting part={{ data: null, problem: "" }} />;
  return (
    <section className="lm-pp-book-manner">
      <h3>{toneName(d)}</h3>
      <figure>
        <figcaption>{t("pp.book.us.when", { situation: t("setup.tone.situation") })}</figcaption>
        <blockquote aria-live="polite">{reply(d)}</blockquote>
      </figure>
      <div className="lm-pp-book-dials">
        {DIALS.map(({ k, label, words }) => (
          <label key={k}>
            <span>{t(label)}</span>
            <input
              type="range"
              min={0}
              max={TONE_DIAL_MAX}
              step={1}
              value={d[k]}
              aria-valuetext={t(words[d[k]]!)}
              onChange={(e) => {
                const next = { ...d, [k]: Number(e.target.value) };
                setMoved(next);
                clearTimeout(timer.current);
                timer.current = setTimeout(() => void store(next), SETTLES_MS);
              }}
            />
            <em>{t(words[d[k]]!)}</em>
          </label>
        ))}
      </div>
      <Refusal text={why} />
    </section>
  );
}

/** What she calls the person, and whether she speaks first. */
export function Ways() {
  const view = useMain((s) => s.settings);
  const putSettings = useMain((s) => s.putSettings);
  const kept = view?.person?.name ?? "";
  const [own, setOwn] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  const name = own ?? kept;
  const store = async (run: () => ReturnType<typeof api.setPerson>) => {
    try {
      putSettings(await run());
      setWhy("");
      setOwn(null);
    } catch (e) {
      setWhy(reasonOf(e, t("pp.book.act.problem")));
    }
  };
  if (!view) return null;
  return (
    <section className="lm-pp-book-ways">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() !== kept) void store(() => api.setPerson({ name: name.trim() }));
        }}
      >
        <label>
          <span>{t("pp.book.us.name")}</span>
          <input dir="auto" autoComplete="given-name" maxLength={PERSON_NAME_MAX} placeholder={t("pp.book.us.name.none")} value={name} onChange={(e) => setOwn(e.target.value)} />
        </label>
        {name.trim() !== kept ? (
          <button type="submit" className="lm-pp-book-do" data-first="">
            {t("pp.book.right.keep")}
          </button>
        ) : null}
      </form>
      <div role="group" aria-label={t("pp.book.us.first")}>
        <span>{t("pp.book.us.first")}</span>
        {FIRSTS.map((v) => (
          <button key={v} type="button" className="lm-pp-book-do" aria-pressed={view.manner.checkins === v} onClick={() => void store(() => api.setManner({ checkins: v }))}>
            {t(`pp.book.us.first.pick.${v}`)}
          </button>
        ))}
      </div>
      <Refusal text={why} />
    </section>
  );
}

/** So many of what she asks first about are told at once. */
const RULES = 4;

/** What she never does without a signature, and the ways of working she keeps from projects that are done. */
export function Rules() {
  const rules = useBook((s) => s.rules);
  const ways = useBook((s) => s.ways);
  const [all, setAll] = useState(false);
  const asks = [...new Set((rules.data ?? []).filter((r) => r.source === "catalog").map((r) => r.covers))];
  return (
    <>
      <section className="lm-pp-book-rules">
        <h3>{t("pp.book.us.rules")}</h3>
        <Waiting part={rules} />
        <ul>
          {(all ? asks : asks.slice(0, RULES)).map((c) => (
            <li key={c} dir={wordsDir(c)}>
              {c}
            </li>
          ))}
        </ul>
        {asks.length > RULES ? (
          <button type="button" className="lm-pp-book-do" aria-expanded={all} onClick={() => setAll((a) => !a)}>
            {all ? t("pp.book.us.rules.fewer") : t("pp.book.us.rules.all", { n: asks.length })}
          </button>
        ) : null}
      </section>
      <section className="lm-pp-book-rules">
        <h3>{t("pp.book.us.ways")}</h3>
        <Waiting part={ways} />
        {ways.data?.length ? (
          <ul>
            {ways.data.map((w) => (
              <li key={w.id}>
                <span dir="auto">{w.title}</span> <small>{w.runs ? t("pp.book.us.ways.used", { n: w.runs }) : t("pp.book.us.ways.unused")}</small>
              </li>
            ))}
          </ul>
        ) : ways.data ? (
          <p className="lm-pp-book-quiet">{t("pp.book.us.ways.none")}</p>
        ) : null}
      </section>
    </>
  );
}

// ---------- teaching her ----------

const STARTS = ["always", "never", "that", "wrong"] as const;

/** She is taught by being told: each puts the beginning of a sentence into the question box, and the person ends it. */
export function Teach({ lead, most = STARTS.length }: { lead?: string; most?: number }) {
  return (
    <div className="lm-pp-book-teach" role="group" aria-label={t("pp.book.teach")}>
      {lead ? <p>{lead}</p> : null}
      {STARTS.slice(0, most).map((k) => (
        <button key={k} type="button" className="lm-pp-book-teach__one" onClick={() => writeAsk(t(`pp.book.teach.${k}.words`))}>
          {t(`pp.book.teach.${k}`)}
        </button>
      ))}
    </div>
  );
}

/** The conversation itself, page by page: it stands in the version there was. */
export function TalkDoor() {
  return (
    <button type="button" className="lm-pp-book-do" onClick={showTalk}>
      {t("pp.book.talk")}
    </button>
  );
}

/** Whether there is anything at all: a first evening says what this place will be. */
export const isNew = ({ pages, did, facts }: BookState): boolean => !!pages.data && !!did.data && !!facts.data && !pages.data.rows.length && !did.data.rows.length && !facts.data.total;
