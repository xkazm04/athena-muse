// A device being added, with her (ADR 0197). One press begins her set-up conversation (`lib/setup.ts`) and this
// store runs it in place: it keeps what was said since the press, the step she filed last, and why it failed when it
// did. It decides nothing: every step is signed in the trusted sheet, and the daemon says what came of it. Doing it by
// hand is offered once `failed` is set, and never before.

import { useMemo } from "react";
import { create } from "zustand";
import type { Card, TurnEvent } from "../../../lib/contract";
import type { DeviceKind, DevicesView, OverlayState } from "../../../lib/fleet";
import { openSetup, streamSetup } from "../../../lib/setup";
import { localKey } from "../../../lib/local";
import { useMain } from "../../../main/store";
import { sentenceOf, useDevices } from "../../settings/devices/store";
import { said as wordsFor } from "../../locale/said";
import { t } from "../../locale/t";

export interface Said {
  who: "her" | "you";
  text: string;
}
/** Why her way ended: the daemon refused or broke off, no engine that can do it, the person said so, or a step that
 *  was started did not come about (`setup` of `GET /devices`). */
export interface Failure {
  by: "refused" | "engine" | "you" | "her";
  words: string;
}

/** A program a signature started is not there at once: this often the page looks. How long it may take is the daemon's
 *  to say (`setup_wait_min`). */
export const LOOKS_MS = 2500;

export interface AddingDeps {
  open: () => Promise<unknown>;
  stream: (body: { text?: string; start?: boolean }, on: (e: TurnEvent) => void, signal?: AbortSignal) => Promise<void>;
  look: () => Promise<void>;
  overlay: () => OverlayState | null;
  /** The step that did not come about, while the daemon says so. */
  there: () => Failure | null;
  /** Whether this computer holds the door open for a device of this kind now. */
  door: (kind: DeviceKind) => boolean;
  sleep: (ms: number) => Promise<void>;
  /** Tells the rest of the app of a card, so the sheet can show it. */
  card: (card: Card) => void;
  /** A step she filed earlier that still waits: she files no second one. */
  waits: (kind: DeviceKind) => Card | undefined;
}
const LIVE: AddingDeps = {
  open: openSetup,
  stream: streamSetup,
  look: () => useDevices.getState().load(),
  overlay: () => useDevices.getState().view?.overlay.state ?? null,
  there: () => failedThere(useDevices.getState().view),
  door: (kind) => useDevices.getState().opened[kind] !== undefined,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  card: (card) => useMain.setState((s) => (s.waiting.some((c) => c.id === card.id) ? s : { waiting: [...s.waiting, card] })),
  waits: (kind) =>
    useMain.getState().waiting.find((c) => {
      const of = (c.args as { kind?: unknown }).kind;
      return c.action === "setup_act" && (of === undefined || of === kind);
    }),
};
let deps = LIVE;

/** A device that was being added and came to nothing. `kind` null: the set-up was opened where nobody says for which. */
export interface Stopped {
  kind: DeviceKind | null;
  failure: Failure;
}

interface Adding {
  kind: DeviceKind | null;
  /** How the one before ended, when it came to nothing and the page was left: told until another one begins. */
  left: Stopped | null;
  said: readonly Said[];
  /** She is at it. */
  busy: boolean;
  /** The step she filed last. */
  step: { id: string; tool: string } | null;
  /** The step that was signed and is not over yet. */
  underway: string | null;
  failed: Failure | null;
  /** The person does it by hand now. */
  byHand: boolean;
  /** Another computer is asked to connect (settings/devices/connecting.ts): neither she nor a code is needed for it. */
  connecting: boolean;
  /** She was asked again while the daemon still told of the step before: that failure is known. */
  knownFailure: boolean;
  /** The devices there were when it began: one more of the kind is the end of it. */
  known: readonly string[];
  begin(kind: DeviceKind): Promise<void>;
  /** A computer, the short way: this one asks, and it is approved on both. */
  connect(): void;
  /** Without her from the start: her way came to nothing before. */
  byHandNow(kind: DeviceKind): void;
  say(text: string): Promise<void>;
  /** The step was signed: once it did its work, she goes on. */
  signed(): Promise<void>;
  /** She asks once more: after a no, or after it failed. */
  again(): Promise<void>;
  fail(failure: Failure): void;
  /** What the daemon says of the step now: it failed, or it came about after all and she goes on. */
  told(there: Failure | null): Promise<void>;
  hand(): void;
  /** The person says that it does not work: by hand, at once. */
  stuck(): void;
  end(): void;
}

const NOTHING = { kind: null, said: [], busy: false, step: null, underway: null, failed: null, byHand: false, connecting: false, knownFailure: false, known: [] } as const;

/** Which device was being set up last, kept on this computer: the daemon tells that a step failed, and not for which. */
const KIND_KEY = "athena.lumen.devices.adding";
function keepKind(kind: DeviceKind): void {
  try {
    window.localStorage.setItem(localKey(KIND_KEY), kind);
  } catch {
    // a set-up that fails then says so without the device's name
  }
}
function keptKind(): DeviceKind | null {
  try {
    const kind = window.localStorage.getItem(localKey(KIND_KEY));
    return kind === "phone" || kind === "pc" ? kind : null;
  } catch {
    return null;
  }
}

/** One way at a time: what an older one still brings is dropped. */
let way = 0;
let stop: AbortController | null = null;

export const useAdding = create<Adding>()((set, get) => {
  async function turn(body: { text?: string; start?: boolean }, mine: number): Promise<void> {
    const files = (card: Card) => {
      const tool = (card.args as { tool?: unknown }).tool;
      set({ step: { id: card.id, tool: typeof tool === "string" ? tool : "" } });
    };
    let simulated = false;
    let broke = "";
    set((s) => ({ busy: true, failed: null, said: [...s.said, { who: "her", text: "" }] }));
    const on = (e: TurnEvent) => {
      if (mine !== way) return;
      if (e.type === "start") simulated = e.simulated;
      if (e.type === "text") set((s) => ({ said: s.said.map((x, i) => (i === s.said.length - 1 ? { ...x, text: x.text + e.delta } : x)) }));
      if (e.type === "error") broke = e.reason;
      if (e.type === "card") {
        deps.card(e.card);
        files(e.card);
      }
    };
    try {
      await deps.stream(body, on, stop?.signal);
    } catch (e) {
      broke ||= sentenceOf(e);
    }
    if (mine !== way) return;
    const before = get().step ? undefined : deps.waits(get().kind!);
    if (before) files(before);
    set((s) => ({ busy: false, said: s.said.filter((x) => x.text.trim()) }));
    const { step, kind } = get();
    if (broke) get().fail({ by: "refused", words: broke });
    // the simulated engine has words and no hands
    else if (simulated && !step && kind && !deps.door(kind)) {
      set({ said: [] });
      get().fail({ by: "engine", words: t("devices.add.noEngine") });
    }
  }

  async function open(kind: DeviceKind, mine: number): Promise<void> {
    set({ busy: true, failed: null, byHand: false });
    try {
      await deps.open();
    } catch (e) {
      if (mine === way) {
        set({ busy: false });
        get().fail({ by: "refused", words: sentenceOf(e) });
      }
      return;
    }
    // what they pressed says which device it is; she has no other way to know
    if (mine === way) await turn({ text: t(kind === "phone" ? "devices.add.phone.tells" : "devices.add.pc.tells") }, mine);
  }

  const fresh = () => {
    stop?.abort();
    stop = new AbortController();
    return ++way;
  };

  return {
    ...NOTHING,
    left: null,
    async begin(kind) {
      const mine = fresh();
      keepKind(kind);
      set({ ...NOTHING, left: null, kind, known: (useDevices.getState().view?.peers ?? []).map((p) => p.peer_id) });
      const there = deps.there();
      if (there) {
        set({ failed: there });
        return;
      }
      return open(kind, mine);
    },
    connect() {
      fresh();
      set({ ...NOTHING, left: null, kind: "pc", connecting: true, known: (useDevices.getState().view?.peers ?? []).map((p) => p.peer_id) });
    },
    byHandNow(kind) {
      const failure = get().left?.failure ?? deps.there();
      fresh();
      keepKind(kind);
      set({ ...NOTHING, left: null, kind, known: (useDevices.getState().view?.peers ?? []).map((p) => p.peer_id), failed: failure ?? { by: "you", words: "" }, byHand: true });
    },
    async say(text) {
      if (get().busy || !get().kind) return;
      set((s) => ({ said: [...s.said, { who: "you", text }] }));
      await turn({ text }, way);
    },
    async signed() {
      const { step, underway } = get();
      const mine = way;
      if (!step || underway === step.id) return;
      set({ underway: step.id });
      const over = () => (step.tool === "install_overlay" ? deps.overlay() !== "absent" : step.tool === "overlay_login" ? deps.overlay() === "up" : true);
      while (!over()) {
        await deps.sleep(LOOKS_MS);
        if (mine !== way || get().failed) return;
        await deps.look();
      }
      if (mine === way && !get().failed) await turn({ start: true }, mine);
    },
    async again() {
      const { kind, step } = get();
      if (!kind) return;
      const mine = fresh();
      set({ step: null, underway: null, failed: null, byHand: false, knownFailure: deps.there() !== null, said: [] });
      await (step ? turn({ start: true }, mine) : open(kind, mine));
    },
    fail: (failed) => set({ failed }),
    async told(there) {
      const { kind, failed, byHand, knownFailure } = get();
      if (!kind) return;
      if (there) {
        if (!failed && !knownFailure) set({ failed: there });
        return;
      }
      if (knownFailure) set({ knownFailure: false });
      if (failed?.by !== "her" || byHand) return;
      const mine = fresh();
      set({ step: null, underway: null });
      await turn({ start: true }, mine);
    },
    hand: () => set({ byHand: true }),
    stuck: () => set({ failed: { by: "you", words: "" }, byHand: true }),
    end() {
      fresh();
      const { kind, failed } = get();
      // what the daemon keeps telling needs no note, and what the person ended is no failure
      set({ ...NOTHING, ...(kind ? { left: failed && (failed.by === "refused" || failed.by === "engine") ? { kind, failure: failed } : null } : {}) });
    },
  };
});

export function setAddingDeps(next: Partial<AddingDeps>): void {
  deps = { ...LIVE, ...next };
}

/** The step that was started and did not come about, with why in the reader's words. */
export function failedThere(view: DevicesView | null): Failure | null {
  const setup = view?.setup;
  if (setup?.phase !== "failed") return null;
  return { by: "her", words: setup.why ? wordsFor(setup.why, setup.why_code) : t("devices.add.failed") };
}

/** The device that came to nothing, for the first view: what the daemon says of the step, or how the last one here ended. */
export function useStopped(view: DevicesView | null): Stopped | null {
  const left = useAdding((s) => s.left);
  return useMemo(() => {
    const failure = failedThere(view);
    return failure ? { kind: left?.kind ?? keptKind(), failure } : left;
  }, [view, left]);
}

/** Where the way is: the road between the two, the door here, and it is let in. */
export type Mile = "road" | "door" | "in";
export const MILES: readonly Mile[] = ["road", "door", "in"];

/** How far it is, 0 to 1, and the mile it is on. */
export function farOf(at: { step: { tool: string } | null; signed: boolean; road: boolean; door: boolean; asks: boolean; done: boolean }): { far: number; mile: Mile | null } {
  if (at.done) return { far: 1, mile: null };
  if (at.asks) return { far: 0.86, mile: "in" };
  if (at.door) return { far: 0.7, mile: "door" };
  if (at.step?.tool === "open_pairing" || at.road) return { far: at.signed ? 0.62 : 0.5, mile: "door" };
  if (at.step?.tool === "overlay_login") return { far: at.signed ? 0.42 : 0.32, mile: "road" };
  if (at.step) return { far: at.signed ? 0.24 : 0.14, mile: "road" };
  return { far: 0.06, mile: "road" };
}
