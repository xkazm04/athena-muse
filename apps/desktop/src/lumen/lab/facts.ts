// What a point knows: its figures, and the sum worked out of them (ADR 0190), in words. The daemon works a sum out on every
// read (`worked`); here nothing is reckoned but the limit itself, from how far the sum is from it. Pure.

import type { Lab, LabPoint } from "../../lib/contract";
import { dateFormat, numberFormat } from "../locale/format";
import { isolated, t } from "../locale/t";
import type { Sign } from "./mind/tree";
import { nameOf } from "./model";

const NB = "\u00a0";
/** As the daemon writes them in texts (lab/sums.py): whole from this many on, two places below. */
const WHOLE_FROM = 100;
const numberOf = (n: number): string => numberFormat({ maximumFractionDigits: Math.abs(n) >= WHOLE_FROM ? 0 : 2 }).format(n);
const amount = (n: number, unit = ""): string => isolated(unit ? `${numberOf(n)}${NB}${unit}` : numberOf(n));
const dayOf = (iso: string): string => dateFormat({ day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const keyOf = (key: string): string => key.replaceAll("_", " ");

export interface Row {
  key: string;
  /** Null: nobody knows it yet. */
  value: string | null;
}
export const figuresOf = (point: LabPoint): Row[] => (point.figures ?? []).map((f) => ({ key: keyOf(f.key), value: f.day ? dayOf(f.day) : f.n === undefined ? null : amount(f.n, f.unit) }));

const TOKEN = /(p_[a-z0-9_]+)(?:\.([a-z][a-z0-9_]*))?|\d+(?:\.\d+)?|[-+*/()]/g;
const SIGNS: Record<string, string> = { "+": " + ", "-": " − ", "*": " × ", "/": " ÷ " };
/** A rule in words: each figure by its own name and that of its point. */
export function ruleWords(lab: Lab, rule: string, own = ""): string {
  let out = "";
  for (const [all, id, key] of rule.matchAll(TOKEN)) {
    if (!id) out += SIGNS[all] ?? (/\d/.test(all) ? numberOf(Number(all)) : all);
    else if (!key) out += t("lab.sum.point", { name: isolated(nameOf(lab, id) ?? t("lab.sum.gone")) });
    else out += id === own ? isolated(keyOf(key)) : t("lab.sum.of", { key: isolated(keyOf(key)), name: isolated(nameOf(lab, id) ?? t("lab.sum.gone")) });
  }
  return out.trim();
}

export interface Limit {
  is: "most" | "least";
  /** What it is, where that is known. */
  value: string;
  /** What it is taken from, when it is no plain number. */
  from: string;
  /** How the sum stands to it. */
  stands: string;
  breaks: boolean;
}
export interface Sum {
  from: string;
  /** Null: it cannot be worked out. */
  comes: string | null;
  limits: Limit[];
  missing: string[];
}

/** What a day more or less makes of a day. */
const daysOn = (iso: string, days: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export function sumOf(lab: Lab, point: LabPoint): Sum | null {
  const { sum, worked = {} } = point;
  if (!sum) return null;
  const { n, day, gap, breaks = false } = worked;
  const limits = (["most", "least"] as const).flatMap((is): Limit[] => {
    const rule = sum[is];
    if (!rule) return [];
    const plain = /^\s*\d+(?:\.\d+)?\s*$/.test(rule);
    const from = plain ? "" : ruleWords(lab, rule, point.id);
    // of two limits the daemon says only how far it is from the least it may come to
    if (gap === undefined || (is === "most" && sum.least)) return [{ is, value: plain ? amount(Number(rule), sum.unit) : "", from, stands: "", breaks: false }];
    const off = (is === "most") === breaks ? -gap : gap;
    const value = day ? dayOf(daysOn(day, off)) : amount(n! + off, sum.unit);
    const far = day ? t("lab.sum.days", { n: gap }) : amount(gap, sum.unit);
    const how = breaks ? (is === "most" ? "over" : "short") : is === "most" ? "left" : "spare";
    return [{ is, value, from, stands: gap ? t(`lab.sum.${how}`, { gap: far }) : t("lab.sum.just"), breaks }];
  });
  return { from: ruleWords(lab, sum.rule, point.id), comes: day ? dayOf(day) : n === undefined ? null : amount(n, sum.unit), limits, missing: (worked.missing ?? []).map(missingWords) };
}

/** What the daemon names is the design's own; why a rule cannot be reckoned it says in English for whoever wrote the rule. */
function missingWords(said: string): string {
  if (/^p_[a-z0-9_]+ is gone$/.test(said)) return t("lab.sum.gone");
  if (["it would be divided by nothing", "a day cannot be multiplied", "a day and that do not add up"].includes(said)) return t("lab.sum.cannot");
  return said;
}

/** What of it waits for the person and so stands on the map: a sum past its limit, and a figure nobody knows yet. */
export function signsOf(lab: Lab): Map<string, Sign> {
  const out = new Map<string, Sign>();
  for (const p of lab.points) {
    const past = p.worked?.breaks ? sumOf(lab, p)?.limits.find((l) => l.breaks) : undefined;
    if (past) out.set(p.id, { how: "past", word: past.stands });
    else if (figuresOf(p).some((f) => f.value === null)) out.set(p.id, { how: "unknown", word: t("lab.figure.unknown") });
  }
  return out;
}
