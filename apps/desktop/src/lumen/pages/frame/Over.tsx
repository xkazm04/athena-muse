// The cards Athena lays over a page of hers: they are the window's own, so what they say is true whatever the page says.
// A question before something that keeps somebody safe changes; what she would write to somebody, which nobody sends but
// the person; what would leave as a file, shown before it is kept; and the past of one record.

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { OwnField, OwnSet, PageActBody, PageChange, PageTakeBody } from "../../../lib/contract";
import { comma, dateFormat, decimalMark, numberFormat } from "../../locale/format";
import { refusal } from "../../locale/said";
import { t, wordsDir } from "../../locale/t";
import { Icon, useKeepFocus } from "../../shell/parts";
import { calendarFile, tableFile, wordsOf } from "./files";
import { printSheet, sheetOf } from "./paper";
import type { Asked, Leaving } from "./line";
import type { Proposal } from "./Frame";

/** So much of a file is shown before it is kept. */
const DAYS_SHOWN = 12;
const ROWS_SHOWN = 8;

export const dayWords = (day: string): string => dateFormat({ weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(Date.parse(`${day}T00:00:00Z`));

/** What a field holds, in words: never a key. */
function shown(v: unknown, field?: OwnField): string {
  if (v === undefined || v === null || v === "") return "";
  if (typeof v === "boolean") return t(v ? "frame.yes" : "frame.no");
  if (Array.isArray(v)) return v.map((x) => shown(x, field)).join(comma());
  if (typeof v === "number") return `${numberFormat({ maximumFractionDigits: 2 }).format(v)}${field?.unit ? ` ${field.unit}` : ""}`;
  return /^\d{4}-\d\d-\d\d$/.test(String(v)) ? dayWords(String(v)) : String(v);
}

function Card({ title, role = "dialog", onClose, children, foot }: { title: string; role?: "dialog" | "alertdialog"; onClose: () => void; children: ReactNode; foot: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), id = useId();
  useKeepFocus(ref, true);
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();
      onClose();
    } else if (e.key === "Tab") {
      const all = [...(ref.current?.querySelectorAll<HTMLElement>("button:not(:disabled), textarea, input") ?? [])], end = e.shiftKey ? all[0] : all.at(-1);
      if (document.activeElement === end || document.activeElement === ref.current) {
        e.preventDefault();
        (e.shiftKey ? all.at(-1) : all[0])?.focus();
      }
    }
  };
  return (
    <div className="lm-over" data-lm-over>
      <div ref={ref} className="lm-over__card" role={role} aria-modal="true" aria-labelledby={id} tabIndex={-1} onKeyDown={keys}>
        <div className="lm-over__head">
          <h3 id={id} dir={wordsDir(title)}>{title}</h3>
          <button type="button" className="lm-x" aria-label={t("frame.close")} onClick={onClose}>
            {Icon.x}
          </button>
        </div>
        <div className="lm-over__body">{children}</div>
        <div className="lm-over__foot">{foot}</div>
      </div>
    </div>
  );
}

export function Careful({ own, body, asks, onAnswer }: { own: OwnSet; body: PageActBody; asks: Asked[]; onAnswer: (yes: boolean) => void }) {
  const lines = asks.map((a) => {
    const kind = own.kinds.find((k) => k.key === a.of.split(":")[0]), field = kind?.fields.find((f) => f.key === a.field);
    const name = a.title || kind?.name || "", label = field?.label ?? "";
    if (body.remove?.includes(a.of)) return `${t("frame.careful.out", { name })} ${a.held === undefined ? "" : t("frame.careful.empty", { name, field: label, old: shown(a.held, field) })}`.trim();
    const to = body.put?.find((r) => `${r.kind}:${r.key}` === a.of)?.fields?.[a.field];
    return to === undefined ? t("frame.careful.empty", { name, field: label, old: shown(a.held, field) || label }) : t("frame.careful.change", { name, field: label, old: shown(a.held, field) || label, new: shown(to, field) });
  });
  return (
    <Card
      title={t("frame.careful.title")}
      role="alertdialog"
      onClose={() => onAnswer(false)}
      foot={
        <>
          <button type="button" className="lm-btn" onClick={() => onAnswer(false)}>{t("frame.careful.no")}</button>
          <button type="button" className="lm-btn lm-over__yes" onClick={() => onAnswer(true)}>{t("frame.careful.yes")}</button>
        </>
      }
    >
      <ul className="lm-over__lines">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
    </Card>
  );
}

/** Above whatever leaves the page, whole and always. */
const Secrets = ({ lines }: { lines: string[] }) => (lines.length ? <div className="lm-over__secret" role="note">{lines.map((l, i) => <p key={i} dir={wordsDir(l)}>{l}</p>)}</div> : null);

export function Propose({ secrets, proposal, onKeep, onDone, onClose }: {
  /** Who must not know of what, in words. */
  secrets: string[];
  proposal: Proposal;
  onKeep: (proposal: Proposal) => Promise<"kept" | "copied" | "not_sent">;
  onDone: (what: "kept" | "copied") => void;
  /** `told`: the page has had its answer. */
  onClose: (told: boolean) => void;
}) {
  const [words, setWords] = useState(proposal.words);
  const [said, setSaid] = useState(t("frame.propose.nothing"));
  const [busy, setBusy] = useState(false);
  const told = useRef(false), id = useId(), field = useRef<HTMLTextAreaElement>(null);
  const tell = (what: "kept" | "copied") => {
    setSaid(t(what === "kept" ? "frame.propose.kept" : "frame.propose.copied"));
    if (told.current) return; // copied and kept is noted once
    told.current = true;
    onDone(what);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(words);
      tell("copied");
    } catch {
      field.current?.select();
      setSaid(t("frame.propose.no_copy"));
    }
  };
  const keep = async () => {
    setBusy(true);
    try {
      const what = await onKeep({ ...proposal, words });
      if (what !== "not_sent") tell(what);
    } catch (e) {
      setSaid(t("frame.not_kept", { reason: refusal(e, t("frame.not_kept.other")) }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card
      title={proposal.what}
      onClose={() => onClose(told.current)}
      foot={
        <>
          <p className="lm-over__said" role="status">{said}</p>
          <button type="button" className="lm-btn" disabled={busy || !words.trim()} onClick={() => void keep()}>{t("frame.propose.keep")}</button>
          <button type="button" className="lm-btn lm-over__yes" disabled={!words.trim()} onClick={() => void copy()}>{t("frame.propose.copy")}</button>
        </>
      }
    >
      <Secrets lines={secrets} />
      <p className="lm-over__to">
        <span>{t("frame.propose.to")}</span> <b dir="auto">{proposal.to}</b>
      </p>
      <label htmlFor={id}>{t("frame.propose.words")}</label>
      <textarea ref={field} id={id} dir="auto" rows={8} value={words} onChange={(e) => setWords(e.target.value)} />
      {proposal.checks.length ? (
        <>
          <h4>{t("frame.propose.checked")}</h4>
          <ul className="lm-over__lines">{proposal.checks.map((c, i) => <li key={i}><bdi>{c}</bdi></li>)}</ul>
        </>
      ) : null}
    </Card>
  );
}

export function Leaves({ secrets, leaving, region, onKeep, onCopied, onClose }: { secrets: string[]; leaving: Leaving; region?: string; onKeep: (file: PageTakeBody) => Promise<void>; onCopied: () => void; onClose: () => void }) {
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const words = leaving.as === "print" && leaving.sheet ? wordsOf(leaving.sheet) : leaving.as === "text" || leaving.as === "print" ? leaving.body : "";
  const pre = useRef<HTMLPreElement>(null);
  const size = leaving.as === "calendar" ? leaving.days.length : leaving.as === "table" ? leaving.rows.length : words.trim().length;
  const what = leaving.as === "calendar" ? t("frame.out.days", { n: size }) : leaving.as === "table" ? t("frame.out.rows", { n: size }) : t(leaving.as === "print" ? "frame.out.print" : "frame.out.text");
  const more = (n: number) => (n > 0 ? <p className="lm-over__more">{t("frame.out.more", { n })}</p> : null);
  const keep = async () => {
    setBusy(true);
    const body = leaving.as === "calendar" ? calendarFile(leaving.days) : leaving.as === "table" ? tableFile(leaving.head, leaving.rows, decimalMark(region)) : leaving.as === "print" ? leaving.sheet ?? leaving.body : leaving.body;
    try {
      await onKeep({ name: leaving.name || what, kind: leaving.as, body, ...(leaving.list ? { list: leaving.list } : {}) });
    } catch (e) {
      setSaid(t("frame.not_kept", { reason: refusal(e, t("frame.not_kept.other")) }));
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(words);
      setSaid(t("frame.propose.copied"));
      onCopied();
    } catch {
      if (pre.current) getSelection()?.selectAllChildren(pre.current);
      setSaid(t("frame.propose.no_copy"));
    }
  };
  const print = async () => {
    if (leaving.as !== "print") return;
    setBusy(true);
    try {
      await printSheet(leaving.sheet ?? sheetOf(leaving.body), leaving.style ?? "");
      onClose(); // whether anything was printed nobody knows, so the page is not told that it was
    } catch {
      setSaid(t("frame.out.no_print"));
      setBusy(false);
    }
  };
  const text = leaving.as === "text", paper = leaving.as === "print";
  return (
    <Card
      title={text ? leaving.name || what : t(paper ? "frame.out.print_title" : "frame.out.title")}
      onClose={onClose}
      foot={
        <>
          <p className="lm-over__said" role="status">{said}</p>
          <button type="button" className="lm-btn" onClick={onClose}>{t("frame.out.no")}</button>
          <button type="button" className={text || paper ? "lm-btn" : "lm-btn lm-over__yes"} disabled={busy || !size} onClick={() => void keep()}>{t("frame.out.save")}</button>
          {text ? <button type="button" className="lm-btn lm-over__yes" disabled={!size} onClick={() => void copy()}>{t("frame.propose.copy")}</button> : null}
          {paper ? <button type="button" className="lm-btn lm-over__yes" disabled={busy || !size} onClick={() => void print()}>{t("frame.out.print_it")}</button> : null}
        </>
      }
    >
      <Secrets lines={secrets} />
      <p className="lm-over__to">
        <b dir="auto">{leaving.name || what}</b> {leaving.name ? <span>{what}</span> : null}
      </p>
      {!size ? <p>{t("frame.out.none")}</p> : null}
      {leaving.as === "calendar" && size ? (
        <>
          <ol className="lm-over__days">
            {leaving.days.slice(0, DAYS_SHOWN).map((d, i) => (
              <li key={i}>
                <time dateTime={d.day}>{dayWords(d.day)}</time>
                <span>{d.time ?? t("frame.out.all_day")}</span>
                <span dir="auto">{d.title}</span>
              </li>
            ))}
          </ol>
          {more(size - DAYS_SHOWN)}
        </>
      ) : null}
      {leaving.as === "table" && size ? (
        <>
          <div className="lm-over__table" tabIndex={0} role="group" aria-label={leaving.name || what}>
            <table>
              <thead><tr>{leaving.head.map((h, i) => <th key={i} dir="auto">{h}</th>)}</tr></thead>
              <tbody>{leaving.rows.slice(0, ROWS_SHOWN).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} dir="auto">{shown(c)}</td>)}</tr>)}</tbody>
            </table>
          </div>
          {more(size - ROWS_SHOWN)}
        </>
      ) : null}
      {(leaving.as === "text" || leaving.as === "print") && size ? <pre ref={pre} dir="auto" tabIndex={0}>{words}</pre> : null}
    </Card>
  );
}

/** The width the card of the past takes, to keep it in the page. */
const PAST_W = 340;

export function PastOf({ card, at, own, onBack, onMove, onClose }: {
  card: { of: string; title: string; last?: { field: string; day: string }; changes: PageChange[] | null };
  at: { x: number; y: number };
  own: OwnSet;
  onBack: (change: number) => Promise<void>;
  onMove: (says: string, field: string, to: string) => Promise<void>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  useKeepFocus(ref, true);
  const kind = own.kinds.find((k) => k.key === card.of.split(":")[0]), name = card.title || kind?.name || own.values.find((v) => `value:${v.key}` === card.of)?.label || "";
  const [newest] = (card.changes ?? []).filter((c) => !c.undone);
  const day = newest?.day, yesterday = day && card.last?.day === day && newest.by === "person" ? new Date(Date.parse(`${day}T00:00:00Z`) - 864e5).toISOString().slice(0, 10) : null;
  const go = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      onClose();
    } catch (e) {
      setSaid(t("frame.not_kept", { reason: refusal(e, t("frame.not_kept.other")) }));
      setBusy(false);
    }
  };
  return (
    <>
      <div className="lm-past__away" onPointerDown={onClose} />
      <div
        ref={ref}
        className="lm-past"
        role="dialog"
        aria-label={t("frame.past.title", { name })}
        tabIndex={-1}
        style={{ left: `min(${Math.max(8, at.x)}px, calc(100% - ${PAST_W + 8}px))`, top: `min(${Math.max(8, at.y)}px, calc(100% - 260px))`, inlineSize: PAST_W }}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          e.nativeEvent.stopImmediatePropagation();
          onClose();
        }}
      >
        <h4>{t("frame.past.title", { name })}</h4>
        {card.changes === null ? <p role="status">{t("frame.past.reading")}</p> : null}
        {card.changes?.length === 0 ? <p>{t("frame.past.none")}</p> : null}
        {card.changes?.length ? (
          <ol>
            {card.changes.map((c) => (
              <li key={c.n} data-undone={c.undone || undefined}>
                <span dir="auto">{c.words}</span>
                <small>
                  {dayWords(c.day)} · {c.undone ? t("frame.past.undone") : t(`frame.past.by.${c.by}`)}
                </small>
              </li>
            ))}
          </ol>
        ) : null}
        <p role="status" hidden={!said}>{said}</p>
        {newest && newest.by !== "back" ? (
          <div className="lm-past__do">
            {yesterday ? (
              <button type="button" className="lm-btn" disabled={busy} onClick={() => void go(() => onMove(t("frame.past.yesterday.says", { name }).replace(/[\u2066-\u2069]/g, ""), card.last!.field, yesterday))}>
                {t("frame.past.yesterday")}
              </button>
            ) : null}
            <button type="button" className="lm-btn" disabled={busy} onClick={() => void go(() => onBack(newest.n))}>{t("frame.past.undo")}</button>
          </div>
        ) : null}
      </div>
    </>
  );
}
