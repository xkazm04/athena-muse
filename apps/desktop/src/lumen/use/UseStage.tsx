// A project's Use workspace (DESIGN.md "2 Use"): its report, live, each part a Lumen panel in three
// layers, drawn by the renderer registered for its kind (parts.tsx). Reading, refused, empty and partly
// drawn are each said on the stage, and nothing is shown that the daemon did not compute. The head's
// tools open drawers over the stage (L1): the report's versions, and the shared bar's promises.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import * as api from "../../lib/api";
import type { ReportView, SpaceSummary, WorkspaceSpec } from "../../lib/contract";
import { REPORT_IDLE, useMain } from "../../main/store";
import { worded } from "../locale/said";
import { t } from "../locale/t";
import { lookedPanel } from "../many/panel";
import { useKeptPanel } from "../needs/kept";
import { withTheWay } from "../openwork/view";
import { keptOrder, keptParts, keptRows, linesOf } from "../needs/slots";
import { useFindsPanel } from "../standing/Finds";
import { useLumen, useStageHead } from "../shell/api";
import { accented, headDay, phaseLabel } from "../shell/Head";
import { PanelGrid } from "../shell/Panel";
import { Icon } from "../shell/parts";
import { useRegistry } from "../shell/registry";
import { focusPanel, useLayers, type HeadSpec } from "../shell/state";
import type { PanelDef, StageProps } from "../shell/types";
import { arrange, fitParts, MORE, rowsFor, type Arrangement } from "./arrange";
import { Arrange, Versions } from "./blueprint";
import type { PartScope } from "./context";
import { useUsePrompts } from "./deliver";
import { Receipts, Rules, Sources, Waiting } from "./promises";
import { useLensFollows, useTurnPanels } from "./turns";
import { kindWord } from "./format";
import { partPanel } from "./panel";
import { sparePanel, tilesOf, useWorkspace, waitingPanel } from "./workspace";

/** The outlines reserved before the report is read: the prototype's usual arrangement. */
const RESERVED = [8, 4, 6, 6];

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
  /** The chip in words, for its tooltip and for a reader that hears it ("2 wait on you"). */
  say?: string;
  icon: ReactNode;
  /** A count beside the label, kept when the head is short of room (the icon and tooltip stay too). */
  short?: string;
  warn?: boolean;
  onClick: () => void;
}

/** True while the head's title is cut: the tools then give their room back, keeping counts and tooltips. */
function useShortHead(probe: RefObject<HTMLElement | null>, ready: boolean): boolean {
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
    // the title can change without the head changing size (a built-up project's title arrives after
    // its report): measure again when its words do
    const mo = typeof MutationObserver === "undefined" ? null : new MutationObserver(fit);
    mo?.observe(title, { childList: true, subtree: true, characterData: true });
    return () => {
      ro.disconnect();
      mo?.disconnect();
    };
  }, [probe, ready]);
  return short;
}

/** Whether anything is kept yet in a project whose built-up page was never arranged (`waiting`, its
 *  default report): only then is there something to arrange. Asked again with each read of the report,
 *  which a change to the records brings. */
function useAnyRecords(spaceId: string, waiting: ReportView | null): boolean {
  const [holds, setHolds] = useState("");
  useEffect(() => {
    if (!waiting) return;
    let live = true;
    Promise.resolve()
      .then(() => api.spaceRecords(spaceId))
      .then(
        (records) => {
          if (live) setHolds(records?.length ? spaceId : "");
        },
        () => undefined, // not read: no offer, and the first record still composes the page
      );
    return () => {
      live = false;
    };
  }, [spaceId, waiting]);
  return waiting !== null && holds === spaceId;
}

/** The head's tools: what could not be drawn, a refresh that failed, the drawers, and arranging again. */
function Tools({
  view,
  chips,
  composing,
  problem,
  refused,
  onCompose,
  onRetry,
  closed,
  arrange = true,
}: {
  view: ReportView | null;
  chips: ToolChip[];
  composing: boolean;
  problem: string;
  /** Why the last step asked of the stage (delivery) was refused. */
  refused: string;
  onCompose: () => void;
  onRetry: () => void;
  closed: boolean;
  /** Offer to arrange the report: a built-up project's only while its page waits over kept records. */
  arrange?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const short = useShortHead(ref, view !== null);
  if (!view) return null;
  return (
    <span ref={ref} className="lm-u-tools" data-short={short ? "" : undefined}>
      {view.dropped > 0 ? (
        <span className="lm-chip lm-chip--warn" title={worded({ reasons: view.reasons, reasons_code: view.reasons_code }).reasons.join("\n")}>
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
      {refused ? (
        <span className="lm-chip lm-chip--warn" role="alert" title={refused}>
          {t("use.deliver.refused")}
        </span>
      ) : null}
      {chips.map((c) => (
        <button key={c.id} type="button" className={c.warn ? "lm-chip lm-chip--warn lm-u-tool" : "lm-chip lm-u-tool"} onClick={c.onClick} title={c.say ?? c.label} aria-label={c.say ?? c.label}>
          <span className="lm-u-tool__i" aria-hidden="true">
            {c.icon}
          </span>
          <span className="lm-u-tool__l">{c.label}</span>
          {c.short ? <b className="lm-u-tool__s">{c.short}</b> : null}
        </button>
      ))}
      {arrange ? (
        <button type="button" className="lm-btn" onClick={onCompose} disabled={composing || closed} title={closed ? t("use.closed.compose") : t("use.recompose.title")}>
          {composing ? t("use.composing") : view.default ? t("use.compose") : t("use.recompose")}
        </button>
      ) : null}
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
  const ws = useWorkspace(id, project?.built_up === true);
  const spec = ws.status === "ready" ? ws.spec : null;
  const unarranged = useAnyRecords(id, spec && view?.default ? view : null);
  // the rows the stage's height holds, so the panels are arranged to fit it whole (arrange.ts)
  const [maxRows, setMaxRows] = useState<number | null>(null);
  const onHeight = useCallback((h: number, gap: number) => {
    if (h > 0) setMaxRows(rowsFor(h, gap));
  }, []);
  const lm = useLumen();
  const [refused, setRefused] = useState("");
  useUsePrompts(project ?? null, lm.go, setRefused);
  const turnPanels = useTurnPanels(project, view, renderers, reload);
  useLensFollows(view, turnPanels);
  const kept = withTheWay(useKeptPanel(project), project ?? null, false); // a kept need's answer; open-ended: the way back
  const finds = useFindsPanel(project); // its schedules and what they found, absent with none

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
        ? [{ id: "use-waiting", label: t("use.pending.short"), say: t("use.pending.chip", { n: waiting.total }), icon: Icon.reply, short: String(waiting.total), warn: waiting.overdue > 0, onClick: open("use-waiting") }]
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
            spec,
            <Tools
              view={view}
              chips={chips}
              composing={report.composing}
              problem={report.composeProblem || (view ? report.problem : "")}
              refused={refused}
              onCompose={compose}
              onRetry={reload}
              closed={closed}
              arrange={!spec || unarranged}
            />,
          )
        : null,
    [project, view, spec, unarranged, chips, report.load, report.composing, report.composeProblem, report.problem, refused, compose, reload, closed],
  );
  useStageHead(head);

  const [panels, rows]: [PanelDef[], number | undefined] = useMemo(() => {
    if (!project) return [[], undefined];
    const open: PanelDef[] = drawers
      .filter((d) => d.id === focused)
      .map((d) => ({ id: d.id, title: d.title, sub: d.sub, span: 12, state: "ready", body: d.body, focusable: true }));
    const partOf = (block: NonNullable<typeof view>["spec"]["blocks"][number], over: Partial<PanelDef> = {}) => {
      const scope: PartScope = { spaceId: project.id, on: "report", view, panelId: over.id ?? block.id, reload };
      return partPanel(
        block,
        view?.values[block.id],
        renderers[block.kind],
        scope,
        { tag: view?.pinned.includes(block.id) ? t("use.pinned") : undefined, ...over },
        view ? <Arrange spaceId={project.id} view={view} block={block} closed={closed} /> : undefined,
      );
    };
    // A project built up from one sentence stands as its signed blueprint: its panels, in its
    // archetype's arrangement, each drawn by the report's part that fills that tile (the daemon's door
    // checked the tile against the blueprint) or waiting for its first reading. A part of her reply that
    // fills a tile takes its place while the reply stands, keeping its own id so the lens follows it.
    // Parts a composition added beyond the blueprint follow; the default layout's counts do not.
    if (spec) {
      const tiles = tilesOf(spec);
      const ids = new Set(tiles.map((x) => x.part.id));
      const blocks = view?.spec.blocks ?? [];
      const fills = (b: (typeof blocks)[number], tile: string) => (b.tile ? b.tile === tile : b.id === tile);
      const replyOn = new Map(turnPanels.filter((p) => p.tile && ids.has(p.tile)).map((p) => [p.tile!, p] as const));
      const at = new Map<string, PanelDef>();
      const drawn = tiles.map((x) => {
        const reply = replyOn.get(x.part.id);
        if (reply) {
          at.set(x.part.id, reply);
          return reply;
        }
        const block = blocks.find((b) => fills(b, x.part.id));
        return block ? partOf(block, { id: x.part.id, title: x.part.label, glyph: x.part.glyph }) : waitingPanel(x, spec);
      });
      const extra = view && !view.default ? blocks.filter((b) => !(b.tile && ids.has(b.tile)) && !ids.has(b.id)).map((b) => partOf(b)) : [];
      const head = turnPanels.filter((p) => !(p.tile && at.get(p.tile) === p));
      const order = [...tiles.map((x) => ({ id: x.part.id, glyph: x.part.glyph })), ...extra.map((p) => ({ id: p.id }))];
      let fit = arrange(spec.archetype, order, maxRows ?? 3);
      if (head.length) fit = fitParts([...head.map((p) => ({ id: p.id, span: p.span ?? 4 })), ...fit.slots.filter((x) => x.id !== MORE)], maxRows ?? 3);
      return [[...placed([...head, ...drawn, ...extra], fit, at), ...open], fit.rows];
    }
    if (!keeps) {
      if (project.looked && !project.onboarding) return [[lookedPanel(project), ...(finds ? [finds] : []), ...turnPanels], undefined];
      if (kept) return [[{ ...kept, span: finds ? 8 : 12 }, ...(finds ? [finds] : []), ...turnPanels], undefined];
      return [[{ id: "no-records", title: t("use.none.title"), span: 12, state: "empty", empty: t("use.none"), focusable: false }], undefined];
    }
    if (!view) {
      if (report.load === "problem") return [[{ id: "report", title: t("use.report"), span: 12, state: "error", problem: report.problem, retry: reload, focusable: false }], undefined];
      return [
        RESERVED.map((span, i) => ({
          id: `reserved-${i}`,
          title: t("use.reserved"),
          span,
          state: report.load === "reading" ? "loading" : "pending",
          wait: report.load === "reading" ? t("use.reading") : t("panel.composing"),
        })),
        undefined,
      ];
    }
    if (!view.spec.blocks.length)
      return [
        [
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
        ],
        undefined,
      ];
    // Any other report keeps its parts' own sizes, and the rows the stage holds: whole parts only, the
    // rest counted in the last place (arrange.ts fitParts). A need's overview, kept with it, comes first.
    const { overview, parts: rest } = keptParts(view.spec.blocks);
    const others = rest.map((block) => partOf(block));
    const answer = [...(kept ? [kept] : []), ...(finds ? [finds] : [])];
    let parts = keptOrder(overview ? partOf(overview) : undefined, [...turnPanels, ...others], answer, maxRows ?? 3);
    if (maxRows === null) return [[...parts, ...open], undefined]; // not measured yet: as the report says
    if (kept) {
      // the page a project was kept with: a part with lines takes the rows the stage has left
      const lines = Object.fromEntries(view.spec.blocks.map((b) => [b.id, linesOf(view.values[b.id])]));
      const grown = keptRows(
        parts.map((p) => ({ id: p.id, span: p.span ?? 4, rows: p.rows })),
        lines,
        maxRows,
      );
      parts = parts.map((p) => (grown[p.id] ? { ...p, rows: grown[p.id] } : p));
    }
    const fit = fitParts(parts.map((p) => ({ id: p.id, span: p.span ?? 4, rows: p.rows })), maxRows);
    return [[...placed(parts, fit), ...open], fit.rows];
  }, [project, keeps, view, spec, maxRows, report.load, report.problem, report.composing, renderers, reload, compose, closed, drawers, focused, turnPanels, kept, finds]);

  return <PanelGrid panels={panels} label={t("use.panels")} rows={rows} onHeight={onHeight} />;
}

/** The panels in the arrangement's order and sizes: a spare one stays off the overview (it opens at L1
 *  from the panel that counts it), and that panel takes the last place. */
function placed(all: PanelDef[], fit: Arrangement, at: Map<string, PanelDef> = new Map()): PanelDef[] {
  const by = new Map([...all.map((p) => [p.id, p] as const), ...at]);
  const spare = fit.spare.map((id) => by.get(id)).filter((p): p is PanelDef => !!p);
  const shown: PanelDef[] = [];
  for (const x of fit.slots) {
    const p = x.id === MORE ? sparePanel(MORE, spare) : by.get(x.id);
    if (p) shown.push({ ...p, span: x.span, rows: x.rows });
  }
  return [...shown, ...spare.map((p) => ({ ...p, spare: true }))];
}

function headOf(project: SpaceSummary, view: ReportView | null, load: string, spec: WorkspaceSpec | null, tools: ReactNode): HeadSpec {
  if (spec) {
    // a built-up project: its plan's question, its panels, and the sources it was signed to read
    const tiles = spec.blueprint.parts.filter((p) => p.role === "tile");
    const composed = view && !view.default;
    const asked = composed ? view.spec.question : undefined;
    const title = asked || spec.title || project.name;
    const key = asked ? view?.spec.question_key : title === spec.title ? spec.title_key : undefined;
    const day = headDay(view?.rendered_at);
    // the prototype's line of facts: the project, its role (the plan's domain), the day, its counts
    return {
      kicker: [
        project.name,
        spec.domain || phaseLabel("use"),
        ...(day ? [day] : []),
        t("golden.kicker.panels", { n: tiles.length }),
        ...(view?.version ? [t("use.kicker.version", { n: view.version })] : []),
      ],
      title: accented(title, key),
      titleText: title,
      titleData: true,
      tools,
      sources: spec.grants.map((g) => ({ id: g.part, label: g.label, state: "idle" as const, meta: t("golden.source.unread") })),
    };
  }
  const kinds = project.kinds ?? [];
  const title = view?.spec.question || view?.spec.title || project.brief || project.name;
  const day = headDay(view?.rendered_at);
  return {
    kicker: [
      project.name,
      phaseLabel("use"),
      ...(day ? [day] : []),
      ...(kinds.length ? [t("use.kicker.kinds", { n: kinds.length })] : []),
      ...(view ? [t("use.kicker.parts", { n: view.spec.blocks.length })] : []),
      ...(view?.version ? [t("use.kicker.version", { n: view.version })] : []),
    ],
    title: accented(title, view?.spec.question ? view.spec.question_key : undefined),
    titleText: title,
    titleData: true,
    tools,
    sources: kinds.map((k) => ({ id: k, label: kindWord(k), state: load === "reading" ? "reading" : "done", meta: t("use.source.meta") })),
  };
}
