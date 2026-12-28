// The trusted frame (DESIGN.md "The shared bar"): anything that leaves the computer or changes something
// outside the conversation waits here for a signature. It lists the project's waiting cards (`/cards`)
// and what a track holds (`sign()`), says what was checked and, where the engine is scripted, that her
// words are simulated, and signs only on a full hold (`/decisions/{card_id}`). Its warm dark is the same
// in every palette, so it always looks the same.

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { Card, EngineStatus, SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { reasonOf, useMain, whereName } from "../../main/store";
import { actionName, titleOf } from "../locale/said";
import { t } from "../locale/t";
import { decidedFirst, triedAt } from "../../lib/cards";
import { describeChange, MACHINERY } from "./changes";
import { doesOf, leftover } from "./describe";
import { clock, usePending } from "./Dock";
import { when } from "../use/format";
import { HoldButton, Icon, useKeepFocus } from "./parts";
import { PeerNote } from "./peer";
import { useRegistry } from "./registry";
import { Signed } from "./signed";
import { Fixed } from "./fixed";
import { closeSheet, patchRun, receipt, setEdit, setRun, useSheet } from "./state";
import type { SheetItem, SheetRun, SignItem } from "./types";

/** How long a note may be when the person edits it (the daemon's `EDITABLE`). */
const NOTE_MAX = 4000;

/** The words a twin's draft carries, which the person may change before signing (ADR 0009). */
function draftText(card: Card): string | undefined {
  if (card.action !== "twin_send" && card.action !== "twin_send_web" && card.action !== "twin_note") return undefined;
  const v = card.args.text ?? card.args.body;
  return typeof v === "string" ? v : undefined;
}

export function cardItem(card: Card, spaces: SpaceSummary[], engine: EngineStatus | null, waiting: readonly Card[] = []): SheetItem {
  const simulated = !!engine?.simulated;
  const body = draftText(card);
  // A track or the shell says what this kind of card's args mean; any other card shows its args, and says
  // that it has no words for them.
  const own = useRegistry.getState().cards[card.action]?.(card, waiting) ?? null;
  // A record card and a brief say what they would change.
  const change = own ? null : describeChange(card, spaces);
  const args: [string, ReactNode][] = own
    ? own.fields
    : change
      ? change.fields
      : Object.entries(card.args)
        .filter(([k]) => !MACHINERY.has(k) && !(body !== undefined && (k === "text" || k === "body")))
        .map(([k, v]) => [k, <Signed key={k} value={v} />]);
  // What no field carries stays in the folded exact details; a card with no words shows it all above.
  const exact = own ? leftover(card.args, own.shown ?? [], MACHINERY) : change ? leftover(card.args, change.shown, MACHINERY) : undefined;
  const checks: SheetItem["checks"] = [
    ...(own || change ? [] : [{ text: t("sheet.check.unworded"), warn: true }]),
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
    space: card.space_id,
    title: titleOf(card),
    original: body === undefined ? undefined : typeof card.args.drafted === "string" ? card.args.drafted : body,
    warning: tried === null ? undefined : tried ? t("sheet.tried", { when: when(tried) }) : t("sheet.tried.sometime"),
    fields: [[t("sheet.field.project"), whereName(spaces, card.space_id)], ...(own || change ? [] : [[t("sheet.field.action"), actionName(card.action)] as [string, ReactNode]]), ...args],
    body,
    limit: card.action === "twin_note" ? NOTE_MAX : undefined,
    does: doesOf(card),
    exact,
    checks,
    note: peer ? <PeerNote spaceId={card.space_id} peerId={peer} simulated={simulated} /> : simulated ? t("sheet.note.simulated") : t("sheet.note.card"),
    action: again ? t("sheet.hold.again") : (own?.action ?? t("sheet.hold")),
    working: own?.working,
    declineWords: own?.decline,
    details: own?.details,
    look: own?.look,
    offers: own?.offers,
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
    original: item.body,
    checks,
    note: item.simulated ? t("sheet.note.simulatedLocal") : t("sheet.note.local"),
    action: item.action ?? t("sheet.hold"),
    sign: async (body) => (await item.onSign(item, body)) || t("sheet.signed.local"),
  };
}

/** How long a signature runs before the sheet says it is still running, in ms. */
const SLOW_MS = 800;

export function Sheet({ project }: { project: SpaceSummary | null }) {
  const open = useSheet((s) => s.open);
  if (!open) return null;
  return <SheetOpen key={project?.id ?? ""} project={project} />;
}

/**
 * Gives the person's decision to the daemon and keeps its course in the store, so it goes on when the sheet
 * is closed. One finished while the sheet is closed leaves nothing but its receipt.
 */
async function decide(item: SheetItem, how: "sign" | "decline", body: string | undefined): Promise<void> {
  const { id } = item;
  const tries = useSheet.getState().runs[id]?.tries ?? 0;
  setRun(id, { item, how, status: "running", slow: false, why: "", seen: false, tries });
  const waited = how === "sign" ? setTimeout(() => patchRun(id, { slow: true }), SLOW_MS) : undefined;
  try {
    const words = how === "sign" ? await item.sign(body) : await item.decline!();
    const edits = { ...useSheet.getState().edits };
    delete edits[id];
    useSheet.setState({ edits });
    if (typeof words === "string") {
      receipt(id, words, how === "decline");
      patchRun(id, { status: "done" });
    } else patchRun(id, { status: "aside", why: words.aside });
    if (!useSheet.getState().open) closeSheet();
  } catch (e) {
    patchRun(id, { status: "refused", why: reasonOf(e, t("sheet.problem")), code: e instanceof DaemonError ? e.code?.code : undefined, tries: tries + 1 });
  } finally {
    clearTimeout(waited);
    patchRun(id, { slow: false });
  }
}

function SheetOpen({ project }: { project: SpaceSummary | null }) {
  const at = useSheet((s) => s.at);
  const receipts = useSheet((s) => s.receipts);
  const runs = useSheet((s) => s.runs);
  const spaces = useMain((s) => s.spaces);
  const engine = useMain((s) => s.engine);
  const { cards, held } = usePending(project);

  const items = useMemo(() => {
    const live = [...held.map(localItem), ...cards.map((c) => ({ ...cardItem(c, spaces, engine, cards), after: decidedFirst(c, cards)?.id }))];
    const ids = new Set(live.map((i) => i.id));
    // What is being decided, or was just decided here, stays though the daemon no longer lists it.
    const decided = Object.values(runs)
      .filter((r) => r.status !== "refused" && r.status !== "cleared" && !ids.has(r.item.id) && (!project || !r.item.space || r.item.space === project.id))
      .map((r) => r.item);
    const all = [...live, ...decided];
    // Past a few, they are walked and listed by project, so each project's stand together.
    if (all.length <= TABS_MAX) return all;
    const order = [...new Set(all.map((i) => i.space))];
    return order.flatMap((space) => all.filter((i) => i.space === space));
  }, [held, cards, spaces, engine, runs, project]);

  // The item being read stays: another filed meanwhile joins the others, and one decided elsewhere says so
  // in its place until the person moves on.
  const last = useRef<SheetItem | null>(null);
  const found = items.find((i) => i.id === at);
  const gone = !found && at !== null && last.current?.id === at;
  const item = found ?? (gone ? last.current : (items[0] ?? null));
  useLayoutEffect(() => {
    if (!item || gone) return;
    last.current = item;
    if (at !== item.id) useSheet.setState({ at: item.id });
  });
  const run = item ? runs[item.id] : undefined;
  useEffect(() => {
    if (item && run?.status === "refused" && !run.seen) patchRun(item.id, { seen: true });
  }, [item, run]);

  // Focus goes into the sheet as it opens and back as it closes; a control that goes with a decision
  // leaves it on the sheet, not on the page behind.
  const frame = useRef<HTMLElement>(null);
  const inside = useRef(false);
  useKeepFocus(frame, true, () => document.querySelector<HTMLElement>(".lm-sigcard"));
  useLayoutEffect(() => {
    if (inside.current && document.activeElement === document.body) frame.current?.focus({ preventScroll: true });
  });

  return (
    <section
      ref={frame}
      className="lm-sheet"
      data-lm-sheet=""
      role="dialog"
      aria-label={t("sheet.label")}
      tabIndex={-1}
      onFocus={() => (inside.current = true)}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) inside.current = false;
      }}
    >
      <header className="lm-sh">
        <span className="lm-badge">{t("sheet.badge")}</span>
        <span className="lm-sh__t" dir="auto">
          {item?.title ?? t("sheet.empty.title")}
        </span>
        <button type="button" className="lm-x" aria-label={t("sheet.close")} onClick={closeSheet}>
          {Icon.x}
        </button>
      </header>
      {items.length > TABS_MAX ? <Places items={items} at={item?.id ?? ""} /> : null}
      {item ? (
        <ItemView
          key={item.id}
          item={item}
          items={items}
          done={receipts[item.id] ?? null}
          run={run}
          gone={gone && !receipts[item.id]}
          onNext={() => {
            last.current = null;
            useSheet.setState({ at: items[0]?.id ?? null });
            if (!items.length) closeSheet();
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

/** How many waiting items still stand as tabs. */
const TABS_MAX = 4;

/** Past a few items: which one of how many, the ones before and after, and the whole list by project. */
function Places({ items, at }: { items: SheetItem[]; at: string }) {
  const spaces = useMain((s) => s.spaces);
  const [list, setList] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const i = items.findIndex((x) => x.id === at);
  const go = (id: string) => useSheet.setState({ at: id });
  const groups = [...new Set(items.map((x) => x.space))];
  return (
    <nav
      className="lm-sheet__places"
      aria-label={t("sheet.tabs")}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !list) return;
        e.stopPropagation();
        setList(false);
        toggle.current?.focus();
      }}
    >
      <button type="button" className="lm-decline" disabled={i <= 0} onClick={() => go(items[i - 1]!.id)}>
        {t("sheet.places.previous")}
      </button>
      <span aria-live="polite">{i < 0 ? "" : t("sheet.places.at", { at: i + 1, n: items.length })}</span>
      <button type="button" className="lm-decline" disabled={i >= items.length - 1} onClick={() => go(items[i + 1]!.id)}>
        {t("sheet.places.next")}
      </button>
      <button ref={toggle} type="button" className="lm-decline lm-sheet__all" aria-expanded={list} onClick={() => setList(!list)}>
        {t("sheet.places.all")}
      </button>
      {list ? (
        <div className="lm-sheet__list">
          {groups.map((space) => {
            const name = spaces.find((s) => s.id === space)?.name ?? t("sheet.places.other");
            return (
              <div key={space ?? ""} role="group" aria-label={name}>
                <b dir="auto">{name}</b>
                {items
                  .filter((x) => x.space === space)
                  .map((x) => (
                    <button
                      key={x.id}
                      type="button"
                      dir="auto"
                      aria-current={x.id === at ? "true" : undefined}
                      onClick={() => {
                        go(x.id);
                        setList(false);
                        toggle.current?.focus();
                      }}
                    >
                      {x.title}
                    </button>
                  ))}
              </div>
            );
          })}
        </div>
      ) : null}
    </nav>
  );
}

function ItemView({
  item,
  items,
  done,
  run,
  gone,
  onNext,
}: {
  item: SheetItem;
  items: SheetItem[];
  done: { at: string; words: string; declined?: boolean } | null;
  run: SheetRun | undefined;
  /** It was decided somewhere else while it was being read. */
  gone: boolean;
  onNext: () => void;
}) {
  const edit = useSheet((s) => s.edits[item.id]);
  const body = edit && edit.base === item.body ? edit.text : (item.body ?? "");
  const [copied, setCopied] = useState(false);
  const busy = run?.status === "running";
  const slow = busy && !!run?.slow;
  const problem = run?.status === "refused" && !gone ? run.why : "";
  const aside = run?.status === "aside" ? run.why : null;
  const fixed = !!done || aside !== null || gone || busy;
  const first = item.after === undefined ? undefined : items.find((i) => i.id === item.after);
  const finish = (how: "sign" | "decline") => void decide(item, how, item.body !== undefined ? body : undefined);

  return (
    <>
      <div className="lm-sb">
        {items.length > 1 && items.length <= TABS_MAX ? (
          <div className="lm-sheet__tabs" role="tablist" aria-label={t("sheet.tabs")}>
            {items.map((i) => (
              <button key={i.id} type="button" role="tab" dir="auto" aria-selected={i.id === item.id} onClick={() => useSheet.setState({ at: i.id })}>
                {i.title}
              </button>
            ))}
          </div>
        ) : null}
        {item.does ? <p className="lm-sheet__does">{item.does}</p> : null}
        {item.fields.length ? (
          <Fixed.Provider value={fixed}>
            <dl className="lm-meta">
              {item.fields.map(([k, v], i) => (
                <div key={i}>
                  <dt>{k}</dt>
                  <dd dir="auto">{v}</dd>
                </div>
              ))}
            </dl>
          </Fixed.Provider>
        ) : null}
        {item.body !== undefined ? (
          <textarea aria-label={t("sheet.body")} spellCheck={false} maxLength={item.limit} value={body} readOnly={fixed} onChange={(e) => setEdit(item.id, item.body!, e.target.value)} />
        ) : null}
        {item.original !== undefined && body !== item.original ? (
          <p className="lm-sheet__edited">
            <span>{t("sheet.edited")}</span>
            {fixed ? null : (
              <button type="button" className="lm-btn lm-sheet__copy" onClick={() => setEdit(item.id, item.body!, item.original!)}>
                {t("sheet.edited.undo")}
              </button>
            )}
          </p>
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
        {item.look}
        {item.details ? (
          <details className="lm-exact">
            <summary>{t("sheet.details")}</summary>
            <dl className="lm-meta">
              {item.details.map(([k, v], i) => (
                <div key={i}>
                  <dt>{k}</dt>
                  <dd dir="auto">{v}</dd>
                </div>
              ))}
            </dl>
            {item.exact ? <Signed value={item.exact} /> : null}
          </details>
        ) : item.exact ? (
          <details className="lm-exact">
            <summary>{t("sheet.exact")}</summary>
            <Signed value={item.exact} />
          </details>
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
      {item.offers && !fixed ? (
        item.offers({
          code: problem ? run?.code : undefined,
          problem,
          decline: () => finish("decline"),
          cleared: () => patchRun(item.id, { status: "cleared", why: "", code: undefined }),
          settled: (words) => {
            receipt(item.id, words, true);
            setRun(item.id, { item, how: "decline", status: "done", slow: false, why: "", seen: true, tries: 0 });
            void useMain.getState().loadCards();
          },
        })
      ) : problem ? (
        <p className="lm-sheet__problem" role="alert" dir="auto">
          {problem}
        </p>
      ) : null}
      {item.warning && !done && aside === null && !gone ? (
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
        ) : gone ? (
          <>
            <span className="lm-note lm-note--gone" role="status">
              {t("sheet.gone")}
            </span>
            <button type="button" className="lm-decline" onClick={onNext}>
              {items.length ? t("sheet.gone.next") : t("sheet.close")}
            </button>
          </>
        ) : slow ? (
          <div className="lm-receipt" role="status">
            <span aria-hidden="true">…</span>
            {item.working ?? t("sheet.working")}
          </div>
        ) : (
          <>
            <span className="lm-note">{first ? t("sheet.after") : item.note}</span>
            {item.decline ? (
              <button type="button" className="lm-decline" disabled={busy} onClick={() => finish("decline")}>
                {item.declineWords ?? t("sheet.decline")}
              </button>
            ) : null}
            {first ? (
              <button type="button" className="lm-btn" data-primary="" title={first.title} onClick={() => useSheet.setState({ at: first.id })}>
                {t("sheet.after.go")}
              </button>
            ) : (
              <HoldButton key={run?.tries ?? 0} disabled={busy} onDone={() => finish("sign")}>
                {item.action}
              </HoldButton>
            )}
          </>
        )}
      </footer>
    </>
  );
}
