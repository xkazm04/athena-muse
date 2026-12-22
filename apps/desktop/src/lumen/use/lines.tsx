// A table, a checklist and a timeline: lines a real model wrote as markdown, drawn from records so the
// person can sort a table by any column, tick a checklist (each tick a revision of the item, kept and
// taken back by ticking again) and read a plan's steps in order with today marked among dated ones. Every
// word and figure is the daemon's (report/compute.py); a sort is the window's own and is not kept.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { Block, BlockValue, CheckItem, TableRow, TimelineStep } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";
import type { BlockRenderer } from "../shell/types";
import { usePart } from "./context";
import { day, fieldWord, num } from "./format";
import { Column, FROM } from "./pieces";

type Props = { block: Block; value: BlockValue | undefined };
type Cell = TableRow["cells"][number];

// ---------- table ----------

const cellText = (c: Cell): string => (c === null ? "" : typeof c === "number" ? num(c) : c);

/** A row's cells compared by one column: figures before words, nothing last. */
function compare(a: Cell, b: Cell): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "number") return -1;
  if (typeof b === "number") return 1;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

function Table({ value, all }: { value: NonNullable<BlockValue["table"]>; all: boolean }) {
  const [sort, setSort] = useState<{ at: number; up: boolean } | null>(null);
  const rows = useMemo(() => {
    if (!sort) return value.rows;
    const filled = value.rows.filter((r) => r.cells[sort.at] !== null);
    const empty = value.rows.filter((r) => r.cells[sort.at] === null);
    filled.sort((a, b) => compare(a.cells[sort.at] ?? null, b.cells[sort.at] ?? null) * (sort.up ? 1 : -1));
    return [...filled, ...empty];
  }, [value.rows, sort]);
  // A head that only names its field is said in words; the table's own heads are its words.
  const heads = value.heads.map((h, i) => (h === value.columns[i] ? fieldWord(h) : h));
  return (
    <div className="lm-l-table" data-all={all ? "" : undefined}>
      <table>
        <thead>
          <tr>
            {heads.map((h, i) => (
              <th key={i} scope="col" dir="auto" aria-sort={sort?.at === i ? (sort.up ? "ascending" : "descending") : undefined}>
                <button type="button" title={t("figures.table.sort", { column: h })} onClick={() => setSort((s) => (s?.at === i ? { at: i, up: !s.up } : { at: i, up: true }))}>
                  {h}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.record_id} data-assumed={r.assumed ? "" : undefined} title={r.assumed ? t("figures.table.assumed") : undefined}>
              {r.cells.map((c, i) => (
                <td key={i} dir="auto" data-figure={typeof c === "number" ? "" : undefined}>
                  {cellText(c)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {value.more ? <p className="lm-from">{t("figures.more", { n: value.more })}</p> : null}
    </div>
  );
}

function TableBody({ value }: Props) {
  return value?.table ? <Table value={value.table} all={false} /> : null;
}

function TableMore({ value }: Props) {
  const tb = value?.table;
  if (!tb) return null;
  return (
    <Column lead={t("figures.table.lead", { n: tb.rows.length + tb.more, m: tb.columns.length })} from={FROM()}>
      <Table value={tb} all />
    </Column>
  );
}

// ---------- checklist ----------

/** The items with the person's latest ticks: what the part was drawn with, then the records now, then
 *  each tick made here (kept as it is made, taken back if the daemon refuses it). */
function useTicks(items: CheckItem[]) {
  const { spaceId } = usePart();
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let live = true;
    const keys = new Set(items.map((i) => i.key));
    api
      .spaceRecords(spaceId, "item")
      .then((records) => {
        if (!live) return;
        const now: Record<string, boolean> = {};
        for (const r of records) if (keys.has(r.key)) now[r.key] = r.body.done === true;
        setTicks(now);
      })
      .catch(() => undefined); // the part's own value stands
    return () => {
      live = false;
    };
  }, [spaceId, items]);
  const done = (i: CheckItem) => ticks[i.key] ?? i.done;
  const tick = (i: CheckItem) => {
    const to = !done(i);
    setProblem("");
    setTicks((s) => ({ ...s, [i.key]: to }));
    api.tickRecord(i.record_id, to).catch((e: unknown) => {
      setTicks((s) => ({ ...s, [i.key]: !to }));
      setProblem(reasonOf(e, t("figures.check.problem")));
    });
  };
  return { done, tick, problem };
}

function Checks({ value }: { value: NonNullable<BlockValue["checklist"]> }) {
  const { done, tick, problem } = useTicks(value.items);
  return (
    <div className="lm-l-checks">
      <ul>
        {value.items.map((i) => (
          <li key={i.key} data-done={done(i) ? "" : undefined}>
            <label>
              <input type="checkbox" checked={done(i)} onChange={() => tick(i)} />
              <span dir="auto">{i.text}</span>
              {i.when ? (
                <small dir="auto" className="lm-l-when">
                  {i.when}
                </small>
              ) : null}
            </label>
          </li>
        ))}
      </ul>
      {value.more ? <p className="lm-from">{t("figures.more", { n: value.more })}</p> : null}
      {problem ? (
        <p className="lm-from" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

function ChecklistBody({ value }: Props) {
  return value?.checklist ? <Checks value={value.checklist} /> : null;
}

function ChecklistMore({ value }: Props) {
  const cl = value?.checklist;
  if (!cl) return null;
  return (
    <Column lead={t("figures.check.lead", { done: num(cl.done), total: num(cl.total) })} from={FROM()}>
      <Checks value={cl} />
    </Column>
  );
}

// ---------- timeline ----------

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** When a step happens, in the reader's words: a date it names as a day, a few words as written. */
const whenOf = (s: TimelineStep): string => (s.at && s.when && (DATE_ONLY.test(s.when) || !Number.isNaN(Date.parse(s.when))) ? day(s.at) : (s.when ?? ""));

function Steps({ value }: { value: NonNullable<BlockValue["timeline"]> }) {
  const now = Date.now();
  // Among dated steps, today stands before the first step still to come.
  const next = value.dated ? value.steps.findIndex((s) => s.at !== undefined && Date.parse(s.at) >= now) : -1;
  // steps in order with no when at all keep no column for one
  const undated = !value.steps.some((s) => whenOf(s));
  const items: ReactNode[] = [];
  value.steps.forEach((s, n) => {
    if (n === next && n > 0) {
      items.push(
        <li key="today" className="lm-l-today">
          {t("figures.steps.today")}
        </li>,
      );
    }
    const past = value.dated && s.at !== undefined && Date.parse(s.at) < now;
    items.push(
      <li key={s.record_id} data-done={s.done ? "" : undefined} data-past={past ? "" : undefined}>
        {undated ? null : (
          <span className="lm-l-when" dir="auto">
            {whenOf(s)}
          </span>
        )}
        <span dir="auto">
          {s.text}
          {s.done ? <small className="lm-l-when"> · {t("figures.steps.done")}</small> : null}
        </span>
      </li>,
    );
  });
  return (
    <div className="lm-l-steps">
      <ol data-undated={undated ? "" : undefined}>{items}</ol>
      {value.more ? <p className="lm-from">{t("figures.more", { n: value.more })}</p> : null}
    </div>
  );
}

function TimelineBody({ value }: Props) {
  return value?.timeline ? <Steps value={value.timeline} /> : null;
}

function TimelineMore({ value }: Props) {
  const tl = value?.timeline;
  if (!tl) return null;
  const n = tl.steps.length + tl.more;
  return (
    <Column lead={t(tl.dated ? "figures.steps.dated" : "figures.steps.listed", { n })} from={FROM()}>
      <Steps value={tl} />
    </Column>
  );
}

// ---------- the renderers ----------

const make = (Body: (p: Props) => ReactNode, More: (p: Props) => ReactNode, sub: BlockRenderer["sub"]): BlockRenderer => ({
  body: (block, value) => <Body block={block} value={value} />,
  more: (block, value) => <More block={block} value={value} />,
  sub,
});

export const LINES = {
  table: make(TableBody, TableMore, (_b, v) => (v?.table ? t("figures.table.sub", { n: v.table.rows.length + v.table.more }) : undefined)),
  checklist: make(ChecklistBody, ChecklistMore, (_b, v) => (v?.checklist ? t("figures.check.sub", { done: num(v.checklist.done), total: num(v.checklist.total) }) : undefined)),
  timeline: make(TimelineBody, TimelineMore, (_b, v) => (v?.timeline ? t("figures.steps.sub", { n: v.timeline.steps.length + v.timeline.more }) : undefined)),
} satisfies Record<"table" | "checklist" | "timeline", BlockRenderer>;

/** Whether the lines hold nothing to draw; null for any other part. */
export function linesNone(block: Block, value: BlockValue): boolean | null {
  switch (block.kind) {
    case "table":
      return !value.table?.rows.length;
    case "checklist":
      return !value.checklist?.items.length;
    case "timeline":
      return !value.timeline?.steps.length;
    default:
      return null;
  }
}
