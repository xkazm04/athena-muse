// What an engine's try sends, or would, and what a real one costs: the daemon's own preview, drawn the same
// in Settings and in the setup.

import type { CandidateProbe, EngineOption } from "../../lib/contract";
import { worded, wordsOf } from "../locale/said";
import { t } from "../locale/t";
import { Refused, usd } from "./parts";
import "./settings.css";

/** What a real try costs, in words, before it is sent. */
export function costWords(option: EngineOption, probe: CandidateProbe): string {
  if (option.billing === "own_key")
    return probe.sent.cost_usd !== undefined ? t("settings.try.cost.key", { cost: usd(probe.sent.cost_usd, true) }) : t("settings.try.cost.keyWords", { cost: worded(probe.sent).cost });
  if (option.billing === "plan") return t("settings.try.cost.plan");
  if (option.billing === "gift") return t("settings.try.cost.gift");
  return option.destination === "device" ? t("settings.try.cost.device") : t("settings.try.cost.none");
}

/** What a try sends, or would: who receives it, how it signs in, the exact words, and its size and cost (est.). */
export function Sent({ probe, after }: { probe: CandidateProbe; after: boolean }) {
  const s = worded(probe.sent);
  return (
    <div className="lm-st-sec">
      <h3>{after ? t("settings.try.sentHead") : t("settings.try.previewHead")}</h3>
      <dl className="lm-st-facts">
        <dt>{t("settings.try.to")}</dt>
        <dd>{s.to}</dd>
        <dt>{t("settings.try.credential")}</dt>
        <dd>{s.credential}</dd>
        {s.framing ? (
          <>
            <dt>{t("settings.try.framing")}</dt>
            <dd>{s.framing}</dd>
          </>
        ) : null}
        <dt>{t("settings.try.size")}</dt>
        <dd>{t("settings.try.sizeWords", { n: s.tokens, chars: s.characters, tokens: s.tokens })}</dd>
        <dt>{t("settings.try.cost")}</dt>
        <dd>{s.cost_usd !== undefined ? usd(s.cost_usd, true) : s.cost}</dd>
        {s.kept ? (
          <>
            <dt>{t("settings.try.kept")}</dt>
            <dd>{s.kept}</dd>
          </>
        ) : null}
        {s.not_sent ? (
          <>
            <dt>{t("settings.try.notSent")}</dt>
            <dd>{s.not_sent}</dd>
          </>
        ) : null}
      </dl>
      <pre className="lm-st-code">{s.text}</pre>
      {after ? (
        probe.ok ? (
          <p className="lm-st-ok" role="status">
            {t("settings.try.ok", { model: probe.model ?? "", ms: probe.latency_ms ?? 0 })}
            {probe.reply ? ` ${t("settings.try.reply", { text: probe.reply })}` : ""}
          </p>
        ) : (
          <Refused reason={wordsOf(probe, "error") ?? probe.sign_in_reason ?? t("settings.try.failed")} what={t("settings.try.what")} />
        )
      ) : null}
      {after && !s.left ? <p className="lm-st-hint">{t("settings.try.stayed")}</p> : null}
    </div>
  );
}
