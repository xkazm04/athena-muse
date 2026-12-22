// How the report came to be, and the person's hand on it (ADRs 0044, 0045): every version kept, each
// part marked composed, reused or edited, a rollback that saves an earlier layout as the newest (never
// rewriting history), arranging again for a question or like a question answered before, and one part
// made wider, narrower or taken off through the same door a composed spec passes (`PUT .../spec`).

import { useState, type FormEvent } from "react";
import * as api from "../../lib/api";
import type { Block, ReportPatternList, ReportSaved, ReportVersionList, ReportView } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { comma } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import { HoldButton } from "../shell/parts";
import { unfocus } from "../shell/state";
import { kindWord, when } from "./format";
import { Said, useLoad } from "./records";

const SAVED: Record<ReportSaved, MessageKey> = {
  composed: "use.saved.composed",
  reused: "use.saved.reused",
  pinned: "use.saved.pinned",
  edited: "use.saved.edited",
  rollback: "use.saved.rollback",
  forgot: "use.saved.forgot",
};

/** Runs one change to the report, then reads it again; says a refusal in its own words. */
function useChange(spaceId: string): { busy: boolean; problem: string; run: (go: () => Promise<unknown>, after?: () => void) => Promise<void> } {
  const loadReport = useMain((s) => s.loadReport);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const run = async (go: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setProblem("");
    try {
      await go();
      await loadReport(spaceId);
      after?.();
    } catch (e) {
      setProblem(reasonOf(e, t("use.change.problem")));
    } finally {
      setBusy(false);
    }
  };
  return { busy, problem, run };
}

/** The versions drawer: arrange for a question, a question answered before, and every version kept. */
export function Versions({ spaceId, view, closed }: { spaceId: string; view: ReportView | null; closed: boolean }) {
  const [versions, retry] = useLoad<ReportVersionList>(`${spaceId}:${view?.version ?? 0}`, () => api.reportVersions(spaceId), t("use.versions.problem"));
  const [patterns] = useLoad<ReportPatternList>(`${spaceId}:p:${view?.version ?? 0}`, () => api.reportPatterns(spaceId), t("use.versions.problem"));
  const [question, setQuestion] = useState(view?.spec.question ?? "");
  const change = useChange(spaceId);

  const arrange = (q: string) => change.run(() => api.composeReport(spaceId, q.trim() ? { question: q.trim() } : undefined), unfocus);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void arrange(question);
  };

  return (
    <div className="lm-u-drawer">
      <p className="lm-lead">{t("use.versions.lead")}</p>
      <form className="lm-u-ask" onSubmit={submit}>
        <label htmlFor="lm-u-question">{t("use.versions.question")}</label>
        <div>
          <input id="lm-u-question" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t("use.versions.placeholder")} disabled={closed || change.busy} />
          <button type="submit" className="lm-btn" disabled={closed || change.busy}>
            {change.busy ? t("use.composing") : t("use.recompose")}
          </button>
        </div>
      </form>
      {change.problem ? (
        <p className="lm-u-warn" role="alert">
          {change.problem}
        </p>
      ) : null}
      {patterns.state === "ready" && patterns.data.patterns.length ? (
        <section className="lm-records" aria-label={t("use.patterns.heading")}>
          <h5>{t("use.patterns.heading")}</h5>
          <div className="lm-rows">
            {patterns.data.patterns.map((p) => (
              <button key={`${p.question}-${p.version}`} type="button" className="lm-row" disabled={closed || change.busy} onClick={() => void arrange(p.question)} title={p.question}>
                <span>
                  <b>{p.question}</b>
                  <small>{t("use.patterns.meta", { n: p.spec.blocks.length, version: p.version, kinds: p.kinds.map((k) => kindWord(k)).join(comma()) })}</small>
                </span>
                <i className="lm-chev" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      ) : null}
      <section className="lm-records" aria-label={t("use.versions.heading")}>
        <h5>{t("use.versions.heading")}</h5>
        <Said load={versions} retry={retry} empty={(d) => (d.versions.length ? null : t("use.versions.none"))}>
          {(d) => (
            <div className="lm-rows">
              {d.versions.map((v) => (
                <div key={v.version} className="lm-row lm-u-version" data-ref={t("use.versions.ref", { n: v.version, title: v.title })}>
                  <span>
                    <b>{t("use.versions.title", { n: v.version, title: v.title })}</b>
                    <small>
                      {[t(SAVED[v.saved]), when(v.saved_at), t("use.kicker.parts", { n: v.blocks }), v.question ? t("use.versions.for", { question: v.question }) : ""].filter(Boolean).join(" · ")}
                    </small>
                  </span>
                  {v.current ? (
                    <span className="lm-chip">{t("use.versions.current")}</span>
                  ) : (
                    <span className="lm-u-hold">
                      <HoldButton disabled={closed || change.busy} onDone={() => void change.run(() => api.rollbackReport(spaceId, v.version), unfocus)}>
                        <span>{t("use.versions.rollback")}</span>
                      </HoldButton>
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </Said>
      </section>
      <p className="lm-from">{t("use.versions.from")}</p>
    </div>
  );
}

/** One part's place on the report, in its column: how it came to be, and the person's hand on it. */
export function Arrange({ spaceId, view, block, closed }: { spaceId: string; view: ReportView; block: Block; closed: boolean }) {
  const change = useChange(spaceId);
  const pinBlock = useMain((s) => s.pinBlock);
  const pinned = view.pinned.includes(block.id);
  const made = view.made?.[block.id] ?? (view.default ? "reused" : "composed");
  const edit = (next: Block[]) => change.run(() => api.editReport(spaceId, { ...view.spec, blocks: next }));
  const resize = (by: number) => edit(view.spec.blocks.map((b) => (b.id === block.id ? { ...b, span: Math.max(3, Math.min(12, b.span + by)) } : b)));
  const off = () => change.run(() => api.editReport(spaceId, { ...view.spec, blocks: view.spec.blocks.filter((b) => b.id !== block.id) }), unfocus);
  return (
    <section className="lm-u-arrange" aria-label={t("use.arrange.heading")}>
      <h5>{t("use.arrange.heading")}</h5>
      <p className="lm-u-quiet">{t(MADE[made])}</p>
      <div className="lm-u-acts">
        <button type="button" className="lm-u-mini" disabled={closed || change.busy} onClick={() => void pinBlock(spaceId, block.id, !pinned)}>
          {pinned ? t("use.arrange.unpin") : t("use.arrange.pin")}
        </button>
        <button type="button" className="lm-u-mini" disabled={closed || change.busy || block.span >= 12} onClick={() => void resize(2)}>
          {t("use.arrange.wider")}
        </button>
        <button type="button" className="lm-u-mini" disabled={closed || change.busy || block.span <= 3} onClick={() => void resize(-2)}>
          {t("use.arrange.narrower")}
        </button>
        <span className="lm-u-hold">
          <HoldButton disabled={closed || change.busy || view.spec.blocks.length < 2} onDone={() => void off()}>
            <span>{t("use.arrange.off")}</span>
          </HoldButton>
        </span>
      </div>
      {change.problem ? (
        <p className="lm-u-warn" role="alert">
          {change.problem}
        </p>
      ) : null}
    </section>
  );
}

const MADE: Record<"composed" | "reused" | "edited", MessageKey> = {
  composed: "use.made.composed",
  reused: "use.made.reused",
  edited: "use.made.edited",
};
