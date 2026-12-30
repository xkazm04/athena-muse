// The page she writes when the person asks for it (ADR 0203), as the window sets it: a step apart from its day, a sum's
// figures apart from its words, and all of it as plain Markdown. Pure.

import { LAB_LOOSE, type Lab, type LabSheet } from "../../lib/contract";
import { dateFormat, heldTogether } from "../locale/format";
import { getLocale } from "../locale/t";

/** Whether there is a page, or anything she could write one from. */
export const hasPage = (lab: Lab): boolean => !!lab.sheet || lab.areas.some((a) => a.id !== LAB_LOOSE);

/** The names of the months in the reader's language and in English: the page is in the language of the design. */
function months(): string {
  const names = [undefined, "en" as const].flatMap((locale) =>
    (["long", "short"] as const).flatMap((month) => Array.from({ length: 12 }, (_, m) => dateFormat({ month, timeZone: "UTC" }, locale).format(Date.UTC(2027, m, 15)))),
  );
  return [...new Set(names)].map((n) => n.replace(/[.\\]/g, "")).sort((a, b) => b.length - a.length).join("|");
}
const DAYS: Record<string, RegExp> = {};
/** "4 January 2027", "By 4 January", "January 4, 2027", "4. 1. 2027": with a year any word may be the month. */
const dayFirst = (): RegExp =>
  (DAYS[getLocale()] ??= new RegExp(
    String.raw`^((?:\p{L}+\s+){0,2}(?:\d{1,2}(?:\.|st|nd|rd|th)?\s+(?:(?:${months()})(?!\p{L})\.?(?:,?\s+\d{4})?|\p{L}{3,}\s+\d{4})|(?:${months()})\s+\d{1,2}(?!\d)(?:,?\s+\d{4})?|\d{1,2}\.\s?\d{1,2}\.(?:\s?\d{4})?))[,،:]?\s+(?=\S)`,
    "iu",
  ));
/** Letters a day before a colon has at most. */
const DAY = 40;

/** A step in two: the day by which it is done, and what is done. No day when the line does not begin with one. */
export function stepOf(line: string): { day: string; does: string } {
  const colon = /^([^:]+):\s+(?=\S)/u.exec(line);
  // before a colon it is the day in whatever words: "Tomorrow", "In the week of 4 January"
  if (colon && colon[1]!.length <= DAY && (/\d/.test(colon[1]!) || !/\s/.test(colon[1]!.trim()))) return { day: colon[1]!.trim(), does: line.slice(colon[0].length) };
  const day = dayFirst().exec(line);
  if (!day) return { day: "", does: line };
  const does = line.slice(day[0].length);
  return { day: day[1]!, does: does.charAt(0).toLocaleUpperCase() + does.slice(1) };
}

const FIGURE = /\p{Sc}?\d[\d.,]*(?:[\u00a0\u202f ]\d{3}(?!\d))*(?:\u00a0\p{L}+|\s?\p{Sc}|\s?%)?/gu;
/** A line with its figures apart, each with its unit. */
export function figuresIn(line: string): { words: string; figure: boolean }[] {
  const text = heldTogether(line);
  const out: { words: string; figure: boolean }[] = [];
  let at = 0;
  for (const m of text.matchAll(FIGURE)) {
    // the stop of the sentence is not the figure's
    const words = m[0].replace(/[.,]+$/, "");
    if (m.index > at) out.push({ words: text.slice(at, m.index), figure: false });
    out.push({ words, figure: true });
    at = m.index + words.length;
  }
  if (at < text.length) out.push({ words: text.slice(at), figure: false });
  return out;
}

/** All of it as plain Markdown, in her words. */
export const markdownOf = (name: string, sheet: LabSheet): string =>
  [`# ${name}`, sheet.first, ...sheet.parts.flatMap((p) => [`## ${p.name}`, p.lines.map((line, i) => (p.kind === "steps" ? `${i + 1}. ${line}` : `- ${line}`)).join("\n")])].join("\n\n") + "\n";
