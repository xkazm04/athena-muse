// What the page's words and parts say agrees with its data (UI night, the last critic: figures come from
// the data, never from the model's words). Her words give no row of a table on the page other figures
// than the table holds, and with no estimate no table names one. Pure: NeedStage draws what these answer.

import type { BlockValue, TableValue } from "../../lib/contract";
import { andList } from "../locale/format";
import { t } from "../locale/t";

/** A figure as she writes it: "2", "1.5", "18,000", "18 000"; never a digit inside a word ("A1"). */
const FIGURE = /(?<![\p{L}\d.,])(\d{1,3}(?:[,\u00a0\u202f ]\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?)(?![\p{L}\d])/gu;

const figuresIn = (text: string): number[] =>
  [...text.matchAll(FIGURE)].map((m) => {
    const raw = m[1]!;
    const grouped = /^\d{1,3}(?:[,\u00a0\u202f ]\d{3})+/.test(raw) && !/^\d+,\d{1,2}$/.test(raw);
    return Number(grouped ? raw.replace(/[,\u00a0\u202f ]/g, "") : raw.replace(",", "."));
  });

/** Words of a row's label that name it in a sentence: four letters or more, its unit in brackets left. */
const SKIP = new Set(["with", "from", "that", "this", "your", "their", "into", "over", "under", "about", "each", "when", "what"]);
const namesOf = (label: string): string[] =>
  (label.replace(/\(.*?\)/g, " ").toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter((w) => !SKIP.has(w)).map((w) => w.replace(/s$/, ""));

interface Row {
  label: string;
  names: string[];
  figures: number[];
}

const rowsOf = (tables: readonly TableValue[]): Row[] =>
  tables.flatMap((table) =>
    table.rows.flatMap((row) => {
      const label = row.cells.find((c): c is string => typeof c === "string" && /\p{L}/u.test(c));
      if (!label) return [];
      const figures = row.cells.flatMap((c) => (typeof c === "number" ? [c] : typeof c === "string" ? figuresIn(c) : []));
      return [{ label: label.replace(/\s*\(.*?\)\s*/g, " ").trim(), names: namesOf(label), figures }];
    }),
  );

const named = (sentence: string, row: Row) => row.names.some((n) => new RegExp(`(?<![\\p{L}])${n}`, "iu").test(sentence));

/** Her words without the sentences that give a table's row a figure the table does not hold: the table
 *  wins, and the first such sentence becomes one that says the figures are the table's (the café's
 *  "reorder coffee at about 2 kg", its table 1.5). `dropped` counts the sentences that went. */
export function agreeing(text: string, tables: readonly TableValue[]): { text: string; dropped: number } {
  const rows = rowsOf(tables);
  if (!rows.length || !text.trim()) return { text, dropped: 0 };
  let dropped = 0;
  let pointed = false;
  const wrong: Row[] = [];
  const out = text.split(/(\n\s*\n)/).map((para, i) => {
    if (i % 2) return para; // the blank lines between paragraphs, kept
    const sentences = para.split(/(?<=[.!?؟])\s+/);
    const kept = sentences.filter((s) => {
      const figures = figuresIn(s);
      const of = figures.length ? rows.filter((r) => named(s, r)) : [];
      const held = new Set(of.flatMap((r) => r.figures));
      if (!of.length || figures.every((f) => held.has(f))) return true;
      for (const r of of) if (!wrong.includes(r)) wrong.push(r);
      dropped++;
      return false;
    });
    if (kept.length === sentences.length) return para;
    // the first paragraph that lost a sentence says where its figures are
    const lead = pointed ? [] : [t("once.words.figures", { rows: andList(wrong.map((r) => plain(r.label))) })];
    pointed = true;
    return [...lead, ...kept].join(" ");
  });
  return { text: dropped ? out.join("") : text, dropped };
}

/** A label as it reads inside a sentence: "Coffee" as "coffee", a name or an acronym as written. */
const plain = (label: string) => (/^\p{Lu}[\p{Ll}\s]*$/u.test(label) ? label.toLowerCase() : label);

/** A column head that names the estimate: "In the estimate (CZK)", "Odhad", "التقدير". */
const ESTIMATE_HEAD = /estimat|odhad|تقدير/iu;

/** A table's value without the columns that name an estimate the page does not have: beside "Too few
 *  listings in your district to estimate", the flat's table had said "CZK 8,900,000 in the estimate". */
export function withoutEstimate(value: BlockValue | undefined): BlockValue | undefined {
  const table = value?.table;
  if (!table) return value;
  const keep = table.heads.map((h) => !ESTIMATE_HEAD.test(h));
  if (keep.every(Boolean) || !keep.some(Boolean)) return value;
  const cut = <T,>(xs: readonly T[]) => xs.filter((_, i) => keep[i]);
  return { ...value, table: { ...table, heads: cut(table.heads), columns: cut(table.columns), rows: table.rows.map((r) => ({ ...r, cells: cut(r.cells) })) } };
}
