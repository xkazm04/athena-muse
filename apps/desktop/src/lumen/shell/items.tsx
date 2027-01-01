// What waits for a signature and how it is decided (ADR 0218): the project's waiting cards (`/cards`) and what a track
// holds (`sign()`) as items, each with its facts, what was checked and, where the engine is scripted, that her words are
// simulated. A decision goes through `/decisions/{card_id}`. How an item looks is Sheet.tsx's and signing.tsx's.

import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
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
import { PeerNote } from "./peer";
import { useRegistry } from "./registry";
import { Signed } from "./signed";
import { closeSheet, patchRun, receipt, setRun, useSheet } from "./state";
import type { SheetItem, SignItem } from "./types";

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
  // said in full under the hold (`note`), where nobody can miss it
  if (simulated) checks.push({ text: t("sheet.check.simulated") });
  const tried = triedAt(card);
  // A twin's describer words its own second try; any other card is held as one here.
  const again = tried !== null && !card.action.startsWith("twin_send");
  // An app's action offered by a paired computer runs there, not here.
  const peer = typeof card.args.peer_id === "string" ? card.args.peer_id : "";
  return {
    id: card.id,
    act: card.action,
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

/**
 * Gives the person's decision to the daemon and keeps its course in the store, so it goes on when the sheet
 * is closed. One finished while the sheet is closed leaves nothing but its receipt.
 */
export async function decide(item: SheetItem, how: "sign" | "decline", body: string | undefined): Promise<void> {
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
    if (!useSheet.getState().open && !useSheet.getState().beside) closeSheet();
  } catch (e) {
    patchRun(id, { status: "refused", why: reasonOf(e, t("sheet.problem")), code: e instanceof DaemonError ? e.code?.code : undefined, tries: tries + 1 });
  } finally {
    clearTimeout(waited);
    patchRun(id, { slow: false });
  }
}

/** What waits, and the item being read among it. */
export function useSheetItems(project: SpaceSummary | null) {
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
    // Each project's stand together on the line.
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
  return {
    items,
    item,
    run,
    done: item ? (receipts[item.id] ?? null) : null,
    gone: gone && !!item && !receipts[item.id],
    /** To the first of what still waits; the frame closes when nothing does. */
    next: () => {
      last.current = null;
      useSheet.setState({ at: items[0]?.id ?? null });
      if (!items.length) closeSheet();
    },
  };
}
