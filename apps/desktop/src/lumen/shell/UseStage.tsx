// The Use stage the shell draws until the use track registers its own: the project's report, live, its
// parts as panels on the stage. A part whose kind has a renderer (`registerBlock`) is drawn by it; any
// other stands as a labelled placeholder with its figure, and at L1 lists the records it is computed
// from, each opening at L2. Reading, refused, empty and partly drawn are each said on the stage.

import { useEffect, useMemo, useState } from "react";
import * as api from "../../lib/api";
import type { Block, BlockValue, RecordItem, RecordKind, ReportView, SpaceSummary } from "../../lib/contract";
import { REPORT_IDLE, reasonOf, useMain } from "../../main/store";
import { numberFormat, stampOf } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import { useStageHead } from "./api";
import { phaseLabel } from "./Head";
import { PanelGrid } from "./Panel";
import { useRegistry } from "./registry";
import { drill, type HeadSpec } from "./state";
import type { PanelDef, StageProps } from "./types";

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

const RECORD_WORDS: Record<RecordKind, MessageKey> = {
  creator: "records.creator",
  track: "records.track",
  thread: "records.thread",
  agreement: "records.agreement",
  file: "records.file",
  render: "records.render",
  release: "records.release",
  stat: "records.stat",
  request: "records.request",
  commitment: "records.commitment",
};

export const recordWords = (k: RecordKind) => t(RECORD_WORDS[k]);

/** The outlines reserved before the report is read: the prototype's usual arrangement. */
const RESERVED = [8, 4, 6, 6];

/** One figure for a part, when its value has one: a value with its unit, a count, or how many items. */
export function figureOf(value: BlockValue | undefined): string | null {
  if (!value) return null;
  const fmt = numberFormat({ maximumFractionDigits: 2 });
  if (typeof value.value === "number") {
    if (value.unit && /^[A-Z]{3}$/.test(value.unit)) {
      try {
        return numberFormat({ style: "currency", currency: value.unit, maximumFractionDigits: 0 }).format(value.value);
      } catch {
        // an unknown currency code reads as a number and its code
      }
    }
    return value.unit && value.unit !== "count" ? `${fmt.format(value.value)} ${value.unit}` : fmt.format(value.value);
  }
  if (typeof value.count === "number") return fmt.format(value.count);
  if (value.items) return fmt.format(value.items.length);
  if (value.cards) return fmt.format(value.cards.length);
  if (value.range) return `${fmt.format(value.range.low)}–${fmt.format(value.range.high)}`;
  return null;
}

function bindsOf(block: Block): string | undefined {
  const b = block.binding;
  if (!b) return undefined;
  return [recordWords(b.kind), b.agg, b.field].filter(Boolean).join(" · ");
}

export function UseStage({ project }: StageProps) {
  const id = project?.id ?? "";
  const keeps = (project?.kinds?.length ?? 0) > 0;
  const report = useMain((s) => (id ? s.reports[id] : undefined)) ?? REPORT_IDLE;
  const loadReport = useMain((s) => s.loadReport);
  const composeReport = useMain((s) => s.composeReport);
  const renderers = useRegistry((s) => s.blocks);

  useEffect(() => {
    if (id && keeps) void loadReport(id);
  }, [id, keeps, loadReport]);

  const view = report.view;
  const head = useMemo<HeadSpec | null>(() => {
    if (!project) return null;
    const kinds = project.kinds ?? [];
    return {
      kicker: [project.name, phaseLabel("use"), ...(kinds.length ? [t("use.kicker.kinds", { n: kinds.length })] : []), ...(view ? [t("use.kicker.parts", { n: view.spec.blocks.length })] : [])],
      title: view?.spec.question || view?.spec.title || project.brief || project.name,
      tools: <Tools project={project} view={view} composing={report.composing} problem={report.composeProblem || (view ? report.problem : "")} onCompose={() => void composeReport(project.id)} onRetry={() => void loadReport(project.id)} />,
      sources: kinds.map((k) => ({ id: k, label: recordWords(k), state: report.load === "reading" ? "reading" : "done", meta: t("use.source.meta") })),
    };
  }, [project, view, report.composing, report.composeProblem, report.problem, report.load, composeReport, loadReport]);
  useStageHead(head);

  const panels: PanelDef[] = useMemo(() => {
    if (!project) return [];
    if (!keeps)
      return [
        {
          id: "no-records",
          title: t("use.none.title"),
          span: 12,
          state: "empty",
          empty: t("use.none"),
          focusable: false,
        },
      ];
    if (!view) {
      if (report.load === "problem")
        return [{ id: "report", title: t("use.report"), span: 12, state: "error", problem: report.problem, retry: () => void loadReport(project.id), focusable: false }];
      return RESERVED.map((span, i) => ({
        id: `reserved-${i}`,
        title: t("use.reserved"),
        span,
        state: report.load === "reading" ? "loading" : "pending",
        wait: report.load === "reading" ? t("use.reading") : t("panel.composing"),
      }));
    }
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
            <button type="button" className="lm-btn" onClick={() => void composeReport(project.id)} disabled={report.composing}>
              {report.composing ? t("use.composing") : t("use.compose")}
            </button>
          ),
        },
      ];
    return view.spec.blocks.map((block) => blockPanel(project, view, block, renderers[block.kind]));
  }, [project, keeps, view, report.load, report.problem, report.composing, renderers, loadReport, composeReport]);

  return <PanelGrid panels={panels} label={t("use.panels")} />;
}

function Tools({
  view,
  composing,
  problem,
  onCompose,
  onRetry,
}: {
  project: SpaceSummary;
  view: ReportView | null;
  composing: boolean;
  problem: string;
  onCompose: () => void;
  onRetry: () => void;
}) {
  if (!view) return null;
  return (
    <>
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
      {view.default ? <span className="lm-chip">{t("use.default")}</span> : null}
      <button type="button" className="lm-btn" onClick={onCompose} disabled={composing}>
        {composing ? t("use.composing") : t("use.recompose")}
      </button>
    </>
  );
}

const MADE_WORDS = { composed: "bp.origin.composed", reused: "bp.origin.reused", edited: "bp.origin.edited" } as const;

function blockPanel(project: SpaceSummary, view: ReportView, block: Block, renderer: ReturnType<typeof useRegistry.getState>["blocks"][Block["kind"]]): PanelDef {
  const value = view.values[block.id];
  const made = view.made?.[block.id] ?? (view.default ? "reused" : "composed");
  const kind = t(KIND_WORDS[block.kind]);
  const pinned = view.pinned.includes(block.id);
  return {
    id: block.id,
    title: block.title,
    sub: renderer?.sub?.(block, value) ?? bindsOf(block),
    tag: pinned ? t("use.pinned") : undefined,
    span: block.span,
    state: value ? "ready" : "partial",
    partial: t("use.noValue"),
    body: renderer ? renderer.body(block, value) : <Placeholder kind={kind} figure={figureOf(value)} />,
    more: () => (renderer?.more ? renderer.more(block, value) : <BlockColumn project={project} view={view} block={block} kind={kind} made={t(MADE_WORDS[made])} />),
    blueprint: {
      origin: made,
      component: block.kind,
      binds: bindsOf(block),
      source: block.binding ? t("use.bp.source", { kind: recordWords(block.binding.kind) }) : undefined,
    },
    pointAs: block.title,
  };
}

function Placeholder({ kind, figure }: { kind: string; figure: string | null }) {
  return (
    <div className="lm-placeholder">
      <span className="lm-placeholder__kind">{kind}</span>
      {figure !== null ? <b className="lm-figure" dir="auto">
          {figure}
        </b> : null}
      <p>{t("use.placeholder")}</p>
    </div>
  );
}

/** L1's column for a part: what it is, what it binds, how it came to be, and its records. */
function BlockColumn({ project, view, block, kind, made }: { project: SpaceSummary; view: ReportView; block: Block; kind: string; made: string }) {
  return (
    <>
      <p className="lm-lead">{t("use.more.lead", { kind, title: block.title })}</p>
      <div className="lm-rows">
        <div className="lm-row">
          <span>{t("use.more.binds")}</span>
          <b>{bindsOf(block) ?? t("bp.none")}</b>
        </div>
        <div className="lm-row">
          <span>{t("use.more.made")}</span>
          <b>{made}</b>
        </div>
        <div className="lm-row">
          <span>{t("use.more.read")}</span>
          <b>{stampOf(view.rendered_at)}</b>
        </div>
      </div>
      {block.binding ? <Records project={project} kind={block.binding.kind} /> : null}
      <p className="lm-from">{t("use.more.from")}</p>
    </>
  );
}

type Load<T> = { state: "reading" } | { state: "ready"; data: T } | { state: "problem"; reason: string };

const RECORDS_SHOWN = 12;

function recordName(r: RecordItem): string {
  for (const k of ["title", "name", "label", "subject", "summary"]) {
    const v = r.body[k];
    if (typeof v === "string" && v.trim()) return v;
  }
  return r.key;
}

/** The records a part is computed from; each opens at L2. */
function Records({ project, kind }: { project: SpaceSummary; kind: RecordKind }) {
  const [load, setLoad] = useState<Load<RecordItem[]>>({ state: "reading" });
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setLoad({ state: "reading" });
    api.spaceRecords(project.id, kind).then(
      (data) => live && setLoad({ state: "ready", data }),
      (e: unknown) => live && setLoad({ state: "problem", reason: reasonOf(e, t("use.records.problem")) }),
    );
    return () => {
      live = false;
    };
  }, [project.id, kind, n]);
  return (
    <section className="lm-records" aria-label={t("use.records", { kind: recordWords(kind) })}>
      <h5>{t("use.records", { kind: recordWords(kind) })}</h5>
      {load.state === "reading" ? <p className="lm-wait" role="status">{t("use.records.reading")}</p> : null}
      {load.state === "problem" ? (
        <div className="lm-problem" role="alert">
          <p>{load.reason}</p>
          <button type="button" className="lm-btn" onClick={() => setN((x) => x + 1)}>
            {t("panel.retry")}
          </button>
        </div>
      ) : null}
      {load.state === "ready" && !load.data.length ? <p className="lm-empty">{t("use.records.none")}</p> : null}
      {load.state === "ready" && load.data.length ? (
        <div className="lm-rows">
          {load.data.slice(0, RECORDS_SHOWN).map((r) => (
            <button key={r.id} type="button" className="lm-row" onClick={() => drill(recordName(r), <RecordView record={r} />)}>
              <span>
                <b>{recordName(r)}</b>
                <small>{t("use.records.rev", { rev: r.rev, by: r.by })}</small>
              </span>
              <i className="lm-chev" aria-hidden="true" />
            </button>
          ))}
          {load.data.length > RECORDS_SHOWN ? <p className="lm-from">{t("use.records.more", { n: load.data.length - RECORDS_SHOWN })}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

const FIELD_CHARS = 200;

/** L2: one record, field by field, with who wrote it and where its facts came from. */
export function RecordView({ record }: { record: RecordItem }) {
  const fields = Object.entries(record.body).map(([k, v]) => {
    const s = typeof v === "string" ? v : JSON.stringify(v);
    return [k, s.length > FIELD_CHARS ? `${s.slice(0, FIELD_CHARS - 1)}…` : s] as const;
  });
  return (
    <>
      <dl className="lm-fields">
        {fields.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="lm-from">
        {t("use.record.from", { by: record.by, when: stampOf(record.created), origin: record.origin?.kind ?? t("bp.none") })}
      </p>
    </>
  );
}
