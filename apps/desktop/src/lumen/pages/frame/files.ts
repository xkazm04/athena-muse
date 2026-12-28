// A calendar and a table as files. The page gives days and rows; the frame writes them, so every page's file opens
// everywhere and nothing in it is a formula.

import type { DayOut } from "./line";

const pad = (n: number) => String(n).padStart(2, "0");
const bare = (day: string) => day.replaceAll("-", "");

/** No line longer than 75 bytes, and no letter cut in two (RFC 5545, 3.1). */
function fold(line: string): string {
  const out: string[] = [];
  let cur = "", size = 0;
  const bytes = new TextEncoder();
  for (const ch of line) {
    const n = bytes.encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur);
      [cur, size] = ["", 0];
    }
    cur += ch;
    size += n;
  }
  return [...out, cur].join("\r\n ");
}

const escaped = (text: string) => text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");

/** The days as a calendar file. A time is the clock on the wall wherever it is read; a day without one is a whole day. */
/** The words of a sheet a page drew, line by line, taken out of what would really leave. */
export function wordsOf(sheet: string): string {
  const said = (n: Node): string => {
    if (n instanceof Text) return n.data.replace(/\s+/g, " ");
    if (!(n instanceof Element) || /^(script|style|template)$/i.test(n.tagName)) return "";
    const inside = [...n.childNodes].map(said).join("");
    return /^(td|th)$/i.test(n.tagName) ? `${inside}\t` : /^(span|b|i|em|strong|small|a|sup|sub|time|bdi)$/i.test(n.tagName) ? ` ${inside}` : `\n${inside}\n`;
  };
  return said(new DOMParser().parseFromString(sheet, "text/html").body).replace(/[ \t]*\n[\n \t]*/g, "\n").replace(/ {2,}/g, " ").replace(/ ?\t ?/g, "  ").trim();
}

export function calendarFile(days: readonly DayOut[], made: Date = new Date(), uid: () => string = () => crypto.randomUUID()): string {
  const stamp = `${made.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
  const next = (day: string, minutes: number) => new Date(Date.parse(`${day}T00:00:00Z`) + minutes * 60_000);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Athena//Page//EN", "CALSCALE:GREGORIAN"];
  for (const d of days) {
    lines.push("BEGIN:VEVENT", `UID:${uid()}@athena`, `DTSTAMP:${stamp}`);
    if (d.time) {
      const [h, m] = d.time.split(":").map(Number) as [number, number];
      const end = next(d.day, h * 60 + m + (d.minutes ?? 60));
      lines.push(`DTSTART:${bare(d.day)}T${pad(h)}${pad(m)}00`, `DTEND:${bare(end.toISOString().slice(0, 10))}T${pad(end.getUTCHours())}${pad(end.getUTCMinutes())}00`);
    } else lines.push(`DTSTART;VALUE=DATE:${bare(d.day)}`, `DTEND;VALUE=DATE:${bare(next(d.day, 1440).toISOString().slice(0, 10))}`);
    lines.push(`SUMMARY:${escaped(d.title)}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

/** The rows as a table file, for the spreadsheet of whoever writes 1{point}5. A name that starts like a formula is words. */
export function tableFile(head: readonly string[], rows: readonly (string | number)[][], point = "."): string {
  const between = point === "," ? ";" : ",";
  const cell = (c: string | number) => {
    if (typeof c === "number") return String(c).replace(".", point);
    const safe = /^[\s]*[=+\-@\t\r]/.test(c) && !/^\s*[+-]?[\d.,\s]+$/.test(c) ? `'${c}` : c;
    return /["\r\n;,]|^\s|\s$/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return `\ufeff${[head, ...rows].map((l) => l.map(cell).join(between)).join("\r\n")}\r\n`;
}
