// @vitest-environment node
// Numbers, money, dates and times under src/lumen go through the locale layer (ADR 0089), so Arabic is
// always set with Western digits: `Intl.NumberFormat("ar")` or `toLocaleString()` on an Arabic system
// would write Arabic-Indic digits. This reads every .ts and .tsx under src/lumen/ and fails on a
// formatter made anywhere but locale/format.ts and locale/t.ts, and on a list joined with an English
// comma where the reader sees it.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { andList, clockOf, comma, dateFormat, numberFormat, relativeFormat, semicolon, stampOf, usdOf } from "../locale/format";
import { setLocale } from "../locale/t";

const lumen = fileURLToPath(new URL("..", import.meta.url));

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.tsx?$/.test(name) && !name.includes(".test.") ? [p] : [];
  });
}

const OWNERS = new Set(["locale/format.ts", "locale/t.ts"]);
const files = walk(lumen)
  .map((p) => ({ name: relative(lumen, p).split(sep).join("/"), src: readFileSync(p, "utf8") }))
  .filter((f) => !OWNERS.has(f.name) && !f.name.includes("/testing/"));

const FORMATTER = /new Intl\.(NumberFormat|DateTimeFormat|RelativeTimeFormat|ListFormat)\b|\.toLocale(String|DateString|TimeString)\(/;
const ENGLISH_COMMA = /\.join\(", "\)|\.join\("; "\)/;

describe("Lumen's numbers and dates", () => {
  it("are formatted only through the locale layer", () => {
    const found = files.flatMap((f) => f.src.split("\n").flatMap((line, i) => (FORMATTER.test(line) ? [`${f.name}:${i + 1}: ${line.trim()}`] : [])));
    expect(found).toEqual([]);
  });

  it("join a shown list with the locale's comma", () => {
    // the question box's references are sent to Athena, not shown: they keep the plain comma
    const found = files
      .filter((f) => f.name !== "shell/Dock.tsx")
      .flatMap((f) => f.src.split("\n").flatMap((line, i) => (ENGLISH_COMMA.test(line) ? [`${f.name}:${i + 1}: ${line.trim()}`] : [])));
    expect(found).toEqual([]);
  });

  it("are set with Western digits in Arabic", () => {
    setLocale("ar");
    try {
      const indic = /[\u0660-\u0669\u06F0-\u06F9]/;
      const at = new Date(Date.UTC(2026, 11, 22, 14, 2));
      for (const text of [
        numberFormat().format(1234567.89),
        numberFormat({ style: "currency", currency: "AED" }).format(1840),
        numberFormat({ style: "percent" }).format(0.26),
        numberFormat({ notation: "compact" }).format(12345),
        dateFormat({ weekday: "short", day: "numeric", month: "short" }).format(at),
        stampOf(at),
        clockOf(at),
        relativeFormat({ numeric: "auto" }).format(-3, "hour"),
        usdOf(1234.5),
      ]) {
        expect(text, text).not.toMatch(indic);
        expect(text, text).toMatch(/[0-9]/);
      }
      expect(dateFormat().resolvedOptions().calendar).toBe("gregory");
      expect(comma()).toBe("، ");
      expect(semicolon()).toBe("؛ ");
      expect(andList(["Gmail", "Slack"])).toContain("Slack");
      // dollars keep the sign before the figure as one left-to-right unit, never "$US 1,234.50"
      expect(usdOf(1234.5)).toBe("\u2066$1,234.50\u2069");
    } finally {
      setLocale("en");
    }
    expect(comma()).toBe(", ");
    expect(numberFormat().format(1234.5)).toBe("1,234.5");
    expect(usdOf(1234.5)).toBe("$1,234.50");
    expect(stampOf("not a date")).toBe("");
  });
});
