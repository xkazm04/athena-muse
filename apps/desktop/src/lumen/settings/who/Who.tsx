// Who does what (ADR 0226): which model did which work, and what it took. It only tells; a model for each activity is not
// chosen here yet. The time, the project, the model and the order are all set in the head of the table.

import { Fragment, type ReactNode, useEffect, useMemo, useState } from "react";
import * as api from "../../../lib/api";
import type { ActivitiesPage, EngineId } from "../../../lib/contract";
import { useMain } from "../../../main/store";
import { byName, comma, numberFormat } from "../../locale/format";
import { t } from "../../locale/t";
import { monthLong, sumWord } from "../../places/monitoring/words";
import { engineName } from "../engine";
import { reasonOf } from "../reads";
import { type Column, doneOf, keyOf, MOST_FIRST, type Order, type Sum, sumOf } from "./model";

/** What the daemon calls her own work, outside every project. */
const CORE = "core";

export function Who() {
  const spaces = useMain((s) => s.spaces);
  const [month, setMonth] = useState("");
  const [space, setSpace] = useState("");
  const [model, setModel] = useState("");
  const [order, setOrder] = useState<Order>(MOST_FIRST);
  const [open, setOpen] = useState<readonly string[]>([]);
  const [page, setPage] = useState<ActivitiesPage | null>(null);
  const [problem, setProblem] = useState("");
  const [asked, ask] = useState(0);
  useEffect(() => {
    let live = true;
    api.ledgerActivities(month || undefined, space || undefined).then(
      (is) => {
        if (!live) return;
        setPage(is);
        setProblem("");
      },
      (e) => live && setProblem(reasonOf(e)),
    );
    return () => {
      live = false;
    };
  }, [month, space, asked]);

  const models = useMemo(() => [...new Map((page?.rows ?? []).map((r) => [keyOf(r), r])).entries()], [page]);
  // the model that was looked for did nothing in the time that is shown now
  const sieve = models.some(([key]) => key === model) ? model : "";
  const done = useMemo(() => doneOf(page?.rows ?? [], sieve, order), [page, sieve, order]);
  const all = useMemo(() => sumOf(done.flatMap((d) => d.models.map((m) => m.row))), [done]);
  const most = Math.max(...done.map((d) => d.sum.tokens), 1);

  if (!page) return problem ? <Failed why={problem} again={() => ask(asked + 1)} /> : <p role="status">{t("settings.reading")}</p>;
  const head = (by: Column) => (
    <th scope="col" aria-sort={order.by !== by ? undefined : order.up ? "ascending" : "descending"}>
      <button type="button" onClick={() => setOrder({ by, up: order.by === by && !order.up })}>
        {t(`settings.who.${by}`)}{" "}
        <span aria-hidden="true">{order.by !== by ? "" : order.up ? "↑" : "↓"}</span>
      </button>
    </th>
  );
  return (
    <div className="lm-doers">
      {problem ? <Failed why={problem} again={() => ask(asked + 1)} /> : null}
      <table aria-label={t("settings.who.title")}>
        <thead>
          <tr>
            <th scope="col">
              <Pick label={t("settings.who.time")} value={month} all={t("settings.who.lately")} onPick={setMonth}>
                {page.months.map((m) => (
                  <option key={m} value={m}>
                    {monthLong(m)}
                  </option>
                ))}
              </Pick>
              <Pick label={t("settings.who.where")} value={space} all={t("settings.who.everywhere")} onPick={setSpace}>
                <option value={CORE}>{t("monitoring.went.core")}</option>
                {[...spaces].sort(byName).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Pick>
            </th>
            <th scope="col">
              <Pick label={t("settings.who.model")} value={sieve} all={t("settings.who.anyone")} onPick={setModel}>
                {models.map(([key, r]) => (
                  <option key={key} value={key}>
                    {r.model}
                  </option>
                ))}
              </Pick>
            </th>
            {head("calls")}
            {head("tokens")}
            {head("cost")}
            {head("wait")}
          </tr>
        </thead>
        <tbody>
          {done.map(({ activity, sum, models: by }) => {
            const one = by.length === 1 ? by[0]!.row : null;
            const shown = !one && open.includes(activity);
            const name = t(`settings.who.a.${activity}`);
            return (
              <Fragment key={activity}>
                <tr data-activity={activity}>
                  <th scope="row">{name}</th>
                  <td>
                    {one ? (
                      <Model engine={one.engine} model={one.model} />
                    ) : (
                      <button type="button" aria-expanded={shown} aria-label={`${name}: ${t("settings.who.models", { n: by.length })}`} onClick={() => setOpen(shown ? open.filter((x) => x !== activity) : [...open, activity])}>
                        {t("settings.who.models", { n: by.length })} <i className="lm-set-chev" data-down="" aria-hidden="true" />
                      </button>
                    )}
                  </td>
                  <Figures sum={sum} most={most} />
                </tr>
                {shown
                  ? by.map((m) => (
                      <tr key={m.key} data-part="">
                        <td />
                        <td>
                          <Model engine={m.row.engine} model={m.row.model} />
                        </td>
                        <Figures sum={m.sum} most={most} />
                      </tr>
                    ))
                  : null}
              </Fragment>
            );
          })}
        </tbody>
        <tfoot>
          {done.length ? (
            <tr>
              <th scope="row">{t("settings.who.all")}</th>
              <td />
              <Figures sum={all} />
            </tr>
          ) : (
            <tr>
              <td colSpan={6}>{t("settings.who.none")}</td>
            </tr>
          )}
        </tfoot>
      </table>
      {all.onPlan ? <p>{t("settings.who.plan.note")}</p> : null}
    </div>
  );
}

const Failed = ({ why, again }: { why: string; again: () => void }) => (
  <p role="alert">
    {why}{" "}
    <button type="button" onClick={again}>
      {t("home.again")}
    </button>
  </p>
);

const Model = ({ engine, model }: { engine: EngineId; model: string }) => (
  <>
    <bdi>{engine === "scripted" ? engineName(engine) : model}</bdi>
    {engine === "scripted" ? null : <small>{engineName(engine)}</small>}
  </>
);

/** The figures of a row. `most`: the tokens of the longest bar; all of it together has none. */
function Figures({ sum, most }: { sum: Sum; most?: number }) {
  return (
    <>
      <td>
        {numberFormat().format(sum.calls)}
        {sum.failed ? <small>{t("settings.who.failed", { n: sum.failed })}</small> : null}
      </td>
      <td title={tokensTold(sum)}>
        {sum.tokens || !sum.untold ? short(sum.tokens) : t("settings.who.unknown")}
        {most ? <i aria-hidden="true" style={{ inlineSize: `${sum.tokens ? Math.max(1, (sum.tokens / most) * 100) : 0}%` }} /> : null}
      </td>
      <td>{costWords(sum)}</td>
      <td>{sum.waits && most ? waitWords(sum.waits) : null}</td>
    </>
  );
}

const short = (n: number): string => numberFormat({ notation: "compact", maximumFractionDigits: 1 }).format(n);
const tokensTold = (s: Sum): string => [t("settings.who.tokens.told", { read: numberFormat().format(s.read), wrote: numberFormat().format(s.wrote) }), s.untold ? t("settings.who.untold", { n: s.untold }) : ""].filter(Boolean).join(" ");

/** Money billed first; what a plan, the trial or this computer took has no price, and that is said and not shown as nothing. */
function costWords(s: Sum): string {
  const parts = [s.billed ? sumWord(s.billed) : "", s.unpriced ? t("settings.who.unpriced") : "", s.onPlan ? t("settings.who.plan") : "", s.onTrial ? t("settings.who.trial") : ""].filter(Boolean);
  return parts.join(comma()) || (s.free ? t("settings.who.free") : "");
}

const SECOND = 1000;
function lengthWord(ms: number): string {
  const minutes = ms >= 100 * SECOND;
  const n = ms / (minutes ? 60 * SECOND : SECOND);
  return numberFormat({ style: "unit", unit: minutes ? "minute" : "second", unitDisplay: "short", maximumFractionDigits: n < 10 ? 1 : 0 }).format(n);
}
const waitWords = ([from, to]: readonly [number, number]): string => (lengthWord(from) === lengthWord(to) ? lengthWord(to) : t("settings.who.from", { from: lengthWord(from), to: lengthWord(to) }));

/** The head of a column that is also its sieve: what is shown stands there. */
function Pick({ label, value, all, onPick, children }: { label: string; value: string; all: string; onPick: (value: string) => void; children: ReactNode }) {
  return (
    <select value={value} aria-label={label} data-on={value ? "" : undefined} onChange={(e) => onPick(e.target.value)}>
      <option value="">{all}</option>
      {children}
    </select>
  );
}
