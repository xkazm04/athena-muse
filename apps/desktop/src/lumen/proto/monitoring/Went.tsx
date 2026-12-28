// Where it went (ADR NEXT-sp): two years of months standing on the line, and under it one of them by project and by
// kind of work. What was billed, what plan use would cost at list prices and how many calls there were are three
// measures and never one sum. What only the newest calls tell says so.

import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LedgerMonth } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { t } from "../../locale/t";
import { onLetters } from "../../theme/letters";
import { amount, type Measure, monthsOf, tally } from "./model";
import { Cap } from "./sets";
import { loadPlaces, MONTHS, reaches, useWatch } from "./store";
import { Back, Group, Shares, whenPast } from "./Whole";
import { measured, monthLong, monthShort, monthWords, surfaceWord, yearOf } from "./words";

const MEASURES: readonly Measure[] = ["billed", "plan", "calls"];
const NAMED = 5;
/** So many months stand there even where most of them had no call: one alone tells nothing of time. */
const LEAST = 12;
/** Sums of sums differ by this much, as a share, and still are the same. */
const ROUNDED = 0.005;
const CORE = "core";

export function Went({ now }: { now: number; mirror: boolean }) {
  const { ledger, places, placesFailed, failed } = useWatch();
  const spaces = useMain((s) => s.spaces);
  const months = useMemo(() => monthsOf(ledger?.months ?? [], now, MONTHS, LEAST), [ledger, now]);
  const has = (m: Measure) => months.some((x) => amount(x, m) > 0);
  const [picked, setMeasure] = useState<Measure | null>(null);
  const of = picked ?? MEASURES.find(has) ?? "calls";
  const [at, setAt] = useState<string | null>(null);
  const month = months.find((m) => m.month === at) ?? months[months.length - 1]!;
  const ids = useMemo(() => [CORE, ...spaces.map((s) => s.id)].join(), [spaces]);
  useEffect(() => void loadPlaces(ids.split(",")), [ids, ledger?.totals.calls]);

  return (
    <article className="lm-pp-monitoring__whole" data-kind="went">
      <header>
        <Back />
        <div className="lm-pp-monitoring__name">
          <h2>{t("pp.monitoring.went")}</h2>
          <p>{failed.includes("ledger") ? t("pp.monitoring.foot.failed") : null}</p>
        </div>
        <p className="lm-pp-monitoring__state">{ledger && !ledger.totals.calls ? t("pp.monitoring.went.empty") : monthWords(month, of)}</p>
        <div className="lm-pp-monitoring__limits" role="group" aria-label={t("pp.monitoring.went.by")}>
          {MEASURES.map((m) => (
            <button key={m} type="button" className="lm-pp-monitoring__pick" aria-pressed={m === of} onClick={() => setMeasure(m)}>
              {t(`pp.monitoring.went.${m}`)}
            </button>
          ))}
        </div>
      </header>
      <div className="lm-pp-monitoring__course">
        <Months months={months} of={of} chosen={month.month} onPick={setAt} />
      </div>
      <div className="lm-pp-monitoring__groups">
        <Projects month={month} of={of} asking={places === null} missing={placesFailed} />
        <Kinds month={month} now={now} />
        <Group title={t("pp.monitoring.went.cap")}>
          <Cap />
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
    <ol ref={ref} className="lm-pp-monitoring__months" style={{ "--lm-n": months.length } as CSSProperties}>
      {months.map((m, i) => {
        const n = amount(m, of);
        return (
          <li key={m.month}>
            <button type="button" aria-pressed={m.month === chosen} aria-label={monthWords(m, of)} title={monthWords(m, of)} onClick={() => onPick(m.month)}>
              {/* the month that is open and the highest say their figure */}
              <span className="lm-pp-monitoring__bar" style={{ blockSize: `${n ? Math.max(1.5, (n / most) * 100) : 0}%` }}>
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

function Projects({ month, of, asking, missing }: { month: LedgerMonth; of: Measure; asking: boolean; missing: number }) {
  const places = useWatch((s) => s.places);
  const spaces = useMain((s) => s.spaces);
  const rows = useMemo(
    () =>
      Object.entries(places ?? {})
        .map(([id, page]) => ({ key: id, name: id === CORE ? t("pp.monitoring.went.core") : (spaces.find((s) => s.id === id)?.name ?? id), n: amount(page.months?.find((m) => m.month === month.month), of) }))
        .filter((r) => r.n > 0)
        .sort((a, b) => b.n - a.n),
    [places, spaces, month, of],
  );
  const shown = rows.length > NAMED + 1 ? rows.slice(0, NAMED) : rows;
  const rest = rows.slice(shown.length);
  const all = [...shown, ...(rest.length ? [{ key: "rest", name: t("pp.monitoring.went.rest", { n: rest.length }), n: rest.reduce((a, r) => a + r.n, 0) }] : [])];
  // what a project that is gone cost is in the month and in none of them
  const none = amount(month, of) - rows.reduce((a, r) => a + r.n, 0);
  if (!asking && !missing && none > amount(month, of) * ROUNDED) all.push({ key: "none", name: t("pp.monitoring.went.gone"), n: none });
  return (
    <Group title={t("pp.monitoring.went.projects")} note={asking ? t("pp.monitoring.went.asking") : missing ? t("pp.monitoring.went.missing", { n: missing }) : all.length ? undefined : t("pp.monitoring.went.none", { month: monthLong(month.month) })}>
      <Shares rows={all.map((r) => ({ ...r, words: measured(r.n, of) }))} whole={Math.max(...all.map((r) => r.n), 0)} />
    </Group>
  );
}

/** Only the calls themselves say what they were for, and the daemon gives the newest of them. */
function Kinds({ month, now }: { month: LedgerMonth; now: number }) {
  const ledger = useWatch((s) => s.ledger);
  if (!ledger?.rows.length) return <Group title={t("pp.monitoring.went.kinds")} note={t("pp.monitoring.what.none")}>{null}</Group>;
  const mine = ledger.rows.filter((r) => r.ts.startsWith(month.month));
  const whole = reaches(ledger, Date.parse(`${month.month}-01T00:00:00Z`));
  const oldest = whenPast(Date.parse(ledger.rows[ledger.rows.length - 1]!.ts), now);
  const kinds = tally(mine, (r) => r.surface).slice(0, NAMED + 1);
  const note = !mine.length && month.calls ? t("pp.monitoring.went.kinds.gone", { n: ledger.rows.length, when: oldest }) : whole ? t("pp.monitoring.went.kinds.month", { n: mine.length }) : t("pp.monitoring.went.kinds.of", { n: mine.length, when: oldest });
  return (
    <Group title={t("pp.monitoring.went.kinds")} note={note}>
      <Shares rows={kinds.map((k) => ({ key: k.key, name: surfaceWord(k.key), n: k.calls, words: t("pp.monitoring.what.calls", { n: k.calls }) }))} whole={kinds[0]?.calls ?? 1} />
    </Group>
  );
}
