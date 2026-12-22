// What a place reads and how it words time: one read with its states (reading, answered, refused in the
// daemon's own words), and times in the reader's locale. Nothing here computes a figure; it only reads
// and words what the daemon kept.

import { useCallback, useEffect, useRef, useState } from "react";
import { reasonOf } from "../../main/store";
import { dateFormat, dollarsOf, numberFormat, relativeFormat } from "../locale/format";
import { t } from "../locale/t";

/** One read: under way, answered, or refused in the daemon's own words. */
export type Load<T> = { state: "reading" } | { state: "ready"; data: T } | { state: "problem"; reason: string };

/**
 * Reads `fetch` whenever `key` changes, and again on `reload()`. A refresh keeps the last answer on screen
 * (a failed refresh says why beside it); an older answer never lands over a newer one. `on` false reads
 * nothing and stays reading.
 */
export function useRead<T>(fetch: () => Promise<T>, key: string, fallback: string, on = true): [Load<T>, () => void, string] {
  const [load, setLoad] = useState<Load<T>>({ state: "reading" });
  const [stale, setStale] = useState("");
  const [n, setN] = useState(0);
  const seen = useRef(key);
  useEffect(() => {
    if (!on) return;
    let live = true;
    // another key is another read: its answer starts from reading, never from the last key's rows
    if (seen.current !== key) {
      seen.current = key;
      setLoad({ state: "reading" });
    }
    fetch().then(
      (data) => {
        if (!live) return;
        setLoad({ state: "ready", data });
        setStale("");
      },
      (e: unknown) => {
        if (!live) return;
        const reason = reasonOf(e, fallback);
        setLoad((l) => (l.state === "ready" ? l : { state: "problem", reason }));
        setStale(reason);
      },
    );
    return () => {
      live = false;
    };
    // `fetch` is a fresh closure each render; the key names what it reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on, n]);
  const reload = useCallback(() => setN((x) => x + 1), []);
  return [load, reload, stale];
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

/** "3 minutes ago", "in 2 hours", "yesterday", in the reader's locale; "" for a time it cannot read. */
export function ago(iso: string | undefined, now: Date = new Date()): string {
  if (!iso) return "";
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const ms = at.getTime() - now.getTime();
  const rtf = relativeFormat({ numeric: "auto" });
  for (const [unit, size] of UNITS) {
    if (Math.abs(ms) >= size || unit === "minute") {
      const n = Math.round(ms / size);
      if (unit === "day" && Math.abs(n) > 6) return day(iso);
      return rtf.format(n, unit);
    }
  }
  return "";
}

/**
 * When something already happened (a run that ended, a find that was kept): "just now", "3 minutes ago",
 * never a future time. `now` ticks once a minute (useNow) and the daemon's clock may run ahead of the
 * window's, so a run that just ended can stamp after `now`: anything under a minute old, or ahead, is "just now".
 */
export function since(iso: string | undefined, now: Date = new Date()): string {
  if (!iso) return "";
  const at = new Date(iso).getTime();
  if (Number.isNaN(at)) return "";
  return now.getTime() - at < 60_000 ? t("places.ago.now") : ago(iso, now);
}

/** "22 Dec", in the reader's locale. */
export function day(iso: string | undefined): string {
  if (!iso) return "";
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? "" : dateFormat({ day: "numeric", month: "short" }).format(at);
}

/** "22 Dec, 14:05", in the reader's locale. */
export function stamp(iso: string | undefined): string {
  if (!iso) return "";
  const at = new Date(iso);
  return Number.isNaN(at.getTime())
    ? ""
    : dateFormat({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(at);
}

/** Money as the daemon priced it, always an estimate: "$0.0012" under a dollar, "$2.50" above. */
export function usd(n: number): string {
  if (n > 0 && n < 0.0001) return dollarsOf("<$0.0001");
  return dollarsOf(`$${n < 1 ? n.toFixed(4) : n.toFixed(2)}`);
}

/** A whole number in the reader's locale (Western digits under Arabic too, as the locale track decided). */
export function num(n: number): string {
  return numberFormat().format(n);
}

/** The first line of a text with words on it. */
export const firstLine = (text: string | undefined): string => text?.split(/\r?\n/).find((l) => l.trim())?.trim() ?? "";
