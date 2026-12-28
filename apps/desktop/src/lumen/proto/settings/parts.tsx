// What the three versions of Settings are built of (ADR NEXT-sp): a control that is changed where it stands, a row of
// it, a group as a page, and the whole view that lies over the page with its way back.

import { type KeyboardEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMain } from "../../../main/store";
import { motionStilled } from "../../../ui/look";
import { useAppEvents } from "../../../ui";
import type { MessageKey } from "../../locale/en";
import { t, wordsDir } from "../../locale/t";
import { onSettingsEvent } from "../../settings/events";
import { reasonOf } from "../../settings/reads";
import { isItem, type Item } from "../../settings/types";
import { inLetters, onLetters } from "../../theme/letters";
import { useBackHandler, useStageHead } from "../../shell/api";
import { focusPanel, type HeadSpec, unfocus } from "../../shell/state";
import { dayWords, type Settings, valueWords } from "./controls";
import type { Change } from "./lately";
import { type Control, type Group, GROUP_OF, isHour, isMoved, isShare, MOVED, type Option, pressed, type Shelf, shelvesOf, stepOf, type Topic, typed, type Way } from "./model";

export const groupName = (g: Group) => t(`pp.settings.g.${g}`);
export const topicName = (g: Group, topic: Shelf["topic"]) => t((topic === "own" ? `pp.settings.tp.own.${g}` : `pp.settings.tp.${topic}`) as MessageKey);

const valueOf = (controls: readonly Control[], id: string) => controls.find((c) => c.id === id)?.value ?? null;

/** How a group stands, in one line; null while a part of it is not known. */
export function groupLine(g: Group, controls: readonly Control[]): string | null {
  const v = (id: string) => valueOf(controls, id);
  const all = (parts: Record<string, string | number | null>, say: (p: Record<string, string | number>) => string) =>
    Object.values(parts).some((p) => p === null) ? null : say(parts as Record<string, string | number>);
  switch (g) {
    case "mind":
      return all({ engine: v("engine"), keys: controls.some((c) => c.id === "keys" && c.raw?.startsWith("0 ")) ? t("pp.settings.v.keys.0") : v("keys") }, (p) => t("pp.settings.st.mind", p));
    case "manner":
      return all({ style: v("style"), speak: v("speak") }, (p) => t("pp.settings.st.manner", p));
    case "reach": {
      const accounts = controls.filter((c) => c.item === "accounts");
      const n = accounts.filter((c) => c.raw === "connected").length;
      return all({ n: accounts.length ? n : null, of: accounts.length, people: v("people") }, (p) => t("pp.settings.st.reach", p));
    }
    case "work":
      return all({ n: controls.find((c) => c.id === "night_max_runs")?.raw ?? null }, (p) => t("pp.settings.st.work", { n: Number(p.n) }));
    case "look":
      return all({ palette: v("palette"), locale: v("locale") }, (p) => t("pp.settings.st.look", p));
    case "keeps":
      return all({ projects: v("erase"), retention: v("retention") }, (p) => t("pp.settings.st.keeps", p));
  }
}

// ---------- changing something ----------

/** One change at a time, and why the last one was refused. */
export function useChange() {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  /** What was chosen, shown as chosen until Athena has kept it or refused it. */
  const [ahead, setAhead] = useState<string | null>(null);
  const run = useCallback(async (write: () => Promise<unknown>, as: string | null = null): Promise<boolean> => {
    setBusy(true);
    setAhead(as);
    setRefused(null);
    try {
      await write();
      return true;
    } catch (e) {
      setRefused(reasonOf(e));
      return false;
    } finally {
      setBusy(false);
      setAhead(null);
    }
  }, []);
  return { busy, refused, ahead, run };
}

function Refusal({ why }: { why: string | null }) {
  return why ? (
    <p className="lm-pps-refusal" role="alert">
      <b>{t("settings.refused.tag")}</b> <span dir={wordsDir(why)}>{why}</span>
    </p>
  ) : null;
}

/** The arrows walk a row of choices, as they do in any list of radio buttons. */
export function walkChoices(e: KeyboardEvent<HTMLElement>) {
  const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!by) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]:not(:disabled)")];
  const at = all.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  const mirror = e.key.endsWith("Left") || e.key.endsWith("Right") ? (getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1) : 1;
  e.preventDefault();
  e.stopPropagation();
  all[(at + by * mirror + all.length) % all.length]!.focus();
}

export function Choices({ label, value, options, busy, wide = false, onChoose }: { label: string; value: string; options: readonly Option[]; busy: boolean; wide?: boolean; onChoose: (v: string) => void }) {
  const hint = wide ? undefined : options.find((o) => o.value === value)?.hint;
  return (
    <div className="lm-pps-choices" data-wide={wide || undefined} data-bare={options.every((o) => !(o.blocked ?? o.hint)) || undefined}>
      <div role="radiogroup" aria-label={label} aria-busy={busy || undefined} onKeyDown={walkChoices}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={o.value === value} title={o.blocked ?? o.hint} disabled={o.blocked !== undefined} onClick={() => (o.value === value ? undefined : onChoose(o.value))}>
            <span dir="auto">{o.label}</span>
            {wide && (o.blocked ?? o.hint) ? <small>{o.blocked ?? o.hint}</small> : null}
          </button>
        ))}
      </div>
      {hint ? <small>{hint}</small> : null}
    </div>
  );
}

/** So long the presses are gathered before they are kept. */
const GATHER_MS = 450;

/** A number: pressed, typed, or drawn along its line. What is seen is ahead of what is kept by a moment. */
export function Amount({ way, title, wide = false, run }: { way: Extract<Way, { kind: "number" }>; title: string; wide?: boolean; run: ReturnType<typeof useChange>["run"] }) {
  const { setting: s, set } = way;
  const stored = typeof s.value === "number" ? s.value : null;
  const [draft, setDraft] = useState<number | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [misfit, setMisfit] = useState(false);
  const wait = useRef<number>();
  const shown = draft ?? stored;
  const min = s.min ?? 0;
  const max = s.max ?? 100;
  // closed while a press still waits: it is kept all the same
  const waiting = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      clearTimeout(wait.current);
      waiting.current?.();
    },
    [],
  );

  const keep = async (v: number | null) => {
    clearTimeout(wait.current);
    waiting.current = null;
    if (v === stored) return setDraft(null);
    await run(() => set(v));
    setDraft(null); // what is kept is shown, or what still stands when it was refused
  };
  const soon = (v: number) => {
    setDraft(v);
    setMisfit(false);
    clearTimeout(wait.current);
    waiting.current = () => void set(v).catch(() => undefined);
    wait.current = window.setTimeout(() => void keep(v), GATHER_MS);
  };
  const press = (by: 1 | -1) => soon(pressed(shown ?? min, by, s));
  const inField = (v: number) => String(isShare(s.unit) ? Math.round(v * 100) : v);
  const commit = () => {
    const now = text;
    setText(null);
    if (now === null || (shown !== null && now.trim() === inField(shown))) return;
    if (!now.trim() && s.default === undefined) return void keep(null);
    const v = typed(now, s);
    setMisfit(v === null);
    if (v !== null) {
      setDraft(v);
      void keep(v);
    }
  };
  const words = valueWords(s, shown ?? undefined);
  const drag = wide && s.max !== undefined && !isHour(s.unit);
  const step = stepOf(min, max);
  return (
    <div className="lm-pps-amount" data-wide={drag || undefined}>
      <div>
        <button type="button" aria-label={t("pp.settings.less", { name: title })} disabled={shown !== null && shown <= min && !isHour(s.unit)} onClick={() => press(-1)}>
          <i data-less="" aria-hidden="true" />
        </button>
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={title}
          value={text ?? words}
          size={Math.max(4, (text ?? words).length)}
          onFocus={(e) => {
            setText(shown === null ? "" : inField(shown));
            const el = e.currentTarget;
            requestAnimationFrame(() => el.select());
          }}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              commit();
              e.currentTarget.blur();
            } else if (e.key === "Escape") {
              setText(null);
              e.currentTarget.blur();
            } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              const v = pressed(shown ?? min, e.key === "ArrowUp" ? 1 : -1, s);
              setText(inField(v));
              soon(v);
            } else return;
            e.stopPropagation();
          }}
        />
        <button type="button" aria-label={t("pp.settings.more", { name: title })} disabled={shown !== null && shown >= max && !isHour(s.unit)} onClick={() => press(1)}>
          <i aria-hidden="true" />
        </button>
      </div>
      {drag ? (
        <input
          type="range"
          aria-label={title}
          aria-valuetext={words}
          min={min}
          max={max}
          step={step < 1 ? step : 1}
          value={shown ?? min}
          style={{ "--at": `${(((shown ?? min) - min) / (max - min || 1)) * 100}%` } as React.CSSProperties}
          onChange={(e) => {
            const v = Number(e.target.value);
            soon(v === max || v === min || step < 1 ? v : Math.max(min, Math.round(v / step) * step));
          }}
        />
      ) : null}
      {misfit || drag ? (
        <small role={misfit ? "alert" : undefined}>{t(misfit ? "pp.settings.misfit" : "pp.settings.range", { min: valueWords(s, min), max: valueWords(s, max) })}</small>
      ) : null}
    </div>
  );
}

export function Flag({ on, title, busy, onChange }: { on: boolean; title: string; busy: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" className="lm-pps-flag" role="switch" aria-checked={on} aria-label={title} aria-busy={busy || undefined} onClick={() => onChange(!on)}>
      <i aria-hidden="true" />
      <span aria-hidden="true">{t(on ? "pp.settings.on" : "pp.settings.off")}</span>
    </button>
  );
}

/** The control itself. `onOpen` is where a control goes that is too large to stand in a row; without it, it stands here. */
export function Live({ c, wide = false, onOpen }: { c: Control; wide?: boolean; onOpen?: (c: Control) => void }) {
  const { busy, refused, ahead, run } = useChange();
  const w = c.way;
  return (
    <>
      {w.kind === "flag" ? (
        <Flag on={ahead === null ? w.on : ahead === "true"} title={c.title} busy={busy} onChange={(on) => void run(() => w.set(on), String(on))} />
      ) : w.kind === "choice" ? (
        <Choices label={c.title} value={ahead ?? w.value} options={w.options} busy={busy} wide={wide} onChoose={(v) => void run(() => w.set(v), v)} />
      ) : w.kind === "number" ? (
        <Amount way={w} title={c.title} wide={wide} run={run} />
      ) : w.kind === "away" ? (
        <button type="button" className="lm-pps-go" onClick={w.go}>
          <span dir="auto">{c.value ?? t("pp.settings.goTo")}</span>
          <i className="lm-pps-chev" aria-hidden="true" />
        </button>
      ) : onOpen ? (
        <button type="button" className="lm-pps-go" data-open={c.id} aria-label={t("pp.settings.show", { name: c.title })} onClick={() => onOpen(c)}>
          <span dir="auto">{c.value ?? t("pp.settings.open")}</span>
          <i className="lm-pps-chev" aria-hidden="true" />
        </button>
      ) : (
        <Panel>{w.draw()}</Panel>
      )}
      <Refusal why={refused} />
    </>
  );
}

/** An item's own control, in this page's letters and light. */
export const Panel = ({ children }: { children: ReactNode }) => <div className="lm-pps-panel">{children}</div>;

/** What stands otherwise than it comes, and the way back. */
export function Usual({ c }: { c: Control }) {
  const { run, busy, refused } = useChange();
  if (c.usual === undefined) return null;
  return (
    <span className="lm-pps-usual">
      {t("pp.settings.usual", { value: c.usual })}{" "}
      {c.reset ? (
        <button type="button" disabled={busy} onClick={() => void run(c.reset!)}>
          {t("pp.settings.reset")}
        </button>
      ) : null}
      <Refusal why={refused} />
    </span>
  );
}

export function Row({ c, onOpen, change }: { c: Control; onOpen: (c: Control) => void; change?: Change }) {
  return (
    <li className="lm-pps-row" data-id={c.id} data-item={c.item ?? undefined} data-needs={c.needs?.standing} data-own={c.usual !== undefined || undefined} data-way={c.way.kind}>
      <div className="lm-pps-row__what">
        <b dir="auto">{c.title}</b>
        {c.needs ? <small data-needs="">{c.needs.why}</small> : c.hint ? <small dir="auto">{c.hint}</small> : null}
        {c.usual !== undefined ? (
          <small>
            <Usual c={c} />
          </small>
        ) : null}
        {change ? <small>{t("pp.settings.changed", { day: dayWords(change.at) })}</small> : null}
      </div>
      <div className="lm-pps-row__how">
        <Live c={c} onOpen={onOpen} />
      </div>
    </li>
  );
}

/** Rows, one under the other, in as many columns as the page has room for: down the first, then down the second. */
export function Rows({ controls, onOpen, lately = [] }: { controls: readonly Control[]; onOpen: (c: Control) => void; lately?: readonly Change[] }) {
  return (
    <ul className="lm-pps-rows" style={{ "--rows": Math.ceil(controls.length / 2) } as React.CSSProperties}>
      {controls.map((c) => (
        <Row key={c.id} c={c} onOpen={onOpen} change={lately.find((x) => x.id === c.id)} />
      ))}
    </ul>
  );
}

/** Rows under the names of what they are about. */
export function Shelves({ group, controls, onOpen, lately, heading = "h3" }: { group: Group; controls: readonly Control[]; onOpen: (c: Control) => void; lately: readonly Change[]; heading?: "h2" | "h3" }) {
  const H = heading;
  return (
    <>
      {shelvesOf(group, controls).map((s) => (
        <section key={s.topic} className="lm-pps-shelf" data-topic={s.topic} aria-label={topicName(group, s.topic)}>
          <H>{topicName(group, s.topic)}</H>
          <Rows controls={s.controls} onOpen={onOpen} lately={lately} />
        </section>
      ))}
    </>
  );
}

// ---------- the whole view, and where it came from ----------

/** What lies over the page: a group, a control, or both, the control before its group. */
export interface At {
  group: Group | null;
  id: string | null;
  /** The part of a group that was asked for. */
  item?: Item;
  topic?: Topic;
}
const NOWHERE: At = { group: null, id: null };

/** The item that stands for a group in the address, so that every version (and the page there was) opens near it. */
export const ITEM_OF: Record<Group, Item> = { mind: "engine", manner: "manner", reach: "accounts", work: "lab", look: "look", keeps: "data" };

export interface Deep {
  at: At;
  open(to: Partial<At>, from?: HTMLElement | null): void;
  back(): void;
  /** Where the thing stood that was pressed: what opens comes from there. */
  origin: DOMRect | null;
  /** A name in the address that no setting has. */
  unknown: string | null;
}

/** Something lies over the page: Escape takes it away. */
export function useLayer(on: boolean, back: () => void): void {
  useEffect(() => {
    if (!on) return;
    focusPanel("settings");
    return () => unfocus();
  }, [on]);
  useBackHandler(
    on
      ? () => {
          back();
          return true;
        }
      : null,
  );
}

/** Follows the address (`#settings/<item>`) and writes it, and hears Escape. */
export function useDeep(step: string | null, { controls }: Settings): Deep {
  const navigate = useMain((s) => s.navigate);
  const [at, setAt] = useState<At>(NOWHERE);
  const [origin, setOrigin] = useState<DOMRect | null>(null);
  const trail = useRef<{ at: At; from: HTMLElement | null }[]>([]);
  const wrote = useRef<string | null>(null);
  const all = useRef(controls);
  all.current = controls;
  const now = useRef(at);
  now.current = at;

  const go = useCallback(
    (next: At) => {
      setAt(next);
      const item = next.id ? (all.current.find((c) => c.id === next.id)?.item ?? null) : next.group ? ITEM_OF[next.group] : null;
      const said = item ?? (next.group ? ITEM_OF[next.group] : null);
      if (said === wrote.current) return;
      wrote.current = said;
      navigate({ view: "settings", item: said });
    },
    [navigate],
  );

  // the address was typed, followed, or gone back in
  const known = controls.length > 0;
  useEffect(() => {
    if (step === wrote.current && step !== null) return;
    if (step === null && wrote.current === null && !trail.current.length) return;
    wrote.current = step;
    trail.current = [];
    setOrigin(null);
    if (!isItem(step)) return setAt(NOWHERE);
    if (isMoved(step)) return navigate({ view: MOVED[step] });
    const of = all.current.filter((c) => c.item === step);
    setAt(of.length === 1 ? { group: null, id: of[0]!.id } : { group: GROUP_OF[step], id: null, item: step });
    // the controls are read, not followed: only that there are some
  }, [step, known, navigate]);

  const open = useCallback<Deep["open"]>(
    (to, from) => {
      const el = from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      // from one group straight into another: the way back leads out of both
      const last = trail.current[trail.current.length - 1];
      const beside = now.current.group !== null && now.current.id === null && to.group && !to.id;
      if (!beside) trail.current.push({ at: now.current, from: el });
      else if (last) last.from = el;
      setOrigin(el?.getBoundingClientRect() ?? null);
      go({ ...NOWHERE, ...to });
    },
    [go],
  );
  const back = useCallback(() => {
    const last = trail.current.pop();
    setOrigin(null);
    go(last?.at ?? NOWHERE);
    requestAnimationFrame(() => (last?.from?.closest<HTMLElement>("button, a")?.focus({ preventScroll: true })));
  }, [go]);

  useLayer(at.group !== null || at.id !== null, back);
  return { at, open, back, origin, unknown: step && !isItem(step) ? step : null };
}

/** What every version does as a page: it says its name, and what changes in Athena is read anew. */
export function useSettingsPage(): void {
  useAppEvents(onSettingsEvent);
  useStageHead(useMemo<HeadSpec>(() => ({ kicker: [t("pp.settings.title")], title: t("pp.settings.title") }), []));
}

const COMES_MS = 460;
const EASE = "cubic-bezier(0.2, 0.75, 0.15, 1)";

/** What was pressed goes to where it stands now. */
export function useComesFrom<E extends HTMLElement>(origin: DOMRect | null, key: string) {
  const ref = useRef<E>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !origin || motionStilled() || !el.animate) return;
    const to = el.getBoundingClientRect();
    if (!to.width || !origin.width) return;
    const rtl = getComputedStyle(el).direction === "rtl";
    const dx = rtl ? origin.right - to.right : origin.left - to.left;
    const dy = origin.top - to.top;
    const s = Math.min(1, Math.max(0.4, origin.height / to.height));
    el.style.transformOrigin = rtl ? "100% 0" : "0 0";
    el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0.4 }, { transform: "none", opacity: 1 }], { duration: COMES_MS, easing: EASE });
    // only when another thing is opened
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return ref;
}

/** A whole view over the page: its name, the way back, and what it is about. */
export function Whole({ id, title, sub, deep, children, aside }: { id: string; title: string; sub?: ReactNode; deep: Deep; children: ReactNode; aside?: ReactNode }) {
  const head = useComesFrom<HTMLHeadingElement>(deep.origin, id);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => head.current?.focus({ preventScroll: true }), [head, id]);
  useEffect(() => scrollToPart(body.current, deep.at), [deep.at]);
  return (
    <section key={id} className="lm-pps-whole" aria-label={title}>
      <header>
        <BackButton onBack={deep.back} />
        <h2 ref={head} tabIndex={-1} dir="auto">
          {title}
        </h2>
        {sub ? <p>{sub}</p> : null}
        {aside}
      </header>
      <div className="lm-pps-whole__body" ref={body}>
        {children}
      </div>
    </section>
  );
}

export const BackButton = ({ onBack, label }: { onBack: () => void; label?: string }) => (
  <button type="button" className="lm-pps-back" onClick={onBack}>
    <i className="lm-pps-chev" data-back="" aria-hidden="true" />
    {label ?? t("pp.settings.back")}
  </button>
);

/** The part of a group that was asked for, at the head of what is seen. */
export function scrollToPart(el: HTMLElement | null, { item, topic, part: group }: Partial<At> & { part?: Group }, glide = group !== undefined): void {
  const go = (part: HTMLElement) => el?.scrollTo?.({ top: el.scrollTop + part.getBoundingClientRect().top - el.getBoundingClientRect().top, behavior: glide && !motionStilled() ? "smooth" : "auto" });
  if (el && group) {
    const at = el.querySelector<HTMLElement>(`[data-group="${group}"]`);
    if (at) go(at);
    return;
  }
  if (!el || (!topic && (!item || Object.values(ITEM_OF).includes(item) !== (item === "lab")))) return;
  const part = topic ? el.querySelector<HTMLElement>(`[data-topic="${topic}"]`) : el.querySelector<HTMLElement>(`[data-item="${item}"]`)?.closest<HTMLElement>("[data-topic]") ?? null;
  if (part) go(part);
}

/** One control with the whole page to itself. */
export function OneThing({ c, deep }: { c: Control; deep: Deep }) {
  return (
    <Whole id={c.id} title={c.title} sub={c.hint ?? groupName(c.group)} deep={deep}>
      <div className="lm-pps-one">
        <Live c={c} wide />
        <Usual c={c} />
      </div>
    </Whole>
  );
}

/** What could not be read, in the daemon's words, with the way to read it again. */
export function Unread({ problems }: Pick<Settings, "problems">) {
  return problems.length ? (
    <div className="lm-pps-unread" role="status">
      {problems.slice(0, 2).map((p) => (
        <p key={p.why}>
          <span dir={wordsDir(p.why)}>{t("pp.settings.unread", { why: p.why })}</span>{" "}
          <button type="button" onClick={p.again}>
            {t("pp.settings.again")}
          </button>
        </p>
      ))}
    </div>
  ) : null;
}

/** A window so high, for letters of the standard size, is low: what is under the line needs the room more than she does. */
const LOW = 820;
const sizeNow = () => {
  const { innerWidth: w, innerHeight: h } = window;
  return { w, h, low: h <= inLetters(LOW), grown: inLetters(1) > 1 };
};

/** The size of the window, as Home keeps it, and what it is for the letters that were chosen. */
export function useWindowSize() {
  const [size, setSize] = useState(sizeNow);
  useEffect(() => {
    const on = () => setSize(sizeNow());
    window.addEventListener("resize", on);
    const off = onLetters(on);
    return () => {
      window.removeEventListener("resize", on);
      off();
    };
  }, []);
  return size;
}


/** Which part of a long page is being read: the last one whose beginning has come to the upper third. */
export function useInSight(body: React.RefObject<HTMLElement>, name: "topic" | "group", page: string | null): string | null {
  const [here, setHere] = useState<string | null>(null);
  useEffect(() => {
    const el = body.current;
    if (!el || page === null) return setHere(null);
    const look = () => {
      const { top, height } = el.getBoundingClientRect();
      const all = [...el.querySelectorAll<HTMLElement>(`[data-${name}]`)];
      const ends = el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
      const last = ends ? all[all.length - 1] : all.filter((x) => x.getBoundingClientRect().top <= top + height / 3).pop();
      setHere((last ?? all[0])?.dataset[name] ?? null);
    };
    look();
    el.addEventListener("scroll", look, { passive: true });
    return () => el.removeEventListener("scroll", look);
  }, [body, name, page]);
  return here;
}
