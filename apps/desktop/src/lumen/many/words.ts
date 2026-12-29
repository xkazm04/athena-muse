// A project of the list in words: what its files are, the sign a guess rests on, and when something last
// happened in it.

import type { ManyGroup, ManyLeft, ManyMadeOf, ManyProject } from "../../lib/contract";
import { comma, dateFormat } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import { ago } from "../places/load";

export const GROUPS: readonly ManyGroup[] = ["going", "asleep", "done"];

const MADE: readonly [keyof ManyMadeOf, MessageKey][] = [
  ["texts", "many.made.texts"],
  ["tables", "many.made.tables"],
  ["slides", "many.made.slides"],
  ["pictures", "many.made.pictures"],
  ["code", "many.made.code"],
];

/** "11 texts, 1 picture. Newest: Chapter 11.docx": the two kinds there are most of. */
function madeOf(p: ManyProject): string {
  const of = p.made_of;
  if (!of) return "";
  const most = MADE.filter(([k]) => of[k]).sort((a, b) => of[b[0]] - of[a[0]]).slice(0, 2);
  const what = most.map(([k, words]) => t(words, { n: of[k] })).join(comma());
  return p.newest ? t("many.made.newest", { what, name: p.newest }) : what;
}

/** What it is: its own words, else what its files are. */
export const whatOf = (p: ManyProject): string => p.line ?? madeOf(p);

/** What a guess that it is finished rests on; "" when it is none. */
export function signOf(p: ManyProject): string {
  if (p.by !== "guess" || !p.sign) return "";
  if (p.sign === "file") return t("many.sign.file", { name: p.newest ?? "" });
  return t(p.sign === "readme" ? "many.sign.readme" : "many.sign.version");
}

/** "2 days ago", "9 Dec", and with its year once that is another one: "Jun 2024". */
export function whenOf(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  if (at.getFullYear() === now.getFullYear() || now.getTime() - at.getTime() < 7 * 86_400_000) return ago(iso, now);
  return dateFormat({ month: "short", year: "numeric" }).format(at);
}

/** "comes again in March"; "" where its days do not show that, and while it does not rest. */
export const againOf = (of: { group: ManyGroup; again?: number }): string =>
  of.group === "asleep" && of.again ? t("many.season", { month: dateFormat({ month: "long" }).format(new Date(2000, of.again - 1, 1)) }) : "";

/** Left out, and not to be taken in: a link leads elsewhere, and what holds keys stays shut. */
export const mayTake = (left: ManyLeft): boolean => left.kind !== "elsewhere" && left.kind !== "private";

/** The last part of a folder's path. */
export const lastOf = (path: string): string => path.split(/[\\/]+/).filter(Boolean).pop() ?? path;
