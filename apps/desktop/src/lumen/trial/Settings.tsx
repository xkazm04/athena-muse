// The free trial in Settings (docs/features/trial.md), among the engines: taking an invitation, what is left of it, the
// monthly plan, and giving it back. It is there only where this Athena has a service to call.

import { useEffect, useState, type FormEvent } from "react";
import * as api from "../../lib/api";
import type { TrialView } from "../../lib/contract";
import { useMain } from "../../main/store";
import { useNow } from "../home/now";
import { usdOf } from "../locale/format";
import { wordsOf } from "../locale/said";
import { t, wordsDir } from "../locale/t";
import { Field, Meter, Refused } from "../settings/parts";
import { useWrites } from "../settings/reads";
import { TrialEnded } from "./Ended";
import { askForIt, followAsking, lookAgain, openPlan, useTrial, writes } from "./store";
import { CODE_LIKE, costsOf, dayOf, leftSum, planWords } from "./words";
import "./trial.css";

/** In one word or two, for the row in Settings. */
export function trialValue(trial: TrialView | null): string | null {
  if (!trial) return null;
  if (trial.left_usd === undefined) return t("trial.set.none");
  if (trial.state === "used_up" || trial.state === "stopped" || trial.state === "paused") return t(`trial.brief.${trial.state}`);
  return t("trial.left", { sum: leftSum(trial.left_usd) });
}

export function TrialSettings() {
  const trial = useTrial();
  const asking = trial?.asking !== undefined;
  useEffect(() => (asking ? followAsking() : undefined), [asking]);
  if (!trial) return null;
  return trial.left_usd === undefined ? <Take trial={trial} /> : <Have trial={trial} />;
}

/** Taking an invitation: in the browser, or by the code its page shows. */
function Take({ trial }: { trial: TrialView }) {
  const w = useWrites();
  const [code, setCode] = useState("");
  const use = (e: FormEvent) => {
    e.preventDefault();
    if (code.trim()) void w.run("code", async () => void (await writes(api.trialCode(code))));
  };
  const why = wordsOf(trial, "reason");
  return (
    <div className="lm-trial-set">
      <p className="lm-st-hint">{t("trial.take.where")}</p>
      {trial.asking ? (
        <p role="status">{t("trial.take.waiting")}</p>
      ) : why ? (
        <p className="lm-st-warn" role="status" dir={wordsDir(why)}>
          {why}
        </p>
      ) : null}
      <div className="lm-st-acts">
        <button type="button" className="lm-btn lm-st-mini" data-primary={trial.asking ? undefined : ""} disabled={w.busy === "ask"} onClick={() => void w.run("ask", async () => void (await askForIt()))}>
          {t(trial.asking ? "trial.take.reopen" : "trial.take.open")}
        </button>
        {trial.asking ? (
          <button type="button" className="lm-btn lm-st-mini" onClick={() => void w.run("ask", async () => void (await writes(api.unaskTrial())))}>
            {t("trial.take.stop")}
          </button>
        ) : null}
      </div>
      <Refused reason={w.refused.ask} />
      <form className="lm-trial-code" onSubmit={use}>
        <Field label={t("trial.take.code")}>
          {(p) => (
            <input
              {...p}
              className="lm-st-input"
              data-mono=""
              dir="ltr"
              value={code}
              maxLength={12}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder={CODE_LIKE}
              disabled={w.busy === "code"}
              onChange={(e) => setCode(e.target.value)}
            />
          )}
        </Field>
        <button type="submit" className="lm-btn lm-st-mini" disabled={!code.trim() || w.busy === "code"}>
          {t(w.busy === "code" ? "trial.take.using" : "trial.take.use")}
        </button>
      </form>
      <Refused reason={w.refused.code} />
    </div>
  );
}

function Have({ trial }: { trial: TrialView }) {
  const w = useWrites();
  const now = useNow();
  const chosen = useMain((s) => s.settings?.choice === "athena_trial");
  const [giving, setGiving] = useState(false);
  const { granted_usd: given = 0, spent_usd: used = 0, left_usd: left = 0, plan } = trial;
  const over = trial.state === "used_up";
  // a plan that renews goes on being paid, whatever this computer forgets
  const renews = plan?.state === "active" || plan?.state === "late";
  const back = t(renews ? "trial.back.plan" : "trial.back");
  const why = over ? undefined : wordsOf(trial, "reason");
  const costs = costsOf(trial);
  const rows: [string, string][] = [
    [t("trial.set.left"), leftSum(left)],
    [t("trial.set.used"), usdOf(used)],
    [t("trial.set.given"), usdOf(given)],
    [t("trial.set.until"), trial.until ? dayOf(trial.until, now) : t("trial.set.untilFirst")],
    ...(plan ? [[t("trial.set.plan"), planWords(plan, now)] as [string, string]] : []),
  ];
  return (
    <div className="lm-trial-set">
      {chosen ? <p className="lm-st-hint">{t("trial.set.inUse")}</p> : null}
      <Meter value={given ? 1 - left / given : 1} label={t("trial.of", { left: leftSum(left), all: usdOf(given) })} warn={over || trial.low} />
      <dl className="lm-st-facts">
        {rows.map(([k, v]) => (
          <div key={k} style={{ display: "contents" }}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {costs ? <p className="lm-st-hint">{costs}</p> : null}
      {why ? (
        <p className="lm-st-warn" role="status" dir={wordsDir(why)}>
          {why}
        </p>
      ) : null}
      {over ? <TrialEnded /> : null}
      <div className="lm-st-acts">
        {!chosen && trial.state === "active" ? (
          <button type="button" className="lm-btn lm-st-mini" data-primary="" disabled={w.busy === "choose"} onClick={() => void w.run("choose", async () => useMain.getState().putSettings(await api.chooseEngine("athena_trial")))}>
            {t("trial.set.think")}
          </button>
        ) : null}
        {!over && (plan || trial.plan_offered) ? (
          <button type="button" className="lm-btn lm-st-mini" disabled={w.busy === "plan"} onClick={() => void w.run("plan", openPlan)}>
            {t(plan ? "trial.end.manage" : "trial.end.plan")}
          </button>
        ) : null}
        <button type="button" className="lm-btn lm-st-mini" disabled={w.busy === "look"} onClick={() => void w.run("look", async () => void (await lookAgain()))}>
          {t(w.busy === "look" ? "trial.set.looking" : "trial.set.look")}
        </button>
        <button type="button" className="lm-btn lm-st-mini" data-danger="" aria-expanded={giving} onClick={() => setGiving(!giving)}>
          {back}
        </button>
      </div>
      {giving ? (
        <div role="group" aria-label={t(renews ? "trial.back.plan.ask" : "trial.back.ask")}>
          <p className="lm-st-hint">{t(renews ? "trial.back.plan.why" : "trial.back.why")}</p>
          <div className="lm-st-acts">
            <button type="button" className="lm-btn lm-st-mini" data-danger="" disabled={w.busy === "back"} onClick={() => void w.run("back", async () => void (await writes(api.giveTrialBack())))}>
              {back}
            </button>
            <button type="button" className="lm-btn lm-st-mini" onClick={() => setGiving(false)}>
              {t("trial.back.keep")}
            </button>
          </div>
        </div>
      ) : null}
      {(["choose", "plan", "look", "back"] as const).map((k) => (
        <Refused key={k} reason={w.refused[k]} />
      ))}
    </div>
  );
}
