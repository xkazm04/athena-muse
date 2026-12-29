// What a field of a project's own holds, in the reader's words: a day as a day, a sum with its currency, a yes as
// a yes. What the person chose themselves (a choice, a name) stays as they wrote it.

import type { OwnField, OwnSet, OwnValue, PageRecord } from "../../lib/contract";
import { comma, dateFormat, numberFormat } from "../locale/format";
import { t } from "../locale/t";

/** Monday first: 4 January 2027 is one. */
const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
/** `region`: the country a project is in (`OwnSet.region`). */
const day = (iso: string, opts: Intl.DateTimeFormatOptions, region?: string) => {
  const at = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(at.getTime()) ? iso : dateFormat({ ...opts, timeZone: "UTC" }, undefined, region).format(at);
};

export const dayWords = (iso: string, region?: string) => day(iso, { day: "numeric", month: "long", year: "numeric" }, region);

function rhythm(said: string): string {
  const s = said.trim().toLowerCase();
  if (s === "once") return t("fill.often.once");
  const every = /^every (?:(\d+) )?(day|week|month|year)s?$/.exec(s === "daily" ? "every day" : s);
  if (every) return t(`fill.often.${every[2] as "day" | "week" | "month" | "year"}`, { n: Number(every[1] ?? 1) });
  const on = s.split(/[\s,]+/).map((x) => WEEK.indexOf(x.slice(0, 3)));
  if (!on.length || on.includes(-1)) return said;
  return on.map((n) => day(`2027-01-0${4 + n}`, { weekday: "long" })).join(comma());
}

/** `names`: "kind:key" -> what that record is called, for a link. */
export function valueWords(field: OwnField | OwnValue, v: unknown, names: Readonly<Record<string, string>> = {}, region?: string): string {
  if (Array.isArray(v)) return v.map((x) => valueWords(field, x, names, region)).join(comma());
  if (typeof v === "boolean") return t(v ? "fill.yes" : "fill.no");
  if (typeof v === "number") {
    if (field.type === "money" && field.unit)
      try {
        return numberFormat({ style: "currency", currency: field.unit, minimumFractionDigits: Number.isInteger(v) ? 0 : 2 }).format(v);
      } catch {
        // a unit that is no currency code stands behind its number
      }
    const n = numberFormat({ maximumFractionDigits: 2 }).format(v);
    return field.unit ? t("fill.unit", { value: n, unit: field.unit }) : n;
  }
  const said = String(v ?? "");
  if (field.type === "day") return dayWords(said, region);
  if (field.type === "month") return day(`${said}-01`, { month: "long", year: "numeric" }, region);
  if (field.type === "rhythm") return rhythm(said);
  if (field.type === "link" || field.type === "links") return names[`${"kind" in field ? field.kind : ""}:${said}`] ?? said;
  return said;
}

/** The fields of a record in the order of its kind; of a value, the one thing it holds. */
export function fieldsOf(own: OwnSet, kind: string, key: string): (OwnField | OwnValue)[] {
  if (kind !== "value") return own.kinds.find((k) => k.key === kind)?.fields.filter((f) => !f.retired) ?? [];
  const value = own.values.find((v) => v.key === key);
  return value ? [{ ...value, key: "value" }] : [];
}

export function nameOf(own: OwnSet, record: PageRecord): string {
  if (record.kind === "value") return own.values.find((v) => v.key === record.key)?.label ?? record.key;
  const title = own.kinds.find((k) => k.key === record.kind)?.title;
  return String((title && record.fields[title]) || record.key);
}
