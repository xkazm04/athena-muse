// The pieces of the Develop stage: the outcome's band and its column, the three paths and the picture of
// each, What I'll remember with its switches, and the Reuse playbooks (DESIGN.md "3 Develop").

import { useState, type CSSProperties, type ReactNode } from "react";
import * as api from "../../lib/api";
import { ASK_TEXT_MAX, BUILDUP_TITLE_MAX, NAME_MAX, OPTION_LABEL_MAX, OUTCOME_FACTS_MAX, PART_LABEL_MAX } from "../../lib/contract";
import type {
  KeptWord,
  KeptWordRole,
  ClosePreview,
  DevelopPath,
  DevelopView,
  GrowPreview,
  KeepDecision,
  KeepItem,
  Outcome,
  Receipt,
  ReusePlaybook,
  ReusePreview,
} from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { SentenceForm } from "../journey/SentenceForm";
import { comma, stampOf } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import { Icon } from "../shell/parts";
import { drill, focusPanel } from "../shell/state";
import { useLoad } from "./load";

export const PATHS: readonly DevelopPath[] = ["grow", "reuse", "close"];

const PATH_WORDS: Record<DevelopPath, { label: MessageKey; sub: MessageKey; stamp: MessageKey }> = {
  grow: { label: "develop.grow", sub: "develop.grow.sub", stamp: "develop.stamp.grow" },
  reuse: { label: "develop.reuse", sub: "develop.reuse.sub", stamp: "develop.stamp.reuse" },
  close: { label: "develop.close", sub: "develop.close.sub", stamp: "develop.stamp.close" },
};

export const pathLabel = (p: DevelopPath) => t(PATH_WORDS[p].label);

const when = (iso: string) => stampOf(iso);

// ---------- the outcome ----------

/** L0: the headline and its sentence, the first facts, and the receipts behind them. */
export function OutcomeBand({ outcome }: { outcome: Outcome }) {
  return (
    <div className="lm-dv-out">
      <div className="lm-dv-oh">
        <b className="lm-dv-big" title={outcome.headline} dir="auto">
          {outcome.headline}
        </b>
        <p title={outcome.line} dir="auto">
          {outcome.line}
        </p>
      </div>
      {!outcome.facts.length && outcome.missing.length ? (
        <ul className="lm-dv-list lm-dv-missing" aria-label={t("develop.out.missing")}>
          {outcome.missing.map((m) => (
            <li key={m} title={m}>
              <bdi>{m}</bdi>
            </li>
          ))}
        </ul>
      ) : null}
      {outcome.facts.length ? (
        <dl className="lm-dv-facts">
          {outcome.facts.slice(0, OUTCOME_FACTS_MAX).map((f) => (
            <div key={f.label} className="lm-dv-fact" title={f.basis ? `${f.label}: ${f.value}. ${f.basis}` : `${f.label}: ${f.value}`}>
              <dt dir="auto">{f.label}</dt>
              <dd dir="auto">
                {f.value}
                {f.estimate ? <em className="lm-dv-est">{t("develop.est")}</em> : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {outcome.receipts.length ? (
        <button type="button" className="lm-dv-rcpts" onClick={() => focusPanel("outcome")} title={t("develop.receipts.title")}>
          <b>{outcome.receipts.length}</b>
          {t("develop.receipts.n", { n: outcome.receipts.length })}
        </button>
      ) : null}
    </div>
  );
}

/** L1: what happened, each fact with how it was counted, the receipts (each opens at L2), and what is missing. */
export function OutcomeColumn({ outcome }: { outcome: Outcome }) {
  return (
    <>
      <p className="lm-lead">{outcome.line}</p>
      {outcome.facts.length ? (
        <>
          <h5>{t("develop.out.numbers")}</h5>
          <div className="lm-rows">
            {outcome.facts.map((f) => (
              <div key={f.label} className="lm-row lm-dv-basis">
                <span>
                  <b>{f.label}</b>
                  {f.basis ? <small>{f.basis}</small> : null}
                </span>
                <b>
                  {f.value}
                  {f.estimate ? <em className="lm-dv-est">{t("develop.est")}</em> : null}
                </b>
              </div>
            ))}
          </div>
        </>
      ) : null}
      {outcome.receipts.length ? (
        <>
          <h5>{t("develop.out.receipts")}</h5>
          <div className="lm-rows">
            {outcome.receipts.map((r) => (
              <button key={r.id} type="button" className="lm-row lm-dv-rcpt" data-outcome={r.outcome} onClick={() => drill(r.summary, <ReceiptView receipt={r} />)}>
                <span>
                  <b>{r.summary}</b>
                  <small>{when(r.at)}</small>
                </span>
                <i className="lm-chev" aria-hidden="true" />
              </button>
            ))}
          </div>
        </>
      ) : null}
      {outcome.missing.length ? (
        <>
          <h5>{t("develop.out.missing")}</h5>
          <ul className="lm-dv-list">
            {outcome.missing.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </>
      ) : null}
      <p className="lm-from">{t("develop.out.from", { when: when(outcome.at) })}</p>
    </>
  );
}

const OUTCOME_WORDS: Record<Receipt["outcome"], MessageKey> = {
  ok: "develop.receipt.ok",
  failed: "develop.receipt.failed",
  unknown: "develop.receipt.unknown",
};

/** L2: one receipt, as it was filed. */
export function ReceiptView({ receipt }: { receipt: Receipt }) {
  const rows: [MessageKey, string | undefined][] = [
    ["develop.receipt.what", receipt.action],
    ["develop.receipt.target", receipt.target],
    ["develop.receipt.by", receipt.actor],
    ["develop.receipt.when", when(receipt.at)],
    ["develop.receipt.outcome", t(OUTCOME_WORDS[receipt.outcome])],
    ["develop.receipt.reason", receipt.reason],
    ["develop.receipt.card", receipt.card_id],
  ];
  return (
    <>
      <dl className="lm-fields">
        {rows
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt>{t(k)}</dt>
              <dd>{v}</dd>
            </div>
          ))}
      </dl>
      <p className="lm-from">{t("develop.receipt.from", { id: receipt.id })}</p>
    </>
  );
}

// ---------- the three paths ----------

const ICONS: Record<DevelopPath, ReactNode> = {
  grow: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 18c5 0 8-3 9-9" />
      <path d="M13 9l-4 1M13 9l1 4" />
      <path d="M17 5l3 3M20 5l-3 3" />
    </svg>
  ),
  reuse: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 12a8 8 0 0 1 14-5.3L20 9" />
      <path d="M20 4v5h-5" />
      <path d="M20 12a8 8 0 0 1-14 5.3L4 15" />
      <path d="M4 20v-5h5" />
    </svg>
  ),
  close: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="5" width="18" height="5" rx="1.5" />
      <path d="M5 10v8.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V10" />
      <path d="M10 14h4" />
    </svg>
  ),
};

interface PathsProps {
  view: DevelopView;
  chosen: DevelopPath;
  onChoose: (p: DevelopPath) => void;
  /** Why the cards cannot be chosen (a closed project), or null. */
  locked: string | null;
  /** What this window's signature did, shown under the stamp. */
  after?: ReactNode;
  /** The words a playbook would keep, as the person changed them, by KeptWord id; null when there is
   *  nothing left to sign. */
  edits: Record<string, string> | null;
  onEdit: (id: string, words: string) => void;
}

/** L0: three cards, the suggestion marked; why the one chosen; its picture. */
export function Paths({ view, chosen, onChoose, locked, after, edits, onEdit }: PathsProps) {
  const signed = view.signed?.path;
  return (
    <div className="lm-dv-pathb">
      <div className="lm-dv-paths" role="group" aria-label={t("develop.paths.label")}>
        {PATHS.map((p) => (
          <button
            key={p}
            type="button"
            className="lm-dv-path"
            data-path={p}
            aria-pressed={p === chosen}
            aria-disabled={locked ? true : undefined}
            title={locked ?? undefined}
            onClick={() => (locked ? undefined : onChoose(p))}
          >
            <span className="lm-dv-pi">{ICONS[p]}</span>
            <span className="lm-dv-pl">
              <b>{pathLabel(p)}</b>
              <small>{t(PATH_WORDS[p].sub)}</small>
            </span>
            {p === view.suggest && !signed ? <span className="lm-dv-rec">{t("develop.suggested")}</span> : null}
            {p === signed ? <span className="lm-dv-rec">{t("develop.signedTag")}</span> : null}
          </button>
        ))}
      </div>
      <p className="lm-dv-why">
        <b>{chosen === signed ? t("develop.why.signed") : chosen === view.suggest ? t("develop.why.suggest") : t("develop.why.instead")}</b>
        <bdi>{chosen === view.suggest && chosen !== signed ? view.because : view.why[chosen]}</bdi>
      </p>
      <div className="lm-dv-viz" key={chosen}>
        {chosen === "grow" ? <GrowViz grow={view.grow} /> : chosen === "reuse" ? <ReuseViz reuse={view.reuse} missing={view.missing} edits={signed ? null : edits} onEdit={onEdit} /> : <CloseViz shut={view.close} />}
        {signed === chosen ? (
          <div className="lm-dv-done">
            <span className="lm-dv-stamp">{t(PATH_WORDS[chosen].stamp)}</span>
            {after}
          </div>
        ) : null}
      </div>
    </div>
  );
}

const STEP_WORDS: Record<string, MessageKey> = {
  done: "develop.step.done",
  now: "develop.step.now",
  next: "develop.step.next",
  later: "develop.step.later",
};

export function GrowViz({ grow }: { grow: GrowPreview }) {
  return (
    <div className="lm-dv-grow">
      <ol className="lm-dv-tl" aria-label={t("develop.grow.timeline")}>
        {grow.timeline.map((s, i) => (
          <li key={`${s.label}-${i}`} className="lm-dv-node" data-st={s.state} style={{ "--i": i } as CSSProperties} aria-label={`${s.when}, ${s.label}, ${t(STEP_WORDS[s.state] ?? "develop.step.later")}`}>
            <i aria-hidden="true" />
            <small dir="auto">{s.when}</small>
            <b dir="auto">{s.label}</b>
            {s.detail ? <span dir="auto">{s.detail}</span> : null}
          </li>
        ))}
      </ol>
      <div className="lm-dv-two">
        <section>
          <h6>{t("develop.grow.carry")}</h6>
          <ul className="lm-dv-list lm-dv-carry">
            {grow.carry.map((c) => (
              <li key={c}>
                <bdi>{c}</bdi>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h6>{t("develop.grow.asks", { n: grow.asks.length })}</h6>
          <ul className="lm-dv-list lm-dv-asks">
            {grow.asks.map((a) => (
              <li key={a.id}>
                <span>{t("develop.grow.askAgain")}</span>
                <b dir="auto">{a.ask}</b>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

/** The most characters of a plan's sentence (`athena.buildup.plan.TEXT_MAX`). */
const LINE_MAX = 240;

const KEPT: Record<KeptWordRole, { label: MessageKey; most: number }> = {
  title: { label: "develop.words.title", most: BUILDUP_TITLE_MAX },
  part: { label: "develop.words.part", most: PART_LABEL_MAX },
  detail: { label: "develop.words.detail", most: LINE_MAX },
  question: { label: "develop.words.question", most: ASK_TEXT_MAX },
  option: { label: "develop.words.option", most: OPTION_LABEL_MAX },
  rule: { label: "develop.words.rule", most: LINE_MAX },
};

/** Every word the playbook would keep, by its role, each the person's to change before signing. */
function KeptWords({ words, edits, onEdit }: { words: KeptWord[]; edits: Record<string, string>; onEdit: (id: string, words: string) => void }) {
  return (
    <section aria-label={t("develop.words")}>
      <h6>{t("develop.words")}</h6>
      <p className="lm-dv-note">{t("develop.words.note")}</p>
      {(Object.keys(KEPT) as KeptWordRole[]).map((role) => {
        const own = words.filter((w) => w.role === role);
        if (!own.length) return null;
        const label = t(KEPT[role].label);
        return (
          <fieldset key={role} className="lm-dv-words">
            <legend>{label}</legend>
            {own.map((w) => {
              const value = edits[w.id] ?? w.words;
              return (
                <textarea
                  key={w.id}
                  aria-label={t("develop.words.one", { role: label, words: w.words })}
                  dir="auto"
                  rows={value.length > 60 ? 2 : 1}
                  value={value}
                  maxLength={Math.max(w.id === "from" ? NAME_MAX : KEPT[role].most, w.words.length)}
                  data-changed={value !== w.words ? "" : undefined}
                  onChange={(e) => onEdit(w.id, e.target.value)}
                />
              );
            })}
          </fieldset>
        );
      })}
    </section>
  );
}

export function ReuseViz({ reuse, missing, edits, onEdit }: { reuse: ReusePreview; missing: string[]; edits: Record<string, string> | null; onEdit: (id: string, words: string) => void }) {
  const max = Math.max(0, ...reuse.runs.map((r) => r.value));
  return (
    <div className="lm-dv-reuse">
      <section>
        <h6>{t("develop.reuse.kit", { title: edits?.title?.trim() || reuse.title })}</h6>
        <div className="lm-dv-kit">
          {reuse.kit.map((k, i) => (
            <div key={k.label} className="lm-dv-kc" style={{ "--i": i } as CSSProperties} title={k.detail}>
              <b>{k.label}</b>
              <small>{k.detail}</small>
            </div>
          ))}
        </div>
      </section>
      {edits && reuse.words.length ? <KeptWords words={reuse.words} edits={edits} onEdit={onEdit} /> : null}
      <div className="lm-dv-two">
        <section>
          <h6>{reuse.unit || t("develop.reuse.runs")}</h6>
          {reuse.runs.length ? (
            <div className="lm-dv-eff">
              {reuse.runs.map((r, i) => (
                <div key={r.label} className="lm-dv-er" data-est={r.estimate ? "" : undefined} style={{ "--i": i } as CSSProperties} title={r.basis}>
                  <span>{r.label}</span>
                  <i>
                    <em style={{ inlineSize: `${max ? ((r.value / max) * 100).toFixed(1) : 0}%` }} />
                  </i>
                  <b>
                    {r.value}
                    {r.estimate ? <em className="lm-dv-est">{t("develop.est")}</em> : null}
                  </b>
                </div>
              ))}
            </div>
          ) : (
            <p className="lm-dv-note">{missing.join(" ") || t("develop.reuse.noRuns")}</p>
          )}
        </section>
        <section>
          <h6>{t("develop.reuse.leftOut")}</h6>
          <ul className="lm-dv-list lm-dv-left">
            {reuse.left_out.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

export function CloseViz({ shut }: { shut: ClosePreview }) {
  const cols: [MessageKey, string[], string, MessageKey][] = [
    ["develop.close.keep", shut.keep, "keep", "develop.close.keep.none"],
    ["develop.close.remove", shut.remove, "rm", "develop.close.remove.none"],
    ["develop.close.revoke", shut.revoke, "rv", "develop.close.revoke.none"],
  ];
  return (
    <div className="lm-dv-close">
      <div className="lm-dv-cols">
        {cols.map(([title, items, kind, none]) => (
          <section key={kind} className="lm-dv-ccol" data-kind={kind}>
            <h6>{t(title)}</h6>
            {items.length ? (
              <ul className="lm-dv-list">
                {items.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            ) : (
              <p className="lm-dv-note">{t(none)}</p>
            )}
          </section>
        ))}
      </div>
      <p className="lm-dv-ret">
        {shut.retention.kept.length
          ? t("develop.close.retention", { lines: shut.retention.kept.map((k) => `${k.what}: ${k.kept}`).join(" · ") })
          : t("develop.close.retention.none")}
      </p>
    </div>
  );
}

/** L1 beside the paths: why each, the signature of the one chosen, and the saved playbooks. */
export function PathsColumn({ view, chosen }: { view: DevelopView; chosen: DevelopPath }) {
  const sig = view.signatures[chosen];
  return (
    <>
      <p className="lm-lead" dir="auto">
        {view.because}
      </p>
      <h5>{t("develop.col.why")}</h5>
      <div className="lm-rows">
        {PATHS.map((p) => (
          <div key={p} className="lm-row lm-dv-basis">
            <span>
              <b>{pathLabel(p)}</b>
              <small dir="auto">{view.why[p]}</small>
            </span>
          </div>
        ))}
      </div>
      <h5>{t("develop.col.signature", { title: sig.title })}</h5>
      <dl className="lm-fields">
        {sig.fields.map((f) => (
          <div key={f.label}>
            <dt dir="auto">{f.label}</dt>
            <dd dir="auto">{f.value}</dd>
          </div>
        ))}
      </dl>
      <ul className="lm-dv-list lm-dv-checks">
        {sig.checks.map((c) => (
          <li key={c}>
            <bdi>{c}</bdi>
          </li>
        ))}
      </ul>
      {chosen === "close" || chosen === "reuse" ? (
        <>
          <h5>{t("develop.col.retention")}</h5>
          <ul className="lm-dv-list">
            {view.close.retention.stopped.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <p>{view.close.retention.erase}</p>
        </>
      ) : null}
      <Playbooks />
      <p className="lm-from">{view.basis === "buildup" ? t("develop.basis.buildup.from") : t("develop.basis.history.from")}</p>
    </>
  );
}

// ---------- Reuse playbooks ----------

/** The saved playbooks; each opens at L2, where a run starts from it or it is deleted. */
export function Playbooks() {
  const [load, reload] = useLoad(api.reusePlaybooks, "playbooks", true, t("develop.books.problem"));
  return (
    <section className="lm-records" aria-label={t("develop.books")}>
      <h5>{t("develop.books")}</h5>
      {load.state === "reading" ? (
        <p className="lm-wait" role="status">
          {t("develop.books.reading")}
        </p>
      ) : null}
      {load.state === "problem" ? (
        <div className="lm-problem" role="alert">
          <p>{load.reason}</p>
          <button type="button" className="lm-btn" onClick={reload}>
            {t("panel.retry")}
          </button>
        </div>
      ) : null}
      {load.state === "ready" && !load.data.length ? <p className="lm-empty">{t("develop.books.none")}</p> : null}
      {load.state === "ready" && load.data.length ? (
        <div className="lm-rows">
          {load.data.map((b) => (
            <button key={b.id} type="button" className="lm-row" onClick={() => drill(b.title, <PlaybookView book={b} onGone={reload} />)}>
              <span>
                <b>{b.title}</b>
                <small>{t("develop.books.meta", { from: b.made_from, n: b.runs })}</small>
              </span>
              <i className="lm-chev" aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

const ROLE_WORDS = { source: "develop.book.sources", tile: "develop.book.panels", output: "develop.book.outputs" } as const;

/** L2: one playbook, what it keeps and leaves out; the next run starts here. */
export function PlaybookView({ book, onGone }: { book: ReusePlaybook; onGone: () => void }) {
  const [starting, setStarting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [problem, setProblem] = useState("");
  const [gone, setGone] = useState(false);
  const remove = async () => {
    if (!sure) return setSure(true);
    setBusy(true);
    setProblem("");
    try {
      await api.deleteReusePlaybook(book.id);
      setGone(true);
      onGone();
    } catch (e) {
      setProblem(reasonOf(e, t("develop.book.deleteProblem")));
    } finally {
      setBusy(false);
      setSure(false);
    }
  };
  if (gone) return <p className="lm-empty">{t("develop.book.gone")}</p>;
  const roles = (["source", "tile", "output"] as const).map((r) => [r, book.parts.filter((p) => p.role === r).map((p) => p.label)] as const);
  return (
    <>
      <dl className="lm-fields">
        <div>
          <dt>{t("develop.book.from")}</dt>
          <dd>{book.made_from}</dd>
        </div>
        <div>
          <dt>{t("develop.book.made")}</dt>
          <dd>{when(book.made)}</dd>
        </div>
        {roles
          .filter(([, labels]) => labels.length)
          .map(([r, labels]) => (
            <div key={r}>
              <dt>{t(ROLE_WORDS[r])}</dt>
              <dd>{labels.join(comma())}</dd>
            </div>
          ))}
        {book.gates.length ? (
          <div>
            <dt>{t("develop.book.gates")}</dt>
            <dd>{book.gates.join(" ")}</dd>
          </div>
        ) : null}
        <div>
          <dt>{t("develop.book.runs")}</dt>
          <dd>{book.runs}</dd>
        </div>
      </dl>
      <h5>{t("develop.reuse.leftOut")}</h5>
      <ul className="lm-dv-list lm-dv-left">
        {book.left_out.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {problem ? (
        <p className="lm-problem" role="alert">
          {problem}
        </p>
      ) : null}
      {starting ? <SentenceForm hello={t("develop.book.ask")} reuses={book.id} /> : null}
      <div className="lm-dv-actions">
        {starting ? null : (
          <button type="button" className="lm-btn lm-dv-primary" onClick={() => setStarting(true)} disabled={busy}>
            {t("develop.book.start")}
          </button>
        )}
        <button type="button" className="lm-btn" data-danger={sure ? "" : undefined} onClick={() => void remove()} disabled={busy}>
          {sure ? t("develop.book.deleteSure") : t("develop.book.delete")}
        </button>
      </div>
      <p className="lm-from">{t("develop.book.note")}</p>
    </>
  );
}

// ---------- What I'll remember ----------

interface MemoryProps {
  items: KeepItem[];
  /** How many exchanges the project has: the list holds only the newest of them. */
  exchanges: number;
  /** Her decisions: the build-up's answers (each with a switch), the cards and the rules (fixed). */
  decisions?: KeepDecision[];
  forget: Record<string, boolean>;
  onToggle: ((id: string) => void) | null;
  /** Switches several at once (the conversation's exchanges, one row): off forgets them all. */
  onSetMany?: ((ids: string[], off: boolean) => void) | null;
  chosen: DevelopPath;
  /** The project is archived: the list reads, the switches are gone. */
  archived: boolean;
}

const BY: Record<NonNullable<KeepDecision["by"]>, MessageKey> = {
  you: "develop.mem.by.you",
  athena: "develop.mem.by.athena",
  assumed: "develop.mem.by.assumed",
  note: "develop.mem.by.note",
  memory: "develop.mem.by.memory",
};

/**
 * A decision in words: an answer as its question's name and what was chosen ("Goal: A letter"), or, when
 * its question has no short name, the question and then what was chosen ("Which floor? Floor 3"); a card
 * as signed or declined; a rule as it holds.
 */
export function decisionLine(d: KeepDecision): string {
  if (d.source === "answer") {
    const values = (d.values ?? []).join(comma());
    return t(/[?؟]$/.test(d.label.trim()) ? "develop.mem.decision.asked" : "develop.mem.decision", { label: d.label.trim(), values });
  }
  if (d.source === "card") return t(d.state === "declined" ? "develop.mem.card.declined" : "develop.mem.card.approved", { label: d.label });
  return d.label;
}

/** One line of What I'll remember: its words, why or whence (at L1), and its switch or its lock. */
function Row({ id, line, sub, on, fixed, onToggle }: { id: string; line: string; sub: string; on: boolean; fixed?: boolean; onToggle: ((id: string) => void) | null }) {
  return (
    <div className="lm-dv-mi" data-on={on ? "" : undefined} data-fixed={fixed ? "" : undefined} title={sub}>
      <span>
        <b dir="auto">{line}</b>
        <small>{sub}</small>
      </span>
      {fixed ? (
        <span className="lm-dv-lock" aria-hidden="true">
          {Icon.lock}
        </span>
      ) : onToggle ? (
        <button
          type="button"
          role="switch"
          className="lm-dv-switch"
          aria-checked={on}
          aria-label={on ? t("develop.mem.forget", { line }) : t("develop.mem.keep", { line })}
          onClick={() => onToggle(id)}
        />
      ) : null}
    </div>
  );
}

/**
 * L0: her decisions first, as the prototype lists them (the build-up's answers, each with a switch; the
 * cards signed or declined and the rules, which hold whatever she remembers), then the facts, each with a
 * switch, and the conversation as one row; how many are kept.
 */
export function Memory({ items, exchanges, decisions = [], forget, onToggle, onSetMany = null, chosen, archived }: MemoryProps) {
  const answers = decisions.filter((d) => d.source === "answer");
  const fixed: [MessageKey, KeepDecision[]][] = [
    ["develop.mem.signed", decisions.filter((d) => d.source === "card")],
    ["develop.mem.rules", decisions.filter((d) => d.source === "rule")],
  ];
  const facts = items.filter((i) => i.memory.kind === "fact");
  const episodes = items.filter((i) => i.memory.kind !== "fact");
  const talk = episodes.some((i) => !forget[i.memory.id]);
  const open = answers.filter((d) => !d.forgotten);
  const unlisted = exchanges - episodes.length;
  const kept = items.filter((i) => !forget[i.memory.id]).length + open.filter((d) => !forget[d.id]).length + (talk ? unlisted : 0);
  const n = items.length + unlisted + open.length;
  const toggle = archived ? null : onToggle;
  return (
    <div className="lm-dv-mem">
      <p className="lm-dv-memh">{archived ? t("develop.mem.archived") : chosen === "grow" ? t("develop.mem.head.grow") : t("develop.mem.head.close")}</p>
      {answers.length ? (
        <section className="lm-dv-mg">
          <h6>{t("develop.mem.decisions")}</h6>
          {answers.map((d) =>
            d.forgotten ? (
              <Row key={d.id} id={d.id} line={decisionLine(d)} sub={t("develop.mem.forgotten")} on={false} onToggle={null} />
            ) : (
              <Row key={d.id} id={d.id} line={decisionLine(d)} sub={d.by ? t(BY[d.by]) : ""} on={!forget[d.id]} onToggle={toggle} />
            ),
          )}
        </section>
      ) : null}
      {fixed
        .filter(([, list]) => list.length)
        .map(([title, list]) => (
          <section key={title} className="lm-dv-mg">
            <h6>{t(title)}</h6>
            {list.map((d) => (
              <Row key={d.id} id={d.id} line={decisionLine(d)} sub={t(d.source === "card" ? "develop.mem.card.sub" : "develop.mem.rule.sub")} on fixed onToggle={null} />
            ))}
          </section>
        ))}
      <MemoryList group="develop.mem.facts" list={facts} forget={forget} onToggle={toggle} />
      {episodes.length ? (
        <section className="lm-dv-mg">
          <h6>{t("develop.mem.episodes")}</h6>
          <Row
            id="episodes"
            line={t("develop.mem.conversation", { n: exchanges })}
            sub={episodes[0]!.reason}
            on={talk}
            onToggle={toggle && onSetMany ? () => onSetMany(episodes.map((i) => i.memory.id), talk) : null}
          />
        </section>
      ) : null}
      <p className="lm-dv-memf">
        <b>{t("develop.mem.kept", { kept, n })}</b>
        {t("develop.mem.where")}
      </p>
    </div>
  );
}

/** One group of memories, each with its switch. */
function MemoryList({ group, list, forget, onToggle }: { group: MessageKey; list: KeepItem[]; forget: Record<string, boolean>; onToggle: ((id: string) => void) | null }) {
  if (!list.length) return null;
  return (
    <section className="lm-dv-mg">
      <h6>{t(group)}</h6>
      {list.map((i) => (
        <Row key={i.memory.id} id={i.memory.id} line={i.memory.line} sub={i.reason} on={!forget[i.memory.id]} onToggle={onToggle} />
      ))}
    </section>
  );
}

/** L1 beside the memory: what the switches do, and how long an exchange stays. */
export function MemoryColumn({ days, answers = false }: { days: number | undefined; answers?: boolean }) {
  return (
    <>
      <p className="lm-lead">{t("develop.mem.lead")}</p>
      <ul className="lm-dv-list">
        {answers ? <li>{t("develop.mem.how.answer")}</li> : null}
        <li>{t("develop.mem.how.drop")}</li>
        <li>{t("develop.mem.how.keep")}</li>
        <li>{days ? t("develop.mem.how.days", { n: days }) : t("develop.mem.how.always")}</li>
      </ul>
      <p className="lm-from">{t("develop.mem.from")}</p>
    </>
  );
}
