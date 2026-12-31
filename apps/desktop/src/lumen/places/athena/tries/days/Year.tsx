// The days as a year (ADR 0228): twelve months side by side, each day as light as what she did on it, and the day that is open
// beside them. One year is one panel however many there are, and any day of it is one press away.

import { type CSSProperties, memo, useEffect, useMemo, useState } from "react";
import { dateFormat } from "../../../../locale/format";
import { t } from "../../../../locale/t";
import { Waiting } from "../../kit";
import { type Day, dayKey, isBare, noonOf, openingOf } from "../../model";
import { dayRef, useOpenDay } from "../../open";
import { OneDay, Step } from "../../OneDay";
import { readBackTo, useAthena } from "../../store";
import { dayTitle } from "../../words";
import { useFound } from "./Found";

/** What she did on a day, in so many steps of light. */
const STEPS = 5;
/** A few very full days do not make all the others dark: so many of them, of a hundred, are as light as it gets. */
const FULL = 0.92;

export function Year() {
  const { days, now, today, day, turn, onDay } = useOpenDay({ always: true });
  const [chosen, setChosen] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const { field, hits } = useFound();
  const year = chosen ?? Number((day ?? today).slice(0, 4));
  useEffect(() => setChosen(null), [day]);
  const [pages, sums, facts] = [useAthena((s) => s.pages), useAthena((s) => s.sums), useAthena((s) => s.facts)];
  useEffect(() => void readBackTo(`${year}-01-01`), [year, pages, sums, facts]);
  const first = useMemo(() => [...days].reduce((a, [key, d]) => (key < a && !isBare(d) ? key : a), today), [days, today]);
  const more = !!(sums.data?.more || pages.data?.more);
  const full = useMemo(() => {
    const did = [...days.values()].flatMap((d) => (d.did ? [d.did] : [])).sort((a, b) => a - b);
    return did[Math.floor((did.length - 1) * FULL)] ?? 1;
  }, [days]);
  const said = over ? days.get(over) : undefined;
  return (
    <div className="lm-ath-boards" data-of="year">
      <section className="lm-ath-board lm-ath-year" aria-label={t("athena.days")}>
        <header>
          <Step back label={t("athena.year.before")} onGo={year > Number(first.slice(0, 4)) || more ? () => setChosen(year - 1) : undefined} />
          <h3>{dateFormat({ year: "numeric" }).format(new Date(year, 6, 1))}</h3>
          <Step label={t("athena.year.after")} onGo={year < Number(today.slice(0, 4)) ? () => setChosen(year + 1) : undefined} />
          {field}
        </header>
        {hits ?? (
          <>
            <div className="lm-ath-months" onPointerOver={(e) => setOver((e.target as Element).closest<HTMLElement>("[data-day]")?.dataset.day ?? null)} onPointerLeave={() => setOver(null)}>
              {Array.from({ length: 12 }, (_, m) => (
                <MonthOf key={m} year={year} month={m} days={days} full={full} today={today} open={day} onDay={onDay} />
              ))}
            </div>
            <p className="lm-ath-foot">
              {over ? (
                <>
                  <b>{dayTitle(over, now)}</b>
                  <span dir="auto">{said?.page ? openingOf(said.page.page) : t("athena.year.did", { n: said?.did ?? 0 })}</span>
                </>
              ) : (
                <Legend />
              )}
            </p>
          </>
        )}
      </section>
      <section className="lm-ath-board">{day ? <OneDay key={day} day={day} today={today} now={now} turn={turn} onDay={onDay} /> : <Waiting part={{ data: null, problem: "" }} />}</section>
    </div>
  );
}

function Legend() {
  return (
    <>
      <span aria-hidden="true">
        {Array.from({ length: STEPS + 1 }, (_, i) => (
          <i key={i} className="lm-ath-cell" style={lit(i)} />
        ))}
        {t("athena.year.lit")}
      </span>
      <span aria-hidden="true">
        <i className="lm-ath-cell" data-page="" />
        {t("athena.mark.page")}
      </span>
      <span aria-hidden="true">
        <i className="lm-ath-cell" data-waits="" />
        {t("athena.mark.waiting")}
      </span>
    </>
  );
}

const lit = (step: number) => ({ "--lm-lit": `${step ? 14 + (step / STEPS) * 78 : 0}%` }) as CSSProperties;
const stepOf = (did: number, full: number) => (did ? Math.max(1, Math.min(STEPS, Math.round(Math.sqrt(did / full) * STEPS))) : 0);

interface MonthProps {
  year: number;
  month: number;
  days: ReadonlyMap<string, Day>;
  full: number;
  today: string;
  open: string | null;
  onDay: (key: string) => void;
}
const MonthOf = memo(function MonthOf({ year, month, days, full, today, open, onDay }: MonthProps) {
  const first = new Date(year, month, 1, 12);
  const long = new Date(year, month + 1, 0).getDate();
  const name = dateFormat({ month: "long" }).format(first);
  return (
    <div role="group" className="lm-ath-month" aria-label={name} data-ahead={dayKey(first.getTime()) > today || undefined}>
      <b>{name}</b>
      <div style={{ "--lm-from": ((first.getDay() + 6) % 7) + 1 } as CSSProperties}>
        {Array.from({ length: long }, (_, i) => {
          const key = dayKey(new Date(year, month, i + 1, 12).getTime());
          if (key > today) return <i key={key} className="lm-ath-cell" data-ahead="" />;
          const d = days.get(key);
          return (
            <button
              key={key}
              type="button"
              className="lm-ath-cell"
              data-day={key}
              data-ref={dayRef(key)}
              data-page={d?.page ? "" : undefined}
              data-waits={d?.waiting ? "" : undefined}
              data-today={key === today || undefined}
              aria-current={key === open ? "date" : undefined}
              aria-label={cellWords(key, d)}
              tabIndex={key === open ? 0 : -1}
              style={lit(stepOf(d?.did ?? 0, full))}
              onClick={() => onDay(key)}
            />
          );
        })}
      </div>
    </div>
  );
});
const cellWords = (key: string, d: Day | undefined): string =>
  [dateFormat({ day: "numeric", month: "long", year: "numeric" }).format(noonOf(key)), d?.did ? t("athena.year.did", { n: d.did }) : "", d?.page ? t("athena.mark.page") : "", d?.waiting ? t("athena.mark.waiting") : ""].filter(Boolean).join(". ");
