// Every kind of report part as a Lumen panel (DESIGN.md "Layers of detail"):
// - L0: one figure or graphic and one line of words, nothing cut mid-word (fit.tsx);
// - L1: the column explains the figure and shows all of its data, through the shared detail vocabulary
//   (lead, stats, rows, from), its records read from the daemon (records.tsx);
// - L2: the record behind a row, with every revision, its origin, unit and currency.
// Every figure is the daemon's (report/compute.py); a renderer only draws and says it. Registered with
// `registerBlock(kind, ...)` (register.ts); what a panel's state is comes from `stateOf` below.

import { useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { Binding, Block, BlockKind, BlockValue, Card, EvidenceItem, RecordItem, TrackVerdict } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t, type MessageKey } from "../locale/t";
import type { BlockRenderer, PanelState } from "../shell/types";
import { drill, openSheet, useLayers } from "../shell/state";
import { Bins, Costs, Line, Spread, Stages } from "./charts";
import { usePart } from "./context";
import { FitLine, FitList, useSize } from "./fit";
import { bindingWords, day, figure, fieldValue, fieldWord, handle, kindWord, num, recordName, statFigure, when, wordOf } from "./format";
import { EvidenceRows, RecordCard } from "./records";

// ---------- shared pieces ----------

const conf = (b: Block, key: string): unknown => b.config?.[key];
const limitOf = (b: Block) => (typeof conf(b, "limit") === "number" ? (conf(b, "limit") as number) : 10);

/** A count that may be capped by the part's limit: "10+" when the list is full. */
function capped(n: number, b: Block): string {
  return n >= limitOf(b) ? t("use.atLeast", { n }) : num(n);
}

function useFocused(): boolean {
  const { panelId } = usePart();
  return useLayers((s) => s.focused === panelId);
}

/** The figure the panel stands for: large, pointable, and the end of every thread from its records. */
function Figure({ text, title }: { text: string; title: string }) {
  return (
    <b className="lm-figure lm-u-figure" data-lm-figure="" dir="auto" data-ref={t("use.figure.ref", { name: title, value: text })} title={text}>
      {text}
    </b>
  );
}

/** L0: one figure and a line of words beside a graphic that takes the room left. */
function Glance({ figure: fig, title, line, graphic, wide = false }: { figure: string | null; title: string; line?: string; graphic?: (size: { w: number; h: number }) => ReactNode; wide?: boolean }) {
  const [ref, size] = useSize<HTMLDivElement>({ w: 320, h: 64 });
  return (
    <div className="lm-u-glance" data-wide={wide ? "" : undefined}>
      <div className="lm-u-gl">
        <div className="lm-u-said">
          {fig !== null ? <Figure text={fig} title={title} /> : null}
          {line ? <FitLine text={line} /> : null}
        </div>
        {graphic ? (
          <div ref={ref} className="lm-u-graphic">
            {graphic(size)}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** A column's lead, its stats, its rows and where it came from (DESIGN.md's shared detail vocabulary). */
function Column({ lead, stats, children, from }: { lead: string; stats?: [string, string][]; children?: ReactNode; from: string }) {
  return (
    <>
      <p className="lm-lead">{lead}</p>
      {stats?.length ? (
        <div className="lm-u-stats">
          {stats.map(([k, v]) => (
            <div key={k} className="lm-u-stat" data-ref={t("use.figure.ref", { name: k, value: v })}>
              <small>{k}</small>
              <b>{v}</b>
            </div>
          ))}
        </div>
      ) : null}
      {children}
      <p className="lm-from">{from}</p>
    </>
  );
}

const FROM = () => t("use.from.records");

// ---------- stat ----------

function StatBody({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const word = wordOf(block.config);
  const fig = statFigure(value, word);
  const b = block.binding;
  const line =
    typeof value?.count === "number" && b
      ? kindWord(b.kind, value.count)
      : b?.agg === "last"
        ? t("use.stat.last")
        : b?.agg === "sum"
          ? t("use.stat.sum", { field: fieldWord(b.field ?? "") })
          : undefined;
  return <Glance figure={fig} title={block.title} line={line} />;
}

function StatMore({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const word = wordOf(block.config);
  const fig = statFigure(value, word) ?? t("use.blank");
  const b = block.binding;
  const how = b?.agg === "sum" ? "use.stat.how.sum" : b?.agg === "last" ? "use.stat.how.last" : "use.stat.how.count";
  return (
    <Column lead={t(how, { figure: fig, what: bindingWords(b) ?? "", field: fieldWord(b?.field ?? "") })} stats={[[block.title, fig]]} from={FROM()}>
      {b ? <EvidenceRows binding={b} word={word} /> : null}
    </Column>
  );
}

// ---------- trend ----------

function TrendBody({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const focused = useFocused();
  const word = wordOf(block.config);
  const pts = value?.series ?? [];
  const last = pts[pts.length - 1];
  const first = pts[0];
  const delta = last && first ? last.v - first.v : 0;
  const line = last && first && pts.length > 1 ? t(delta >= 0 ? "use.trend.up" : "use.trend.down", { delta: figure(Math.abs(delta), value?.unit, word), since: day(first.t) }) : undefined;
  return (
    <Glance
      figure={last ? figure(last.v, value?.unit, word) : null}
      title={block.title}
      line={line}
      wide
      graphic={(size) => (pts.length ? <Line points={pts} unit={value?.unit} word={word} size={size} axis={focused} name={block.title} /> : null)}
    />
  );
}

function TrendMore({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const word = wordOf(block.config);
  const pts = value?.series ?? [];
  const vs = pts.map((p) => p.v);
  const f = (v: number) => figure(v, value?.unit, word);
  const stats: [string, string][] = pts.length
    ? [
        [t("use.trend.first", { when: day(pts[0]!.t) }), f(pts[0]!.v)],
        [t("use.trend.latest", { when: day(pts[pts.length - 1]!.t) }), f(pts[pts.length - 1]!.v)],
        [t("use.trend.low"), f(Math.min(...vs))],
        [t("use.trend.high"), f(Math.max(...vs))],
      ]
    : [];
  return (
    <Column lead={t("use.trend.lead", { n: pts.length, what: bindingWords(block.binding) ?? "" })} stats={stats} from={FROM()}>
      {block.binding ? <EvidenceRows binding={block.binding} word={word} heading={t("use.trend.readings")} /> : null}
    </Column>
  );
}

// ---------- items: queue, list, thread ----------

function itemLine(r: RecordItem, block: Block): { name: string; meta: string } {
  if (block.kind === "thread") {
    const who = typeof r.body.creator_key === "string" ? handle(r.body.creator_key) : "";
    return { name: recordName(r), meta: [who, when(typeof r.body.last_at === "string" ? r.body.last_at : r.created)].filter(Boolean).join(" · ") };
  }
  if (block.kind === "list") {
    const raw = conf(block, "fields");
    const fields = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : ["title"];
    const [head, ...rest] = fields;
    const name = head ? fieldValue(r, head) : recordName(r);
    return { name: name === t("use.blank") ? recordName(r) : name, meta: rest.map((f) => fieldValue(r, f)).join(" · ") };
  }
  const who = typeof r.body.creator_key === "string" ? handle(r.body.creator_key) : "";
  return { name: recordName(r), meta: [who, day(typeof r.body.found_at === "string" ? r.body.found_at : r.created)].filter(Boolean).join(" · ") };
}

const ITEMS_WORD: Partial<Record<BlockKind, MessageKey>> = { queue: "use.queue.line", list: "use.list.line", thread: "use.thread.line" };

function ItemsBody({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const { panelId } = usePart();
  const items = value?.items ?? [];
  const kind = block.binding?.kind;
  return (
    <div className="lm-u-items">
      <div className="lm-u-said">
        <Figure text={capped(items.length, block)} title={block.title} />
        {kind ? <FitLine text={t(ITEMS_WORD[block.kind] ?? "use.list.line", { what: kindWord(kind, items.length === 1 ? 1 : undefined) })} /> : null}
      </div>
      <FitList>
        {items.map((r) => {
          const { name, meta } = itemLine(r, block);
          return (
            <button key={r.id} type="button" className="lm-u-item" title={meta ? `${name} · ${meta}` : name} data-ref={t("use.records.ref", { kind: kindWord(r.kind, 1), name })} onClick={() => drill(name, <RecordCard record={r} />, panelId)}>
              <b data-whole="" dir="auto">
                {name}
              </b>
              {meta ? <small>{meta}</small> : null}
            </button>
          );
        })}
      </FitList>
    </div>
  );
}

const VERDICTS: [TrackVerdict, MessageKey][] = [
  ["keep", "use.verdict.keep"],
  ["later", "use.verdict.later"],
  ["pass", "use.verdict.pass"],
];

/** A track's verdict at L1 (the queue's steering): keep, later or pass, each a new revision. */
function Verdict({ item, done }: { item: EvidenceItem; done: () => void }) {
  const { reload } = usePart();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const decide = async (verdict: TrackVerdict) => {
    setBusy(true);
    setProblem("");
    try {
      await api.trackVerdict(item.record.id, { verdict });
      reload();
      done();
    } catch (e) {
      setProblem(reasonOf(e, t("use.verdict.problem")));
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="lm-u-verdict" role="group" aria-label={t("use.verdict.label", { name: recordName(item.record) })}>
      {VERDICTS.map(([v, key]) => (
        <button key={v} type="button" className="lm-u-mini" disabled={busy} onClick={() => void decide(v)}>
          {t(key)}
        </button>
      ))}
      {problem ? (
        <small className="lm-u-warn" role="alert">
          {problem}
        </small>
      ) : null}
    </span>
  );
}

function ItemsMore({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const n = value?.items?.length ?? 0;
  const b = block.binding;
  const lead =
    block.kind === "queue"
      ? t("use.queue.lead", { what: bindingWords(b) ?? "" })
      : block.kind === "thread"
        ? t("use.thread.lead")
        : t("use.list.lead", { what: bindingWords(b) ?? "", n });
  return (
    <Column lead={lead} from={FROM()}>
      {b ? <EvidenceRows binding={b} action={block.kind === "queue" ? (item, done) => <Verdict item={item} done={done} /> : undefined} /> : null}
    </Column>
  );
}

// ---------- pipeline ----------

interface Sub {
  label: string;
  binding: Binding;
}

function subsOf(block: Block, key: "stages" | "sides"): Sub[] {
  const raw = conf(block, key);
  if (!Array.isArray(raw)) return [];
  return raw.filter((s): s is Sub => !!s && typeof s === "object" && typeof (s as Sub).label === "string" && !!(s as Sub).binding);
}

function PipelineBody({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const stages = value?.stages ?? [];
  const last = stages[stages.length - 1];
  const first = stages[0];
  return (
    <div className="lm-u-pipe">
      <div className="lm-u-said">
        {last ? <Figure text={num(last.count)} title={block.title} /> : null}
        {last && first ? <FitLine text={t("use.pipeline.line", { last: last.label, first: first.label, n: first.count })} /> : null}
      </div>
      <Stages stages={stages} name={block.title} />
    </div>
  );
}

/** A choice inside the focused panel (a stage, a side): the column shows its records. */
function SubRecords({ block, which, word }: { block: Block; which: "stages" | "sides"; word?: string }) {
  const subs = subsOf(block, which);
  const [at, setAt] = useState(0);
  const sub = subs[at];
  if (!subs.length) return null;
  return (
    <>
      <div className="lm-u-tabs" role="tablist" aria-label={t(which === "stages" ? "use.pipeline.stages" : "use.cost.sides")}>
        {subs.map((s, i) => (
          <button key={`${s.label}-${i}`} type="button" role="tab" aria-selected={i === at} className="lm-u-tab" onClick={() => setAt(i)} title={s.label}>
            {s.label}
          </button>
        ))}
      </div>
      {sub ? <EvidenceRows key={at} binding={sub.binding} word={word} heading={t("use.sub.records", { label: sub.label })} /> : null}
    </>
  );
}

function PipelineMore({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const stages = value?.stages ?? [];
  return (
    <Column lead={t("use.pipeline.lead", { n: stages.length })} stats={stages.map((s) => [s.label, num(s.count)])} from={FROM()}>
      <SubRecords block={block} which="stages" />
    </Column>
  );
}

// ---------- cards ----------

function CardsBody({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const cards = value?.cards ?? [];
  const first = cards[0];
  return (
    <div className="lm-u-items">
      <div className="lm-u-said">
        <Figure text={num(cards.length)} title={block.title} />
        {first ? <FitLine text={first.label} /> : null}
      </div>
      {first ? (
        <button type="button" className="lm-btn lm-u-sign" onClick={() => openSheet(first.id)}>
          {t("use.cards.review")}
        </button>
      ) : null}
    </div>
  );
}

function CardRow({ card }: { card: Card }) {
  return (
    <button type="button" className="lm-row" onClick={() => openSheet(card.id)} data-ref={t("use.cards.ref", { name: card.label })} title={card.label}>
      <span>
        <b>{card.label}</b>
        <small>{t("use.cards.filed", { when: when(card.created) })}</small>
      </span>
      <i className="lm-chev" aria-hidden="true" />
    </button>
  );
}

function CardsMore({ value }: { block: Block; value: BlockValue | undefined }) {
  const cards = value?.cards ?? [];
  return (
    <Column lead={t("use.cards.lead", { n: cards.length })} from={t("use.cards.from")}>
      <div className="lm-rows">
        {cards.map((c) => (
          <CardRow key={c.id} card={c} />
        ))}
      </div>
    </Column>
  );
}

// ---------- callout ----------

function CalloutBody() {
  const { view } = usePart();
  const text = view?.spec.callout ?? "";
  return (
    <p className="lm-u-callout" title={text} data-ref={text}>
      {text}
    </p>
  );
}

function CalloutMore() {
  const { view } = usePart();
  return <Column lead={view?.spec.callout ?? ""} from={t("use.callout.from")} />;
}

// ---------- range ----------

function RangeBody({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const r = value?.range;
  const word = wordOf(block.config);
  if (!r) return null;
  const f = (v: number) => figure(v, value?.unit, word);
  return (
    <Glance
      figure={f(r.median)}
      title={block.title}
      line={t("use.range.line", { low: f(r.low), high: f(r.high), n: r.n })}
      wide
      graphic={(size) => <Spread range={r} unit={value?.unit} word={word} size={size} name={block.title} />}
    />
  );
}

function RangeMore({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const r = value?.range;
  const word = wordOf(block.config);
  const f = (v: number) => figure(v, value?.unit, word);
  const stats: [string, string][] = r
    ? [
        [t("use.range.lowest"), f(r.low)],
        ...(typeof r.q1 === "number" ? ([[t("use.range.q1"), f(r.q1)]] as [string, string][]) : []),
        [t("use.range.mid"), f(r.median)],
        ...(typeof r.q3 === "number" ? ([[t("use.range.q3"), f(r.q3)]] as [string, string][]) : []),
        [t("use.range.highest"), f(r.high)],
      ]
    : [];
  return (
    <Column lead={r ? t("use.range.lead", { n: r.n, low: f(r.low), high: f(r.high), median: f(r.median) }) : t("use.blank")} stats={stats} from={FROM()}>
      {r && r.n < 4 ? <p className="lm-u-quiet">{t("use.range.few")}</p> : null}
      {block.binding ? <EvidenceRows binding={block.binding} word={word} heading={t("use.range.readings")} /> : null}
    </Column>
  );
}

// ---------- distribution ----------

function BinsBody({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const focused = useFocused();
  const bins = value?.bins ?? [];
  const word = wordOf(block.config);
  const total = bins.reduce((a, b) => a + b.count, 0);
  const peak = bins.reduce((a, b) => (b.count > a.count ? b : a), bins[0] ?? { low: 0, high: 0, count: 0 });
  const f = (v: number) => figure(v, value?.unit, word);
  // the answer is where most readings fall, not how many there are; the count says what it rests on
  return (
    <Glance
      figure={bins.length ? t("use.bins.span", { low: f(peak.low), high: f(peak.high) }) : null}
      title={block.title}
      line={bins.length ? t("golden.bins.line", { n: total }) : undefined}
      wide
      graphic={(size) => (bins.length ? <Bins bins={bins} unit={value?.unit} word={word} size={size} axis={focused} name={block.title} /> : null)}
    />
  );
}

function BinsMore({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const bins = value?.bins ?? [];
  const word = wordOf(block.config);
  const f = (v: number) => figure(v, value?.unit, word);
  const total = bins.reduce((a, b) => a + b.count, 0);
  return (
    <Column lead={t("use.bins.lead", { n: total, bins: bins.length })} from={FROM()}>
      <div className="lm-rows">
        {bins.map((b, i) => (
          <div key={i} className="lm-row" data-ref={t("use.chart.bin", { name: block.title, low: f(b.low), high: f(b.high), n: b.count })}>
            <span>
              <b>{t("use.bins.span", { low: f(b.low), high: f(b.high) })}</b>
            </span>
            <span className="lm-u-mono">{num(b.count)}</span>
          </div>
        ))}
      </div>
      {block.binding ? <EvidenceRows binding={block.binding} word={word} heading={t("use.range.readings")} /> : null}
    </Column>
  );
}

// ---------- error cost ----------

function costTotal(value: BlockValue | undefined): string | null {
  const sides = value?.sides ?? [];
  const priced = sides.filter((s) => typeof s.cost === "number");
  if (!priced.length) return null;
  const units = new Set(priced.map((s) => s.unit ?? ""));
  if (units.size > 1) return null; // two units are never added
  return figure(
    priced.reduce((a, s) => a + (s.cost ?? 0), 0),
    priced[0]?.unit,
  );
}

function CostBody({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const sides = value?.sides ?? [];
  const top = sides.reduce<(typeof sides)[number] | null>((a, s) => ((s.cost ?? -1) > (a?.cost ?? -1) ? s : a), null);
  const total = costTotal(value);
  return (
    <div className="lm-u-pipe">
      <div className="lm-u-said">
        <Figure text={total ?? num(sides.reduce((a, s) => a + s.count, 0))} title={block.title} />
        <FitLine text={top && typeof top.cost === "number" ? t("use.cost.line", { label: top.label }) : t("use.cost.lineNone")} />
      </div>
      <Costs sides={sides} name={block.title} />
    </div>
  );
}

function CostMore({ block, value }: { block: Block; value: BlockValue | undefined }) {
  const sides = value?.sides ?? [];
  return (
    <Column
      lead={t("use.cost.lead", { n: sides.length })}
      stats={sides.map((s) => [s.label, typeof s.cost === "number" ? figure(s.cost, s.unit) : t("use.cost.nothing")])}
      from={FROM()}
    >
      <SubRecords block={block} which="sides" />
    </Column>
  );
}

// ---------- the renderers, and each part's state ----------

const SUB: Partial<Record<BlockKind, (b: Block, v: BlockValue | undefined) => string | undefined>> = {
  pipeline: (b) => t("use.sub.stages", { n: subsOf(b, "stages").length }),
  error_cost: (b) => t("use.sub.sides", { n: subsOf(b, "sides").length }),
  cards: () => t("use.sub.cards"),
  callout: () => undefined,
};

const sub = (b: Block, v: BlockValue | undefined) => (SUB[b.kind] ? SUB[b.kind]!(b, v) : bindingWords(b.binding));

const make = (Body: (p: { block: Block; value: BlockValue | undefined }) => ReactNode, More: (p: { block: Block; value: BlockValue | undefined }) => ReactNode): BlockRenderer => ({
  body: (block, value) => <Body block={block} value={value} />,
  more: (block, value) => <More block={block} value={value} />,
  sub,
});

export const RENDERERS: Record<BlockKind, BlockRenderer> = {
  stat: make(StatBody, StatMore),
  trend: make(TrendBody, TrendMore),
  queue: make(ItemsBody, ItemsMore),
  list: make(ItemsBody, ItemsMore),
  thread: make(ItemsBody, ItemsMore),
  pipeline: make(PipelineBody, PipelineMore),
  cards: make(CardsBody, CardsMore),
  callout: make(CalloutBody, CalloutMore),
  range: make(RangeBody, RangeMore),
  distribution: make(BinsBody, BinsMore),
  error_cost: make(CostBody, CostMore),
  // the figures in panels, drawn by figures.tsx once it is built: nothing is drawn until then
  graph: { body: () => null },
  gauge: { body: () => null },
  matrix: { body: () => null },
  map: { body: () => null },
  gallery: { body: () => null },
};

const EMPTY: Record<BlockKind, MessageKey> = {
  stat: "use.empty.stat",
  trend: "use.empty.trend",
  queue: "use.empty.queue",
  list: "use.empty.list",
  thread: "use.empty.thread",
  pipeline: "use.empty.pipeline",
  cards: "use.empty.cards",
  callout: "use.empty.callout",
  range: "use.empty.range",
  distribution: "use.empty.distribution",
  error_cost: "use.empty.cost",
  graph: "figures.empty.graph",
  gauge: "figures.empty.gauge",
  matrix: "figures.empty.matrix",
  map: "figures.empty.map",
  gallery: "figures.empty.gallery",
};

/** A part's state from its value: no value is partly shown (the rest of the report stands); a value that
 *  holds nothing is empty, and says so in its own words, never as a zero it did not count. */
export function stateOf(block: Block, value: BlockValue | undefined, callout: string | undefined): { state: PanelState; empty?: string } {
  if (block.kind === "callout") return callout ? { state: "ready" } : { state: "empty", empty: t(EMPTY.callout) };
  if (!value) return { state: "partial" };
  const none =
    (block.kind === "stat" && statFigure(value) === null) ||
    (block.kind === "trend" && !value.series?.length) ||
    ((block.kind === "queue" || block.kind === "list" || block.kind === "thread") && !value.items?.length) ||
    (block.kind === "pipeline" && !value.stages?.length) ||
    (block.kind === "cards" && !value.cards?.length) ||
    (block.kind === "range" && !value.range) ||
    (block.kind === "distribution" && !value.bins?.length) ||
    (block.kind === "error_cost" && !value.sides?.length);
  return none ? { state: "empty", empty: t(EMPTY[block.kind]) } : { state: "ready" };
}
