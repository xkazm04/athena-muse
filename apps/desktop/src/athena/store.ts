// Her window's state: the active project's conversation, the reply streaming in, the cards she filed
// and the seal that tells all of it. One store, because the turn, the project switch and the live
// events all touch the same few fields and must agree.

import { create } from "zustand";
import * as api from "../lib/api";
import { perFrame } from "../lib/perFrame";
import {
  CORE,
  type AppEvent,
  type Card,
  type EngineStatus,
  type SpaceSummary,
  type Turn,
} from "../lib/contract";
import { DaemonError, getConnection, streamRun, UNREACHABLE } from "../lib/daemon";
import { t } from "../lumen/locale/t";
import { addPart, type LivePart } from "../lumen/partner/parts";
import { keyIn } from "../lumen/shell/keys/shape";
import type { SealState } from "../theme";
import { applyLook } from "../ui/look";

/** Her window wears the look chosen in Settings (ADR 0012); unread, the default look stays. */
async function paintLook(): Promise<void> {
  try {
    applyLook((await api.settings()).look);
  } catch {
    // the defaults stay painted; the next `settings` event paints the choice
  }
}

/** The reply being written right now (or the one that failed and could not be read back). */
export interface Live {
  /** Text runs, tool lines and cards, interleaved as they streamed (inline-structured-rows: position is meaning). */
  parts: LivePart[];
  done: boolean;
  /** When the person sent it, on this window's steady clock (`performance.now()`); parts are timed from it. */
  started: number;
  cost?: number;
  error?: string;
}

export interface HerState {
  status: "reading" | "ready" | "offline";
  /** A boot failure or a refused switch, in the daemon's own words. */
  problem: string;
  engine?: EngineStatus;
  spaces: SpaceSummary[];
  activeId: string;
  turns: Turn[];
  cards: Record<string, Card>;
  streaming: boolean;
  /** What the person sent for the live turn; "" when no turn is on screen. */
  sent: string;
  live: Live | null;
  /** A switch asked for while a turn streams; applied when it ends. */
  pendingId?: string;
  /** The signed flourish is showing. */
  signed: boolean;

  /** What the person is writing on the new page: kept here, so turning the page keeps it. */
  draft: string;
  /** The words of the turn the person stopped in this window, so its page can say so. */
  stoppedByYou: string;

  boot(): Promise<void>;
  send(text: string): Promise<void>;
  setDraft(text: string): void;
  retry(): Promise<void>;
  /** A failed page that could not be read back is put away; the composer comes back. */
  dismiss(): void;
  stop(): void;
  select(spaceId: string): Promise<void>;
  decided(card: Card): void;
  settle(): void;
  onEvent(e: AppEvent): void;
}

const initial = {
  status: "reading" as const,
  problem: "",
  engine: undefined,
  spaces: [],
  activeId: CORE,
  turns: [],
  cards: {},
  streaming: false,
  sent: "",
  live: null,
  pendingId: undefined,
  signed: false,
  draft: "",
  stoppedByYou: "",
};

const reason = (e: unknown, fallback: string): string => (e instanceof DaemonError ? e.reason : fallback);

const byId = (list: Card[]): Record<string, Card> => Object.fromEntries(list.map((c) => [c.id, c]));

export const waitingCount = (s: Pick<HerState, "cards">): number =>
  Object.values(s.cards).filter((c) => c.state === "waiting").length;

/** The seal follows the turn and the cards: signed flashes, working while she writes, waiting while
 *  a card waits on the person, otherwise rest. */
export function sealOf(s: Pick<HerState, "signed" | "streaming" | "live" | "cards">): SealState {
  if (s.signed) return "signed";
  if (s.streaming && !s.live?.parts.some((p) => p.kind === "card")) return "working";
  return waitingCount(s) > 0 ? "waiting" : "rest";
}

export const STATE_WORDS: Record<SealState, string> = {
  rest: "Resting",
  working: "Thinking...",
  waiting: "Waiting on you",
  signed: "Signed",
};

let controller: AbortController | null = null;
/** The chat turn streaming now, so Stop can end it in the daemon too: leaving it would keep it running (ADR NEXT-f). */
let liveTurn: string | null = null;
let booting: Promise<void> | null = null;
// Each conversation load takes a ticket; only the newest one may write, so a slow answer for the
// project the person just left never paints over the one they switched to.
let ticket = 0;

export const useHer = create<HerState>()((set, get) => {
  const loadConversation = async (spaceId: string): Promise<boolean> => {
    const mine = ++ticket;
    try {
      const turns = await api.conversation(spaceId);
      if (mine !== ticket || get().activeId !== spaceId) return false;
      set({ turns });
      return true;
    } catch (e) {
      if (mine === ticket) set({ problem: reason(e, UNREACHABLE) });
      return false;
    }
  };

  /** The cards that wait, and those decided in the project on screen, which its conversation names. */
  const loadCards = async (): Promise<void> => {
    const { activeId } = get();
    const spaceId = activeId || "core";
    const [waiting, resolved] = await Promise.all([api.cards("waiting"), api.cards("resolved", { spaceId })]);
    if (get().activeId === activeId) set({ cards: byId([...resolved, ...waiting]) });
  };

  const show = (spaceId: string): Promise<boolean> => {
    set({ activeId: spaceId, pendingId: undefined, live: null, sent: "", turns: [], problem: "" });
    void loadCards().catch(() => undefined);
    return loadConversation(spaceId);
  };

  const switchTo = async (spaceId: string): Promise<void> => {
    try {
      const { space_id } = await api.setActiveSpace(spaceId);
      await show(space_id);
    } catch (e) {
      set({ pendingId: undefined, problem: reason(e, "Could not switch the project") });
    }
  };

  const learnCard = (card: Card): void => {
    const before = get().cards[card.id];
    const flourish = card.state === "approved" && before?.state === "waiting";
    set((s) => ({ cards: { ...s.cards, [card.id]: card }, signed: s.signed || flourish }));
  };

  const doBoot = async (): Promise<void> => {
    set({ status: "reading", problem: "" });
    try {
      await getConnection();
      void paintLook();
      const [engine, active, spaces] = await Promise.all([api.engine(), api.activeSpace(), api.spaces()]);
      set({ engine, spaces, activeId: active.space_id });
      await Promise.all([loadConversation(active.space_id), loadCards()]);
      set({ status: "ready" });
    } catch (e) {
      set({ status: "offline", problem: reason(e, UNREACHABLE) });
    }
  };

  return {
    ...initial,

    boot() {
      if (!booting) booting = doBoot().finally(() => (booting = null));
      return booting;
    },

    async send(raw) {
      const text = raw.trim();
      if (!text || get().streaming) return;
      if (keyIn(text)) return set({ draft: "", problem: t("codes.keys.in_words") }); // it stops here (ADR 0223)
      const ctrl = new AbortController();
      controller = ctrl;
      const spaceId = get().activeId;
      const started = performance.now();
      set({ streaming: true, sent: text, live: { parts: [], done: false, started }, problem: "", stoppedByYou: "" });
      const patch = (fn: (l: Live) => Live) => set((s) => (s.live ? { live: fn(s.live) } : {}));
      // While it streams, a part's moment is this window's own count; the reload brings the daemon's.
      const at = () => Math.max(0, Math.round(performance.now() - started));
      let ended = false;
      // Her words are drawn once per frame, however many pieces came in it; whatever else comes keeps its place.
      let late: { text: string; at: number } | null = null;
      const words = perFrame(() => {
        const piece = late;
        late = null;
        if (piece) patch((l) => ({ ...l, parts: addPart(l.parts, { kind: "text", text: piece.text, at_ms: piece.at }) }));
      });
      try {
        await streamRun(
          { text, space_id: spaceId },
          (e) => {
            if (e.type !== "text") words.flush();
            switch (e.type) {
              case "start":
                liveTurn = e.turn_id;
                set((s) => (s.engine ? { engine: { ...s.engine, engine: e.engine, simulated: e.simulated } } : {}));
                break;
              case "text":
                late = late ? { ...late, text: late.text + e.delta } : { text: e.delta, at: at() };
                words.ask();
                break;
              case "tool":
                patch((l) => ({
                  ...l,
                  parts: addPart(l.parts, { kind: "tool", name: e.name, label: e.label, class: e.class, memory: e.memory, at_ms: at() }),
                }));
                break;
              case "card":
                learnCard(e.card);
                patch((l) => ({ ...l, parts: addPart(l.parts, { kind: "card", card_id: e.card.id, at_ms: at() }) }));
                break;
              case "blocks":
                patch((l) => ({ ...l, parts: addPart(l.parts, { kind: "blocks", shown: e.shown, at_ms: at() }) }));
                break;
              case "begin":
                patch((l) => ({ ...l, parts: addPart(l.parts, { kind: "begin", what: e.what, text: e.text, at_ms: at() }) }));
                break;
              case "done":
                ended = true;
                patch((l) => ({ ...l, done: true, cost: e.cost_usd }));
                break;
              case "error":
                ended = true;
                patch((l) => ({ ...l, error: e.reason }));
                break;
            }
          },
          ctrl.signal,
        );
        words.flush();
        if (!ended) patch((l) => ({ ...l, error: "The reply stopped before it finished" }));
      } catch (e) {
        words.flush();
        if (!ctrl.signal.aborted) patch((l) => ({ ...l, error: reason(e, UNREACHABLE) }));
      } finally {
        if (controller === ctrl) controller = null;
        liveTurn = null;
        set({ streaming: false });
      }

      const { pendingId } = get();
      if (pendingId !== undefined && pendingId !== spaceId) {
        await switchTo(pendingId);
        return;
      }
      set({ pendingId: undefined });
      // Every ending reloads, so the page settles into the book from what the daemon kept (ADR 0024: a
      // stopped turn is kept too). Only when the reload fails does the live page stay, with its note.
      if (await loadConversation(spaceId)) set({ live: null, sent: "" });
    },

    setDraft(text) {
      set({ draft: text });
    },

    async retry() {
      const { sent, streaming } = get();
      if (streaming) return;
      if (sent) await get().send(sent);
    },

    dismiss() {
      if (!get().streaming) set({ live: null, sent: "" });
    },

    stop() {
      if (get().streaming) set({ stoppedByYou: get().sent });
      const stopping = liveTurn;
      if (stopping) void Promise.resolve().then(() => api.stopTurn(stopping)).catch(() => undefined);
      controller?.abort();
    },

    async select(spaceId) {
      const s = get();
      if (s.streaming) {
        set({ pendingId: spaceId === s.activeId ? undefined : spaceId });
        return;
      }
      if (spaceId === s.activeId) return;
      await switchTo(spaceId);
    },

    decided(card) {
      learnCard(card);
    },

    settle() {
      set({ signed: false });
    },

    onEvent(e) {
      switch (e.type) {
        case "active_space": {
          const id = e.space_id ?? CORE;
          const s = get();
          if (s.streaming) {
            if (id !== s.activeId) set({ pendingId: id });
          } else if (id !== s.activeId) {
            void show(id);
          }
          break;
        }
        case "card_filed":
        case "card_resolved":
          if (e.card) learnCard(e.card);
          break;
        case "engine":
          if (e.status) set({ engine: e.status });
          break;
        case "settings":
          if (e.look) applyLook(e.look);
          else void paintLook();
          break;
        case "space_changed":
          void api.spaces().then((spaces) => set({ spaces }), () => undefined);
          if (e.erased) {
            void loadCards().catch(() => undefined);
            if (e.space_id === get().activeId && !get().streaming) void show(CORE);
          }
          break;
        case "partner": // she added a line outside a turn
        case "turn_done":
          if ((e.space_id ?? CORE) === get().activeId && !get().streaming) void loadConversation(get().activeId);
          break;
        case "resync":
          // This window missed events (her service was away, or a long break): read what it shows again.
          void api.spaces().then((spaces) => set({ spaces }), () => undefined);
          void loadCards().catch(() => undefined);
          void paintLook();
          if (!get().streaming) void loadConversation(get().activeId);
          break;
      }
    },
  };
});

/** Tests start from a clean window. */
export function resetHer(): void {
  controller?.abort();
  controller = null;
  booting = null;
  ticket = 0;
  useHer.setState({ ...initial });
}
