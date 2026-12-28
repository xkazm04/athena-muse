// Everything they told, as a view of its own: each fact, and under what came from the same words those words once, and each answer, to be given anew.

import type { BuildUp } from "../../lib/contract";
import { answersOf, questionsNow } from "../journey/rules";
import { t } from "../locale/t";
import { useEscape } from "./here";

export function Told({ b, onAgain, onClose }: { b: BuildUp; onAgain: (question: string) => void; onClose: () => void }) {
  useEscape(onClose);
  const heard = b.heard ?? [];
  const asked = b.plan ? questionsNow(b.plan, answersOf(b)).filter((q) => b.answers.some((a) => a.question === q.id)) : [];
  return (
    <section className="lm-iv__told" aria-label={t("interview.told.title")}>
      <header>
        <h1>{t("interview.told.title")}</h1>
        <button type="button" className="lm-iv__back" autoFocus onClick={onClose}>
          {t("interview.told.close")}
        </button>
      </header>
      {heard.length ? (
        <dl>
          {heard.map((h, i) => (
            <div key={h.what}>
              <dt dir="auto">{h.what}</dt>
              <dd dir="auto">{h.value}</dd>
              {h.words && h.words !== h.value && h.words !== heard[i + 1]?.words ? (
                <q dir="auto">{h.words}</q>
              ) : null}
            </div>
          ))}
        </dl>
      ) : null}
      {asked.length ? (
        <>
          <h2>{t("interview.told.answers")}</h2>
          <ol>
            {asked.map((q) => (
              <li key={q.id}>
                <span dir="auto">{q.ask}</span>
                <b dir="auto">{b.carry.find((c) => c.question === q.id)?.line}</b>
                <button type="button" onClick={() => onAgain(q.id)} aria-label={t("interview.told.again.of", { ask: q.ask })}>
                  {t("interview.told.again")}
                </button>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </section>
  );
}
