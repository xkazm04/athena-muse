// The quiet list on home (docs/features/needs.md): every need not kept yet, with when it goes, to open
// again, keep, or forget now. Keeping one here takes no offer.

import { useState } from "react";
import type { SpaceSummary } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { Fit, Hold, Refusal } from "../places/parts";
import { daysLeft, forgetNeed, keepNeed } from "./store";
import "./needs.css";

export function NeedList({ needs }: { needs: SpaceSummary[] }) {
  const [busy, setBusy] = useState("");
  const [refused, setRefused] = useState("");
  const act = async (id: string, step: () => Promise<void>) => {
    setBusy(id);
    setRefused("");
    try {
      await step();
    } catch (e) {
      setRefused(reasonOf(e, t("once.problem")));
    } finally {
      setBusy("");
    }
  };
  return (
    <>
      <Refusal text={refused} />
      {needs.length ? (
        <Fit as="ul" className="lm-on-list">
          {needs.map((need) => (
            <li key={need.id} className="lm-on-item">
              <button type="button" title={need.brief} onClick={() => useMain.getState().navigate({ view: "lumen", id: need.id, phase: null })}>
                <b dir="auto">{need.name}</b>
                <small>{t("once.goes", { n: daysLeft(need) })}</small>
              </button>
              <span className="lm-on-acts">
                <button type="button" className="lm-link" title={t("once.keep.title")} disabled={busy === need.id} onClick={() => void act(need.id, () => keepNeed(need.id, "static"))}>
                  {t("once.keep")}
                </button>
                <Hold label={t("once.forget")} disabled={busy === need.id} onDone={() => act(need.id, () => forgetNeed(need.id))} />
              </span>
            </li>
          ))}
        </Fit>
      ) : null}
    </>
  );
}
