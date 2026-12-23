// Every answer stays listed and can be changed (DESIGN.md "No dead ends"): what was asked, what was
// chosen, and who chose it. In an interview's wing every answer shows; beside a wide intake the two latest
// do, the rest behind one row, and while one is reopened only that one, so the question keeps its room.

import { useState } from "react";
import type { Answer, AnswerSource, BuildUp, Question } from "../../lib/contract";
import { comma } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import { answersOf, optionLabel, questionsNow } from "./rules";

const HOW: Partial<Record<AnswerSource, MessageKey>> = {
  athena: "journey.how.athena",
  assumed: "journey.how.assumed",
  note: "journey.how.note",
  memory: "journey.how.memory",
};

/** Long multi answers read as "Tracker, CI and 3 more"; the whole list stays as the tooltip. */
export function answerWords(q: Question, a: Answer, full = false): string {
  const l = a.values.map((v) => optionLabel(q, v));
  if (full || l.length <= 3) return l.join(comma());
  return t("journey.answers.andMore", { list: l.slice(0, 2).join(comma()), n: l.length - 2 });
}

export function Answers({
  b,
  compact,
  reopened,
  onReopen,
}: {
  b: BuildUp;
  /** Beside a wide intake: the two latest, the rest folded. */
  compact: boolean;
  reopened: string | null;
  onReopen: (q: Question) => void;
}) {
  const [all, setAll] = useState(false);
  const plan = b.plan;
  if (!plan) return null;
  const signed = b.state === "signed"; // a signed build-up's answers stand: the daemon changes none
  const done = questionsNow(plan, answersOf(b))
    .map((q) => [q, b.answers.find((a) => a.question === q.id)] as const)
    .filter((x): x is readonly [Question, Answer] => !!x[1]);
  if (!done.length) {
    return compact ? null : (
      <ol className="jr-decs">
        <li className="jr-none">{t("journey.answers.none")}</li>
      </ol>
    );
  }
  const hide = !compact || all ? 0 : reopened ? done.length - 1 : Math.max(0, done.length - 2);
  return (
    <ol className="jr-decs" data-compact={compact ? "" : undefined} aria-label={t("journey.answers.label")}>
      {hide > 0 ? (
        <li className="jr-more">
          <button type="button" onClick={() => setAll(true)}>
            {t("journey.answers.earlier", { n: hide })}
          </button>
        </li>
      ) : all && compact && done.length > 2 ? (
        <li className="jr-more">
          <button type="button" onClick={() => setAll(false)}>
            {t("journey.answers.fewer")}
          </button>
        </li>
      ) : null}
      {done.map(([q, a], i) => {
        const hidden = compact && reopened && !all ? q.id !== reopened : i < hide;
        if (hidden) return null;
        const how = HOW[a.source];
        const words = answerWords(q, a);
        const full = answerWords(q, a, true);
        const name = q.short || t(`journey.module.${q.module}`);
        const said = (
          <>
            <span className="jr-dec__k">{name}</span>
            <span className="jr-dec__v">
              <i aria-hidden="true">✓</i>
              {words}
            </span>
            {how ? <small className="jr-dec__how">{t(how)}</small> : null}
          </>
        );
        return (
          <li key={q.id} className="jr-dec" data-on={reopened === q.id ? "" : undefined} data-how={a.source}>
            {signed ? (
              <div className="jr-dec__b" title={`${name}: ${full}${a.note ? ` · ${a.note}` : ""}`}>
                {said}
              </div>
            ) : (
              <button
                type="button"
                className="jr-dec__b"
                aria-label={t("journey.answers.changeLabel", { name, value: full })}
                title={`${name}: ${full}${a.note ? ` · ${a.note}` : ""}`}
                onClick={() => onReopen(q)}
              >
                {said}
                <span className="jr-dec__c" aria-hidden="true">
                  <span className="jr-dec__cw">{t("journey.answers.change")}</span>
                  <i className="lm-chev" />
                </span>
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
