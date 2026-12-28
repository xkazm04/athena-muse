// A day in somebody's own words: "tomorrow", "next Friday", "14 June", "in two weeks". `sure` is false where people mean
// different days by the same words: then she asks whether it is that one.

import { even, numbersIn } from "./amount";

const DAY_MS = 86_400_000;
const WEEKDAYS: readonly (readonly string[])[] = [
  ["sunday", "sun", "الاحد"],
  ["monday", "mon", "الاثنين"],
  ["tuesday", "tue", "tues", "الثلاثاء"],
  ["wednesday", "wed", "الاربعاء"],
  ["thursday", "thu", "thurs", "الخميس"],
  ["friday", "fri", "الجمعة"],
  ["saturday", "sat", "السبت"],
];
const MONTHS: readonly (readonly string[])[] = [
  ["january", "jan", "يناير"],
  ["february", "feb", "فبراير"],
  ["march", "mar", "مارس"],
  ["april", "apr", "ابريل"],
  ["may", "مايو"],
  ["june", "jun", "يونيو"],
  ["july", "jul", "يوليو"],
  ["august", "aug", "اغسطس"],
  ["september", "sep", "sept", "سبتمبر"],
  ["october", "oct", "اكتوبر"],
  ["november", "nov", "نوفمبر"],
  ["december", "dec", "ديسمبر"],
];

const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const on = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** A day of the calendar, so many days on. */
export const plusDays = (day: string, n: number): string => on(at(day) + n * DAY_MS);
/** The same day so many months on; the last one where a month is shorter. */
export function plusMonths(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return on(Date.UTC(y, m - 1 + n, Math.min(d, last)));
}
export const weekdayOf = (day: string): number => new Date(at(day)).getUTCDay();
/** Today, where the person is. */
export const dayOf = (now: Date): string => `${String(now.getFullYear()).padStart(4, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

function made(y: number, m: number, d: number): string | null {
  const day = new Date(Date.UTC(y, m - 1, d));
  return y > 1000 && day.getUTCMonth() === m - 1 && day.getUTCDate() === d ? on(day.getTime()) : null;
}
/** Without a year it is the next time that this day comes. */
function coming(m: number, d: number, today: string): string | null {
  const y = Number(today.slice(0, 4));
  for (let i = 0; i < 5; i++) {
    const day = made(y + i, m, d);
    if (day && day >= today) return day;
  }
  return null;
}
const full = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
const indexIn = (of: readonly (readonly string[])[], word: string) => of.findIndex((names) => names.includes(word));

export interface DayRead {
  day: string;
  sure: boolean;
}

/** Null: no day, or more than one. */
export function dayIn(text: string, today: string): DayRead | null {
  const t = ` ${even(text).replace(/[,!?;]/g, " ").replace(/\s+/g, " ").trim()} `;
  const yes = (day: string | null, sure = true): DayRead | null => (day ? { day, sure } : null);

  const iso = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(t);
  if (iso) return yes(made(Number(iso[1]), Number(iso[2]), Number(iso[3])));
  const dotted = /(?<!\d)(\d{1,2})([./])\s?(\d{1,2})(?:\2\s?(\d{4}|\d{2})?)?(?!\d)/.exec(t);
  if (dotted) {
    const [, a, mark, b, y] = dotted as unknown as [string, string, string, string, string | undefined];
    // 5/6 is in June or in May, by where somebody learned to write; 14.6. is not
    const swapped = Number(b) > 12;
    const [d, m] = swapped ? [Number(b), Number(a)] : [Number(a), Number(b)];
    return yes(y ? made(full(y), m, d) : coming(m, d, today), mark === "." || Number(a) > 12 || swapped);
  }

  const words = t.replace(/\.(?= )/g, "").trim().split(" ");
  const months = words.flatMap((w, i) => (indexIn(MONTHS, w) >= 0 && !(w === "may" && !/^\d/.test(words[i - 1] ?? "") && !/^\d/.test(words[i + 1] ?? "") && words[i - 1] !== "of" && words[i - 1] !== "in") ? [i] : []));
  if (months.length > 1) return null;
  if (months.length) {
    const i = months[0]!;
    const m = indexIn(MONTHS, words[i]!) + 1;
    const near = [words[i - 1], words[i - 1] === "of" ? words[i - 2] : "", words[i + 1]].map((w) => /^(\d{1,2})(?:st|nd|rd|th)?$/.exec(w ?? "")?.[1]).find(Boolean);
    const year = words.find((w) => /^(?:19|20)\d\d$/.test(w));
    if (!near) return year ? yes(made(Number(year), m, 1), false) : yes(coming(m, 1, today), false);
    return yes(year ? made(Number(year), m, Number(near)) : coming(m, Number(near), today));
  }

  if (/ (?:day after tomorrow|بعد غد|بعد الغد) /.test(t)) return yes(plusDays(today, 2));
  if (/ (?:tomorrow|غدا|بكرة) /.test(t)) return yes(plusDays(today, 1));
  if (/ (?:today|tonight|now|اليوم|الليلة) /.test(t) && !/ (?:from|week) /.test(t)) return yes(today);

  const n = numbersIn(/ (?:a|an) (?:day|week|month|year) /.test(t) ? t.replace(/ an? (?=(?:day|week|month|year) )/, " 1 ") : t)[0];
  const span = / (days?|weeks?|months?|years?|ايام|يوما?|اسابيع|اسبوع|اسبوعين|اشهر|شهر|شهرين) /.exec(t)?.[1];
  if (span && / (?:in|from|within|بعد|خلال) /.test(t)) {
    const twice = /ين$/.test(span) ? 2 : (n ?? (/^(?:اسبوع|شهر|يوم)/.test(span) ? 1 : undefined));
    if (twice === undefined || !Number.isInteger(twice)) return null;
    if (/^(?:day|اي|يو)/.test(span)) return yes(plusDays(today, twice));
    if (/^(?:week|اس)/.test(span)) return yes(plusDays(today, 7 * twice));
    return yes(plusMonths(today, /^year/.test(span) ? 12 * twice : twice));
  }
  if (/ (?:the )?end of (?:the|this) month | نهاية الشهر /.test(t)) return yes(plusDays(`${plusMonths(`${today.slice(0, 7)}-01`, 1)}`, -1));
  if (/ (?:the )?end of (?:the|this) year | نهاية السنة | نهاية العام /.test(t)) return yes(`${today.slice(0, 4)}-12-31`);
  if (/ next month | الشهر (?:القادم|المقبل) /.test(t)) return yes(plusMonths(today, 1), false);

  const days = words.filter((w) => indexIn(WEEKDAYS, w) >= 0 && !(w === "sun" || w === "sat") || (words.length < 3 && indexIn(WEEKDAYS, w) >= 0));
  if (days.length === 1) {
    const away = (indexIn(WEEKDAYS, days[0]!) - weekdayOf(today) + 7) % 7 || 7;
    // "next Friday" on a Monday is this week's for one person, and the week after for another
    return yes(plusDays(today, away), !/ (?:next|القادم|المقبل) /.test(t));
  }
  if (days.length > 1) return null;
  if (/ next week | الاسبوع (?:القادم|المقبل) /.test(t)) return yes(plusDays(today, 7), false);
  const only = / the (\d{1,2})(?:st|nd|rd|th) | (\d{1,2})(?:st|nd|rd|th) /.exec(t);
  if (only) {
    const d = Number(only[1] ?? only[2]);
    const month = `${today.slice(0, 7)}-01`;
    for (let i = 0; i < 3; i++) {
      const [y, m] = plusMonths(month, i).split("-").map(Number) as [number, number];
      const day = made(y, m, d);
      if (day && day >= today) return yes(day);
    }
  }
  return null;
}
