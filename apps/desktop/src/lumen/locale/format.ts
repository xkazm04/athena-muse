// Numbers, money, dates and times in the reader's locale, through one place (ADR 0089). Arabic is set with
// Western digits (0-9) and the Gregorian calendar, as signs and documents in the UAE are: `ar` alone would
// write Arabic-Indic digits, so every Intl formatter under src/lumen comes from here (the formatter gate
// holds this).

import { getLocale, intlLocale, type Locale } from "./t";

export { intlLocale };

/** A number formatter for the reader's locale. */
export function numberFormat(opts?: Intl.NumberFormatOptions, locale?: Locale): Intl.NumberFormat {
  return new Intl.NumberFormat(intlLocale(locale), opts);
}

/** A date and time formatter for the reader's locale. */
export function dateFormat(opts?: Intl.DateTimeFormatOptions, locale?: Locale): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(intlLocale(locale), opts);
}

/** A relative-time formatter for the reader's locale ("3 hours ago", "قبل 3 ساعات"). */
export function relativeFormat(opts?: Intl.RelativeTimeFormatOptions, locale?: Locale): Intl.RelativeTimeFormat {
  return new Intl.RelativeTimeFormat(intlLocale(locale), opts);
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
  return dollarsOf(new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", ...opts }).format(n));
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
  return new Intl.ListFormat(intlLocale(), { type: "conjunction" }).format(items);
}
