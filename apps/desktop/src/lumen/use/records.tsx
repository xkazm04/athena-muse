// Provenance in reach (DESIGN.md "The shared bar"): the records behind a figure at L1, and one record at
// L2 with every revision, who wrote it, where its facts came from, and its figures with their unit and
// currency. At L1, a row the reader rests on is tied to the figure it gives by a thread of light.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { Binding, Evidence, EvidenceItem, RecordItem } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { t } from "../locale/t";
import { clearThreads, thread } from "../shell/attention";
import { drill, useLayers } from "../shell/state";
import { usePart } from "./context";
import { showFile } from "../pages/bringing";
import { byWords, fieldValue, fieldWord, figure, kindWord, originWords, recordName, when } from "./format";

export type Load<T> = { state: "reading" } | { state: "ready"; data: T } | { state: "problem"; reason: string };

/** Reads once per key, again on `retry`; a late answer for an older key is dropped. When only `beat`
 *  moves, the same thing is read again behind what is on screen, which stays until the answer is here (and
 *  stays if the read fails), so a list keeps its place. */
export function useLoad<T>(key: string | null, read: () => Promise<T>, problem: string, beat = 0): [Load<T>, () => void] {
  const [load, setLoad] = useState<Load<T>>({ state: "reading" });
  const [n, setN] = useState(0);
  const latest = useRef(read);
  latest.current = read;
  const asked = useRef("");
  useEffect(() => {
    if (key === null) return;
    let live = true;
    const what = `${n} ${key}`;
    const again = asked.current === what;
    asked.current = what;
    if (!again) setLoad({ state: "reading" });
    const failed = (reason: string) => setLoad((l) => (again && l.state === "ready" ? l : { state: "problem", reason }));
    Promise.resolve()
      .then(() => latest.current())
      .then(
        (data) => {
          if (!live) return;
          if (data === undefined || data === null) failed(problem);
          else setLoad({ state: "ready", data });
        },
        (e: unknown) => live && failed(reasonOf(e, problem)),
      );
    return () => {
      live = false;
    };
  }, [key, n, problem, beat]);
  return [load, useCallback(() => setN((x) => x + 1), [])];
}

/** Reading, refused with a retry, or nothing: said the same way in every column. */
export function Said<T>({ load, retry, empty, children }: { load: Load<T>; retry: () => void; empty?: (data: T) => string | null; children: (data: T) => ReactNode }) {
  if (load.state === "reading")
    return (
      <p className="lm-wait" role="status">
        {t("use.reading.records")}
      </p>
    );
  if (load.state === "problem")
    return (
      <div className="lm-problem" role="alert">
        <p>{load.reason}</p>
        <button type="button" className="lm-btn" onClick={retry}>
          {t("panel.retry")}
        </button>
      </div>
    );
  const none = empty?.(load.data);
  if (none) return <p className="lm-u-quiet">{none}</p>;
  return <>{children(load.data)}</>;
}

/** The figure a panel shows, to tie a record to it. */
export function figureOf(panelId: string): Element | null {
  return document.querySelector(`[data-lm-panel="${CSS.escape(panelId)}"] [data-lm-figure]`);
}

/** The records a binding reads now, newest first; each opens at L2, and a thread ties it to the figure. */
export function EvidenceRows({
  binding,
  heading,
  word,
  action,
}: {
  binding: Binding;
  heading?: string;
  /** The part's own word for a figure without a unit. */
  word?: string;
  /** An action beside each row (a track's verdict). */
  action?: (item: EvidenceItem, done: () => void) => ReactNode;
}) {
  const { spaceId, panelId } = usePart();
  const key = `${spaceId}:${JSON.stringify(binding)}`;
  const [load, retry] = useLoad<Evidence>(key, () => api.reportEvidence(spaceId, binding), t("use.records.problem"));
  const focused = useLayers((s) => s.focused === panelId);
  useEffect(() => () => clearThreads(), []);
  const tie = (row: Element) => {
    const fig = figureOf(panelId);
    if (!focused || !fig) return;
    clearThreads();
    thread(fig, row, { flow: true });
  };
  return (
    <section className="lm-records" aria-label={heading ?? t("use.records.heading")}>
      <h5>{heading ?? t("use.records.heading")}</h5>
      <Said load={load} retry={retry} empty={(d) => (d.items.length ? null : t("use.evidence.none"))}>
        {(d) => (
          <>
            <div className="lm-rows">
              {d.items.map((item) => (
                <EvidenceRow key={item.record.id} item={item} word={word} onRest={tie} action={action ? action(item, retry) : null} />
              ))}
            </div>
            {d.total > d.items.length ? <p className="lm-from">{t("use.records.partial", { shown: d.items.length, n: d.total })}</p> : null}
          </>
        )}
      </Said>
    </section>
  );
}

function EvidenceRow({ item, word, onRest, action }: { item: EvidenceItem; word?: string; onRest: (row: Element) => void; action: ReactNode }) {
  const r = item.record;
  const name = recordName(r);
  const fig = typeof item.figure === "number" ? figure(item.figure, item.unit, word) : null;
  const overdue = typeof item.computed?.days_overdue === "number" ? t("use.overdue", { n: item.computed.days_overdue }) : null;
  const meta = [kindWord(r.kind, 1), when(typeof r.body.measured_at === "string" ? r.body.measured_at : r.created), overdue].filter(Boolean).join(" · ");
  const open = () => drill(name, <RecordCard record={r} />);
  return (
    <div className="lm-u-erow" data-ref={t("use.records.ref", { kind: kindWord(r.kind, 1), name })}>
      <button
        type="button"
        className="lm-row"
        onClick={open}
        onMouseEnter={(e) => onRest(e.currentTarget)}
        onFocus={(e) => onRest(e.currentTarget)}
        onMouseLeave={() => clearThreads()}
        title={name}
      >
        <span>
          <b>{name}</b>
          <small>{meta}</small>
        </span>
        {fig ? <span className="lm-u-mono">{fig}</span> : <i className="lm-chev" aria-hidden="true" />}
      </button>
      {action}
    </div>
  );
}

/** The fields that change between two revisions, and how. */
function changes(before: RecordItem | undefined, after: RecordItem): string[] {
  if (!before) return [];
  const keys = new Set([...Object.keys(before.body), ...Object.keys(after.body)]);
  const out: string[] = [];
  for (const k of keys) {
    if (JSON.stringify(before.body[k]) === JSON.stringify(after.body[k])) continue;
    out.push(t("use.history.change", { field: fieldWord(k), from: fieldValue(before, k), to: fieldValue(after, k) }));
  }
  return out;
}

/** L2: one record, field by field as it stands now, where it came from, and every revision before it. */
export function RecordCard({ record }: { record: RecordItem }) {
  const [load, retry] = useLoad<RecordItem[]>(record.id, () => api.recordHistory(record.id), t("use.history.problem"));
  const latest = load.state === "ready" && load.data.length ? load.data[load.data.length - 1]! : record;
  const name = recordName(latest);
  const fields = Object.keys(latest.body);
  return (
    <div className="lm-u-record">
      <div className="lm-u-stats">
        <div className="lm-u-stat">
          <small>{t("use.record.kind")}</small>
          <b>{kindWord(latest.kind, 1)}</b>
        </div>
        <div className="lm-u-stat">
          <small>{t("use.record.rev")}</small>
          <b>{latest.rev}</b>
        </div>
        <div className="lm-u-stat">
          <small>{t("use.record.by")}</small>
          <b>{byWords(latest.by)}</b>
        </div>
      </div>
      <dl className="lm-fields">
        {fields.map((f) => {
          const v = fieldValue(latest, f);
          return (
            <div key={f} data-ref={t("use.record.fieldRef", { name, field: fieldWord(f), value: v })}>
              <dt>{fieldWord(f)}</dt>
              <dd>{v}</dd>
            </div>
          );
        })}
      </dl>
      <h5>{t("use.record.origin")}</h5>
      <p>{t("use.record.came", { origin: originWords(latest.origin), by: byWords(latest.by), when: when(latest.created) })}</p>
      {latest.origin?.kind === "file" ? (
        <button type="button" className="lm-btn" onClick={() => showFile(latest.origin!.ref)}>
          {t("bring.origin")}
        </button>
      ) : null}
      {latest.removed ? <p className="lm-u-warn">{t("use.record.removed")}</p> : null}
      <h5>{t("use.history.heading")}</h5>
      <Said load={load} retry={retry}>
        {(revs) => (
          <ol className="lm-u-history">
            {[...revs].reverse().map((r, i, all) => {
              const changed = changes(all[i + 1], r);
              return (
                <li key={r.id}>
                  <b>{t("use.history.rev", { rev: r.rev, by: byWords(r.by), when: when(r.created) })}</b>
                  <small>{originWords(r.origin)}</small>
                  {changed.length ? <span>{changed.join(" · ")}</span> : r.rev === 1 ? <span>{t("use.history.first")}</span> : null}
                </li>
              );
            })}
          </ol>
        )}
      </Said>
      <p className="lm-from">{t("use.record.kept")}</p>
    </div>
  );
}
