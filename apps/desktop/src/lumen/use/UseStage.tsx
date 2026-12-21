// A project's Use workspace (DESIGN.md "2 Use"): its report, live, each part a Lumen panel in three
// layers, drawn by the renderer registered for its kind (parts.tsx). Reading, refused, empty and partly
// drawn are each said on the stage, and nothing is shown that the daemon did not compute. The head's
// tools open drawers over the stage (L1): the report's versions, and the shared bar's promises.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Block, BlockValue, ReportView, SpaceSummary } from "../../lib/contract";
import { REPORT_IDLE, useMain } from "../../main/store";
import { t, type MessageKey } from "../locale/t";
import { useStageHead } from "../shell/api";
import { phaseLabel } from "../shell/Head";
import { PanelGrid } from "../shell/Panel";
import { Icon } from "../shell/parts";
import { useRegistry } from "../shell/registry";
import { focusPanel, useLayers, type HeadSpec } from "../shell/state";
import type { BlockRenderer, PanelDef, StageProps } from "../shell/types";
import { Arrange, Versions } from "./blueprint";
import { PartContext, type PartScope } from "./context";
import { Receipts, Rules, Sources, Waiting } from "./promises";
import { bindingWords, kindWord } from "./format";
import { stateOf } from "./parts";

/** The outlines reserved before the report is read: the prototype's usual arrangement. */
const RESERVED = [8, 4, 6, 6];

const KIND_WORDS: Record<Block["kind"], MessageKey> = {
  stat: "use.kind.stat",
  trend: "use.kind.trend",
  queue: "use.kind.queue",
  pipeline: "use.kind.pipeline",
  list: "use.kind.list",
  thread: "use.kind.thread",
  cards: "use.kind.cards",
  callout: "use.kind.callout",
  range: "use.kind.range",
  distribution: "use.kind.distribution",
  error_cost: "use.kind.error_cost",
};
export const partWord = (k: Block["kind"]) => t(KIND_WORDS[k]);

/** A part's body, column and records read the project and the report through this. */
export function Scoped({ scope, children }: { scope: PartScope; children: ReactNode }) {
  return <PartContext.Provider value={scope}>{children}</PartContext.Provider>;
}

/** One report part as a panel, at every layer; `column` adds to the end of its column (L1). */
export function partPanel(
  block: Block,
  value: BlockValue | undefined,
  renderer: BlockRenderer | undefined,
  scope: PartScope,
  over: Partial<PanelDef> = {},
  column?: ReactNode,
): PanelDef {
  const { state, empty } = stateOf(block, value, scope.view?.spec.callout);
  const made = scope.view?.made?.[block.id] ?? (scope.view?.default ? "reused" : "composed");
  return {
    id: scope.panelId,
    title: block.title,
    sub: renderer?.sub?.(block, value) ?? bindingWords(block.binding),
    span: block.span,
    state,
    empty,
    partial: t("use.noValue"),
    retry: state === "partial" ? scope.reload : undefined,
    body: renderer ? <Scoped scope={scope}>{renderer.body(block, value)}</Scoped> : null,
    more:
      renderer?.more || column
        ? () => (
            <Scoped scope={scope}>
              {renderer?.more?.(block, value)}
              {column}
            </Scoped>
          )
        : undefined,
    blueprint: {
      origin: made,
      component: partWord(block.kind),
      binds: bindingWords(block.binding),
      source: block.binding ? t("use.bp.source", { kind: kindWord(block.binding.kind) }) : undefined,
    },
    pointAs: block.title,
    ...over,
  };
}

/** A drawer: a panel drawn only while it is open, over the stage (L1). */
export interface Drawer {
  id: string;
  title: string;
  sub?: string;
  body: ReactNode;
}

export interface ToolChip {
  id: string;
  label: string;
  icon: ReactNode;
  /** A count beside the label, kept when the head is short of room (the icon and tooltip stay too). */
  short?: string;
  warn?: boolean;
  onClick: () => void;
}

/** True while the head's title is cut: the tools then give their room back, keeping counts and tooltips. */
function useShortHead(probe: RefObject<HTMLElement | null>): boolean {
  const [short, setShort] = useState(false);
  useLayoutEffect(() => {
    const head = probe.current?.closest(".lm-head");
    const title = head?.querySelector<HTMLElement>(".lm-title");
    if (!head || !title || typeof ResizeObserver === "undefined") return;
    const fit = () => {
      // measured with the labels shown, so the choice never flips back and forth
      const tools = probe.current;
      tools?.removeAttribute("data-short");
      const cut = title.scrollWidth > title.clientWidth + 1;
      if (cut) tools?.setAttribute("data-short", "");
      setShort(cut);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(head);
    return () => ro.disconnect();
  }, [probe]);
  return short;
}

/** The head's tools: what could not be drawn, a refresh that failed, the drawers, and arranging again. */
function Tools({ view, chips, composing, problem, onCompose, onRetry, closed }: { view: ReportView | null; chips: ToolChip[]; composing: boolean; problem: string; onCompose: () => void; onRetry: () => void; closed: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const short = useShortHead(ref);
  if (!view) return null;
  return (
    <span ref={ref} className="lm-u-tools" data-short={short ? "" : undefined}>
      {view.dropped > 0 ? (
        <span className="lm-chip lm-chip--warn" title={view.reasons.join("\n")}>
          {t("use.dropped", { n: view.dropped })}
        </span>
      ) : null}
      {problem ? (
        <span className="lm-chip lm-chip--warn" role="alert" title={problem}>
          {t("use.stale")}
          <button type="button" className="lm-link" onClick={onRetry}>
            {t("panel.retry")}
          </button>
        </span>
      ) : null}
      {chips.map((c) => (
        <button key={c.id} type="button" className={c.warn ? "lm-chip lm-chip--warn lm-u-tool" : "lm-chip lm-u-tool"} onClick={c.onClick} title={c.label} aria-label={c.label}>
          <span className="lm-u-tool__i" aria-hidden="true">
            {c.icon}
          </span>
          <span className="lm-u-tool__l">{c.label}</span>
          {c.short ? <b className="lm-u-tool__s">{c.short}</b> : null}
        </button>
      ))}
      <button type="button" className="lm-btn" onClick={onCompose} disabled={composing || closed} title={closed ? t("use.closed.compose") : t("use.recompose.title")}>
        {composing ? t("use.composing") : view.default ? t("use.compose") : t("use.recompose")}
      </button>
    </span>
  );
}

export function UseStage({ project }: StageProps) {
  const id = project?.id ?? "";
  const keeps = (project?.kinds?.length ?? 0) > 0;
  const report = useMain((s) => (id ? s.reports[id] : undefined)) ?? REPORT_IDLE;
  const loadReport = useMain((s) => s.loadReport);
  const composeReport = useMain((s) => s.composeReport);
  const renderers = useRegistry((s) => s.blocks);
  const focused = useLayers((s) => s.focused);
  const closed = project?.phase === "closed";

  useEffect(() => {
    if (id && keeps) void loadReport(id);
  }, [id, keeps, loadReport]);

  const reload = useCallback(() => {
    if (id) void loadReport(id);
  }, [id, loadReport]);
  const compose = useCallback(() => {
    if (id) void composeReport(id);
  }, [id, composeReport]);

  const view = report.view;

  const drawers = useMemo<Drawer[]>(() => {
    if (!project || !view) return [];
    return [
      { id: "use-waiting", title: t("use.pending.drawer"), sub: t("use.pending.sub"), body: <Waiting spaceId={project.id} /> },
      { id: "use-rules", title: t("use.rules.drawer"), sub: t("use.rules.sub"), body: <Rules spaceId={project.id} /> },
      { id: "use-receipts", title: t("use.receipts.drawer"), sub: t("use.receipts.sub"), body: <Receipts spaceId={project.id} /> },
      { id: "use-sources", title: t("use.sources.drawer"), sub: t("use.sources.sub"), body: <Sources spaceId={project.id} closed={closed} /> },
      { id: "use-versions", title: t("use.versions.drawer"), sub: t("use.versions.sub"), body: <Versions spaceId={project.id} view={view} closed={closed} /> },
    ];
  }, [project, view, closed]);

  const waiting = project?.pending;
  const chips = useMemo<ToolChip[]>(() => {
    if (!view) return [];
    const open = (id: string) => () => focusPanel(id);
    return [
      ...(waiting?.total
        ? [{ id: "use-waiting", label: t("use.pending.chip", { n: waiting.total }), icon: Icon.reply, short: String(waiting.total), warn: waiting.overdue > 0, onClick: open("use-waiting") }]
        : []),
      { id: "use-rules", label: t("use.rules.chip"), icon: Icon.lock, onClick: open("use-rules") },
      { id: "use-receipts", label: t("use.receipts.chip"), icon: Icon.pages, onClick: open("use-receipts") },
      { id: "use-sources", label: t("use.sources.chip"), icon: Icon.gear, onClick: open("use-sources") },
      { id: "use-versions", label: t("use.versions.chip"), icon: Icon.layers, short: view.version ? String(view.version) : undefined, onClick: open("use-versions") },
    ];
  }, [view, waiting]);

  const head = useMemo<HeadSpec | null>(
    () =>
      project
        ? headOf(
            project,
            view,
            report.load,
            <Tools view={view} chips={chips} composing={report.composing} problem={report.composeProblem || (view ? report.problem : "")} onCompose={compose} onRetry={reload} closed={closed} />,
          )
        : null,
    [project, view, chips, report.load, report.composing, report.composeProblem, report.problem, compose, reload, closed],
  );
  useStageHead(head);

  const panels: PanelDef[] = useMemo(() => {
    if (!project) return [];
    if (!keeps) return [{ id: "no-records", title: t("use.none.title"), span: 12, state: "empty", empty: t("use.none"), focusable: false }];
    if (!view) {
      if (report.load === "problem") return [{ id: "report", title: t("use.report"), span: 12, state: "error", problem: report.problem, retry: reload, focusable: false }];
      return RESERVED.map((span, i) => ({
        id: `reserved-${i}`,
        title: t("use.reserved"),
        span,
        state: report.load === "reading" ? "loading" : "pending",
        wait: report.load === "reading" ? t("use.reading") : t("panel.composing"),
      }));
    }
    const open: PanelDef[] = drawers
      .filter((d) => d.id === focused)
      .map((d) => ({ id: d.id, title: d.title, sub: d.sub, span: 12, state: "ready", body: d.body, focusable: true }));
    if (!view.spec.blocks.length)
      return [
        {
          id: "report",
          title: t("use.report"),
          span: 12,
          state: "empty",
          empty: t("use.empty"),
          focusable: false,
          body: (
            <button type="button" className="lm-btn" onClick={compose} disabled={report.composing || closed}>
              {report.composing ? t("use.composing") : t("use.compose")}
            </button>
          ),
        },
        ...open,
      ];
    const parts = view.spec.blocks.map((block) => {
      const scope: PartScope = { spaceId: project.id, on: "report", view, panelId: block.id, reload };
      return partPanel(
        block,
        view.values[block.id],
        renderers[block.kind],
        scope,
        { tag: view.pinned.includes(block.id) ? t("use.pinned") : undefined },
        <Arrange spaceId={project.id} view={view} block={block} closed={closed} />,
      );
    });
    return [...parts, ...open];
  }, [project, keeps, view, report.load, report.problem, report.composing, renderers, reload, compose, closed, drawers, focused]);

  return <PanelGrid panels={panels} label={t("use.panels")} />;
}

function headOf(project: SpaceSummary, view: ReportView | null, load: string, tools: ReactNode): HeadSpec {
  const kinds = project.kinds ?? [];
  const title = view?.spec.question || view?.spec.title || project.brief || project.name;
  return {
    kicker: [
      project.name,
      phaseLabel("use"),
      ...(kinds.length ? [t("use.kicker.kinds", { n: kinds.length })] : []),
      ...(view ? [t("use.kicker.parts", { n: view.spec.blocks.length })] : []),
      ...(view?.version ? [t("use.kicker.version", { n: view.version })] : []),
    ],
    title,
    titleText: title,
    tools,
    sources: kinds.map((k) => ({ id: k, label: kindWord(k), state: load === "reading" ? "reading" : "done", meta: t("use.source.meta") })),
  };
}
