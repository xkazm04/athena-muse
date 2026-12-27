// The quiet list on home (docs/features/needs.md): every need not kept yet, with when it goes, to open
// again, keep, or forget now. Keeping one here takes no offer. With more than a panel holds, a box finds one by
// its words.

import { useDeferredValue, useMemo, useState } from "react";
import type { SpaceSummary } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import { finder } from "../../lib/find";
import { Fit, Hold, Refusal } from "../places/parts";
import { daysLeft, forgetNeed, keepNeed } from "./store";
import "./needs.css";

/** With more needs than this, a box finds one. */
export const NEEDS_FIND = 12;
/** The rows made for the panel to choose from: more than any panel holds, the last talked to first. */
const ROWS = 60;

export function NeedList({ needs }: { needs: SpaceSummary[] }) {
  const [busy, setBusy] = useState("");
  const [refused, setRefused] = useState("");
  const [query, setQuery] = useState("");
  const asked = useDeferredValue(query);
  const findable = needs.length > NEEDS_FIND;
  const found = useMemo(() => {
    const finds = findable ? finder(asked) : null;
    return finds ? needs.filter(finds) : needs;
  }, [findable, asked, needs]);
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
      {findable ? (
        <input type="search" className="lm-pl-input lm-on-find" aria-label={t("once.list.find")} placeholder={t("once.list.find")} value={query} onChange={(e) => setQuery(e.target.value)} />
      ) : null}
      {needs.length && !found.length ? (
        <p className="lm-pl-meta" role="status">
          {t("once.list.find.none")}
        </p>
      ) : null}
      {found.length ? (
        <Fit as="ul" className="lm-on-list" over={Math.max(0, found.length - ROWS)}>
          {found.slice(0, ROWS).map((need) => (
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
