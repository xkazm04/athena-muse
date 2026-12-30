// Numbers, money, dates and times in the reader's locale, through one place (ADR 0089). Arabic is set with
// Western digits (0-9) and the Gregorian calendar, as signs and documents in the UAE are: `ar` alone would
// write Arabic-Indic digits, so every Intl formatter under src/lumen comes from here (the formatter gate
// holds this).

import { kept } from "./kept";
import { getLocale, intlLocale, type Locale } from "./t";

export { intlLocale };

/** Sorts what has a name as a list is read, "2" before "10". */
export const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name, intlLocale(), { numeric: true, sensitivity: "base" });

/** A number formatter for the reader's locale. */
export function numberFormat(opts?: Intl.NumberFormatOptions, locale?: Locale): Intl.NumberFormat {
  return kept(Intl.NumberFormat, intlLocale(locale), opts);
}

/** A date and time formatter for the reader's locale. */
export function dateFormat(opts?: Intl.DateTimeFormatOptions, locale?: Locale, region?: string): Intl.DateTimeFormat {
  const tag = intlLocale(locale);
  // the months of the Levant are not those of Egypt; English and the rest keep the reader's own way
  return kept(Intl.DateTimeFormat, region && tag.startsWith("ar-u") ? tag.replace("ar", `ar-${region.slice(0, 2)}`) : tag, opts);
}

/** A relative-time formatter for the reader's locale ("3 hours ago", "قبل 3 ساعات"). */
export function relativeFormat(opts?: Intl.RelativeTimeFormatOptions, locale?: Locale): Intl.RelativeTimeFormat {
  return kept(Intl.RelativeTimeFormat, intlLocale(locale), opts);
}

/**
 * US dollars as the daemon priced them: "$1,234.50" in every locale. Arabic's own currency pattern
 * ("1,234.50 US$") lays out as "$US 1,234.50" inside a right-to-left line, so the sign and the figure
 * are set as one left-to-right unit there (LRI and PDI, invisible).
 */
export function dollarsOf(text: string): string {
  return getLocale() === "ar" ? `\u2066${text}\u2069` : text;
}

/** A sum in US dollars with Western digits ("$0.0012", "$2.50"), as one unit under Arabic (`dollarsOf`). */
export function usdOf(n: number, opts: Intl.NumberFormatOptions = {}): string {
  return dollarsOf(kept(Intl.NumberFormat, "en-US", { style: "currency", currency: "USD", ...opts }).format(n));
}

/** A sum a person sets, as people write it: "$20", and "$12.50" when it has cents. */
export function wholeUsdOf(n: number): string {
  return usdOf(n, Number.isInteger(n) ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {});
}

/** A stamp as a date and a time ("22 Dec 2026, 14:02"); empty when it cannot be read. */
export function stampOf(at: string | number | Date, opts: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" }): string {
  const d = at instanceof Date ? at : new Date(at);
  return Number.isNaN(d.getTime()) ? "" : dateFormat(opts).format(d);
}

/** A time of day ("14:02"); empty when it cannot be read. */
export function clockOf(at: string | number | Date): string {
  return stampOf(at, { hour: "2-digit", minute: "2-digit" });
}

/** A length of time in hours and minutes ("6 hr 58 min", "45 min"; in Arabic "6 س 58 د"). */
export function lengthOf(minutes: number): string {
  const part = (n: number, unit: string) => numberFormat({ style: "unit", unit, unitDisplay: "short" }).format(n);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? part(hours, "hour") : "", rest || !hours ? part(rest, "minute") : ""].filter(Boolean).join(" ");
}

/** The comma that separates a list's items: ", " in English, "، " in Arabic. */
export function comma(): string {
  return getLocale() === "ar" ? "، " : ", ";
}

/** The semicolon that separates longer items: "; " in English, "؛ " in Arabic. */
export function semicolon(): string {
  return getLocale() === "ar" ? "؛ " : "; ";
}

/** Items joined with "and" as the locale joins them ("a, b and c"; in Arabic "أ وب وج"). */
export function andList(items: readonly string[]): string {
  return kept(Intl.ListFormat, intlLocale(), { type: "conjunction" }).format(items);
}

const NB = "\u00a0";
const UNIT = String.raw`m²|m³|m2|km²|km|cm|mm|m|kg|mg|g|ml|l|L|kWh|°C|%|h|min`;
const MONEY = String.raw`€|\$|£|¥|CZK|EUR|USD|GBP|JPY|Kč`;
const MONTH = String.raw`January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec`;
const HELD: readonly [RegExp, string][] = [
  [new RegExp(String.raw`(\d)[ \t](${UNIT})(?![\p{L}\d])`, "gu"), `$1${NB}$2`],
  [new RegExp(String.raw`(^|[^\p{L}])(${MONEY})[ \t](?=\d)`, "gu"), `$1$2${NB}`],
  [new RegExp(String.raw`(\d)[ \t](${MONEY})(?![\p{L}])`, "gu"), `$1${NB}$2`],
  [new RegExp(String.raw`(?<![\d.,])(\d{1,2})[ \t](${MONTH})(?![\p{L}])`, "gu"), `$1${NB}$2`],
  [new RegExp(String.raw`(?<![\p{L}])(${MONTH})[ \t](\d{1,2})(?![\d])`, "gu"), `$1${NB}$2`],
];

/** Words laid out on the page with a number and its unit, a currency and its amount, and a day and its
 *  month joined by a no-break space, so a line never breaks between them (UI night: the flat's title broke
 *  "54 / m²"). The words are otherwise as written. */
export function heldTogether(text: string): string {
  return HELD.reduce((out, [rx, to]) => out.replace(rx, to), text);
}

/** What stands between whole and part of a number where the person lives ("CZ": a comma), whatever language they read:
 *  their spreadsheet goes by it. A point where the region is not known. */
export function decimalMark(region: string | undefined): string {
  if (!region) return ".";
  const there = new Intl.Locale(`und-${region}`).maximize();
  return new Intl.NumberFormat(`${there.language}-${region}-u-nu-latn`).formatToParts(1.5).find((p) => p.type === "decimal")?.value ?? ".";
}

/** Every word a currency is called by in these languages: its name, its sign, its code; in small letters. */
export function currencyNames(currency: string, languages: readonly string[]): string[] {
  return languages.flatMap((tag) => (["name", "narrowSymbol", "code"] as const).flatMap((currencyDisplay) =>
    new Intl.NumberFormat(tag, { style: "currency", currency, currencyDisplay }).formatToParts(2).filter((p) => p.type === "currency").flatMap((p) => p.value.toLowerCase().split(/\s+/))));
}
