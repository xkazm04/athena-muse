// The locale layer (ADR 0087): every word Lumen shows goes through `t(key, vars)`, so a second language
// is a catalog, not a pass over each component. English is the catalog every key must have; another
// locale may leave a key out and reads the English until it is translated. A plural entry is chosen with
// the locale's own rules (Arabic has six forms; English two), from the `n` var.

import { useSyncExternalStore } from "react";
import { bringCatalog, CATALOGS } from "./catalogs";
import { en, type MessageKey } from "./en";
import { kept } from "./kept";

export type { MessageKey } from "./en";

/** The locales the app knows. Arabic is a draft for a native speaker to review (ADR 0089); a key it lacks reads English. */
export type Locale = "en" | "ar";
export const LOCALES: readonly Locale[] = ["en", "ar"];
export const DEFAULT_LOCALE: Locale = "en";

/** One message: plain words, or one form per plural category ("other" always). */
export type Plural = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
export type Message = string | Plural;
export type Catalog = Partial<Record<MessageKey, Message>>;
export type Vars = Record<string, string | number>;

/** Right-to-left for the scripts that read that way. */
export function dirOf(locale: Locale): "ltr" | "rtl" {
  return locale === "ar" ? "rtl" : "ltr";
}

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

let current: Locale = DEFAULT_LOCALE;
/** What was asked for last: a language that is still being read takes over when it is there, if it is still wanted. */
let asked: Locale = DEFAULT_LOCALE;
const listeners = new Set<() => void>();

export function getLocale(): Locale {
  return current;
}

/** Sets the locale for every later `t()` and re-renders whatever reads `useLocale()`: at once where its words
 *  are here, else when they are, the window meanwhile whole in the language it has. */
export function setLocale(locale: Locale): void {
  asked = locale;
  if (!CATALOGS[locale]) {
    bringCatalog(locale).then(
      () => asked === locale && setLocale(locale),
      () => undefined,
    );
    return;
  }
  if (locale === current) return;
  current = locale;
  for (const l of listeners) l();
}

/** The locale, re-read when it changes. */
export function useLocale(): Locale {
  return useSyncExternalStore(
    (on) => {
      listeners.add(on);
      return () => listeners.delete(on);
    },
    getLocale,
    getLocale,
  );
}

/** `lang` and `dir` on the root, from the locale: the whole window follows, Lumen and the older pages. */
export function applyLocale(locale: Locale, root: HTMLElement | null = typeof document === "undefined" ? null : document.documentElement): void {
  if (!root) return;
  if (!CATALOGS[locale]) {
    bringCatalog(locale).then(
      () => asked === locale && applyLocale(locale, root),
      () => undefined,
    );
    return;
  }
  root.setAttribute("lang", locale);
  root.setAttribute("dir", dirOf(locale));
}

const pluralOf = (locale: Locale, n: number): Intl.LDMLPluralRule => kept(Intl.PluralRules, locale).select(n);

/**
 * The Intl tag for a locale (ADR 0089): Arabic is set with Western digits and the Gregorian calendar, as
 * the UAE's signs and documents are; `ar` alone would write Arabic-Indic digits. Every Intl formatter
 * under src/lumen reads it, through `locale/format.ts`.
 */
export function intlLocale(locale: Locale = current): string {
  return locale === "ar" ? "ar-u-ca-gregory-nu-latn" : locale;
}

/**
 * The `dir` for words that may be the daemon's or a person's rather than the reader's own (a reason, a
 * name, a note): "auto" when they hold no Arabic letter, so an English line reads left to right inside an
 * Arabic page with its full stop where it belongs; undefined for Arabic, which keeps the page's direction.
 */
export const wordsDir = (text: string | null | undefined): "auto" | undefined => (text && !/[\u0600-\u06FF]/.test(text) ? "auto" : undefined);

/** First-strong isolate and its pop (Unicode bidi, FSI and PDI): invisible, they keep a slot's direction its own. */
export const ISOLATE = ["\u2068", "\u2069"] as const;

/** Its sibling for words that are known to read right to left. */
export const RLI = "\u2067";
const PART = /[\u2066-\u2068][^\u2066-\u2069]*\u2069/g;

/** Words in their own direction inside a sentence that reads right to left. First-strong does not look into an isolate:
 *  a line put together out of isolated parts alone ("Tuesday", "4 PM") would show it no letter and read left to right,
 *  the hour before the day. Only this layer isolates, so such a line is the reader's own. */
function isolate(text: string): string {
  let [bare, before] = [text, ""];
  while (bare !== before) [before, bare] = [bare, bare.replace(PART, "")];
  const own = bare !== text && !/\p{L}/u.test(bare);
  return `${own ? RLI : ISOLATE[0]}${text}${ISOLATE[1]}`;
}

/** Words joined into a line of the reader's own (" · reason"), kept in their own direction under a
 *  right-to-left locale, as a slot is; as they are otherwise, so one text node still reads whole. */
export const isolated = (text: string): string => (dirOf(getLocale()) === "rtl" ? isolate(text) : text);
/** A slot with a letter in it, or a sum ("$0.02"); a figure already written as text ("3.5", "1,250") needs no isolate. */
const WHOLE = /\p{L}|^\p{Sc}/u;
/** A sum in a sentence of the catalog. After an Arabic letter its sign would stand behind the figure. */
const SUM = /\$\d+(?:[.,]\d+)*/g;

/**
 * Fills `{name}` slots. Under a right-to-left locale a slot with words in it is isolated (ADR 0089), as Fluent does:
 * an English name in an Arabic sentence keeps its own order, and its stops and brackets stay with it
 * instead of jumping to the sentence's other end. So does a sum of money, in a slot or in the sentence itself.
 */
function fill(message: string, vars: Vars | undefined, locale: Locale): string {
  const rtl = dirOf(locale) === "rtl";
  const text = rtl ? message.replace(SUM, `${ISOLATE[0]}$&${ISOLATE[1]}`) : message;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const v = vars[name];
    if (v === undefined) return whole;
    if (typeof v === "number") return kept(Intl.NumberFormat, intlLocale(locale)).format(v);
    return rtl && WHOLE.test(v) ? isolate(v) : v;
  });
}

/** The words for `key` in the current locale (English where it has none), with `{name}` slots filled. */
export function t(key: MessageKey, vars?: Vars): string {
  return translate(current, key, vars);
}

/** `t` for a named locale; the catalog test and the setup's Arabic-beside-English read it. */
export function translate(locale: Locale, key: MessageKey, vars?: Vars): string {
  const msg: Message | undefined = CATALOGS[locale]?.[key] ?? en[key];
  if (msg === undefined) return key;
  if (typeof msg === "string") return fill(msg, vars, locale);
  const n = Number(vars?.n ?? 0);
  const form = msg[pluralOf(locale, n)] ?? msg.other;
  return fill(form, vars, locale);
}

/** For tests: a catalog for a locale, replacing what it held. */
export function swapCatalogForTest(locale: Locale, catalog: Catalog): () => void {
  const before = CATALOGS[locale]!;
  CATALOGS[locale] = catalog;
  return () => {
    CATALOGS[locale] = before;
  };
}
