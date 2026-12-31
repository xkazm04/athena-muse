// What Settings is built of (ADR 0197): a control that is changed where it stands, a row of it, and the whole view
// that lies over the page with its way back.

import { type KeyboardEvent, memo, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMain } from "../../../main/store";
import { motionStilled } from "../../../ui/look";
import { useAppEvents } from "../../../ui";
import type { MessageKey } from "../../locale/en";
import { t, wordsDir } from "../../locale/t";
import { onSettingsEvent } from "../events";
import { reasonOf } from "../reads";
import { isItem, type Item, type ItemDef } from "../types";
import { inLetters, onLetters } from "../../theme/letters";
import { useBackHandler, useStageHead } from "../../shell/api";
import { focusPanel, type HeadSpec, unfocus } from "../../shell/state";
import { dayWords, type Settings, valueWords } from "./controls";
import type { Change } from "./lately";
import { type Control, type Group, GROUP_OF, isHour, isMoved, isShare, MOVED, type Option, pressed, type Shelf, stepOf, type Topic, typed, type Way } from "./model";

export const groupName = (g: Group) => t(`settings.g.${g}`);
export const topicName = (g: Group, topic: Shelf["topic"]) => t((topic === "own" ? `settings.tp.own.${g}` : `settings.tp.${topic}`) as MessageKey);

const valueOf = (controls: readonly Control[], id: string) => controls.find((c) => c.id === id)?.value ?? null;

/** How a group stands, in one line; null while a part of it is not known. */
export function groupLine(g: Group, controls: readonly Control[]): string | null {
  const v = (id: string) => valueOf(controls, id);
  const all = (parts: Record<string, string | number | null>, say: (p: Record<string, string | number>) => string) =>
    Object.values(parts).some((p) => p === null) ? null : say(parts as Record<string, string | number>);
  switch (g) {
    case "mind":
      return all({ engine: v("engine"), keys: controls.some((c) => c.id === "keys" && c.raw?.startsWith("0 ")) ? t("settings.st.keys.0") : v("keys") }, (p) => t("settings.st.mind", p));
    case "manner":
      return all({ style: v("manner"), speak: v("speak") }, (p) => t("settings.st.manner", p));
    case "reach": {
      const accounts = controls.filter((c) => c.item === "accounts");
      const n = accounts.filter((c) => c.raw === "connected").length;
      return all({ n: accounts.length ? n : null, of: accounts.length, people: v("people") }, (p) => t("settings.st.reach", p));
    }
    case "work":
      return all({ n: controls.find((c) => c.id === "night_max_runs")?.raw ?? null }, (p) => t(controls.find((c) => c.id === "runs_by_day")?.raw === "true" ? "settings.st.work.day" : "settings.st.work", { n: Number(p.n) }));
    case "look":
      return all({ palette: v("palette"), locale: v("locale") }, (p) => t("settings.st.look", p));
    case "keeps":
      return all({ projects: v("erase"), retention: v("retention") }, (p) => t("settings.st.keeps", p));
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
    <p className="lm-set-refusal" role="alert">
      <b>{t("settings.refused.tag")}</b> <span dir={wordsDir(why)}>{why}</span>
    </p>
  ) : null;
}

/** The arrows walk a row of choices, as they do in any list of radio buttons. */
function walkChoices(e: KeyboardEvent<HTMLElement>) {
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
    <div className="lm-set-choices" data-wide={wide || undefined} data-bare={options.every((o) => !(o.blocked ?? o.hint)) || undefined}>
      <div role="radiogroup" aria-label={label} aria-busy={busy || undefined} onKeyDown={walkChoices}>
        {options.map((o) => (
          <button key={o.value} type="button" role="radio" aria-checked={o.value === value} title={o.blocked ?? o.hint} disabled={o.blocked !== undefined} onClick={() => (o.value === value ? undefined : onChoose(o.value))}>
            <span dir="auto">
              {o.mark}
              {o.label}
            </span>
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
    <div className="lm-set-amount" data-wide={drag || undefined}>
      <div>
        <button type="button" aria-label={t("settings.less", { name: title })} disabled={shown !== null && shown <= min && !isHour(s.unit)} onClick={() => press(-1)}>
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
        <button type="button" aria-label={t("settings.more", { name: title })} disabled={shown !== null && shown >= max && !isHour(s.unit)} onClick={() => press(1)}>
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
        <small role={misfit ? "alert" : undefined}>{t(misfit ? "settings.misfit" : "settings.range", { min: valueWords(s, min), max: valueWords(s, max) })}</small>
      ) : null}
    </div>
  );
}

export function Flag({ on, title, busy, onChange }: { on: boolean; title: string; busy: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" className="lm-set-flag" role="switch" aria-checked={on} aria-label={title} aria-busy={busy || undefined} onClick={() => onChange(!on)}>
      <i aria-hidden="true" />
      <span aria-hidden="true">{t(on ? "settings.on" : "settings.off")}</span>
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
        <button type="button" className="lm-set-go" onClick={w.go}>
          <span dir="auto">{c.value ?? t("settings.goTo")}</span>
          <i className="lm-set-chev" aria-hidden="true" />
        </button>
      ) : w.kind === "act" ? (
        <button type="button" className="lm-set-go" disabled={busy} aria-busy={busy || undefined} onClick={() => void run(w.does)}>
          {w.label}
        </button>
      ) : w.kind === "fact" ? (
        <bdi className="lm-set-fact">{c.value}</bdi>
      ) : onOpen ? (
        <button type="button" className="lm-set-go" data-open={c.id} aria-label={t("settings.show", { name: c.title })} onClick={() => onOpen(c)}>
          <span dir="auto">{c.value ?? t("settings.open")}</span>
          <i className="lm-set-chev" aria-hidden="true" />
        </button>
      ) : (
        <Panel>{w.draw()}</Panel>
      )}
      <Refusal why={refused} />
    </>
  );
}

/** An item's own control, in this page's letters and light. */
export const Panel = ({ children }: { children: ReactNode }) => <div className="lm-set-panel">{children}</div>;

/** What stands otherwise than it comes, and the way back. */
export function Usual({ c }: { c: Control }) {
  const { run, busy, refused } = useChange();
  if (c.usual === undefined) return null;
  return (
    <span className="lm-set-usual">
      {t("settings.usual", { value: c.usual })}{" "}
      {c.reset ? (
        <button type="button" disabled={busy} onClick={() => void run(c.reset!)}>
          {t("settings.reset")}
        </button>
      ) : null}
      <Refusal why={refused} />
    </span>
  );
}

/** What of a control a row shows, as text. What it does is the same for as long as this is. */
const shownOf = new WeakMap<Control, string>();
function shown(c: Control): string {
  let text = shownOf.get(c);
  if (text === undefined) shownOf.set(c, (text = JSON.stringify(c, (k, v: unknown) => (k === "mark" ? (v as { props?: unknown } | undefined)?.props : v))));
  return text;
}

type RowIs = { c: Control; onOpen: (c: Control) => void; change?: Change; told?: boolean };

/** The controls are made anew whenever one of them is another; only that one's row is drawn again. */
const Row = memo(OneRow, (a, b) => a.onOpen === b.onOpen && a.change === b.change && a.told === b.told && (a.c === b.c || shown(a.c) === shown(b.c)));

function OneRow({ c, onOpen, change, told }: RowIs) {
  return (
    <li className="lm-set-row" data-id={c.id} data-ref={c.title} data-told={told || undefined} data-needs={c.needs?.standing} data-own={c.usual !== undefined || undefined} data-way={c.way.kind}>
      <div className="lm-set-row__what">
        <b dir="auto">{c.title}</b>
        {c.needs ? <small data-needs="">{c.needs.why}</small> : c.hint ? <small dir="auto">{c.hint}</small> : null}
        {c.usual !== undefined ? (
          <small>
            <Usual c={c} />
          </small>
        ) : null}
        {change ? <small>{t("settings.changed", { day: dayWords(change.at) })}</small> : null}
      </div>
      <div className="lm-set-row__how">
        <Live c={c} onOpen={onOpen} />
      </div>
    </li>
  );
}

/** Rows, one under the other, in as many columns as the page has room for: down the first, then down the second. */
export function Rows({ controls, onOpen, lately = [], told }: { controls: readonly Control[]; onOpen: (c: Control) => void; lately?: readonly Change[]; told?: Item }) {
  return (
    <ul className="lm-set-rows" style={{ "--rows": Math.ceil(controls.length / 2) } as React.CSSProperties}>
      {controls.map((c) => (
        <Row key={c.id} c={c} onOpen={onOpen} change={lately.find((x) => x.id === c.id)} told={told !== undefined && c.item === told} />
      ))}
    </ul>
  );
}

// ---------- the whole view, and where it came from ----------

/** What lies over the page: a group, a control, or both, the control before its group. */
export interface At {
  group: Group | null;
  id: string | null;
  /** The part of a group that was asked for: by the item in the address, or by its own name. */
  item?: Item;
  topic?: Topic;
}
const NOWHERE: At = { group: null, id: null };

/** The item that stands for a group in the address. */
const ITEM_OF: Record<Group, Item> = { mind: "engine", manner: "manner", reach: "accounts", work: "lab", look: "look", keeps: "data" };

export interface Deep {
  at: At;
  open(to: Partial<At>, from?: HTMLElement | null): void;
  /** Opens one control, from the row it is in. */
  show(c: Control): void;
  back(): void;
  /** Where the thing stood that was pressed: what opens comes from there. */
  origin: DOMRect | null;
  /** A name in the address that no setting has. */
  unknown: string | null;
}

/** Something lies over the page: Escape takes it away. */
function useLayer(on: boolean, back: () => void): void {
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
    // an item that is one control of its own is opened as that; of any other the part it is in, and it is shown there
    setAt(of.length === 1 && of[0]!.way.kind === "panel" ? { group: null, id: of[0]!.id } : { group: GROUP_OF[step], id: null, item: step });
    // the controls are read, not followed: only that there are some
  }, [step, known, navigate]);

  const open = useCallback<Deep["open"]>(
    (to, from) => {
      const el = from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      // from one part of a group to the next: the way back still leads out of the group
      if (!(now.current.id === null && to.group && to.group === now.current.group)) trail.current.push({ at: now.current, from: el });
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

  const show = useCallback<Deep["show"]>((c) => open({ id: c.id }), [open]);

  useLayer(at.group !== null || at.id !== null, back);
  const unknown = step && !isItem(step) ? step : null;
  return useMemo(() => ({ at, open, show, back, origin, unknown }), [at, open, show, back, origin, unknown]);
}

/** What it does as a page: it says its name, and what changes in Athena is read anew. */
export function useSettingsPage(): void {
  useAppEvents(onSettingsEvent);
  useStageHead(useMemo<HeadSpec>(() => ({ kicker: [t("settings.kicker")], title: t("settings.kicker") }), []));
}

/** Px that stay over the row the address asked for. */
const TOLD_UNDER = 60;
const COMES_MS = 460;
const EASE = "cubic-bezier(0.2, 0.75, 0.15, 1)";

/** What was pressed goes to where it stands now. */
function useComesFrom<E extends HTMLElement>(origin: DOMRect | null, key: string) {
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

/** A whole view over the page: its name, the way back, and what it is about. `holds` names what is on it, so that what
 * was asked for is found once it is there. */
export function Whole({ id, title, sub, deep, children, parts, holds }: { id: string; title: string; sub?: ReactNode; deep: Deep; children: ReactNode; parts?: ReactNode; holds?: string }) {
  const head = useComesFrom<HTMLHeadingElement>(deep.origin, id);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => head.current?.focus({ preventScroll: true }), [head, id]);
  // what was asked for is seen: a row the address named, or the part that was pressed when it is further down
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const told = el.querySelector("[data-told]") ?? el.querySelector("[data-here]");
    const top = told ? told.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop : 0;
    const fits = told !== null && told.getBoundingClientRect().height + top <= el.clientHeight;
    el.scrollTo?.({ top: fits ? 0 : Math.max(0, top - (told?.hasAttribute("data-told") ? TOLD_UNDER : 0)) });
  }, [deep.at, holds]);
  return (
    <section key={id} className="lm-set-whole" aria-label={title}>
      <header>
        <BackButton onBack={deep.back} />
        <h2 ref={head} tabIndex={-1} dir="auto">
          {title}
        </h2>
        {sub ? <p>{sub}</p> : null}
      </header>
      {parts}
      <div className="lm-set-whole__body" ref={body}>
        {children}
      </div>
    </section>
  );
}

const BackButton = ({ onBack }: { onBack: () => void }) => (
  <button type="button" className="lm-set-back" onClick={onBack}>
    <i className="lm-set-chev" data-back="" aria-hidden="true" />
    {t("settings.back")}
  </button>
);

/** What an item does, where it is kept and what follows from it: there for whoever asks. */
export function About({ items }: { items: readonly ItemDef[] }) {
  const [open, setOpen] = useState(false);
  const said = items.filter((i) => i.about);
  if (!said.length) return null;
  return (
    <div className="lm-set-about">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <i className="lm-set-chev" data-down="" aria-hidden="true" />
        {t("settings.about")}
      </button>
      {open ? said.map((i) => <div key={i.id}>{i.about!()}</div>) : null}
    </div>
  );
}

/** One control with the whole page to itself. */
export const OneThing = memo(function OneThing({ c, deep, items }: { c: Control; deep: Deep; items: readonly ItemDef[] }) {
  return (
    <Whole id={c.id} title={c.title} sub={c.hint ?? groupName(c.group)} deep={deep}>
      <div className="lm-set-one" data-ref={c.title}>
        <Live c={c} wide />
        <Usual c={c} />
        <About key={c.id} items={items.filter((i) => i.id === c.item)} />
      </div>
    </Whole>
  );
});

/** What could not be read, in the daemon's words, with the way to read it again. */
export function Unread({ problems }: Pick<Settings, "problems">) {
  return problems.length ? (
    <div className="lm-set-unread" role="status">
      {problems.slice(0, 2).map((p) => (
        <p key={p.why}>
          <span dir={wordsDir(p.why)}>{t("settings.unread", { why: p.why })}</span>{" "}
          <button type="button" onClick={p.again}>
            {t("settings.again")}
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
  return { w, h, low: h <= inLetters(LOW) };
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
