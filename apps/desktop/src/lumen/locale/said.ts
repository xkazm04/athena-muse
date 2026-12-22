// The daemon's words, worded by the window (the decision "The daemon's words travel as codes",
// docs/features/arabic.md). A field the daemon writes for the window carries its English and, beside it,
// a phrase (`{code, values}`) named for it with `_code` and in its shape. A code the catalog knows is
// worded through `t()` (its key is `codes.<code>`, in en.codes.ts and ar.codes.ts), its values formatted
// here with format.ts; one it does not know shows the daemon's English, kept in its own direction. Her
// replies and anything else a model or a person wrote have no code and read as they were written.

import type { Phrase, PhraseValue } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { en, type MessageKey } from "./en";
import { comma, dateFormat, usdOf } from "./format";
import { isolated, t, type Vars } from "./t";

/** The catalog key a code is worded by. */
export const keyOf = (code: string): string => `codes.${code}`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ONLY = /^\{(\w+)\}$/;

const isPhrase = (v: unknown): v is Phrase => !!v && typeof v === "object" && !Array.isArray(v) && typeof (v as Phrase).code === "string";

/** Whether the catalog knows a phrase's code and every code inside its values. */
export function knows(p: Phrase): boolean {
  if (!(keyOf(p.code) in en)) return false;
  for (const v of Object.values(p.values ?? {})) {
    const items = Array.isArray(v) ? v : [v];
    for (const item of items) if (isPhrase(item) && !knows(item)) return false;
  }
  return true;
}

/** A day as the reader's locale writes it ("Mar 1, 2026", "1 مارس 2026"), read at UTC so it never moves. */
function dayOf(iso: string): string {
  return dateFormat({
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}

/** A value as the slot reads it: a number stays a number (`t()` formats it, and `n` chooses the plural). */
function valueOf(name: string, v: PhraseValue): string | number {
  if (typeof v === "number") return name === "usd" || name.endsWith("_usd") ? usdOf(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v;
  if (typeof v === "string") return DAY.test(v) ? dayOf(v) : v;
  if (Array.isArray(v)) return v.map((item) => (typeof item === "string" ? item : wordOf(item))).join(name === "sentences" ? " " : comma());
  return wordOf(v);
}

/** A known phrase in the reader's words. */
function wordOf(p: Phrase): string {
  // A code that only joins its parts ("{items}", "{sentences}") is its parts, worded in the reader's
  // own words already, so they need no isolate around them.
  const whole = ONLY.exec(String((en as Record<string, unknown>)[keyOf(p.code)] ?? ""));
  const part = whole ? p.values[whole[1]!] : undefined;
  if (part !== undefined && (Array.isArray(part) || isPhrase(part))) return String(valueOf(whole![1]!, part));
  const vars: Vars = {};
  for (const [name, v] of Object.entries(p.values ?? {})) vars[name] = valueOf(name, v);
  return t(keyOf(p.code) as MessageKey, vars);
}

/** The words for a field: its phrase worded when the catalog knows it, else the daemon's English, kept in
 *  its own direction inside the reader's line. */
export function said(english: string, phrase?: Phrase | null): string {
  if (phrase && isPhrase(phrase) && knows(phrase)) return wordOf(phrase);
  return english ? isolated(english) : english;
}

/** A field and its code, in the field's shape: a string, a list of strings, or a map of strings. */
function mirror(field: unknown, code: unknown): unknown {
  if (typeof field === "string") return isPhrase(code) ? said(field, code) : field;
  if (Array.isArray(field)) return Array.isArray(code) && code.length === field.length ? field.map((f, i) => mirror(f, code[i])) : field;
  if (field && typeof field === "object" && code && typeof code === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(field)) out[k] = k in code ? mirror(v, (code as Record<string, unknown>)[k]) : v;
    return out;
  }
  return field;
}

/**
 * A daemon answer with every field that has a code beside it in the reader's words, at any depth; the
 * answer itself is left as it came. Call it where a view reads the answer, as it renders, so a change of
 * language words it again.
 */
export function worded<T>(answer: T): T {
  if (Array.isArray(answer)) return answer.map((a) => worded(a)) as T;
  if (!answer || typeof answer !== "object") return answer;
  const src = answer as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) out[k] = k.endsWith("_code") ? v : worded(v);
  for (const k of Object.keys(src)) {
    if (!k.endsWith("_code")) continue;
    const field = k.slice(0, -"_code".length);
    if (field in src) out[field] = mirror(src[field], src[k]);
  }
  return out as T;
}

/** A signature card's title in the reader's words: its code worded, else the label as filed. */
export function titleOf(card: { label: string; label_code?: Phrase }): string {
  return said(card.label, card.label_code);
}

/** The action a card signs, by its name in the registry (`action.<name>`), else the name itself. */
export function actionName(action: string): string {
  return said(action, { code: `action.${action}`, values: {} });
}

/**
 * A refusal in the reader's words: its code worded, else the daemon's reason in its own direction, else
 * `fallback`. A daemon that did not answer at all is said in the window's own words.
 */
export function refusal(e: unknown, fallback: string): string {
  if (!(e instanceof DaemonError)) return fallback;
  if (e.status === 0) return t("locale.unreachable");
  return e.reason ? said(e.reason, e.code) : fallback;
}
