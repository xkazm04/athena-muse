// What one project cost this month, and its limits (ADR NEXT-sp), beside the talk about it. One line: what is spent
// lies on it bright, and the limit is a bead that is pulled, or typed. At the end of the line there is none.

import { useEffect, useId, useState } from "react";
import { t } from "../../locale/t";
import { alongOf, moneyOf, money, placesOf, putLimit, typedLimit, useSpending } from "./money";

export function Spending({ id }: { id: string }) {
  const is = useSpending((s) => s.by.get(id));
  const problem = useSpending((s) => (s.problem?.id === id ? s.problem : null));
  const limit = is?.caps.month_usd;
  const [pulled, setPulled] = useState<number | null>(null);
  const name = useId();
  useEffect(() => setPulled(null), [id, limit]);
  if (!is) return null;
  const places = placesOf(is.spent_usd, limit);
  const at = pulled ?? (limit === undefined ? places.length : places.indexOf(limit));
  const would = places[at];
  const keep = () => {
    if (pulled !== null && would !== limit) void putLimit(id, { month_usd: would ?? null }).then(() => setPulled(null));
  };
  const near = moneyOf(is)?.near;
  const end = places.length + 1;
  return (
    <section className="lm-spending" data-near={near ? "" : undefined} aria-labelledby={name}>
      <h3 id={name}>{t("portfolio.money")}</h3>
      <p className="lm-spending__sum">
        <b>{is.spent_usd ? money(is.spent_usd) : t("settings.money.nothing")}</b>
        <span>{would === undefined ? t("portfolio.money.nolimit") : t("portfolio.money.atmost", { limit: money(would) })}</span>
      </p>
      <div className="lm-spending__line" style={{ "--lm-spent": alongOf(is.spent_usd, places), "--lm-first": `${100 / end}%` } as React.CSSProperties}>
        <i aria-hidden="true" />
        <input
          type="range"
          min={0}
          max={places.length}
          step={1}
          value={at}
          aria-label={t("portfolio.money.limit")}
          aria-valuetext={would === undefined ? t("portfolio.money.nolimit") : money(would)}
          onChange={(e) => setPulled(Number(e.target.value))}
          onPointerUp={keep}
          onKeyUp={keep}
          onBlur={keep}
        />
      </div>
      <div className="lm-spending__typed">
        <Typed key={`m${id}${limit}`} label={t("portfolio.money.limit")} value={limit} onKeep={(usd) => void putLimit(id, { month_usd: usd })} />
        <Typed key={`t${id}${is.caps.turn_usd}`} label={t("portfolio.money.turn")} value={is.caps.turn_usd} onKeep={(usd) => void putLimit(id, { turn_usd: usd })} />
      </div>
      {problem ? (
        <p role="alert" data-bad="">
          {t("portfolio.fix.problem")} <small dir="auto">{problem.why}</small>
        </p>
      ) : (
        <p>
          {limit === undefined && is.caps.turn_usd === undefined ? null : <>{t("portfolio.money.stops")} </>}
          {is.plan_calls ? (is.plan_usd ? t("portfolio.money.plan", { cost: money(is.plan_usd) }) : t("portfolio.money.plan.calls", { n: is.plan_calls })) : null}
        </p>
      )}
    </section>
  );
}

/** One limit in figures. An empty field is no limit; what is no sum stands until it is one, and is not kept. */
function Typed({ label, value, onKeep }: { label: string; value: number | undefined; onKeep: (usd: number | null) => void }) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  const usd = typedLimit(text);
  const keep = () => {
    if (usd !== undefined && usd !== (value ?? null)) onKeep(usd);
  };
  return (
    <label data-bad={usd === undefined ? "" : undefined}>
      <span>{label}</span>
      <span dir="ltr">
        $
        <input
          type="text"
          inputMode="decimal"
          value={text}
          placeholder={t("portfolio.money.no")}
          aria-invalid={usd === undefined || undefined}
          onChange={(e) => setText(e.target.value)}
          onBlur={keep}
          onKeyDown={(e) => {
            if (e.key === "Enter") keep();
          }}
        />
      </span>
    </label>
  );
}
