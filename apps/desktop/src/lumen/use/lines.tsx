// A table, a checklist and a timeline: lines a real model wrote as markdown, drawn from records so the
// person can sort a table by any column, tick a checklist (each tick a revision of the item, kept and
// taken back by ticking again) and read a plan's steps in order with today marked among dated ones. Every
// word and figure is the daemon's (report/compute.py); a sort is the window's own and is not kept.
//
// Each is drawn for its situation by the part's variant (Block.variant, VARIANTS; ADR NEXT-a in
// docs/features/lumen.md): a table as a ledger (figures to the end, a sum under them) or as cards; a
// checklist as numbered steps with its progress, or in groups; a timeline as a route of stops, a day's
// schedule, or dated milestones. Plain, or none, draws as before. Sorting and ticking work in each; the
// page's character reaches every variant through the tokens (theme/character.css).
//
// A checklist line may carry its cost, drawn at its end with the checklist's total last, and a layer under
// it, opened at L2 from its door: options to choose between, the plan to the day, a letter (COMPOSITION.md
// 4, 6; detail.tsx). A choice made there moves the line's cost and the total at once.

import { useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { Block, BlockValue, CheckItem, ItemDetailKind, PartVariant, RecordItem, TableRow, TableValue, TimelineStep, TimelineValue } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { back, drill } from "../shell/state";
import { dateFormat, relativeFormat } from "../locale/format";
import { t } from "../locale/t";
import type { BlockRenderer } from "../shell/types";
import { PartContext, usePart } from "./context";
import { ItemDetailLayer, retotal, useChosen, type CostNow } from "./detail";
import { centsIn, day, fieldWord, figure, moneyInText, num, plainHead, unitOfHead } from "./format";
import { RecordCard, Said, useLoad } from "./records";
import { Column, FROM } from "./pieces";
import { useWhole } from "./whole";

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

type Sort = { at: number; up: boolean } | null;

/** The rows in the person's sort, the ones with nothing in its column last; the rows' own order without one. */
function sorted(rows: TableRow[], sort: Sort): TableRow[] {
  if (!sort) return rows;
  const filled = rows.filter((r) => r.cells[sort.at] !== null);
  const empty = rows.filter((r) => r.cells[sort.at] === null);
  filled.sort((a, b) => compare(a.cells[sort.at] ?? null, b.cells[sort.at] ?? null) * (sort.up ? 1 : -1));
  return [...filled, ...empty];
}

const nextSort = (s: Sort, i: number): Sort => (s?.at === i ? { at: i, up: !s.up } : { at: i, up: true });

/** A head that only names its field is said in words; the table's own heads are its words. */
const headsOf = (value: TableValue) => value.heads.map((h, i) => (h === value.columns[i] ? fieldWord(h) : h));

/**
 * A ledger's foot: the columns that are all figures, and either her own total (in whatever words), a row
 * that equals the sum of the rows above it in each of them wherever it stands, with the rows after it
 * worked from it ("left of the €90 limit"), or the sums worked out here. None when no column is figures.
 */
export interface Ledger {
  /** The columns of numbers (a cell left empty counts as none yet): these are summed. */
  figures: boolean[];
  /** The columns whose every cell reads as a figure ("2.7 kg", "3 days", 1200): these stand at the end. */
  aligned: boolean[];
  /** The lines summed and sorted: the rows above her total, or every row. */
  body: TableRow[];
  /** Her total, when one of the rows is the sum of the rows above it. */
  given: TableRow | null;
  /** The rows after her total: worked from it, drawn under it, never summed. */
  after: TableRow[];
  /** The sum of each column of figures over `body`; null for a column with no figure in it. */
  sums: (number | null)[];
}

/** A cell that reads as a figure: a number, or one written with a short unit after it ("2.7 kg", "40 m²"). */
const FIGURE_LIKE = /^[-−+]?\d[\d.,\u00a0\u202f]*\s?[^\s\d]{0,6}$/u;
export const figureLike = (c: Cell): boolean => typeof c === "number" || (typeof c === "string" && FIGURE_LIKE.test(c.trim()));

/** Within half a percent: a written total of rounded figures still reads as their sum. */
const near = (a: number, b: number) => Math.abs(a - b) <= 0.005 * Math.max(1, Math.abs(a), Math.abs(b));

/** Rows above a total she wrote: two when it is the last row, three when rows follow it, since two small
 *  figures and their sum ("5, 2, 7 days") are as likely lines of their own. */
const ABOVE_LAST = 2;
const ABOVE_INNER = 3;

export function ledgerOf(value: TableValue): Ledger | null {
  const rows = value.rows;
  // a year, an id or a code is no figure: never summed
  const figures = value.columns.map((_, i) => !plainHead(value.heads[i] ?? "") && rows.some((r) => typeof r.cells[i] === "number") && rows.every((r) => r.cells[i] === null || typeof r.cells[i] === "number"));
  const aligned = value.columns.map((_, i) => rows.some((r) => r.cells[i] !== null) && rows.every((r) => r.cells[i] === null || figureLike(r.cells[i] ?? null)));
  if (!aligned.some(Boolean)) return null;
  const sum = (list: TableRow[], i: number): number | null =>
    list.some((r) => typeof r.cells[i] === "number") ? list.reduce((s, r) => s + ((r.cells[i] as number | null) ?? 0), 0) : null;
  // her total is a row that, in every column of numbers it fills, equals the rows above it (a total row
  // leaves a per-guest column empty), and fills at least one; the first such row, wherever it stands
  const totalAt = value.more
    ? -1
    : rows.findIndex((row, at) => {
        if (at < (at === rows.length - 1 ? ABOVE_LAST : ABOVE_INNER)) return false;
        const fills = figures.map((f, i) => f && typeof row.cells[i] === "number");
        const above = rows.slice(0, at);
        return fills.some(Boolean) && fills.every((f, i) => !f || near(row.cells[i] as number, sum(above, i) ?? 0));
      });
  const body = totalAt < 0 ? rows : rows.slice(0, totalAt);
  return {
    figures,
    aligned,
    body,
    given: totalAt < 0 ? null : rows[totalAt]!,
    after: totalAt < 0 ? [] : rows.slice(totalAt + 1),
    sums: figures.map((f, i) => (f ? sum(body, i) : null)),
  };
}

function Table({ value, all, variant }: { value: TableValue; all: boolean; variant: PartVariant | undefined }) {
  const [sort, setSort] = useState<Sort>(null);
  const ledger = useMemo(() => (variant === "ledger" ? ledgerOf(value) : null), [value, variant]);
  const body = useMemo(() => ledger?.body ?? value.rows, [ledger, value.rows]);
  const rows = useMemo(() => sorted(body, sort), [body, sort]);
  const heads = headsOf(value);
  const onSort = (i: number) => setSort((s) => nextSort(s, i));
  // a ledger's foot: her total, or the sum worked out here
  const footed = !!ledger && (!!ledger.given || ledger.sums.some((n) => n !== null));
  // at L0 the rows that do not fit step aside whole, the head before the last of them, the sum never
  // (whole.tsx), its count in the foot's label so a row keeps the room; at L1, and in the column, every
  // row stands
  const { ref, more } = useWhole<HTMLDivElement>(useContext(PartContext)?.panelId, value, footed && variant !== "cards");
  if (variant === "cards") return <Cards value={value} rows={rows} heads={heads} sort={sort} onSort={onSort} all={all} whole={{ ref, more }} />;
  const assumed = body.some((r) => r.assumed);
  // the sum's label stands in the first column that is not all figures; no column to sum, no sum
  const labelAt = ledger ? ledger.figures.findIndex((f) => !f) : -1;
  const countAt = Math.max(labelAt, 0);
  // a ledger sets a column of figures to the end, numbers and figures written with their unit alike; a
  // column with words in it stays as written, its numbers too
  const fig = (c: Cell, i: number) => ((ledger ? ledger.aligned[i] && figureLike(c) : typeof c === "number") ? "" : undefined);
  // a column of figures stands at the end with its head over it, in every variant
  const figured = ledger?.aligned ?? value.columns.map((_, i) => body.some((r) => typeof r.cells[i] === "number") && body.every((r) => r.cells[i] === null || typeof r.cells[i] === "number"));
  // a column whose head names its currency (or "%") sets its numbers so, as the rest of the page does
  const money = heads.map(unitOfHead);
  // a money column writes its amounts in one style, and an amount in words is written as the page writes
  // money (UI night, critic: "170,000 CZK" in a cell beside "CZK 9,200,000")
  const cents = money.map((m, i) => !!m && centsIn(body.map((r) => r.cells[i])));
  // its nil is a dash, as a ledger writes it; an amount not known (null) stays empty, never 0, since an
  // empty cell is also a line the column does not apply to (UI night, critic: the flat's effects assumed
  // none and the ones not known both read "CZK 0")
  // a year, an id or a code is written as it is: 2019, never 2,019
  const plain = heads.map(plainHead);
  const said = (c: Cell, i: number): ReactNode =>
    typeof c === "number" && plain[i] ? (
      String(c)
    ) : money[i] && c === 0 ? (
      <span title={figure(0, money[i])}>–</span>
    ) : typeof c === "number" && money[i] ? (
      figure(c, money[i], undefined, cents[i])
    ) : (
      moneyInText(cellText(c))
    );
  const sumCell = (s: number | null, i: number): string => {
    if (i === labelAt) return value.more ? t("character.ledger.shown", { n: body.length }) : t("character.ledger.sum");
    if (s === null) return "";
    const n = money[i] ? figure(s, money[i], undefined, cents[i]) : num(s);
    return labelAt < 0 && i === 0 ? t("character.ledger.sum.in", { sum: n }) : n;
  };
  return (
    <div ref={ref} className="lm-l-table" data-variant={variant ?? "plain"} data-all={all ? "" : undefined}>
      <table>
        <thead data-line-head="">
          <tr>
            {heads.map((h, i) => (
              <th key={i} scope="col" dir="auto" data-figure={figured[i] ? "" : undefined} aria-sort={sort?.at === i ? (sort.up ? "ascending" : "descending") : undefined}>
                <button type="button" title={t("figures.table.sort", { column: h })} onClick={() => onSort(i)}>
                  {h}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.record_id} data-line="" data-assumed={r.assumed ? "" : undefined} title={r.assumed ? t("figures.table.assumed") : undefined}>
              {r.cells.map((c, i) => (
                <td key={i} dir="auto" data-figure={fig(c, i)}>
                  {said(c, i)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {ledger && footed ? (
          <tfoot>
            {ledger.given ? (
              <>
                <tr data-sum="given" data-assumed={ledger.given.assumed ? "" : undefined} title={t("character.ledger.given.title")}>
                  {ledger.given.cells.map((c, i) => (
                    <td key={i} dir="auto" data-figure={typeof c === "number" ? "" : undefined}>
                      {said(c, i)}
                      {i === countAt ? more : null}
                    </td>
                  ))}
                </tr>
                {ledger.after.map((r) => (
                  <tr key={r.record_id} data-sum="after" data-assumed={r.assumed ? "" : undefined} title={t("gaps.ledger.after.title")}>
                    {r.cells.map((c, i) => (
                      <td key={i} dir="auto" data-figure={typeof c === "number" ? "" : undefined}>
                        {said(c, i)}
                      </td>
                    ))}
                  </tr>
                ))}
              </>
            ) : (
              <tr data-sum="worked" data-assumed={assumed ? "" : undefined} title={t("character.ledger.sum.title")}>
                {ledger.sums.map((s, i) => (
                  <td key={i} dir="auto" data-figure={s !== null ? "" : undefined}>
                    {sumCell(s, i)}
                    {i === countAt ? more : null}
                  </td>
                ))}
              </tr>
            )}
          </tfoot>
        ) : null}
      </table>
      {footed ? null : more}
      {value.more ? (
        <p className="lm-from" data-line-first="">
          {t("figures.more", { n: value.more })}
        </p>
      ) : null}
    </div>
  );
}

/** A table as cards: each row a card named by its first cell, its other cells as label and value; the
 *  heads above sort them as a table's do. What sorts them gives way before a card does, and
 *  where not one card fits, their names stand alone. */
function Cards({
  value,
  rows,
  heads,
  sort,
  onSort,
  all,
  whole,
}: {
  value: TableValue;
  rows: TableRow[];
  heads: string[];
  sort: Sort;
  onSort: (i: number) => void;
  all: boolean;
  whole: ReturnType<typeof useWhole<HTMLDivElement>>;
}) {
  return (
    <div ref={whole.ref} className="lm-l-cards" data-variant="cards" data-all={all ? "" : undefined}>
      <div className="lm-l-sortby" data-line-tool="" role="group" aria-label={t("character.cards.sort")}>
        <span aria-hidden="true">{t("character.cards.sort")}</span>
        {heads.map((h, i) => (
          <button
            key={i}
            type="button"
            dir="auto"
            title={t("figures.table.sort", { column: h })}
            aria-pressed={sort?.at === i}
            data-sort={sort?.at === i ? (sort.up ? "ascending" : "descending") : undefined}
            onClick={() => onSort(i)}
          >
            {h}
          </button>
        ))}
      </div>
      <ul>
        {rows.map((r) => (
          <li key={r.record_id} className="lm-l-card" data-line="" data-assumed={r.assumed ? "" : undefined} title={r.assumed ? t("figures.table.assumed") : undefined}>
            <b dir="auto">{cellText(r.cells[0] ?? null)}</b>
            <dl>
              {r.cells.slice(1).map((c, j) =>
                c === null ? null : (
                  <div key={j}>
                    <dt dir="auto">{heads[j + 1]}</dt>
                    <dd dir="auto" data-figure={typeof c === "number" ? "" : undefined}>
                      {typeof c === "number" && plainHead(heads[j + 1] ?? "") ? String(c) : cellText(c)}
                    </dd>
                  </div>
                ),
              )}
            </dl>
          </li>
        ))}
      </ul>
      <p className="lm-l-names" data-line-names="">
        {rows.map((r) => (
          <span key={r.record_id} dir="auto">
            {cellText(r.cells[0] ?? null)}
          </span>
        ))}
      </p>
      {whole.more}
      {value.more ? (
        <p className="lm-from" data-line-first="">
          {t("figures.more", { n: value.more })}
        </p>
      ) : null}
    </div>
  );
}

function TableBody({ block, value }: Props) {
  return value?.table ? <Table value={value.table} all={false} variant={block.variant} /> : null;
}

/** Where a part's lines came from: Athena's assumptions to check, or the person's own records. The sums
 *  are always worked out here; the words never say "never by the model" of lines the model assumed, and
 *  name sums only where the part has one (UI night, critic: "counts and sums" under a list of steps). */
const fromOf = (value: BlockValue | undefined, summed = false) => (value?.assumed ? t(summed ? "use.from.assumed" : "use.from.assumed.lines") : FROM());

// Opened, a part's lines stand in its body at the stage's width; beside them only what the body cannot
// say, never the same lines again (UI night: every L1 drew its lines twice, the copy cut at its edge).
function TableMore({ value }: Props) {
  const tb = value?.table;
  if (!tb) return null;
  return <Column lead={t("figures.table.lead", { n: tb.rows.length + tb.more, m: tb.columns.length })} from={fromOf(value, tb.columns.some((c) => !!unitOfHead(c)))} />;
}

// ---------- checklist ----------

/** The items with the person's latest ticks and costs: what the part was drawn with, then the records
 *  now, then each tick made here (kept as it is made, taken back if the daemon refuses it) and each option
 *  chosen in a line's layer (detail.tsx). */
function useTicks(items: CheckItem[]) {
  const { spaceId } = usePart();
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [read, setRead] = useState<Record<string, CostNow>>({});
  const chosen = useChosen((s) => s.costs);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let live = true;
    const keys = new Set(items.map((i) => i.key));
    api
      .spaceRecords(spaceId, "item")
      .then((records) => {
        if (!live) return;
        const now: Record<string, boolean> = {};
        const costs: Record<string, CostNow> = {};
        for (const r of records) {
          if (!keys.has(r.key)) continue;
          now[r.key] = r.body.done === true;
          if (typeof r.body.cost === "number") {
            const currency = typeof r.body.currency === "string" ? r.body.currency : undefined;
            costs[r.key] = { cost: r.body.cost, currency, assumed: r.origin?.kind === "model" && r.origin.ref === "assumed" };
          }
        }
        setTicks((made) => ({ ...now, ...made })); // a tick made while the records were read stands
        setRead(costs);
      })
      .catch(() => undefined); // the part's own value stands
    return () => {
      live = false;
    };
  }, [spaceId, items]);
  const done = (i: CheckItem) => ticks[i.key] ?? i.done;
  /** The line with its cost now: chosen here, else as the records hold it, else as drawn. */
  const now = (i: CheckItem): CheckItem => {
    const c = chosen[`${spaceId}|${i.key}`] ?? read[i.key];
    return c ? { ...i, cost: c.cost, currency: c.currency, assumed: c.assumed || undefined } : i;
  };
  const tick = (i: CheckItem) => {
    const to = !done(i);
    setProblem("");
    setTicks((s) => ({ ...s, [i.key]: to }));
    api.tickRecord(i.record_id, to).catch((e: unknown) => {
      setTicks((s) => ({ ...s, [i.key]: !to }));
      setProblem(reasonOf(e, t("figures.check.problem")));
    });
  };
  return { done, tick, now, problem };
}

/** A checklist's groups in the order each first appears, the lines without one last; null when none has one. */
export function groupsOf(items: CheckItem[]): [string | null, CheckItem[]][] | null {
  if (!items.some((i) => i.group)) return null;
  const out = new Map<string, CheckItem[]>();
  for (const i of items) if (i.group) out.set(i.group, [...(out.get(i.group) ?? []), i]);
  const none = items.filter((i) => !i.group);
  const groups: [string | null, CheckItem[]][] = [...out.entries()];
  if (none.length) groups.push([null, none]);
  return groups;
}

/** A line's cost at its end, as a ledger's figure stands (COMPOSITION.md 4): the option chosen in its layer
 *  once one is, else her estimate, said so when she assumed it. */
function Cost({ item, cents }: { item: CheckItem; cents: boolean }) {
  if (typeof item.cost !== "number") return null;
  return (
    <span className="lm-l-cost" data-assumed={item.assumed ? "" : undefined} title={item.assumed ? t("detail.cost.assumed") : undefined}>
      {figure(item.cost, item.currency, undefined, cents)}
    </span>
  );
}

/** The checklist's cost, last: the sum of its lines' costs in one currency, and the lines in another one
 *  counted apart, never converted (compute.py). `more` is the "N more" while lines step aside. */
function CostTotal({ value, more, cents }: { value: NonNullable<BlockValue["checklist"]>; more: ReactNode; cents: boolean }) {
  if (typeof value.cost_total !== "number") return null;
  const sum = figure(value.cost_total, value.cost_currency, undefined, cents);
  return (
    <p className="lm-l-total" role="status" aria-label={t(value.cost_assumed ? "detail.total.assumed" : "detail.total.label", { sum })} data-assumed={value.cost_assumed ? "" : undefined} title={value.cost_assumed ? t("detail.total.title") : undefined}>
      {/* the count of the lines aside first, the total's word beside its sum: never "Total 6 more" (UI night) */}
      <span className="lm-l-total-label">
        {more}
        <span aria-hidden="true">{t("detail.total")}</span>
      </span>
      {value.cost_apart ? (
        <small className="lm-l-when" dir="auto">
          {t("detail.total.apart", { n: value.cost_apart })}
        </small>
      ) : null}
      <b className="lm-l-cost">{sum}</b>
    </p>
  );
}

/** A line's door to the layer under it, after its cost: its kind in a word, the line in its name. */
function Door({ item, block }: { item: CheckItem; block: Block }) {
  const { spaceId, panelId } = usePart();
  if (!item.detail) return null;
  const open = () => drill(item.text, <ItemDetailLayer spaceId={spaceId} item={item} block={block} panelId={panelId} timeline={LINES.timeline.body} onClose={back} />, panelId);
  return (
    <button type="button" className="lm-l-door" data-kind={item.detail} aria-label={t("detail.open", { line: item.text })} onClick={open}>
      {t(`detail.door.${item.detail}`)}
    </button>
  );
}

const KINDS: readonly ItemDetailKind[] = ["choose", "plan", "letter"];

/** A line as its door opens it, from its latest revision. */
function lineOf(r: RecordItem): CheckItem {
  const b = r.body;
  const kind = KINDS.find((k) => k === b.detail);
  return {
    record_id: r.id,
    key: r.key,
    text: typeof b.text === "string" ? b.text : r.key,
    done: b.done === true,
    ...(typeof b.cost === "number" ? { cost: b.cost } : {}),
    ...(typeof b.currency === "string" ? { currency: b.currency } : {}),
    ...(kind ? { detail: kind } : {}),
  };
}

/**
 * L2 of one checklist line from outside its part, by any revision's record id (an overview's tile opens
 * its line so, through the shell's own `drill`): the layer under it when it has one, as its door opens
 * it, else the line's record as it stands. `drill(text, <LineAtL2 .../>, panelId)`.
 */
export function LineAtL2({ spaceId, recordId, panelId }: { spaceId: string; recordId: string; panelId: string }) {
  const [load, retry] = useLoad<RecordItem[]>(recordId, () => api.recordHistory(recordId), t("use.history.problem"));
  return (
    <Said load={load} retry={retry}>
      {(rows) => {
        const latest = rows[rows.length - 1];
        if (!latest) return null;
        const item = lineOf(latest);
        if (!item.detail) return <RecordCard record={latest} />;
        const block: Block = { id: `line-${latest.key}`, kind: "checklist", title: String(latest.body.list ?? ""), span: 12, config: {} };
        return <ItemDetailLayer spaceId={spaceId} item={item} block={block} panelId={panelId} timeline={LINES.timeline.body} onClose={back} />;
      }}
    </Said>
  );
}

function Checks({ value, variant, block }: { value: NonNullable<BlockValue["checklist"]>; variant: PartVariant | undefined; block: Block }) {
  const { done, tick, now, problem } = useTicks(value.items);
  const costed = { ...value, items: value.items.map(now), ...retotal(value, value.items, now) };
  const totalled = typeof costed.cost_total === "number";
  const cents = centsIn([...costed.items.map((i) => i.cost), costed.cost_total]); // one style for the part's money
  const { ref, more } = useWhole<HTMLDivElement>(usePart().panelId, value, totalled);
  const line = (i: CheckItem, n?: number) => (
    <li key={i.key} data-line="" data-done={done(i) ? "" : undefined} data-costed={typeof i.cost === "number" || i.detail ? "" : undefined}>
      <label>
        {n !== undefined ? (
          <span className="lm-l-n" aria-hidden="true">
            {num(n)}
          </span>
        ) : null}
        <input type="checkbox" checked={done(i)} onChange={() => tick(i)} />
        <span dir="auto">{i.text}</span>
        {i.when ? (
          <small dir="auto" className="lm-l-when">
            {i.when}
          </small>
        ) : null}
      </label>
      <Cost item={i} cents={cents} />
      <Door item={i} block={block} />
    </li>
  );
  // the ticks made here count at once; the lines not drawn count as the daemon read them
  const ticked = value.done + value.items.reduce((d, i) => d + (done(i) ? 1 : 0) - (i.done ? 1 : 0), 0);
  const items = costed.items;
  const groups = variant === "groups" ? groupsOf(items) : null;
  let body: ReactNode;
  if (variant === "steps") {
    const words = { done: num(ticked), total: num(value.total) };
    body = (
      <>
        <p className="lm-l-progress" role="status" aria-label={t("character.steps.label", words)}>
          <b aria-hidden="true">{t("character.steps.progress", words)}</b>
          <span className="lm-l-bar" aria-hidden="true" style={{ "--lm-done": value.total ? ticked / value.total : 0 } as CSSProperties}>
            <i />
          </span>
        </p>
        <ol>{items.map((i, n) => line(i, n + 1))}</ol>
      </>
    );
  } else if (groups) {
    body = groups.map(([g, lines]) => (
      <section key={g ?? ""} className="lm-l-group" data-line-group="" data-none={g === null ? "" : undefined}>
        <h4>
          <span dir="auto">{g ?? t("character.groups.other")}</span>
          <small>{t("character.groups.count", { done: num(lines.filter(done).length), total: num(lines.length) })}</small>
        </h4>
        <ul>{lines.map((i) => line(i))}</ul>
      </section>
    ));
  } else {
    body = <ul>{items.map((i) => line(i))}</ul>;
  }
  return (
    <div ref={ref} className="lm-l-checks" data-variant={variant === "steps" || groups ? variant : "plain"}>
      {body}
      {totalled ? <CostTotal value={costed} more={more} cents={cents} /> : more}
      {value.more ? (
        <p className="lm-from" data-line-first="">
          {t("figures.more", { n: value.more })}
        </p>
      ) : null}
      {problem ? (
        <p className="lm-from" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

function ChecklistBody({ block, value }: Props) {
  return value?.checklist ? <Checks value={value.checklist} variant={block.variant} block={block} /> : null;
}

function ChecklistMore({ value }: Props) {
  const cl = value?.checklist;
  if (!cl) return null;
  return <Column lead={t("figures.check.lead", { done: num(cl.done), total: num(cl.total) })} from={fromOf(value, typeof cl.cost_total === "number")} />;
}

// ---------- timeline ----------

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/** Whether a step's `when` reads as a date, so its instant is a day the reader can be told. */
const readsAsDate = (s: TimelineStep): boolean => !!s.at && !!s.when && (DATE_ONLY.test(s.when) || !Number.isNaN(Date.parse(s.when)));

/** A day, or a range of days, written as ISO: "2027-04-07", "2027-04-07–09" in one month, "2027-04-28–05-02"
 *  across months, "2027-12-30 – 2028-01-02" across years, or "2027-04-07/2027-04-09"; any dash. */
const ISO_DAYS = /^(\d{4})-(\d{2})-(\d{2})(?:\s*[–—/-]\s*(?:(?:(\d{4})-)?(\d{2})-)?(\d{2}))?$/;

const utcDay = (y: number, m: number, d: number): Date | null => {
  const at = new Date(Date.UTC(y, m - 1, d));
  return at.getUTCFullYear() === y && at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? at : null;
};

/** The first and last day a `when` written as ISO names (`to` null for one day); null when it names no
 *  real day, or ends before it starts, so its words stand as written. */
export function isoDays(when: string | undefined): { from: Date; to: Date | null } | null {
  const m = when ? ISO_DAYS.exec(when.trim()) : null;
  if (!m) return null;
  const from = utcDay(Number(m[1]), Number(m[2]), Number(m[3]));
  if (!from || m[6] === undefined) return from ? { from, to: null } : null;
  const to = utcDay(Number(m[4] ?? m[1]), Number(m[5] ?? m[2]), Number(m[6]));
  if (!to || to < from) return null;
  return { from, to: to.getTime() === from.getTime() ? null : to };
}

/** Days as the reader's other days are shown ("Apr 7", "Apr 7 – 9", "7–9 أبريل"), by the date written. */
const DAYS: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", timeZone: "UTC" };
const daysText = ({ from, to }: { from: Date; to: Date | null }): string => (to ? dateFormat(DAYS).formatRange(from, to) : dateFormat(DAYS).format(from));

/** When a step happens, in the reader's words: the days it names, a date as a day, a few words as written. */
export const whenOf = (s: TimelineStep): string => {
  const days = isoDays(s.when);
  if (days) return daysText(days);
  return readsAsDate(s) ? day(s.at) : (s.when ?? "");
};

/** Days from today to the day a step names (its UTC date, as a date-only `when` is kept). */
export function daysTo(at: string, now: Date = new Date()): number {
  const d = new Date(at);
  return Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / DAY_MS);
}

/** "in 12 days", "tomorrow", "3 days ago", in the reader's language; "Today" for today. */
const fromToday = (days: number): string => (days === 0 ? t("character.milestone.today") : relativeFormat({ numeric: "auto" }).format(days, "day"));

/** A time of day as a step's `when` writes it ("09:00", "2 pm", "14.30"), for a schedule's column; the
 *  words as written when they name no time. */
const TIME = /\b\d{1,2}(?:[:.]\d{2})?\s?(?:am|pm|a\.m\.|p\.m\.)|\b\d{1,2}[:.]\d{2}\b/i;
export const timeOf = (s: TimelineStep): string => (s.when ? (TIME.exec(s.when)?.[0] ?? whenOf(s)) : "");

const More = ({ value }: { value: TimelineValue }) =>
  value.more ? (
    <p className="lm-from" data-line-first="">
      {t("figures.more", { n: value.more })}
    </p>
  ) : null;

/** A timeline's lines, stepping aside whole at L0 when they do not fit (whole.tsx). */
const useSteps = (value: TimelineValue) => useWhole<HTMLDivElement>(useContext(PartContext)?.panelId, value);

const Done = ({ s }: { s: TimelineStep }) => (s.done ? <small className="lm-l-when"> · {t("figures.steps.done")}</small> : null);

function Plain({ value }: { value: TimelineValue }) {
  const { ref, more } = useSteps(value);
  const now = Date.now();
  // Among dated steps, today stands before the first step still to come; a step dated today is to come
  // (UI night: tonight's dinner stood above "Today", faded as past)
  const ahead = (at: string) => (/^\d{4}-\d{2}-\d{2}(T00:00(:00)?(\.0+)?(Z|\+00:00))?$/.test(at) ? daysTo(at) >= 0 : Date.parse(at) >= now);
  const next = value.dated ? value.steps.findIndex((s) => s.at !== undefined && ahead(s.at)) : -1;
  // steps in order with no when at all keep no column for one
  const undated = !value.steps.some((s) => whenOf(s));
  const items: ReactNode[] = [];
  value.steps.forEach((s, n) => {
    if (n === next && n > 0) {
      items.push(
        <li key="today" className="lm-l-today" data-line-mark="">
          {t("figures.steps.today")}
        </li>,
      );
    }
    const past = value.dated && s.at !== undefined && !ahead(s.at);
    items.push(
      <li key={s.record_id} data-line="" data-done={s.done ? "" : undefined} data-past={past ? "" : undefined}>
        {undated ? null : (
          <span className="lm-l-when" dir="auto">
            {whenOf(s)}
          </span>
        )}
        <span dir="auto">
          {s.text}
          <Done s={s} />
        </span>
      </li>,
    );
  });
  return (
    <div ref={ref} className="lm-l-steps" data-variant="plain">
      <ol data-undated={undated ? "" : undefined}>{items}</ol>
      {more}
      <More value={value} />
    </div>
  );
}

/** A route: legs drawn as a line through its stops, the first and the last stop marked as its ends. */
function Route({ value }: { value: TimelineValue }) {
  const { ref, more } = useSteps(value);
  const last = value.steps.length - 1;
  const now = Date.now();
  return (
    <div ref={ref} className="lm-l-steps lm-l-route" data-variant="route">
      <ol>
        {value.steps.map((s, n) => {
          const past = value.dated && s.at !== undefined && Date.parse(s.at) < now;
          const when = whenOf(s);
          return (
            <li key={s.record_id} data-line="" data-end={n === 0 ? "from" : n === last && !value.more ? "to" : undefined} data-done={s.done ? "" : undefined} data-past={past ? "" : undefined}>
              {when ? (
                <span className="lm-l-when" dir="auto">
                  {when}
                </span>
              ) : null}
              <span dir="auto">
                {s.text}
                <Done s={s} />
              </span>
            </li>
          );
        })}
      </ol>
      {more}
      <More value={value} />
    </div>
  );
}

/** One day by the hour: a time column from each step's `when`, the day named when every step names it. */
function Schedule({ value }: { value: TimelineValue }) {
  const { ref, more } = useSteps(value);
  const days = new Set(value.steps.map((s) => (s.at ? s.at.slice(0, 10) : "")));
  const first = value.steps[0]?.at;
  const oneDay = value.dated && days.size === 1 && first ? day(first) : "";
  return (
    <div ref={ref} className="lm-l-steps lm-l-schedule" data-variant="schedule">
      {oneDay ? <p className="lm-l-day">{t("character.schedule.day", { day: oneDay })}</p> : null}
      <ol>
        {value.steps.map((s) => (
          <li key={s.record_id} data-line="" data-done={s.done ? "" : undefined}>
            <span className="lm-l-time" dir="auto">
              {timeOf(s)}
            </span>
            <span dir="auto">
              {s.text}
              <Done s={s} />
            </span>
          </li>
        ))}
      </ol>
      {more}
      <More value={value} />
    </div>
  );
}

/** Dated markers, each "in N days" when its `when` reads as a date; the next one still to come lit. */
function Milestones({ value }: { value: TimelineValue }) {
  const { ref, more } = useSteps(value);
  const now = new Date();
  // a range counts to its first day
  const days = value.steps.map((s) => {
    const named = isoDays(s.when);
    if (named) return daysTo(named.from.toISOString(), now);
    return s.at && readsAsDate(s) ? daysTo(s.at, now) : null;
  });
  const next = days.findIndex((d) => d !== null && d >= 0);
  return (
    <div ref={ref} className="lm-l-steps lm-l-milestones" data-variant="milestones">
      <ol>
        {value.steps.map((s, n) => {
          const d = days[n] ?? null;
          return (
            <li key={s.record_id} data-line="" data-past={d !== null && d < 0 ? "" : undefined} data-next={n === next ? "" : undefined} data-done={s.done ? "" : undefined}>
              <span className="lm-l-when" dir="auto">
                {whenOf(s)}
              </span>
              <span dir="auto">
                {s.text}
                <Done s={s} />
              </span>
              {d !== null ? <small className="lm-l-rel">{fromToday(d)}</small> : null}
            </li>
          );
        })}
      </ol>
      {more}
      <More value={value} />
    </div>
  );
}

function Steps({ value, variant }: { value: TimelineValue; variant: PartVariant | undefined }) {
  if (variant === "route") return <Route value={value} />;
  if (variant === "schedule") return <Schedule value={value} />;
  if (variant === "milestones") return <Milestones value={value} />;
  return <Plain value={value} />;
}

function TimelineBody({ block, value }: Props) {
  return value?.timeline ? <Steps value={value.timeline} variant={block.variant} /> : null;
}

function TimelineMore({ value }: Props) {
  const tl = value?.timeline;
  if (!tl) return null;
  const n = tl.steps.length + tl.more;
  return <Column lead={t(tl.dated ? "figures.steps.dated" : "figures.steps.listed", { n })} from={fromOf(value)} />;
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
