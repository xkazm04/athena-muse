// The trusted frame (DESIGN.md "The shared bar"): anything that leaves the computer or changes something
// outside the conversation waits here for a signature. It lists the project's waiting cards (`/cards`)
// and what a track holds (`sign()`), says what was checked and, where the engine is scripted, that her
// words are simulated, and signs only on a full hold (`/decisions/{card_id}`). Its warm dark is the same
// in every palette, so it always looks the same.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { Card, EngineStatus, SpaceSummary } from "../../lib/contract";
import { reasonOf, useMain, whereName } from "../../main/store";
import { actionName, titleOf } from "../locale/said";
import { t } from "../locale/t";
import { triedAt } from "../../lib/cards";
import { describeChange, MACHINERY } from "./changes";
import { clock, usePending } from "./Dock";
import { when } from "../use/format";
import { HoldButton, Icon, useCutTip } from "./parts";
import { PeerNote } from "./peer";
import { useRegistry } from "./registry";
import { closeSheet, receipt, useSheet } from "./state";
import type { SignItem } from "./types";

/** One item on the sheet, whether a card or a track's. */
interface SheetItem {
  id: string;
  title: string;
  /** Each field's name and value: words, or a structure shown as its own fields (`Signed`). */
  fields: [string, ReactNode][];
  body?: string;
  checks: { text: string; warn?: boolean }[];
  /** Said above the hold: the action may already have happened. */
  warning?: string;
  note: ReactNode;
  action: string;
  /** Said in the buttons' place while a signature takes its time. */
  working?: string;
  /** Answers what happened, for the receipt; `aside`: the card was set aside and nothing was sent. */
  sign: (body?: string) => Promise<string | { aside: string }>;
  decline?: () => Promise<string>;
  /** The words may be copied out: the button's words, and what it says once copied. */
  copy?: { label: string; done: string };
}

/**
 * A value of a card's arguments exactly as it is signed: words whole, a figure or a yes or no as JSON
 * writes it, a list as its items in order, and a structure (a record's body) as its own fields, named
 * by their keys, in order, to any depth. Nothing is cut, hidden or reworded: the sheet scrolls instead.
 */
export function Signed({ value }: { value: unknown }): ReactNode {
  if (Array.isArray(value)) {
    if (!value.length) return <code dir="ltr">[]</code>;
    return (
      <ol className="lm-meta__list">
        {value.map((v, i) => (
          <li key={i} dir="auto">
            <Signed value={v} />
          </li>
        ))}
      </ol>
    );
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value);
    if (!entries.length) return <code dir="ltr">{"{}"}</code>;
    return (
      <dl className="lm-meta lm-meta--in">
        {entries.map(([k, v]) => (
          <div key={k}>
            <dt dir="auto">{k}</dt>
            <dd dir="auto">
              <Signed value={v} />
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  if (value === "") return <code dir="ltr">""</code>;
  return typeof value === "string" ? value : <code dir="ltr">{JSON.stringify(value) ?? String(value)}</code>;
}

/** The words a twin's draft carries, which the person may change before signing (ADR 0009). */
function draftText(card: Card): string | undefined {
  if (card.action !== "twin_send" && card.action !== "twin_send_web") return undefined;
  const v = card.args.text ?? card.args.body;
  return typeof v === "string" ? v : undefined;
}

export function cardItem(card: Card, spaces: SpaceSummary[], engine: EngineStatus | null): SheetItem {
  const simulated = !!engine?.simulated;
  const body = draftText(card);
  // A track that files this kind of card says what its args mean; any other card shows its args.
  const own = useRegistry.getState().cards[card.action]?.(card) ?? null;
  // A record card and a brief say what they would change; any other card shows its args.
  const change = own ? null : describeChange(card, spaces);
  const args: [string, ReactNode][] = own
    ? own.fields
    : change
      ? change.fields
      : Object.entries(card.args)
        .filter(([k]) => !MACHINERY.has(k) && !(body !== undefined && (k === "text" || k === "body")))
        .map(([k, v]) => [k, <Signed key={k} value={v} />]);
  const checks: SheetItem["checks"] = [
    ...(own?.checks ?? change?.checks ?? []),
    { text: t("sheet.check.gated") },
    { text: t("sheet.check.filed", { where: whereName(spaces, card.space_id), when: clock(card.created) }) },
    { text: t("sheet.check.decline") },
  ];
  if (simulated) checks.push({ text: t("sheet.check.simulated"), warn: true });
  const tried = triedAt(card);
  // A twin's describer words its own second try; any other card is held as one here.
  const again = tried !== null && !card.action.startsWith("twin_send");
  // An app's action offered by a paired computer runs there, not here.
  const peer = typeof card.args.peer_id === "string" ? card.args.peer_id : "";
  return {
    id: card.id,
    title: titleOf(card),
    warning: tried === null ? undefined : tried ? t("sheet.tried", { when: when(tried) }) : t("sheet.tried.sometime"),
    fields: [[t("sheet.field.project"), whereName(spaces, card.space_id)], ...(own || change ? [] : [[t("sheet.field.action"), actionName(card.action)] as [string, ReactNode]]), ...args],
    body,
    checks,
    note: peer ? <PeerNote spaceId={card.space_id} peerId={peer} simulated={simulated} /> : simulated ? t("sheet.note.simulated") : t("sheet.note.card"),
    action: again ? t("sheet.hold.again") : (own?.action ?? t("sheet.hold")),
    working: own?.working,
    copy: own?.copy,
    sign: async (edited) => {
      let answer: Card;
      try {
        answer = await api.decide(card.id, "approve", edited !== undefined && edited !== body ? { text: edited } : undefined);
      } catch (e) {
        // Nothing can be held again until the card is read as it is now.
        await useMain.getState().loadCards();
        throw e;
      }
      void useMain.getState().loadCards();
      if (answer.state === "superseded") return { aside: answer.outcome ?? "" };
      return answer.outcome ?? t(peer ? "sheet.signed.peer" : "sheet.signed.card");
    },
    decline: async () => {
      await api.decide(card.id, "decline");
      void useMain.getState().loadCards();
      return t("sheet.declined");
    },
  };
}

function localItem(item: SignItem): SheetItem {
  const checks = [...(item.checks ?? [])];
  if (item.simulated) checks.push({ text: t("sheet.check.simulatedLocal"), warn: true });
  return {
    id: item.id,
    title: item.title,
    fields: item.fields ?? [],
    body: item.body,
    checks,
    note: item.simulated ? t("sheet.note.simulatedLocal") : t("sheet.note.local"),
    action: item.action ?? t("sheet.hold"),
    sign: async (body) => (await item.onSign(item, body)) || t("sheet.signed.local"),
  };
}

/** How long a signature runs before the sheet says it is still running, in ms. */
const SLOW_MS = 800;

/** The item's title in the sheet's head; cut short at 1280 wide, its whole is the tooltip. */
function SheetTitle({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useCutTip(ref, text);
  return (
    <span ref={ref} className="lm-sh__t" dir="auto">
      {text}
    </span>
  );
}

export function Sheet({ project }: { project: SpaceSummary | null }) {
  const open = useSheet((s) => s.open);
  if (!open) return null;
  return <SheetOpen project={project} />;
}

function SheetOpen({ project }: { project: SpaceSummary | null }) {
  const at = useSheet((s) => s.at);
  const receipts = useSheet((s) => s.receipts);
  const spaces = useMain((s) => s.spaces);
  const engine = useMain((s) => s.engine);
  const { cards, held } = usePending(project);
  // What was decided here stays on the sheet with its receipt until the sheet closes.
  const [kept, setKept] = useState<Record<string, SheetItem>>({});
  // Why a card was set aside at signing: not a receipt, since nothing was signed for and nothing ran.
  const [aside, setAside] = useState<Record<string, string>>({});

  const items = useMemo(() => {
    const live = [...held.map(localItem), ...cards.map((c) => cardItem(c, spaces, engine))];
    const ids = new Set(live.map((i) => i.id));
    return [...live, ...Object.values(kept).filter((i) => !ids.has(i.id))];
  }, [held, cards, spaces, engine, kept]);

  const item = items.find((i) => i.id === at) ?? items[0] ?? null;

  return (
    <section className="lm-sheet" data-lm-sheet="" role="dialog" aria-label={t("sheet.label")}>
      <header className="lm-sh">
        <span className="lm-badge">{t("sheet.badge")}</span>
        <SheetTitle text={item?.title ?? t("sheet.empty.title")} />
        <button type="button" className="lm-x" aria-label={t("sheet.close")} onClick={closeSheet}>
          {Icon.x}
        </button>
      </header>
      {item ? (
        <ItemView
          key={item.id}
          item={item}
          items={items}
          done={receipts[item.id] ?? null}
          aside={aside[item.id] ?? null}
          onSigning={(it, on) =>
            setKept((k) => {
              const next = { ...k };
              if (on) next[it.id] = it;
              else delete next[it.id];
              return next;
            })
          }
          onDone={(it) => setKept((k) => ({ ...k, [it.id]: it }))}
          onAside={(it, why) => {
            setKept((k) => ({ ...k, [it.id]: it }));
            setAside((a) => ({ ...a, [it.id]: why }));
            useSheet.setState({ at: it.id });
          }}
        />
      ) : (
        <div className="lm-sb">
          <p className="lm-sheet__empty">{t("sheet.empty")}</p>
        </div>
      )}
    </section>
  );
}

function ItemView({
  item,
  items,
  done,
  aside,
  onSigning,
  onDone,
  onAside,
}: {
  item: SheetItem;
  items: SheetItem[];
  done: { at: string; words: string; declined?: boolean } | null;
  aside: string | null;
  /** The item stays on the sheet while its signature runs, also when the cards are read again. */
  onSigning: (item: SheetItem, on: boolean) => void;
  onDone: (item: SheetItem) => void;
  onAside: (item: SheetItem, why: string) => void;
}) {
  const [body, setBody] = useState(item.body ?? "");
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [problem, setProblem] = useState("");
  const [copied, setCopied] = useState(false);
  // A refused signature is held again from the start: a new hold button each try.
  const [tries, setTries] = useState(0);
  useEffect(() => setBody(item.body ?? ""), [item.body]);

  const finish = async (how: "sign" | "decline") => {
    setBusy(true);
    setProblem("");
    const waited = how === "sign" ? setTimeout(() => setSlow(true), SLOW_MS) : undefined;
    if (how === "sign") onSigning(item, true);
    try {
      const words = how === "sign" ? await item.sign(item.body !== undefined ? body : undefined) : await item.decline!();
      if (typeof words === "string") {
        onDone(item);
        receipt(item.id, words, how === "decline");
        useSheet.setState({ at: item.id });
      } else onAside(item, words.aside);
    } catch (e) {
      if (how === "sign") onSigning(item, false);
      setProblem(reasonOf(e, t("sheet.problem")));
      useSheet.setState({ at: item.id });
      setTries((n) => n + 1);
    } finally {
      clearTimeout(waited);
      setSlow(false);
      setBusy(false);
    }
  };

  return (
    <>
      <div className="lm-sb">
        {items.length > 1 ? (
          <div className="lm-sheet__tabs" role="tablist" aria-label={t("sheet.tabs")}>
            {items.map((i) => (
              <button key={i.id} type="button" role="tab" dir="auto" aria-selected={i.id === item.id} onClick={() => useSheet.setState({ at: i.id })}>
                {i.title}
              </button>
            ))}
          </div>
        ) : null}
        {item.fields.length ? (
          <dl className="lm-meta">
            {item.fields.map(([k, v], i) => (
              <div key={i}>
                <dt>{k}</dt>
                <dd dir="auto">{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {item.body !== undefined ? (
          <textarea aria-label={t("sheet.body")} spellCheck={false} value={body} readOnly={!!done || aside !== null} onChange={(e) => setBody(e.target.value)} />
        ) : null}
        {item.copy && item.body !== undefined ? (
          <button
            type="button"
            className="lm-btn lm-sheet__copy"
            onClick={() =>
              void navigator.clipboard?.writeText(body).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {copied ? item.copy.done : item.copy.label}
          </button>
        ) : null}
        <ul className="lm-checks" aria-label={t("sheet.checks")}>
          {item.checks.map((c, i) => (
            <li key={i} data-warn={c.warn ? "" : undefined}>
              {c.text}
            </li>
          ))}
        </ul>
      </div>
      {/* Outside the scrolling body: a refused signature says why beside the button, never below the fold. */}
      {problem ? (
        <p className="lm-sheet__problem" role="alert" dir="auto">
          {problem}
        </p>
      ) : null}
      {item.warning && !done && aside === null ? (
        <p className="lm-sheet__problem" role="note" dir="auto">
          {item.warning}
        </p>
      ) : null}
      <footer className="lm-sf">
        {aside !== null ? (
          <div className="lm-receipt" role="status">
            <span aria-hidden="true">×</span>
            {t("sheet.receipt.aside", { why: aside })}
          </div>
        ) : done ? (
          <div className="lm-receipt" role="status">
            <span aria-hidden="true">{done.declined ? "×" : "✓"}</span>
            {done.declined ? t("sheet.receipt.declined", { when: clock(done.at), words: done.words }) : t("sheet.receipt", { when: clock(done.at), words: done.words })}
          </div>
        ) : slow ? (
          <div className="lm-receipt" role="status">
            <span aria-hidden="true">…</span>
            {item.working ?? t("sheet.working")}
          </div>
        ) : (
          <>
            <span className="lm-note">{item.note}</span>
            {item.decline ? (
              <button type="button" className="lm-decline" disabled={busy} onClick={() => void finish("decline")}>
                {t("sheet.decline")}
              </button>
            ) : null}
            <HoldButton key={tries} disabled={busy} onDone={() => void finish("sign")}>
              {item.action}
            </HoldButton>
          </>
        )}
      </footer>
    </>
  );
}
