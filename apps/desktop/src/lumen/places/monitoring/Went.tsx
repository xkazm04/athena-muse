// Where it went (ADR 0197): two years of months standing on the line, and under it one of them by project and by
// kind of work. What was billed, what plan use would cost at list prices and how many calls there were are three
// measures and never one sum.

import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LedgerBy, LedgerMonth } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { t } from "../../locale/t";
import { onLetters } from "../../theme/letters";
import { useMoment } from "./clock";
import { amount, HOUR, type Measure, monthsOf } from "./model";
import { Failed } from "./parts";
import { Cap } from "./sets";
import { loadParted, MONTHS, type PartKey, useWatch } from "./store";
import { Back, Group, Shares } from "./Whole";
import { measured, monthLong, monthShort, monthWords, surfaceWord, yearOf } from "./words";

const MEASURES: readonly Measure[] = ["billed", "plan", "calls"];
const NAMED = 5;
/** So many months stand there even where most of them had no call: one alone tells nothing of time. */
const LEAST = 12;
/** The daemon's word for the projects that were erased. */
const ERASED = "erased";
const CAP: readonly PartKey[] = ["spend"];

export function Went({ of: asked }: { of?: Measure }) {
  const ledger = useWatch((s) => s.ledger);
  const failed = useWatch((s) => s.failed.includes("ledger"));
  const now = useMoment(HOUR, ledger);
  const months = useMemo(() => monthsOf(ledger?.months ?? [], now, MONTHS, LEAST), [ledger, now]);
  const has = (m: Measure) => months.some((x) => amount(x, m) > 0);
  const [picked, setMeasure] = useState<Measure | null>(asked ?? null);
  const of = picked ?? MEASURES.find(has) ?? "calls";
  const [at, setAt] = useState<string | null>(null);
  const month = months.find((m) => m.month === at) ?? months[months.length - 1]!;
  useEffect(() => void loadParted(), [ledger?.totals.calls]);

  return (
    <article className="lm-monitoring__whole" data-kind="went">
      <header>
        <Back />
        <div className="lm-monitoring__name">
          <h2>{t("monitoring.went")}</h2>
          <p>{t(failed ? "monitoring.foot.failed" : "monitoring.went.here")}</p>
        </div>
        <p className="lm-monitoring__state">{ledger && !amount(ledger.totals, "calls") ? t("monitoring.went.empty") : monthWords(month, of)}</p>
        <div className="lm-monitoring__limits" role="group" aria-label={t("monitoring.went.by")}>
          {MEASURES.map((m) => (
            <button key={m} type="button" className="lm-monitoring__pick" aria-pressed={m === of} onClick={() => setMeasure(m)}>
              {t(`monitoring.went.${m}`)}
            </button>
          ))}
        </div>
      </header>
      <div className="lm-monitoring__course">
        <Months months={months} of={of} chosen={month.month} onPick={setAt} />
      </div>
      <div className="lm-monitoring__groups">
        <Parted by="space" title={t("monitoring.went.projects")} month={month} of={of} />
        <Parted by="surface" title={t("monitoring.went.kinds")} month={month} of={of} />
        <Group title={t("monitoring.went.cap")}>
          <Cap />
          <Failed of={CAP} />
        </Group>
      </div>
    </article>
  );
}

/** Between two names of months at least, px. */
const APART = 6;

/** Whether every month has room for its name, by how wide the names are drawn. */
function useNames(months: LedgerMonth[]) {
  const ref = useRef<HTMLOListElement>(null);
  const [all, setAll] = useState(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const read = () => setAll([...el.querySelectorAll<HTMLElement>("time > span")].every((n) => n.offsetWidth + APART <= el.clientWidth / months.length));
    const seen = new ResizeObserver(read);
    seen.observe(el);
    const undo = onLetters(read);
    return () => {
      seen.disconnect();
      undo();
    };
  }, [months]);
  return { ref, all };
}

function Months({ months, of, chosen, onPick }: { months: LedgerMonth[]; of: Measure; chosen: string; onPick(month: string): void }) {
  const most = Math.max(...months.map((m) => amount(m, of)), 1e-9);
  const top = months.find((m) => amount(m, of) === most);
  const open = months.findIndex((m) => m.month === chosen);
  const { ref, all } = useNames(months);
  // without room for all of them the quarters are named, and the month that is open in place of one beside it
  const named = (i: number) => all || i === open || (Math.abs(i - open) > 1 && Number(months[i]!.month.slice(5)) % 3 === 1);
  return (
    <ol ref={ref} className="lm-monitoring__months" style={{ "--lm-n": months.length } as CSSProperties}>
      {months.map((m, i) => {
        const n = amount(m, of);
        return (
          <li key={m.month}>
            <button type="button" aria-pressed={m.month === chosen} aria-label={monthWords(m, of)} title={monthWords(m, of)} onClick={() => onPick(m.month)}>
              {/* the month that is open and the highest say their figure */}
              <span className="lm-monitoring__bar" style={{ blockSize: `${n ? Math.max(1.5, (n / most) * 100) : 0}%` }}>
                {n && (m.month === chosen || m === top) ? <b data-beside={m === top && Math.abs(i - open) === 1 ? (i < open ? "before" : "after") : undefined}>{measured(n, of)}</b> : null}
              </span>
            </button>
            <time aria-hidden="true">
              <span data-named={named(i) ? "" : undefined}>{monthShort(m.month)}</span>
              {i === 0 || m.month.endsWith("-01") ? <small>{yearOf(m.month)}</small> : null}
            </time>
          </li>
        );
      })}
    </ol>
  );
}

/** A month in its projects or in its kinds of work, the most first. */
function Parted({ by, title, month, of }: { by: LedgerBy; title: string; month: LedgerMonth; of: Measure }) {
  const parts = useWatch((s) => s.parted?.[by]);
  const partedFailed = useWatch((s) => s.partedFailed);
  const spaces = useMain((s) => s.spaces);
  const name = (key: string) => (by === "surface" ? surfaceWord(key) : !key ? t("monitoring.went.core") : key === ERASED ? t("monitoring.went.gone") : (spaces.find((s) => s.id === key)?.name ?? t("settings.costs.noProject")));
  const rows = (parts ?? [])
    .filter((p) => p.month === month.month)
    .map((p) => ({ key: p.key, name: name(p.key), n: amount(p, of) }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n);
  const shown = rows.length > NAMED + 1 ? rows.slice(0, NAMED) : rows;
  const rest = rows.slice(shown.length);
  const all = [...shown, ...(rest.length ? [{ key: "rest", name: t(`monitoring.went.rest.${by}`, { n: rest.length }), n: rest.reduce((a, r) => a + r.n, 0) }] : [])];
  return (
    <Group title={title} note={partedFailed ? t("monitoring.foot.failed") : !parts ? t("monitoring.went.asking") : all.length ? undefined : t("monitoring.went.none", { month: monthLong(month.month) })}>
      <Shares rows={all.map((r) => ({ ...r, words: measured(r.n, of) }))} whole={Math.max(...all.map((r) => r.n), 0)} />
      {by === "surface" ? (
        <button type="button" className="lm-monitoring__pick" onClick={() => useMain.getState().navigate({ view: "settings", item: "who" })}>
          {t("settings.who.title")}
        </button>
      ) : null}
    </Group>
  );
}
