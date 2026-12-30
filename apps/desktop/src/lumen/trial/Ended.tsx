// The free trial is used up (docs/features/trial.md): a calm place where it happened, in the talk and in the panel of the
// ways she can think. It says what stays, and shows the ways on side by side, all alike: none is suggested, none is
// chosen for the person. What was stopped can be tried again as soon as she can think again; after a monthly plan was
// taken she goes on by herself.

import { useEffect, useRef, useState } from "react";
import { toHash } from "../../main/route";
import { useMain } from "../../main/store";
import { useNow } from "../home/now";
import { t } from "../locale/t";
import { reasonOf } from "../settings/reads";
import { openPlan, usePlanPage, useTrial } from "./store";
import { dayOf } from "./words";
import "./trial.css";

/** Whether she can think now: on the trial again, or on another engine the person chose since. */
function useThinks(left: boolean): boolean {
  return useMain((s) => (s.engine ? !s.engine.blocked && !s.engine.simulated && (s.engine.engine !== "athena_trial" || left) : false));
}

interface EndedProps {
  /** `little`: something is left, and too little for what was asked. */
  end?: "used_up" | "little";
  /** Asks once more what was stopped here. */
  again?: () => void;
  /** Where one of the ways leads away from here: what has to be put away first. */
  onLeave?: () => void;
}

export function TrialEnded({ end = "used_up", again, onLeave }: EndedProps) {
  const trial = useTrial();
  const now = useNow();
  const out = usePlanPage((s) => s.out);
  const [put, setPut] = useState(false);
  const [refused, setRefused] = useState("");
  const left = trial?.state === "active" && (trial.left_usd ?? 0) > 0;
  // too little for this is not nothing: only more than there was makes it worth another try
  const had = useRef<number | null>(null);
  had.current ??= trial?.left_usd ?? null;
  const more = left && (end === "used_up" || (trial?.left_usd ?? 0) > (had.current ?? 0));
  const thinks = useThinks(more);

  // the page of the plan was opened from here: when it brought new room, what was stopped goes on by itself
  const waits = useRef(false);
  const on = useRef(again);
  on.current = again;
  useEffect(() => {
    if (!waits.current || !more) return;
    waits.current = false;
    on.current?.();
  }, [more]);

  if (thinks)
    return again ? (
      <div className="lm-trial-end" data-ready="">
        <p>{t("trial.end.ready")}</p>
        <button type="button" className="lm-btn" onClick={again}>
          {t("partner.again")}
        </button>
      </div>
    ) : null;

  // a paid month comes again; a gift does not
  const plan = trial?.plan && trial.plan.state === "active" && trial.grants.some((g) => g.kind === "month") ? trial.plan : null;
  const title = plan
    ? t("trial.end.month", { day: dayOf(plan.until, now) })
    : t(end === "little" ? "trial.end.little" : trial?.reason_code?.code === "trial.time_over" ? "trial.end.over" : "trial.end.used_up");
  if (put)
    return (
      <p className="lm-trial-put">
        {title}{" "}
        <button type="button" className="lm-link" onClick={() => setPut(false)}>
          {t("trial.way_on")}
        </button>
      </p>
    );
  const page = () => {
    setRefused("");
    waits.current = again !== undefined;
    openPlan().catch((e: unknown) => setRefused(reasonOf(e)));
  };
  // what a press did is said at the top, where it is in sight however small the place is
  return (
    <section className="lm-trial-end" aria-label={title}>
      <p>
        <b>{title}</b>{" "}
        {refused ? (
          <span className="lm-trial-refused" role="alert">
            {refused}
          </span>
        ) : (
          <span role="status">{t(out ? "trial.end.waiting" : "trial.end.stays")}</span>
        )}
      </p>
      <div className="lm-trial-ways" role="group" aria-label={t("trial.end.ways")}>
        <a className="lm-trial-way" href={toHash({ view: "setup", step: "engine" })} onClick={onLeave}>
          <b>{t("trial.end.own")}</b>
          <small>{t("trial.end.own.sub")}</small>
        </a>
        {trial?.plan_offered || trial?.plan ? (
          <button type="button" className="lm-trial-way" onClick={page}>
            <b>{t(trial.plan ? "trial.end.manage" : "trial.end.plan")}</b>
            <small>{t(trial.plan ? "trial.end.manage.sub" : "trial.end.plan.sub")}</small>
          </button>
        ) : null}
        <button type="button" className="lm-trial-way" onClick={() => setPut(true)}>
          <b>{t("trial.end.later")}</b>
          <small>{t("trial.end.later.sub")}</small>
        </button>
      </div>
    </section>
  );
}
