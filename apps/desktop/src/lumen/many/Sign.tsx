// The one signature for all that is ticked (ADR 0189): what she may read, who reads it and where the words go, what
// it uses of the plan, and what is not agreed by it. Held, it takes them in.

import { useEffect, useState } from "react";
import * as api from "../../lib/api";
import type { ManyPaper } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { numberFormat } from "../locale/format";
import { t } from "../locale/t";
import { stamp } from "../places/load";
import { Refusal } from "../places/parts";
import { HoldButton } from "../shell/parts";
import { sign, useMany } from "./data";
import { Page } from "./Page";
import { lastOf } from "./words";

export function Sign({ onBack, onSigned }: { onBack: () => void; onSigned: () => void }) {
  const refusal = useMany((s) => s.refusal);
  const [paper, setPaper] = useState<ManyPaper | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let live = true;
    api.manyPaper().then(
      (p) => live && setPaper(p),
      (e: unknown) => live && setProblem(reasonOf(e, t("many.sign.problem"))),
    );
    return () => {
      live = false;
    };
  }, []);
  if (!paper) return <Page>{problem ? <Refusal text={problem} /> : <p className="lm-pl-meta">{t("many.reading")}</p>}</Page>;
  const { n } = paper;
  return (
    <Page>
      <div className="lm-mn-paper">
        <ul>
          <li title={paper.folder}>{t("many.sign.reads", { folder: lastOf(paper.folder) })}</li>
          <li>{t("many.sign.never")}</li>
          <li>{paper.simulated ? t("many.sign.simulated") : paper.provider ? t("many.sign.cloud", { engine: paper.engine, provider: paper.provider }) : paper.engine ? t("many.sign.here", { engine: paper.engine }) : t("many.sign.nobody")}</li>
          <li>{t("many.sign.nothing")}</li>
          <li>
            {t("many.sign.later")} {t("many.sign.undo")}
          </li>
        </ul>
        <section aria-label={t("many.sign.uses")}>
          <h2>{t("many.sign.uses")}</h2>
          <p>{t("many.sign.calls", { n: paper.calls, tokens: numberFormat().format(paper.tokens) })}</p>
          {paper.limits.map((l) => (
            <p key={l.label}>
              {l.resets_at ? t("many.sign.limit.until", { label: l.label, pct: Math.round(l.used_pct), when: stamp(l.resets_at) }) : t("many.sign.limit", { label: l.label, pct: Math.round(l.used_pct) })}
            </p>
          ))}
          <p>{t(paper.held ? "many.sign.held" : "many.sign.stops")}</p>
          {paper.reason ? <Refusal text={t("many.sign.cannot", { reason: paper.reason })} /> : null}
        </section>
        <div className="lm-mn-hold">
          <HoldButton onDone={() => void sign().then((done) => done && onSigned())}>{t("many.sign.hold", { n })}</HoldButton>
          <button type="button" className="lm-link" onClick={onBack}>
            {t("many.sign.back")}
          </button>
        </div>
        <Refusal text={refusal} />
      </div>
    </Page>
  );
}
