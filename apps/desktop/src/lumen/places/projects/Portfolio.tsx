// The frame of the page of all projects (ADR 0197): her sentence, finding by typing and the way to something new, a
// project's name and its road, how one is carried to another group, and the talk that opens over it. How the projects
// stand on the page is the sky's (SkyPage.tsx).

import { createContext, type CSSProperties, type MutableRefObject, type ReactNode, useCallback, useContext, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { finder } from "../../../lib/find";
import type { ReadingStep } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { typingIn } from "../../../ui/keys";
import { useAppEvents } from "../../../ui";
import { placesOf, thingsOf } from "../../home/model";
import { useNow } from "../../home/now";
import { followHome, useHome } from "../../home/store";
import { kindOf, nameOf } from "../../home/words";
import { t, useLocale } from "../../locale/t";
import { useAskHandler, useKeyHandler, usePrompts, useStageHead } from "../../shell/api";
import { type HeadSpec, usePop, useSheet, writeAsk } from "../../shell/state";
import type { Prompt } from "../../shell/types";
import { ErasedLeft } from "../parts";
import { askIn } from "./ask";
import { putUnder, takeBack, useFixing } from "./fix";
import { flyFrom, placesIn, type Places } from "./fly";
import { type Group, groupsOf, inOrder, type Item, itemOf, nextTo, type Sum, sumOf } from "./model";
import { isWay, type Way } from "./marks";
import { billedWord, loadSpending, moneySum, NEAR, onSpendEvent, shortWord, useSpending } from "./money";
import { Talk } from "./Talk";
import { roadWord, sumWord } from "./words";

/** With more projects than these, one is found by typing. */
const FIND_FROM = 12;

export interface Board {
  groups: Group[];
  /** All of them, whatever is looked for. */
  all: Item[];
  sum: Sum;
  /** What fits what is looked for; null while nothing is. The page lights these, and the others step back. */
  lit: ReadonlySet<string> | null;
  now: number;
  w: number;
  h: number;
  /** The page is read from the right. */
  mirror: boolean;
  /** Opens the talk about one; `from` is where it stood. */
  open(id: string, from?: Element | null): void;
  /** The one that is open, and how far down its road lies, in px; 0 while it is not laid out. */
  opened: string | null;
  line: number;
  /** Goes to the nearest project in a direction; the sky says how. */
  arrows: MutableRefObject<((way: Way) => void) | null>;
}

export function useWindow(): { w: number; h: number } {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const again = () => setSize(read());
    addEventListener("resize", again);
    return () => removeEventListener("resize", again);
  }, []);
  return size;
}

const LETTER = /^[\p{L}\p{N}]$/u;

export interface PortfolioProps {
  children: (board: Board) => ReactNode;
  /** What lies under everything: her seat, and the night. */
  ground: (board: Board) => ReactNode;
  /** What Escape does while no talk is open. */
  back: () => void;
  /** Lengths its sheet needs on the whole page. */
  lengths: (board: Board) => CSSProperties;
}

export function Portfolio({ children, ground, back, lengths }: PortfolioProps) {
  const kept = useMain((s) => s.spaces);
  // an Athena that is being made is no project before she is finished (ADR 0192)
  const spaces = useMemo(() => kept.filter((s) => !s.making), [kept]);
  const load = useMain((s) => s.spacesLoad);
  const view = useHome((s) => s.view);
  const now = useNow();
  const { w, h } = useWindow();
  const mirror = useLocale() === "ar";
  const [query, setQuery] = useState("");
  const asked = useDeferredValue(query);
  const [opened, setOpened] = useState<{ id: string; from: Places } | null>(null);
  const [line, setLine] = useState(0);
  const page = useRef<HTMLDivElement>(null);
  const find = useRef<HTMLInputElement>(null);
  // she stands on the page, so the corner that reads Home's day is not there
  useEffect(() => followHome(), []);
  useEffect(() => void loadSpending(), []);
  useAppEvents(onSpendEvent);
  useStageHead(useMemo<HeadSpec>(() => ({ kicker: [t("brand.name"), t("portfolio.title")], title: t("portfolio.title") }), []));

  const all = useMemo(() => spaces.map((s) => itemOf(s, now, view)), [spaces, now, view]);
  const findable = all.length > FIND_FROM;
  const shown = useMemo(() => {
    const finds = findable ? finder(asked) : null;
    return finds ? all.filter((i) => finds(i.space)) : null;
  }, [all, asked, findable]);
  const lit = useMemo(() => shown && new Set(shown.map((i) => i.id)), [shown]);
  const groups = useMemo(() => groupsOf(all), [all]);
  const order = useMemo(() => (lit ? inOrder(groups).filter((i) => lit.has(i.id)) : inOrder(groups)), [groups, lit]);
  const item = opened ? all.find((i) => i.id === opened.id) : undefined;

  const open = useCallback((id: string, from?: Element | null) => setOpened({ id, from: placesIn(from) }), []);
  const [returned, setReturned] = useState<{ id: string; from: Places } | null>(null);
  const close = () => {
    if (!opened) return;
    setReturned({ id: opened.id, from: placesIn(page.current?.querySelector(".lm-portfolio-talk")) });
    setOpened(null);
  };
  // back in its place: what flew forward flies back, and the keyboard goes on there
  useLayoutEffect(() => {
    if (!returned) return;
    const el = page.current?.querySelector<HTMLElement>(`[data-project="${CSS.escape(returned.id)}"]`);
    el?.scrollIntoView?.({ block: "nearest" });
    flyFrom(el, returned.from);
    (el?.matches("button") ? el : el?.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
    setReturned(null);
  }, [returned]);
  const step = (by: 1 | -1) => {
    const next = item && nextTo(order, item.id, by);
    if (next) setOpened({ id: next.id, from: new Map() });
  };

  const arrows = useRef<((way: Way) => void) | null>(null);
  const board: Board = { groups, all, sum: useMemo(() => sumOf(all), [all]), lit, now, w, h, mirror, open, opened: item?.id ?? null, line: item ? line : 0, arrows };
  useKeyHandler((e) => {
    if (useSheet.getState().open) return false;
    if (item) {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") return step((e.key === "ArrowRight") !== mirror ? 1 : -1), true;
      if (LETTER.test(e.key)) return writeAsk(e.key), true;
      return false;
    }
    if (isWay(e.key) && !e.altKey && !e.ctrlKey && !e.metaKey && arrows.current) return arrows.current(e.key), true;
    if (!findable || !LETTER.test(e.key)) return false;
    setQuery((q) => q + e.key);
    find.current?.focus();
    return true;
  });
  const steps = useRef(() => {});
  steps.current = () => {
    if (item) close();
    else if (query) setQuery("");
    else back();
  };
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || typingIn(e.target) || useSheet.getState().open || usePop.getState().open) return;
      steps.current();
    };
    addEventListener("keydown", down);
    return () => removeEventListener("keydown", down);
  }, []);

  // the one question box asks about the project that is open, and about all of them while none is
  const here = item?.id;
  useAskHandler(
    (words) => {
      if (!here) return false;
      void askIn(here, words);
      return true;
    },
    item ? t("portfolio.box.one", { name: item.name }) : t("portfolio.box"),
  );
  usePrompts(
    useMemo<Prompt[]>(() => (here ? [] : [{ label: t("portfolio.box.first") }, { label: t("portfolio.box.stuck") }]), [here]),
  );

  const { carried, carry } = useCarry();
  return (
    <div ref={page} className="lm-portfolio" data-carries={carried ? "" : undefined} data-talks={item ? "" : undefined} style={lengths(board)}>
      {ground(board)}
      <div className="lm-portfolio__left">
        <ErasedLeft />
      </div>
      <h1 className="lm-portfolio__name-of-page">{t("portfolio.title")}</h1>
      {all.length ? (
        <Carry.Provider value={carry}>
          <div className="lm-portfolio__all">
            <header className="lm-portfolio__head">
              <Say board={board} found={shown?.length ?? null} onClear={() => setQuery("")} />
              <div className="lm-portfolio__tools">
                {findable ? (
                  <span className="lm-portfolio__find">
                    <input
                      ref={find}
                      type="search"
                      value={query}
                      placeholder={t("portfolio.find")}
                      aria-label={t("portfolio.find")}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && shown?.length) {
                          e.preventDefault();
                          open(order[0]!.id, page.current?.querySelector(`[data-project="${CSS.escape(order[0]!.id)}"]`));
                        }
                        if (e.key === "Escape") {
                          e.stopPropagation();
                          setQuery("");
                          e.currentTarget.blur();
                        }
                      }}
                    />
                  </span>
                ) : null}
                <Begin />
                <span className="lm-portfolio__more">
                  <Costs />
                  <button type="button" className="lm-portfolio__tool" onClick={() => useMain.getState().navigate({ view: "many" })}>
                    {t("portfolio.folders")}
                  </button>
                </span>
              </div>
            </header>
            {children(board)}
          </div>
        </Carry.Provider>
      ) : (
        <Empty load={load} />
      )}
      {item ? <Talk item={item} from={opened!.from} view={view} now={now} mirror={mirror} onLine={setLine} onBack={close} onStep={order.length > 1 ? step : undefined} /> : null}
      {carried ? (
        <span className="lm-portfolio__carried" style={{ left: carried.x, top: carried.y }} aria-hidden="true">
          <b>{carried.name}</b>
          {carried.over !== null ? <small>{t("portfolio.kind.drop", { kind: carried.over })}</small> : null}
        </span>
      ) : null}
    </div>
  );
}

/** What she says of the one thing the hand is on, in place of what she says of all of them: a kind or
 *  a project by its name, something small behind it, and a row under it, of which `hers` is her own judgement. */
export interface Told {
  name: string;
  mark?: string;
  count?: string;
  note: string;
  /** The note is the person's to do. */
  yours?: boolean;
  hers?: string;
}
export const useTold = create<{ told: Told | null }>()(() => ({ told: null }));

/** What she says of all of them, and the one thing that matters now. */
function Say({ board, found, onClear }: { board: Board; found: number | null; onClear: () => void }) {
  const told = useTold((s) => (found === null ? s.told : null));
  const view = useHome((s) => s.view);
  const spaces = useMain((s) => s.spaces);
  const moved = useFixing((s) => s.moved);
  const problem = useFixing((s) => s.problem);
  // Home's own order over all that waits: its first that belongs to a project is the one that matters
  const first = useMemo(() => (view ? thingsOf(view, placesOf(spaces.filter((s) => !s.making), [])).find((x) => x.where) : undefined), [view, spaces]);
  const of = first && board.all.find((i) => i.id === first.space_id);
  const went = moved && board.all.find((i) => i.id === moved.id);
  const { shown, by } = useSpending();
  const costs = useMemo(() => (shown ? moneySum(board.all, by) : null), [shown, by, board.all]);
  const near = costs?.closest;
  const tells = told && !(problem && !board.opened) && !went ? told : null;
  return (
    <div className="lm-portfolio__say">
      {tells ? (
        // who hears the page has all of this from the thing itself, which the keyboard is on
        <p className="lm-portfolio__sum" aria-hidden="true">
          <bdi>{tells.name}</bdi> {tells.mark ? <small dir="auto">{tells.mark}</small> : null} {tells.count ? <small>{tells.count}</small> : null}
        </p>
      ) : (
        <p className="lm-portfolio__sum" role="status">
          {found === null ? (costs ? billedWord(costs.billed) : sumWord(board.sum)) : found ? t("portfolio.find.found", { n: found }) : t("portfolio.find.none")}
        </p>
      )}
      {tells ? (
        <p className="lm-portfolio__told" aria-hidden="true">
          <span data-yours={tells.yours ? "" : undefined}>{tells.note}</span>
          {tells.hers ? <q dir="auto">{tells.hers}</q> : null}
        </p>
      ) : problem && !board.opened ? (
        <p className="lm-portfolio__refused" role="alert">
          {problem.text}
          {problem.why ? <small dir="auto"> {problem.why}</small> : null}
        </p>
      ) : went ? (
        <p className="lm-portfolio__moved" role="status">
          {t("portfolio.kind.moved", { name: went.name, kind: moved.to })}{" "}
          <button type="button" onClick={() => void takeBack()}>
            {t("portfolio.kind.back")}
          </button>
        </p>
      ) : found === 0 ? (
        <p className="lm-portfolio__moved">
          <button type="button" onClick={onClear}>
            {t("portfolio.find.clear")}
          </button>
        </p>
      ) : costs && found === null ? (
        near ? (
          <button type="button" className="lm-portfolio__first" data-calm={near.share < NEAR ? "" : undefined} onClick={() => board.open(near.item.id, document.querySelector(`[data-project="${CSS.escape(near.item.id)}"]`))}>
            <span>{t("portfolio.money.closest")}</span> <b dir="auto">{near.item.name}</b> <small>{shortWord(by.get(near.item.id))}</small>
          </button>
        ) : (
          <p className="lm-portfolio__told">{t("portfolio.money.nolimits")}</p>
        )
      ) : of && first && found === null ? (
        <button type="button" className="lm-portfolio__first" onClick={() => board.open(of.id, document.querySelector(`[data-project="${CSS.escape(of.id)}"]`))}>
          <span>{kindOf(first)}</span> <b dir="auto">{nameOf(first)}</b> <small>{of.name}</small>
        </button>
      ) : null}
    </div>
  );
}

/** The rings round the stars show what each project cost this month, in place of its road. */
function Costs() {
  const { shown, read } = useSpending();
  if (!read) return null;
  return (
    <button type="button" className="lm-portfolio__tool" aria-pressed={shown} onClick={() => useSpending.setState({ shown: !shown })}>
      {t("portfolio.money.show")}
    </button>
  );
}

function Begin() {
  return (
    <button type="button" className="lm-portfolio__begin" onClick={() => useMain.getState().navigate({ view: "buildup", id: null })}>
      {t("portfolio.begin")}
    </button>
  );
}

/** Before the first project, while they are read, and when they cannot be. */
function Empty({ load }: { load: string }) {
  const again = useMain((s) => s.loadSpaces);
  if (load === "problem")
    return (
      <div className="lm-portfolio__empty" role="alert">
        <Road steps={DREAM} />
        <p>{t("portfolio.problem")}</p>
        <button type="button" className="lm-portfolio__deed" onClick={() => void again()}>
          {t("portfolio.again")}
        </button>
      </div>
    );
  if (load !== "ready")
    return (
      <div className="lm-portfolio__empty" data-reads="" aria-busy="true">
        <Road steps={DREAM} />
        <p role="status">{t("portfolio.reading")}</p>
      </div>
    );
  return (
    <div className="lm-portfolio__empty">
      <Road steps={DREAM} />
      <p>{t("portfolio.none")}</p>
      <small>{t("portfolio.none.how")}</small>
      <button type="button" className="lm-portfolio__deed" data-yours="" onClick={() => useMain.getState().navigate({ view: "buildup", id: null })}>
        {t("portfolio.begin")}
      </button>
    </div>
  );
}
/** A road nobody has walked: its first place is now. */
const DREAM: readonly ReadingStep[] = [{ text: "", state: "now" }, ...Array.from({ length: 4 }, () => ({ text: "", state: "ahead" as const }))];

// ---------- a project, in small ----------

/** Its name, and what stands in brackets behind it, smaller: that stays when the name is cut. */
export function Name({ item, flies }: { item: Pick<Item, "name" | "mark" | "costs">; flies?: boolean }) {
  return (
    <span className="lm-portfolio__name" data-flies={flies ? "name" : undefined}>
      <span dir="auto">{item.name}</span>{" "}
      {item.mark || item.costs ? (
        <small dir="auto">
          {item.mark} {item.costs ? <b data-costs="">{item.costs}</b> : null}
        </small>
      ) : null}
    </span>
  );
}

/** Its road as beads on a line: what is done is filled, now is a ring with a light in it, what is ahead is open. */
export function Road({ steps, waits, flies }: { steps: readonly ReadingStep[]; waits?: boolean; flies?: boolean }) {
  return (
    <span className="lm-portfolio__road" data-waits={waits || undefined} data-flies={flies ? "road" : undefined} aria-hidden="true">
      {steps.map((s, i) => (
        <i key={i} data-state={s.state} title={s.text || undefined} />
      ))}
    </span>
  );
}

/** All of it for who hears the page. */
export const heardOf = (item: Item, how: string): string => t("portfolio.open.one", { name: `${item.name} ${item.mark}`.trim(), how: [how, item.stand, roadWord(item)].filter(Boolean).join(" ") });

// ---------- carrying one to another group ----------

interface Carried {
  id: string;
  name: string;
  x: number;
  y: number;
  /** The group it is over; null over none, or over its own. */
  over: string | null;
}
type CarryOf = (item: Item, group: string) => { onPointerDown: (e: React.PointerEvent) => void; onClickCapture: (e: React.MouseEvent) => void };
const Carry = createContext<CarryOf>(() => ({ onPointerDown: () => {}, onClickCapture: () => {} }));
/** What an element needs so that its project can be carried. A group that takes one has `data-group`, its name. */
export const useCarries = (): CarryOf => useContext(Carry);

/** So many px a hand moves before it carries, and does not press. */
const CARRIES_PX = 9;
/** The press that ends a way comes within this time. */
const PRESS_MS = 60;

function useCarry(): { carried: Carried | null; carry: CarryOf } {
  const [carried, setCarried] = useState<Carried | null>(null);
  const went = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const carry = useCallback<CarryOf>(
    (item, group) => ({
      onPointerDown: (e) => {
        if (e.button !== 0 || e.pointerType === "touch") return;
        went.current = false;
        const [x0, y0] = [e.clientX, e.clientY];
        let over: string | null = null;
        const move = (m: PointerEvent) => {
          if (!went.current && Math.hypot(m.clientX - x0, m.clientY - y0) < CARRIES_PX) return;
          went.current = true;
          const at = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>("[data-group]")?.dataset.group;
          over = at && at !== group ? at : null;
          for (const el of document.querySelectorAll("[data-group][data-takes]")) if ((el as HTMLElement).dataset.group !== over) el.removeAttribute("data-takes");
          if (over !== null) document.querySelector(`[data-group="${CSS.escape(over)}"]`)?.setAttribute("data-takes", "");
          setCarried({ id: item.id, name: item.name, x: m.clientX, y: m.clientY, over });
        };
        const end = (kept: boolean) => {
          stop.current?.();
          setTimeout(() => (went.current = false), PRESS_MS);
          if (kept && went.current && over !== null) void putUnder(item.id, over);
        };
        const up = () => end(true);
        const key = (k: KeyboardEvent) => {
          if (k.key !== "Escape" || !went.current) return;
          k.stopImmediatePropagation();
          end(false);
        };
        const lost = () => end(false);
        addEventListener("pointermove", move);
        addEventListener("pointerup", up);
        addEventListener("pointercancel", lost);
        addEventListener("keydown", key, true);
        stop.current = () => {
          removeEventListener("pointermove", move);
          removeEventListener("pointerup", up);
          removeEventListener("pointercancel", lost);
          removeEventListener("keydown", key, true);
          for (const el of document.querySelectorAll("[data-group][data-takes]")) el.removeAttribute("data-takes");
          setCarried(null);
          stop.current = null;
        };
      },
      // the press that ends a way is no press on the project
      onClickCapture: (e) => {
        if (!went.current) return;
        went.current = false;
        e.preventDefault();
        e.stopPropagation();
      },
    }),
    [],
  );
  return { carried, carry };
}
