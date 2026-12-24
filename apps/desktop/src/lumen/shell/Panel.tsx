// A panel and the grid they stand in, at every layer (DESIGN.md "Layers of detail"). L0: the overview,
// each panel one figure and a line of words. L1: one panel takes the stage, the others step back, a
// breadcrumb reads "Overview › Name" and its column explains the figure. L2: the record behind it, a
// card nested in that column. Escape steps back one layer (keys.ts). Every panel has its states:
// reserved (a dashed outline), reading, empty, refused with a retry, partly shown, and ready.

import { useLayoutEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { motionStilled } from "../../ui/look";
import { t, wordsDir } from "../locale/t";
import { Icon, useCutTip } from "./parts";
import { back, focusPanel, unfocus, useLayers, usePoint } from "./state";
import type { PanelDef } from "./types";

/**
 * The stage's grid: twelve columns; rows share the height until they need to scroll. A stage that
 * arranges its panels to fit (`rows`) gets exactly that many rows, each a share of the height, and is
 * told the height it has to share (`onHeight`, with the gap between rows).
 */
export function PanelGrid({
  panels,
  label,
  children,
  rows,
  onHeight,
}: {
  panels?: readonly PanelDef[];
  label?: string;
  children?: ReactNode;
  rows?: number;
  onHeight?: (height: number, gap: number) => void;
}) {
  const focusing = useLayers((s) => s.focused !== null);
  const ref = useRef<HTMLDivElement>(null);
  const told = useRef(onHeight);
  told.current = onHeight;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const tell = () => told.current?.(el.clientHeight, parseFloat(getComputedStyle(el).rowGap) || 0);
    tell();
    const ro = new ResizeObserver(tell);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // More parts than fit: the grid scrolls, and says so with a fading foot until its end is in view.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const mark = () => el.toggleAttribute("data-more", el.scrollHeight - el.scrollTop > el.clientHeight + 2);
    mark();
    const ro = new ResizeObserver(mark);
    ro.observe(el);
    el.addEventListener("scroll", mark, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", mark);
    };
  });
  return (
    <div
      ref={ref}
      className="lm-canvas"
      data-focusing={focusing ? "" : undefined}
      data-rows={rows ? "" : undefined}
      style={rows ? ({ "--lm-grid-rows": rows } as CSSProperties) : undefined}
      role="region"
      aria-label={label ?? t("stage.panels")}
    >
      {panels?.map((p) => <Panel key={p.id} def={p} />)}
      {children}
    </div>
  );
}

const ORIGIN = { composed: "bp.origin.composed", reused: "bp.origin.reused", edited: "bp.origin.edited" } as const;

const INTERACTIVE = "button, a, input, textarea, select, label, [role=switch], [role=slider], [data-lm-stay]";

export function Panel({ def }: { def: PanelDef }) {
  const ref = useRef<HTMLElement>(null);
  const focused = useLayers((s) => s.focused === def.id);
  const record = useLayers((s) => (s.focused === def.id ? s.record : null));
  const blueprint = useLayers((s) => s.blueprint);
  const pointing = usePoint((s) => s.pointing);
  // Behind the open one: out of reach of Tab and of a screen reader.
  const dimmed = useLayers((s) => s.focused !== null && s.focused !== def.id);
  const focusable = def.focusable !== false && def.state !== "pending" && def.state !== "loading";

  const open = () => focusPanel(def.id, ref.current?.getBoundingClientRect() ?? null);

  // Opened from inside a panel that now stands behind it: the focus comes along.
  useLayoutEffect(() => {
    if (focused && document.activeElement?.closest("[inert]")) ref.current?.querySelector<HTMLElement>(".lm-px")?.focus({ preventScroll: true });
  }, [focused]);

  // L1 grows out of the panel's own place, and L0 shrinks back into it.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!focused || !el || motionStilled() || typeof el.animate !== "function") return;
    const r0 = useLayers.getState().slot;
    if (!r0) return;
    const r1 = el.getBoundingClientRect();
    const inset = `inset(${r0.top - r1.top}px ${r1.right - r0.right}px ${r1.bottom - r0.bottom}px ${r0.left - r1.left}px round 20px)`;
    const a = el.animate([{ clipPath: inset }, { clipPath: "inset(0 round 20px)" }], { duration: 460, easing: "cubic-bezier(.2,.8,.2,1)" });
    return () => a.cancel();
  }, [focused]);

  const onClick = (e: MouseEvent<HTMLElement>) => {
    if (focused || !focusable || pointing || e.altKey) return;
    if ((e.target as Element).closest(INTERACTIVE)) return;
    open();
  };

  const style: CSSProperties & Record<string, string | number> = {};
  if (!focused) {
    style["--lm-span"] = Math.max(1, Math.min(12, def.span ?? 4));
    style["--lm-rows"] = Math.max(1, def.rows ?? 1);
    if (def.fit) {
      style["--lm-fit-w"] = `${def.fit.width}px`;
      style["--lm-fit-h"] = `${def.fit.height}px`;
      style["--lm-fit-rest"] = `${def.fit.rest}px`;
    }
  }

  const column = focused && (def.more || record);

  return (
    <section
      ref={ref}
      className="lm-panel"
      data-lm-panel={def.id}
      data-state={def.state}
      // React 18 has no `inert` prop: the attribute is set as it stands.
      {...(dimmed ? { inert: "" } : null)}
      data-focus={focused ? "" : undefined}
      data-column={column ? "" : undefined}
      data-spare={def.spare ? "" : undefined}
      data-wide={!focused && (def.span ?? 4) >= 12 ? "" : undefined}
      data-glyph={def.glyph}
      data-ref={def.pointAs ?? def.title}
      aria-label={def.title}
      style={style}
      onClick={onClick}
    >
      <i className="lm-shimmer" aria-hidden="true" />
      <header className="lm-ph">
        {focused ? <Crumbs title={def.title} record={record?.title ?? null} /> : <Title text={def.title} />}
        {def.sub ? <Sub text={def.sub} /> : null}
        <span className="lm-sp" />
        {def.tag ? <span className="lm-tag">{def.tag}</span> : null}
        {focusable ? (
          <button
            type="button"
            className="lm-px"
            aria-label={focused ? t("layers.close", { name: def.title }) : t("layers.open", { name: def.title })}
            title={focused ? t("layers.close.title") : t("layers.open.title")}
            onClick={(e) => {
              e.stopPropagation();
              if (focused) unfocus();
              else open();
            }}
          >
            {focused ? Icon.shut : Icon.open}
          </button>
        ) : null}
      </header>
      <div className="lm-pb">
        <Body def={def} />
      </div>
      {column ? (
        <aside className="lm-pm" data-drilled={record ? "" : undefined} aria-label={t("layers.column", { name: def.title })}>
          {record ? (
            <section className="lm-l2" aria-label={record.title}>
              <header>
                <button type="button" className="lm-lb" aria-label={t("layers.back")} onClick={() => back()}>
                  <i className="lm-chev" aria-hidden="true" />
                </button>
                <b>{record.title}</b>
              </header>
              {record.body}
            </section>
          ) : (
            def.more?.()
          )}
        </aside>
      ) : null}
      {blueprint && def.blueprint ? (
        <div className="lm-bp" aria-label={t("bp.label", { name: def.title })}>
          <b>{def.title}</b>
          <span className="lm-bp__o" data-origin={def.blueprint.origin}>
            {t(ORIGIN[def.blueprint.origin])}
          </span>
          <dl>
            <dt>{t("bp.component")}</dt>
            <dd>{def.blueprint.component}</dd>
            <dt>{t("bp.binds")}</dt>
            <dd>{def.blueprint.binds ?? t("bp.none")}</dd>
            <dt>{t("bp.source")}</dt>
            <dd>{def.blueprint.source ?? t("bp.none")}</dd>
          </dl>
        </div>
      ) : null}
    </section>
  );
}

/**
 * What a panel shows in its state. Empty, partial and ready hold the body in the same place (the one slot,
 * its empty words before it), so the body keeps its own state when the panel's state changes: the first
 * app added to a project with none keeps the line that says what was found.
 */
function Body({ def }: { def: PanelDef }) {
  switch (def.state) {
    case "pending":
    case "loading":
      return (
        <span className="lm-wait" role={def.state === "loading" ? "status" : undefined}>
          {def.wait ?? (def.state === "loading" ? t("panel.reading") : t("panel.composing"))}
        </span>
      );
    case "error":
      return (
        <div className="lm-problem" role="alert">
          <p dir={wordsDir(def.problem)}>{def.problem ?? t("panel.problem")}</p>
          {def.retry ? (
            <button type="button" className="lm-btn" onClick={def.retry}>
              {t("panel.retry")}
            </button>
          ) : null}
        </div>
      );
    default: {
      const empty = def.state === "empty";
      return (
        <>
          <div className={empty ? "lm-empty" : "lm-pb__body"}>
            {empty ? <p>{def.empty ?? t("panel.empty")}</p> : null}
            {def.body}
          </div>
          {def.state === "partial" ? (
            <p className="lm-partial">
              <span>{def.partial ?? t("panel.partial")}</span>
              {def.retry ? (
                <button type="button" className="lm-link" onClick={def.retry}>
                  {t("panel.retry")}
                </button>
              ) : null}
            </p>
          ) : null}
        </>
      );
    }
  }
}

/** The breadcrumb at L1 and L2: Overview › Name (› Record). */
function Crumbs({ title, record }: { title: string; record: string | null }) {
  return (
    <nav className="lm-crumbs" aria-label={t("layers.crumbs")}>
      <button type="button" onClick={() => unfocus()}>
        {t("layers.overview")}
      </button>
      <i className="lm-chev" aria-hidden="true" />
      {record ? (
        <>
          <button type="button" onClick={() => back()} dir="auto">
            {title}
          </button>
          <i className="lm-chev" aria-hidden="true" />
          <b aria-current="location" dir="auto">
            {record}
          </b>
        </>
      ) : (
        <b aria-current="location" dir="auto">
          {title}
        </b>
      )}
    </nav>
  );
}

/** A panel's subtitle never shows cut: when it does not fit whole it steps aside, and the header's
 *  tooltip keeps it; it shows again when the panel is wider (L1, a wider window). */
/** The panel's name; cut short by a narrow panel, its whole is the tooltip (the subtitle's, when that
 *  steps aside, stands on the head around it). */
function Title({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useCutTip(ref, text);
  return (
    <span ref={ref} className="lm-pt" dir="auto">
      {text}
    </span>
  );
}

function Sub({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const head = el?.parentElement;
    if (!el || !head || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      el.hidden = false;
      const cut = el.scrollWidth > el.clientWidth + 1;
      el.hidden = cut;
      if (cut) head.title = text;
      else head.removeAttribute("title");
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(head);
    return () => ro.disconnect();
  }, [text]);
  return (
    <span ref={ref} className="lm-ps">
      {text}
    </span>
  );
}
