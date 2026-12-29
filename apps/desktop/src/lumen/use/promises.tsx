// The shared bar's promises on live data (DESIGN.md "The shared bar"), each a drawer over the stage:
// what waits on you (ADR 0051's pending), receipts of what was done (ADR 0047), the rules that hold here
// shown before they bite (the rulebook), and the sources a project's records came from, each of which
// can be forgotten on a hold (ADR 0061).

import { useRef, useState } from "react";
import * as api from "../../lib/api";
import type { PendingKind, PendingView, Receipt, ReceiptOutcome, RecordItem, RecordOrigin, RuleSource, SourceForgotten, SpaceRules } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { t, type MessageKey } from "../locale/t";
import { endOf } from "../places/project/routineWords";
import { HoldButton } from "../shell/parts";
import { drill, openSheet } from "../shell/state";
import { kindCount, originWords, when } from "./format";
import { RecordCard, Said, useLoad } from "./records";
import { openAt } from "./opens";

const PENDING: Record<PendingKind, MessageKey> = {
  card: "use.pending.card",
  twin_draft: "use.pending.twin_draft",
  unknown: "use.pending.unknown",
  overdue_request: "use.pending.overdue_request",
  overdue_commitment: "use.pending.overdue_commitment",
  day: "use.pending.day",
  behind: "use.pending.behind",
  routine_failing: "use.pending.routine_failing",
  routine_blocked: "use.pending.routine_blocked",
  routine_missed: "use.pending.routine_missed",
};

/** One record by its id, at L2: its history read, the newest revision shown. */
function RecordById({ id }: { id: string }) {
  const [load, retry] = useLoad<RecordItem[]>(id, () => api.recordHistory(id), t("use.history.problem"));
  return (
    <Said load={load} retry={retry} empty={(d) => (d.length ? null : t("use.evidence.none"))}>
      {(d) => <RecordCard record={d[d.length - 1]!} />}
    </Said>
  );
}

/** What waits on the person here: cards to sign, a twin's drafts, overdue requests and promises, and
 *  routines that fail or missed their run. A card opens on the sheet; a record opens at L2. */
export function Waiting({ spaceId }: { spaceId: string }) {
  const beat = useMain((s) => s.cardsRev);
  const [load, retry] = useLoad<PendingView>(spaceId, () => api.pending(spaceId), t("use.pending.problem"), beat);
  return (
    <div className="lm-u-drawer">
      <p className="lm-lead">{t("use.pending.lead")}</p>
      <Said load={load} retry={retry} empty={(d) => (d.items.length ? null : t("use.pending.none"))}>
        {(d) => (
          <section className="lm-records" aria-label={t("use.pending.heading")}>
            <h5>{d.counts.total ? t("use.pending.count", { n: d.counts.total }) : t("use.pending.none")}</h5>
            <div className="lm-rows">
              {d.items.map((item, i) => {
                const end = item.kind === "routine_blocked" ? endOf(item.reason, spaceId) : null;
                const meta = [t(PENDING[item.kind]), item.since ? when(item.since) : "", end ? t(end.label) : ""].filter(Boolean).join(" · ");
                const card = item.kind === "card" || item.kind === "twin_draft";
                const record = item.kind === "overdue_request" || item.kind === "overdue_commitment" || item.kind === "unknown";
                const page = item.kind === "day" || item.kind === "behind";
                const inner = (
                  <>
                    <span>
                      <b>{item.line}</b>
                      <small>{meta}</small>
                    </span>
                    {card || record || page || end ? <i className="lm-chev" aria-hidden="true" /> : null}
                  </>
                );
                return card || record || page || end ? (
                  <button
                    key={`${item.ref}-${i}`}
                    type="button"
                    className="lm-row"
                    data-ref={item.line}
                    title={item.line}
                    onClick={() => (end ? end.go() : card ? openSheet(item.ref) : page ? openAt(spaceId, item.ref) : drill(item.line, <RecordById id={item.ref} />))}
                  >
                    {inner}
                  </button>
                ) : (
                  <div key={`${item.ref}-${i}`} className="lm-row" data-ref={item.line} title={item.line}>
                    {inner}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </Said>
      <p className="lm-from">{t("use.pending.from")}</p>
    </div>
  );
}

const OUTCOME: Record<ReceiptOutcome, MessageKey> = { ok: "use.receipts.ok", unknown: "use.receipts.unknown", failed: "use.receipts.failed" };

/** Every receipt of what was done here, newest first, a page at a time. */
export function Receipts({ spaceId }: { spaceId: string }) {
  const [more, setMore] = useState<Receipt[]>([]);
  const [next, setNext] = useState<string | undefined>();
  const [problem, setProblem] = useState("");
  const beat = useMain((s) => s.cardsRev);
  const shown = useRef<Receipt[]>([]);
  const [load, retry] = useLoad(
    spaceId,
    async () => {
      const page = await api.spaceReceipts(spaceId, { limit: 30 });
      const fresh = new Set(page.receipts.map((r) => r.id));
      // Read again after a signature: what was already read stays below the new, with its cursor.
      if (shown.current.some((r) => fresh.has(r.id))) setMore(shown.current.filter((r) => !fresh.has(r.id)));
      else {
        setNext(page.next);
        setMore([]);
      }
      return page;
    },
    t("use.receipts.problem"),
    beat,
  );
  shown.current = load.state === "ready" ? [...load.data.receipts, ...more] : [];
  const older = async () => {
    if (!next) return;
    setProblem("");
    try {
      const page = await api.spaceReceipts(spaceId, { limit: 30, before: next });
      setMore((m) => [...m, ...page.receipts]);
      setNext(page.next);
    } catch (e) {
      setProblem(reasonOf(e, t("use.receipts.problem")));
    }
  };
  return (
    <div className="lm-u-drawer">
      <p className="lm-lead">{t("use.receipts.lead")}</p>
      <Said load={load} retry={retry} empty={(d) => (d.receipts.length ? null : t("use.receipts.none"))}>
        {(d) => (
          <section className="lm-records" aria-label={t("use.receipts.heading")}>
            <h5>{t("use.receipts.heading")}</h5>
            <div className="lm-rows">
              {[...d.receipts, ...more].map((r) => (
                <div key={r.id} className="lm-row lm-u-receipt" data-ref={t("use.receipts.ref", { summary: r.summary })} title={r.summary}>
                  <span>
                    <b>{r.summary}</b>
                    <small>{[when(r.at), r.actor, r.target].filter(Boolean).join(" · ")}</small>
                    {r.reason ? <small>{r.reason}</small> : null}
                  </span>
                  <span className={r.outcome === "ok" ? "lm-chip" : "lm-chip lm-chip--warn"}>{t(OUTCOME[r.outcome])}</span>
                </div>
              ))}
            </div>
            {next ? (
              <button type="button" className="lm-btn lm-u-older" onClick={() => void older()}>
                {t("use.receipts.older")}
              </button>
            ) : null}
            {problem ? (
              <p className="lm-u-warn" role="alert">
                {problem}
              </p>
            ) : null}
          </section>
        )}
      </Said>
      <p className="lm-from">{t("use.receipts.from")}</p>
    </div>
  );
}

const RULE_SOURCE: Record<RuleSource, MessageKey> = {
  phase: "use.rules.phase",
  catalog: "use.rules.catalog",
  twin: "use.rules.twin",
  agent: "use.rules.agent",
  spend: "use.rules.spend",
  local_only: "use.rules.local_only",
  core_recall: "use.rules.core_recall",
};

/** Every rule that holds in this project, by where it comes from, before it bites. */
export function Rules({ spaceId }: { spaceId: string }) {
  const [load, retry] = useLoad<SpaceRules>(spaceId, () => api.spaceRules(spaceId), t("use.rules.problem"));
  return (
    <div className="lm-u-drawer">
      <p className="lm-lead">{t("use.rules.lead")}</p>
      <Said load={load} retry={retry} empty={(d) => (d.rules.length ? null : t("use.rules.none"))}>
        {(d) => (
          <section className="lm-records" aria-label={t("use.rules.heading")}>
            <h5>{t("use.rules.heading")}</h5>
            <div className="lm-rows">
              {d.rules.map((r, i) => (
                <div key={`${r.source}-${r.covers}-${i}`} className="lm-row lm-u-rule" data-ref={t("use.rules.ref", { rule: r.rule })}>
                  <span>
                    <b>{r.rule}</b>
                    <small>{[t(RULE_SOURCE[r.source]), r.covers].join(" · ")}</small>
                    <small>{r.reason}</small>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </Said>
      <p className="lm-from">{t("use.rules.from")}</p>
    </div>
  );
}

interface Source {
  origin: RecordOrigin;
  records: number;
  kinds: Map<RecordItem["kind"], number>;
}

function sourcesOf(records: RecordItem[]): Source[] {
  const by = new Map<string, Source>();
  for (const r of records) {
    if (!r.origin) continue;
    const key = `${r.origin.kind}:${r.origin.ref}`;
    const s = by.get(key) ?? { origin: r.origin, records: 0, kinds: new Map() };
    s.records++;
    s.kinds.set(r.kind, (s.kinds.get(r.kind) ?? 0) + 1);
    by.set(key, s);
  }
  return [...by.values()].sort((a, b) => b.records - a.records);
}

/** Where this project's records came from; one source forgotten on a hold, every revision of it. */
export function Sources({ spaceId, closed }: { spaceId: string; closed: boolean }) {
  const loadReport = useMain((s) => s.loadReport);
  const [load, retry] = useLoad<RecordItem[]>(spaceId, () => api.spaceRecords(spaceId), t("use.records.problem"));
  const [done, setDone] = useState<{ what: string; out: SourceForgotten } | null>(null);
  const [problem, setProblem] = useState("");
  const forget = async (s: Source) => {
    setProblem("");
    try {
      const out = await api.forgetSource(spaceId, s.origin);
      setDone({ what: originWords(s.origin), out });
      retry();
      void loadReport(spaceId);
    } catch (e) {
      setProblem(reasonOf(e, t("use.sources.problem")));
    }
  };
  return (
    <div className="lm-u-drawer">
      <p className="lm-lead">{t("use.sources.lead")}</p>
      {done ? (
        <p className="lm-u-done" role="status">
          {t("use.sources.done", { what: done.what, n: done.out.revisions, parts: done.out.dropped.length })}
        </p>
      ) : null}
      {problem ? (
        <p className="lm-u-warn" role="alert">
          {problem}
        </p>
      ) : null}
      <Said load={load} retry={retry} empty={(d) => (sourcesOf(d).length ? null : t("use.sources.none"))}>
        {(d) => (
          <section className="lm-records" aria-label={t("use.sources.heading")}>
            <h5>{t("use.sources.heading")}</h5>
            <div className="lm-rows">
              {sourcesOf(d).map((s) => {
                const what = originWords(s.origin);
                return (
                  <div key={`${s.origin.kind}:${s.origin.ref}`} className="lm-row lm-u-version" data-ref={t("use.sources.ref", { what })} title={what}>
                    <span>
                      <b>{what}</b>
                      <small>{[...s.kinds].map(([k, n]) => kindCount(k, n)).join(" · ")}</small>
                    </span>
                    <span className="lm-u-hold">
                      <HoldButton key={`${s.origin.kind}:${s.origin.ref}:${s.records}`} disabled={closed} onDone={() => void forget(s)}>
                        <span>{t("use.sources.forget")}</span>
                      </HoldButton>
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </Said>
      <p className="lm-from">{t("use.sources.from")}</p>
    </div>
  );
}
