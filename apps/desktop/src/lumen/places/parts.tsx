// Pieces every place shares: a project's colour and life in words, the doors between places, a switch,
// and a hold for what cannot be taken back. Words go through t(); nothing here reads the daemon.

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { SpaceSummary } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import type { Route } from "../../main/route";
import { t, type MessageKey } from "../locale/t";
import { HoldButton, useCutTip } from "../shell/parts";
import { defaultPhase, howItStands } from "../shell/Head";

/** A project's colour as a dot, as the bar's pills draw it. */
export function Hue({ hue }: { hue: number }) {
  return <i className="lm-pl-hue" data-hue="" aria-hidden="true" style={{ "--lm-hue": hue } as CSSProperties} />;
}

/** Where a project stands, in words: closed, delivered, or how what is in it stands. */
export function lifeOf(project: SpaceSummary): string {
  if (project.phase === "closed") return t("places.life.closed");
  if (project.phase === "delivered") return t("places.life.delivered");
  return howItStands(project);
}

/** What waits on the person in a project, in words; "" when nothing does. */
export function waitingOf(project: SpaceSummary): string {
  const n = project.pending?.total ?? 0;
  return n ? t("places.waiting.n", { n }) : "";
}

/** What its schedules found or saw change since the person looked, in words; "" when nothing. */
export function findsOf(project: SpaceSummary): string {
  const n = project.finds ?? 0;
  return n ? t("places.finds.new", { n }) : "";
}

/** Opens a project on its phase (Use while open, Develop once delivered). */
export function openProject(project: SpaceSummary): void {
  useMain.getState().navigate({ view: "lumen", id: project.id, phase: defaultPhase(project) });
}

/** A line that gives way after two (.lm-pl-clamp); cut, its whole is the tooltip. */
export function ClampLine({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useCutTip(ref, text);
  return (
    <p ref={ref} className="lm-pl-line lm-pl-clamp">
      {text}
    </p>
  );
}

/** A button that goes to another place. */
export function Go({ to, label, primary = false }: { to: Route; label: string; primary?: boolean }) {
  return (
    <button type="button" className="lm-btn" data-primary={primary ? "" : undefined} onClick={() => useMain.getState().navigate(to)}>
      {label}
    </button>
  );
}

/** Whose memory or conversation to read: core's or a project's, one control however many projects. */
export function Whose({ label, current, spaces, pick }: { label: string; current: string; spaces: SpaceSummary[]; pick: (id: string) => void }) {
  return (
    <select className="lm-pl-input lm-pl-whose" aria-label={label} value={current} onChange={(e) => pick(e.target.value)}>
      <option value="">{t("places.core")}</option>
      {spaces.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );
}

/** A list that shows the items that fit its panel and counts the rest (as the Use workspace's lists do):
 *  an item past the panel's foot is hidden, out of the tab order too, and comes back when there is room
 *  (one layer up, or a larger window). The count sits over the list's foot, so showing it never changes
 *  the height the list is measured in; when not one item fits, nothing is counted. `over` is how many more there are
 *  than the items given, counted with the rest. */
export function Fit({ as: Tag = "div", className, over = 0, children }: { as?: "div" | "ul"; className: string; over?: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [rest, setRest] = useState(0);
  useLayoutEffect(() => {
    const box = ref.current;
    const list = box?.firstElementChild;
    if (!box || !list || typeof ResizeObserver === "undefined") return;
    // Layout boxes, not painted ones: a panel composing in (scaled or moved) must not hide what fits.
    const fit = () => {
      const items = [...list.children] as HTMLElement[];
      for (const el of items) el.hidden = false;
      const height = box.clientHeight + 0.5 - (over ? REST_LINE : 0);
      const fitting = (foot: number) => items.findIndex((el) => el.offsetTop + el.offsetHeight > foot);
      let shown = fitting(height);
      if (shown !== -1) shown = Math.max(0, fitting(height - (over ? 0 : REST_LINE)));
      if (shown === -1) shown = items.length;
      items.forEach((el, i) => (el.hidden = i >= shown));
      setRest(shown ? items.length - shown + over : 0);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    return () => watch.disconnect();
  });
  return (
    <div ref={ref} className="lm-pl-fit">
      <Tag className={className}>{children}</Tag>
      {rest ? <small className="lm-pl-rest">{t("places.more", { n: rest })}</small> : null}
    </div>
  );
}

/** The room the count of the rest takes at the list's foot (one line of meta text). */
const REST_LINE = 20;

/** Words as a search compares them: no case, no accents or Arabic marks, and each Arabic letter's written
 *  variants as one (hamza carriers, ta marbuta, alef maqsura, the Persian yeh and kaf). */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\p{M}\u0640]/gu, "")
    .replace(/\u0671/g, "\u0627")
    .replace(/[\u0649\u06cc]/g, "\u064a")
    .replace(/\u0629/g, "\u0647")
    .replace(/\u06a9/g, "\u0643")
    .toLowerCase();
}

/** "Work here", with why it was refused beside it. */
export function WorkHere({ id }: { id: string }) {
  const setActive = useMain((s) => s.setActive);
  const [refusal, setRefusal] = useState("");
  const work = () => {
    setRefusal("");
    setActive(id).catch((e: unknown) => setRefusal(reasonOf(e, t("places.workHere.problem"))));
  };
  return (
    <>
      <button type="button" className="lm-btn" onClick={work}>
        {t("places.workHere")}
      </button>
      <Refusal text={refusal} />
    </>
  );
}

/** A switch with its words beside it. */
export function Switch({ on, label, sub, busy, onToggle }: { on: boolean; label: string; sub?: string; busy?: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="lm-pl-switchrow" role="switch" aria-checked={on} disabled={busy} onClick={onToggle}>
      <span className="lm-pl-switch" aria-hidden="true" />
      <span className="lm-pl-switchwords">
        <b>{label}</b>
        {sub ? <small>{sub}</small> : null}
      </span>
    </button>
  );
}

/** Hold to do what cannot be undone, or can only be undone for a day: the fill grows while held. */
export function Hold({ label, onDone, disabled }: { label: string; onDone: () => void | Promise<unknown>; disabled?: boolean }) {
  return (
    <span className="lm-pl-hold">
      <HoldButton onDone={onDone} disabled={disabled}>
        {label}
      </HoldButton>
    </span>
  );
}

/** Said once an erase left files another program held: the rest is gone, and those go at the next start. */
export function ErasedLeft() {
  const name = useMain((s) => s.erasedLeft);
  const clear = useMain((s) => s.clearErasedLeft);
  return name ? (
    <div className="lm-pl-left" role="status">
      <p className="lm-pl-refusal">{t("places.erase.left", { name })}</p>
      <button type="button" className="lm-link" onClick={clear}>
        {t("places.erase.left.ok")}
      </button>
    </div>
  ) : null;
}

/** A refusal said beside what was tried, in the daemon's words. */
export function Refusal({ text }: { text: string }) {
  return text ? (
    <p className="lm-pl-refusal" role="alert" dir="auto">
      {text}
    </p>
  ) : null;
}

/** A labelled line in a list of facts about a thing. */
export function Fields({ rows }: { rows: [MessageKey, ReactNode][] }) {
  return (
    <dl className="lm-fields">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{t(k)}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
