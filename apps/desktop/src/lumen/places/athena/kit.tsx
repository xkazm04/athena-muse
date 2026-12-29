// What the places on Athena's page share (ADR NEXT-sp): the size of the window, the ways back, one line that says what was
// just done and takes it back, the words of a page of her journal, one thing she did, and the ways to teach her.

import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState, type WheelEvent } from "react";
import { create } from "zustand";
import * as api from "../../../lib/api";
import type { AloneItem, AloneKind, JournalDay, SpaceSummary } from "../../../lib/contract";
import { type AthenaRoute, toHash } from "../../../main/route";
import { reasonOf, useMain } from "../../../main/store";
import { typingIn } from "../../../ui/keys";
import { t, wordsDir } from "../../locale/t";
import { useNeeds } from "../../needs/store";
import { useSheet, writeAsk } from "../../shell/state";
import { inLetters, onLetters } from "../../theme/letters";
import { Hold, openProject, Refusal } from "../parts";
import { isGoing, paragraphsOf } from "./model";
import { dropPage, loadAthena, readChanged, writePage } from "./store";
import { whatOf, whenOn } from "./words";

/** To a place on her page; without one, to her portrait. */
export const goTo = (to: Omit<AthenaRoute, "view"> = {}): void => useMain.getState().navigate({ view: "athena", ...to });
/** The same place with something else in it, such as the day beside: no step to go back over one by one. */
export function turnTo(to: Omit<AthenaRoute, "view">): void {
  const route: AthenaRoute = { view: "athena", ...to };
  window.history.replaceState(null, "", toHash(route));
  useMain.setState({ route });
}

/** Where she did something and what was said there: the projects, and the needs that are not kept as one yet. */
export function usePlaces(): readonly SpaceSummary[] {
  const spaces = useMain((s) => s.spaces);
  const needs = useNeeds((s) => s.needs);
  return useMemo(() => [...spaces, ...needs], [spaces, needs]);
}
/** What a place is called: one in neither list is gone, once both were read. */
export function usePlaceName(id: string): string {
  const name = usePlaces().find((p) => p.id === id)?.name;
  const known = useMain((s) => s.spacesLoad === "ready");
  const read = useNeeds((s) => s.load === "ready");
  return name ?? t(known && read ? "athena.days.gone" : "athena.days.unread");
}
export const openPlace = (place: SpaceSummary): void =>
  place.life === "once" ? useMain.getState().navigate({ view: "lumen", id: place.id, phase: null }) : openProject(place);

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

/** What is said of this moment, looked at again every half minute: drawn anew only when it says something else. */
export function useStill<T extends string | number>(say: () => T): T {
  const told = say();
  const last = useRef({ say, told });
  last.current = { say, told };
  const [, draw] = useState(0);
  useEffect(() => {
    const tick = setInterval(() => !document.hidden && last.current.say() !== last.current.told && draw((n) => n + 1), 30_000);
    return () => clearInterval(tick);
  }, []);
  return told;
}
const hourNow = () => new Date().setMinutes(0, 0, 0);
/** The hour it is: a day, its name and the evening it ends with turn with the hour, and nothing here does in between. */
export const useHour = (): number => useStill(hourNow);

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
/** `changed`: how often something was changed here, for the lists that are read by themselves. */
export const useSaid = create<{ said: Said | null; changed: number }>()(() => ({ said: null, changed: 0 }));
/** For what no word of the daemon tells the lists. */
export const changedHere = (): void => useSaid.setState((s) => ({ changed: s.changed + 1 }));
const say = (said: Said | null) => useSaid.setState({ said });

/** Does it, says what came of it, and reads again what it changed: once, also when the daemon's word of it was here first. `words` may depend on what the daemon answered. */
export async function act<T>(run: () => Promise<T>, words: string | ((after: T) => string), back?: Said["back"]): Promise<boolean> {
  const [heard, had] = [useMain.getState().memoryRev, useSaid.getState().changed];
  try {
    const after = await run();
    const line = typeof words === "string" ? words : words(after);
    say(line ? { words: line, back } : null);
    if (useMain.getState().memoryRev === heard && useSaid.getState().changed === had) changedHere();
    await readChanged();
    return true;
  } catch (e) {
    say({ words: reasonOf(e, t("athena.act.problem")), problem: true });
    return false;
  }
}

/** The one line that says what was just done. It stays until something else is done, or the place is left. */
export function SaidLine() {
  const said = useSaid((s) => s.said);
  useEffect(() => () => say(null), []);
  return (
    <p className="lm-ath-said" role="status" data-problem={said?.problem || undefined}>
      {said ? (
        <>
          <span dir={wordsDir(said.words)}>{said.words}</span>
          {said.back ? (
            <button type="button" className="lm-ath-do" onClick={() => void act(said.back!.run, t("athena.said.back"))}>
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
export function Waiting({ part, again = loadAthena }: { part: { data: unknown; problem: string }; again?: () => void }): ReactNode {
  if (part.data !== null && !part.problem) return null;
  if (!part.problem) return <p className="lm-ath-quiet" aria-busy="true">{t("athena.reading")}</p>;
  return (
    <p className="lm-ath-quiet" role="alert">
      <span dir={wordsDir(part.problem)}>{part.problem}</span>{" "}
      <button type="button" className="lm-ath-do" onClick={again}>
        {t("athena.again")}
      </button>
    </p>
  );
}

// ---------- her page ----------

export function PageWords({ page }: { page: JournalDay }) {
  const all = paragraphsOf(page.page);
  return (
    <div className="lm-ath-words" data-long={page.page.length > 620 || undefined} dir="auto">
      {all.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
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
      if (live.current) setWhy(reasonOf(e, t("athena.page.problem")));
    }
    if (live.current) setBusy(false);
  };
  return (
    <div className="lm-ath-deeds">
      <button type="button" className="lm-ath-do" disabled={busy} onClick={() => void run(() => writePage(day))}>
        {t(busy ? "athena.page.writing" : there ? "athena.page.again" : "athena.page.write")}
      </button>
      {there ? <Hold label={t("athena.page.drop")} disabled={busy} onDone={() => run(() => dropPage(day))} /> : null}
      <Refusal text={why} />
    </div>
  );
}

// ---------- what she did ----------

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
    <svg className="lm-ath-shape" viewBox="0 0 16 16" data-kind={kind} role="img" aria-label={t(`athena.kind.${kind}`)}>
      <title>{t(`athena.kind.${kind}`)}</title>
      <path d={SHAPES[kind]} />
    </svg>
  );
}

/** `day` is the one it is told on. */
export function DidRow({ item, day }: { item: AloneItem; day: string }) {
  return (
    <li className="lm-ath-did" data-did={item.id} data-outcome={isGoing(item) ? "going" : item.outcome}>
      <Shape kind={item.kind} />
      <div>
        <p className="lm-ath-did__what" dir="auto">
          {whatOf(item)}
        </p>
        <p className="lm-ath-did__why">
          <time dateTime={item.at}>{whenOn(item.at, day)}</time>
          {item.why ? <span dir="auto">{item.why}</span> : null}
          {item.undo ? (
            <button type="button" className="lm-ath-do" onClick={() => void act(() => api.undoMemory(item.undo!.space_id, item.undo!.mem_id), t("athena.said.undone"))}>
              {t("athena.did.undo")}
            </button>
          ) : null}
        </p>
      </div>
    </li>
  );
}

// ---------- teaching her ----------

const STARTS = ["always", "never", "that", "wrong"] as const;

/** She is taught by being told: each puts the beginning of a sentence into the question box, and the person ends it. */
export function Teach({ lead, most = STARTS.length }: { lead?: string; most?: number }) {
  return (
    <div className="lm-ath-teach" role="group" aria-label={t("athena.teach")}>
      {lead ? <p>{lead}</p> : null}
      {STARTS.slice(0, most).map((k) => (
        <button key={k} type="button" className="lm-ath-teach__one" onClick={() => writeAsk(t(`athena.teach.${k}.words`))}>
          {t(`athena.teach.${k}`)}
        </button>
      ))}
    </div>
  );
}
