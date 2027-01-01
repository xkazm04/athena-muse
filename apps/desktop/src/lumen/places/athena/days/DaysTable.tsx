// The days as a table (ADR 0228): a line for each day with something on it, in her own words where she wrote about it. The
// head of the table sorts and sieves it by project and by what came of it, and finds a day by what she wrote or by what was
// said on it. A day opens where it stands.

import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { MemoryRow } from "../../../../lib/contract";
import { andList, dateFormat } from "../../../locale/format";
import { t } from "../../../locale/t";
import { Find, useRows, useTyped } from "../facts";
import { goTo, Pick, usePlaces, Waiting } from "../kit";
import { type Day, dayAfter, emptyDay, isBare, noonOf, openingOf } from "../model";
import { dayRef, useOpenDay } from "../open";
import { OneDay } from "../OneDay";
import { byPage, readBackTo, useAthena } from "../store";
import { dayName } from "../words";

/** So many days at once, and with each press for more. */
const ROWS = 40;
/** So far back is read before one looks for something in it, in days. */
const FAR = 1100;
const OUTSIDE = "us";
const STATES = ["waiting", "failed", "unknown", "page", "learned"] as const;
type State = (typeof STATES)[number];
const HAS: Record<State, (d: Day) => boolean> = { waiting: (d) => !!d.waiting, failed: (d) => !!d.failed, unknown: (d) => !!d.unknown, page: (d) => !!d.page, learned: (d) => !!d.learned.length };

interface Sieve {
  by: "day" | "did";
  up: boolean;
  where: string;
  state: State | "";
}

const inOrder = ({ by, up }: Sieve) => (a: Day, b: Day) => (up ? 1 : -1) * ((by === "did" ? a.did - b.did : 0) || a.key.localeCompare(b.key));

export function DaysTable() {
  const { days, now, today, given, turn, onDay } = useOpenDay();
  const [sieve, setSieve] = useState<Sieve>({ by: "day", up: false, where: "", state: "" });
  const [n, setN] = useState(ROWS);
  const [typed, words, setTyped] = useTyped();
  const said = useRows("", "episode", words, { on: words !== "", everywhere: true, step: 100 });
  const places = usePlaces();
  const nameOf = (id: string) => (id ? places.find((p) => p.id === id)?.name : t("athena.days.us"));
  const [pages, sums, facts] = [useAthena((s) => s.pages), useAthena((s) => s.sums), useAthena((s) => s.facts)];
  const looks = !!words || !!sieve.where || !!sieve.state || sieve.by !== "day" || sieve.up;
  // what is looked for may lie anywhere; a plain list is read as far as it is shown
  useEffect(() => void readBackTo(dayAfter(today, looks ? -FAR : -n * 3)), [looks, n, today, pages, sums, facts]);
  const spoken = useMemo(() => {
    const of = byPage();
    const by = new Map<string, MemoryRow>();
    if (words) for (const row of said.data?.rows ?? []) if (!by.has(of(Date.parse(row.created)))) by.set(of(Date.parse(row.created)), row);
    return by;
  }, [words, said.data]);
  const all = useMemo(() => [...days.values()].filter((d) => !isBare(d)), [days]);
  const there = useMemo(() => [...new Set(all.flatMap((d) => d.spaces))], [all]);
  const shown = useMemo(() => {
    const has = words.toLowerCase().split(/\s+/).filter(Boolean);
    const rows = all.filter((d) => {
      if (sieve.where && !d.spaces.includes(sieve.where === OUTSIDE ? "" : sieve.where)) return false;
      if (sieve.state && !HAS[sieve.state](d)) return false;
      return !has.length || spoken.has(d.key) || (!!d.page && has.every((w) => d.page!.page.toLowerCase().includes(w)));
    });
    return rows.sort(inOrder(sieve));
  }, [all, sieve, words, spoken]);
  const most = useMemo(() => Math.max(1, ...all.map((d) => d.did)), [all]);
  const sort = (by: Sieve["by"]) => setSieve({ ...sieve, by, up: sieve.by === by ? !sieve.up : false });
  const rows = shown.slice(0, n);
  // the day that is open is there also when it is no longer among them
  if (given && !rows.some((d) => d.key === given)) {
    rows.push(days.get(given) ?? emptyDay(given));
    rows.sort(inOrder(sieve));
  }
  // one that is opened by its address, by a key or far down is brought to where it is read
  const open = useRef<HTMLTableRowElement>(null);
  const at = rows.findIndex((d) => d.key === given);
  useEffect(() => {
    const [row, board] = [open.current, open.current?.closest(".lm-ath-board")];
    if (!row || !board) return;
    const from = row.getBoundingClientRect().top - board.getBoundingClientRect().top;
    if (from <= row.offsetHeight || from > board.clientHeight * 0.4) row.scrollIntoView?.({ block: "start" });
  }, [given, at]);
  const press = (key: string) => {
    const found = spoken.get(key);
    if (key === given) goTo({ in: "days" });
    else if (found?.turn_id) goTo({ in: "days", id: key, turn: found.turn_id });
    else onDay(key);
  };
  const [month, day] = [dateFormat({ month: "long", year: "numeric" }), dateFormat({ weekday: "short", day: "numeric" })];
  const more = shown.length > n || !!(sums.data?.more || pages.data?.more);
  return (
    <section className="lm-ath-board lm-ath-table" aria-label={t("athena.days")}>
      <table>
        <thead>
          <tr>
            <Sorts on={sieve.by === "day"} up={sieve.up} onSort={() => sort("day")}>
              {t("athena.table.day")}
            </Sorts>
            <th scope="col">
              <Find value={typed} onChange={setTyped} label={t("athena.table.find")} />
            </th>
            <th scope="col">
              <Pick label={t("athena.table.where")} value={sieve.where} onPick={(where) => setSieve({ ...sieve, where })}>
                {there.map((id) => (
                  <option key={id || OUTSIDE} value={id || OUTSIDE}>
                    {nameOf(id) ?? t("athena.days.gone")}
                  </option>
                ))}
              </Pick>
            </th>
            <th scope="col">
              <Pick label={t("athena.table.state")} value={sieve.state} onPick={(state) => setSieve({ ...sieve, state: state as State | "" })}>
                {STATES.map((s) => (
                  <option key={s} value={s}>
                    {t(`athena.mark.${s}`)}
                  </option>
                ))}
              </Pick>
            </th>
            <Sorts on={sieve.by === "did"} up={sieve.up} onSort={() => sort("did")}>
              {t("athena.table.did")}
            </Sorts>
          </tr>
        </thead>
        <tbody>
          {rows.map((d, i) => {
            const at = noonOf(d.key);
            const head = month.format(at);
            const names = d.spaces.flatMap((id) => nameOf(id) ?? []);
            const isOpen = d.key === given;
            const begins = sieve.by === "day" && (!i || month.format(noonOf(rows[i - 1]!.key)) !== head);
            return (
              <Fragment key={d.key}>
                {begins ? (
                  <tr className="lm-ath-table__month">
                    <th scope="rowgroup" colSpan={5}>
                      {head}
                    </th>
                  </tr>
                ) : null}
                <tr ref={isOpen ? open : undefined} data-day={d.key} data-open={isOpen || undefined} data-ref={dayRef(d.key)} onClick={() => press(d.key)}>
                  <td>
                    <button type="button" aria-expanded={isOpen} aria-label={dayRef(d.key)} onClick={(e) => (e.stopPropagation(), press(d.key))}>
                      {d.key === today ? dayName(today, now) : sieve.by === "day" ? day.format(at) : dateFormat({ day: "numeric", month: "short", year: "numeric" }).format(at)}
                    </button>
                  </td>
                  <td data-hers={d.page && !spoken.has(d.key) ? "" : undefined}>
                    {/* open, the day says it itself */}
                    <p dir="auto">{isOpen ? null : (spoken.get(d.key)?.line ?? (d.page ? openingOf(d.page.page) : (d.learned[0]?.line ?? (names.length ? t("athena.days.last", { n: names.length, name: names[0]! }) : t("athena.days.last.us")))))}</p>
                  </td>
                  <td>
                    <p title={andList(names)}>
                      <bdi>{names[0]}</bdi>
                      {names.length > 1 ? <em> +{names.length - 1}</em> : null}
                    </p>
                  </td>
                  <td>
                    {STATES.filter((s) => HAS[s](d)).map((s) => (
                      <i key={s} className="lm-ath-mark" data-mark={s} role="img" aria-label={t(`athena.mark.${s}`)} title={t(`athena.mark.${s}`)} />
                    ))}
                  </td>
                  <td>
                    {d.did || null}
                    <i aria-hidden="true" style={{ inlineSize: `${Math.sqrt(d.did / most) * 100}%` }} />
                  </td>
                </tr>
                {isOpen ? (
                  <tr className="lm-ath-table__open">
                    <td colSpan={5}>
                      <OneDay key={d.key} day={d.key} today={today} now={now} turn={turn} onDay={onDay} onClose={() => goTo({ in: "days" })} />
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={5}>
              <Waiting part={{ data: sums.data && pages.data, problem: sums.problem || pages.problem || said.problem }} />
              {sums.data && !rows.length ? <span role="status">{looks ? t("athena.table.none") : t("athena.days.none")}</span> : null}
              {more ? (
                <button type="button" className="lm-ath-do" onClick={() => setN(n + ROWS)}>
                  {t("athena.table.more")}
                </button>
              ) : null}
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

function Sorts({ on, up, onSort, children }: { on: boolean; up: boolean; onSort: () => void; children: ReactNode }) {
  return (
    <th scope="col" aria-sort={on ? (up ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={onSort}>
        {children} <span aria-hidden="true">{on ? (up ? "↑" : "↓") : "↕"}</span>
      </button>
    </th>
  );
}
