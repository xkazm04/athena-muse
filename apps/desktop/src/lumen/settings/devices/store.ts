// The devices, as Settings holds them (portable ADR 0140, ADR 0017 here).
//
// A mirror of `GET /devices` and nothing more: the daemon owns the identity, the peers, the pending
// requests and the beacon, and every act here is a request after which the mirror is read again. The
// store never mints, never holds a token and never decides a grant; the one thing it keeps of its own
// is *when* each pending request was first shown (`seenAt`), because Approve is armed only ARM_MS
// after a person could have read the card: a request that appears under a moving pointer must not be
// approved by the click that was already on its way.
//
// The mirror follows `GET /devices/events` while the level is open (`startDevices`, counted): every
// `pair.requested`, `peer.changed` and `pair.opened` nudges a read. The reads go through the shared
// mirror reader (`lib/mirror.ts`). The bus is a nudge; the list is the state, with one exception:
// `pair.opened` carries the code and the phone's address, which `GET /devices` never lists, so the
// store keeps them in `opened` exactly as when the person pressed the button here.

import { create } from "zustand";
import * as api from "../../../lib/api";
import { DaemonError } from "../../../lib/daemon";
import {
  followBus,
  GRANTS,
  type BusEvent,
  type CheckLine,
  type ConnectChoice,
  type ConnectRefusal,
  type DeviceKind,
  type DevicesView,
  type Grant,
  type OverlayPeers,
  type PairOpened,
  type PairingWindow,
  type PendingView,
} from "../../../lib/fleet";
import { kept } from "../../../lib/kept";
import { createMirror } from "../../../lib/mirror";
import { refusal } from "../../locale/said";
import { t } from "../../locale/t";
import { appendLines, converse, IDLE, type Conversation, type TalkClient } from "./conversation";

/** How long a pending request is shown before its Approve button arms. */
export const ARM_MS = 1500;
/** The least time between a read and the one a bus (re)connect asks for. */
export const REREAD_MIN_MS = 5000;

/** What the store asks of the daemon; the live one is lib/api.ts, a test passes its own. */
export interface DevicesClient {
  devices: () => Promise<DevicesView>;
  overlayPeers: () => Promise<OverlayPeers>;
  renameSelf: (name: string) => Promise<unknown>;
  setBeacon: (on: boolean) => Promise<unknown>;
  openPairing: (kind: DeviceKind) => Promise<PairingWindow>;
  answerPending: (id: string, choice: "approve" | "decline", grants: readonly Grant[] | null) => Promise<unknown>;
  revokeDevice: (peerId: string) => Promise<unknown>;
  joinDevice: (address: string, code: string, grants: readonly Grant[]) => Promise<unknown>;
  connectDevice: (address?: string) => Promise<unknown>;
  stopConnecting: () => Promise<unknown>;
  checkDevice: (peerId: string) => Promise<{ lines: CheckLine[] }>;
  /** A message to a paired computer, and its turn read back (ADR 0017); absent in a client that has none. */
  sendMessage?: TalkClient["sendMessage"];
  turn?: TalkClient["turn"];
}

export interface DevicesDeps {
  client: DevicesClient;
  now: () => number;
  /** Follow the bus: `onChange` per frame that moves the list, `onConnected` per (re)connect. Returns its stop. */
  follow?: (onChange: () => void, onConnected: () => void) => () => void;
}

const LIVE: DevicesDeps = {
  client: {
    devices: () => api.devices(),
    overlayPeers: () => api.overlayPeers(),
    renameSelf: (name) => api.renameSelf(name),
    setBeacon: (on) => api.setBeacon(on),
    openPairing: (kind) => api.openPairing(kind),
    answerPending: (id, choice, grants) => api.answerPending(id, choice, grants),
    revokeDevice: (peerId) => api.revokeDevice(peerId),
    joinDevice: (address, code, grants) => api.joinDevice(address, code, grants),
    connectDevice: (address) => api.connectDevice(address),
    stopConnecting: () => api.stopConnecting(),
    checkDevice: (peerId) => api.checkDevice(peerId),
    sendMessage: (peerId, text) => api.sendMessage(peerId, text),
    turn: (peerId, requestId, from, signal) => api.turn(peerId, requestId, from, signal),
  },
  now: () => Date.now(),
  follow: (onChange, onConnected) => followBus(devicesHandler(onChange), onConnected),
};

/** What the level does with one bus frame: a window opened elsewhere is kept as this one's own, and every frame re-reads. */
export function devicesHandler(onChange: () => void): (event: BusEvent) => void {
  return (event) => {
    if (event.kind === "pair.opened") useDevices.getState().pairOpened(event);
    onChange();
  };
}

let deps: DevicesDeps = LIVE;

export function setDevicesDeps(next: DevicesDeps): void {
  deps = next;
}

/** Why nobody was asked to connect, and whom there is to choose from. */
export interface Refusal {
  error: ConnectRefusal;
  choices: readonly ConnectChoice[];
}
const REFUSALS: readonly string[] = ["overlay_absent", "overlay_logged_out", "no_other_computer", "choose_computer", "already_connected"] satisfies ConnectRefusal[];

/** A refusal this page has words of its own for; null for any other, which is told as it came. */
export function refusalOf(error: unknown): Refusal | null {
  if (!(error instanceof DaemonError) || !REFUSALS.includes(error.error)) return null;
  const { choices } = (error.body ?? {}) as { choices?: ConnectChoice[] };
  return { error: error.error as string as ConnectRefusal, choices: choices ?? [] };
}

export interface DevicesState {
  view: DevicesView | null;
  /** True once `/devices` has answered once: not the same fact as "nothing is paired". */
  loaded: boolean;
  /** Why the list could not be read; `null` when it was. */
  problem: string | null;
  /** This Athena was started without devices: there is no list, and nothing to follow. */
  off: boolean;
  /** What is in flight: `rename`, `beacon`, `pairing.<kind>`, `join`, `connect`, `stop`, `check.<peer_id>`, `<pairing_id>`, `<peer_id>`. */
  busy: Readonly<Record<string, true>>;
  /** The last refusal per act, in the daemon's words. */
  errors: Readonly<Record<string, string>>;
  /** The window this device opened, per kind: a phone's QR url, or the code another PC types. */
  opened: Readonly<Partial<Record<DeviceKind, PairingWindow>>>;
  /** Why the last press on Connect asked nobody. */
  refusal: Refusal | null;
  /** What the last check of each connected computer found, by peer id. */
  checks: Readonly<Record<string, readonly CheckLine[]>>;
  /** When each pending request was first shown, by pairing id (ms), or shown anew where the person did not look before. */
  seenAt: Readonly<Record<string, number>>;
  /** The grants a person unticked on a pending card, by pairing id. */
  unticked: Readonly<Record<string, readonly Grant[]>>;
  /** The private network's other devices, for the join form's pick list; `null` until read. */
  overlay: OverlayPeers | null;
  /** Each paired computer's message box, by peer id. */
  conversations: Readonly<Record<string, Conversation>>;

  load: () => Promise<void>;
  rename: (name: string) => Promise<void>;
  setBeacon: (on: boolean) => Promise<void>;
  openPairing: (kind: DeviceKind) => Promise<void>;
  join: (address: string, code: string) => Promise<void>;
  /** Ask another computer of this person to connect: the one named, else the one that is on. */
  connect: (address?: string) => Promise<void>;
  stopConnecting: () => Promise<void>;
  /** Try what works between this computer and a connected one. */
  check: (peerId: string) => Promise<void>;
  /** A pending card came before the person in a new place: Approve wakes ARM_MS from now. */
  show: (pairingId: string) => void;
  /** Tick or untick a grant on a pending card. Only what was asked can be unticked; nothing added. */
  toggleGrant: (pairingId: string, grant: Grant) => void;
  answer: (pairingId: string, choice: "approve" | "decline") => Promise<void>;
  revoke: (peerId: string) => Promise<void>;
  /** Read the private network's other devices. A failure leaves no pick list: the address is typed. */
  findPeers: () => Promise<void>;
  /** A pairing window was opened elsewhere (`pair.opened`): show it as one opened here. */
  pairOpened: (event: PairOpened) => void;
  /** Send a message to a paired computer's Athena and read what she does with it. */
  send: (peerId: string, text: string) => Promise<void>;
}

export const EMPTY_DEVICES = {
  view: null as DevicesView | null,
  loaded: false,
  problem: null as string | null,
  off: false,
  refusal: null as Refusal | null,
  checks: {} as Record<string, readonly CheckLine[]>,
  busy: {} as Record<string, true>,
  errors: {} as Record<string, string>,
  opened: {} as Partial<Record<DeviceKind, PairingWindow>>,
  seenAt: {} as Record<string, number>,
  unticked: {} as Record<string, readonly Grant[]>,
  overlay: null as OverlayPeers | null,
  conversations: {} as Record<string, Conversation>,
};

/** Whether a pending card first shown at `seenAt` may be approved at `now`. */
export function isArmed(seenAt: number | undefined, now: number): boolean {
  return seenAt !== undefined && now - seenAt >= ARM_MS;
}

/** The grants an approval sends: what was asked, less what the person unticked. */
export function grantsOf(pending: PendingView, unticked: readonly Grant[] = []): Grant[] {
  return pending.requested_grants.filter((grant) => !unticked.includes(grant));
}

/** `seenAt` kept for the pending rows still listed, stamped `now` for the new ones. */
export function stampSeen(
  seenAt: Readonly<Record<string, number>>,
  pending: readonly PendingView[],
  now: number,
): Record<string, number> {
  const next: Record<string, number> = {};
  for (const row of pending) next[row.pairing_id] = seenAt[row.pairing_id] ?? now;
  return next;
}

/** A refusal in a person's words. The daemon's reason is already plain; a peer that did not answer is named. */
export function sentenceOf(error: unknown): string {
  if (error instanceof DaemonError) {
    if ((error.error as string) === "peer_unreachable" || error.status === 502) {
      return t("settings.devices.peerSilent");
    }
    return error.reason ? refusal(error, error.reason) : error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

/** A list read again, with everything in it that says the same as before still the same object, and the view itself
 *  when all of it does: the bus ends quietly every quarter of a minute and the list is read again, mostly for nothing. */
export function keptView(before: DevicesView | null, now: DevicesView): DevicesView {
  if (!before) return now;
  const next = {
    ...now,
    peers: kept(before.peers, now.peers, (p) => p.peer_id),
    pending: kept(before.pending, now.pending, (p) => p.pairing_id),
    joining: kept(before.joining, now.joining, (j) => j.join_id),
  };
  return kept([before], [next], () => "view")[0]!;
}

/** The one reader of `GET /devices`; `load`, every act and the bus all go through it. */
const reader = createMirror<DevicesView>({
  read: () => deps.client.devices(),
  apply: (read) =>
    useDevices.setState((s) => {
      const view = keptView(s.view, read);
      // it says what it said: nothing is drawn again
      if (view === s.view && s.loaded && s.problem === null) return s;
      // what was refused for the private network is over once that changed
      const refusal = s.view && s.view.overlay.state !== view.overlay.state ? null : s.refusal;
      return { view, loaded: true, problem: null, off: false, refusal, seenAt: stampSeen(s.seenAt, view.pending, deps.now()) };
    }),
  onFail: (error) => useDevices.setState({ problem: sentenceOf(error), off: error instanceof DaemonError && error.status === 404 }),
  now: () => deps.now(),
  rereadMinMs: REREAD_MIN_MS,
  follow: () => deps.follow,
});

export const useDevices = create<DevicesState>((set, get) => {
  /**
   * One act: mark it busy, run it, read the list again, and put a refusal where it belongs. The read
   * after it supersedes any read that is out, which was issued before the act's change.
   */
  async function act(key: string, run: (client: DevicesClient) => Promise<unknown>): Promise<boolean> {
    set((s) => ({ busy: { ...s.busy, [key]: true }, errors: without(s.errors, key) }));
    let ok = true;
    try {
      await run(deps.client);
    } catch (error) {
      ok = false;
      set((s) => ({ errors: { ...s.errors, [key]: sentenceOf(error) } }));
    } finally {
      set((s) => ({ busy: without(s.busy, key) }));
    }
    await reader.refresh();
    return ok;
  }

  return {
    ...EMPTY_DEVICES,

    load: () => reader.load(),

    async rename(name) {
      await act("rename", (client) => client.renameSelf(name));
    },

    async setBeacon(on) {
      await act("beacon", async (client) => {
        await client.setBeacon(on);
        // The phone's QR is a pairing window of its own: open one when the beacon goes on.
        if (on) {
          const opened = await client.openPairing("phone");
          set((s) => ({ opened: { ...s.opened, phone: opened } }));
        } else {
          set((s) => ({ opened: { ...s.opened, phone: undefined } }));
        }
      });
    },

    async openPairing(kind) {
      await act(`pairing.${kind}`, async (client) => {
        const opened = await client.openPairing(kind);
        set((s) => ({ opened: { ...s.opened, [kind]: opened } }));
      });
    },

    async join(address, code) {
      await act("join", (client) => client.joinDevice(address.trim(), code.trim(), [...GRANTS]));
    },

    async connect(address) {
      if (get().busy.connect) return;
      set({ refusal: null });
      await act("connect", async (client) => {
        try {
          await client.connectDevice(address);
        } catch (error) {
          const refusal = refusalOf(error);
          if (!refusal) throw error;
          set({ refusal });
        }
      });
    },

    async stopConnecting() {
      await act("stop", (client) => client.stopConnecting());
    },

    async check(peerId) {
      const key = `check.${peerId}`;
      if (get().busy[key]) return;
      set((s) => ({ checks: without(s.checks, peerId) }));
      await act(key, async (client) => {
        const { lines } = await client.checkDevice(peerId).catch((error: unknown) => {
          // one at a time: this window did not start the one that runs
          throw error instanceof DaemonError && (error.error as string) === "busy" ? new Error(t("settings.devices.check.busy")) : error;
        });
        set((s) => ({ checks: { ...s.checks, [peerId]: lines } }));
      });
    },

    show(pairingId) {
      if (!get().view?.pending.some((p) => p.pairing_id === pairingId)) return;
      set((s) => ({ seenAt: { ...s.seenAt, [pairingId]: deps.now() } }));
    },

    toggleGrant(pairingId, grant) {
      const pending = get().view?.pending.find((p) => p.pairing_id === pairingId);
      if (!pending || !pending.requested_grants.includes(grant)) return;
      set((s) => {
        const off = s.unticked[pairingId] ?? [];
        const next = off.includes(grant) ? off.filter((g) => g !== grant) : [...off, grant];
        return { unticked: { ...s.unticked, [pairingId]: next } };
      });
    },

    async answer(pairingId, choice) {
      const state = get();
      const pending = state.view?.pending.find((p) => p.pairing_id === pairingId);
      if (!pending) return;
      // The arm delay is the store's rule as well as the button's: an early approve is not sent.
      if (choice === "approve" && !isArmed(state.seenAt[pairingId], deps.now())) return;
      const grants = choice === "approve" ? grantsOf(pending, state.unticked[pairingId]) : null;
      if (choice === "approve" && grants?.length === 0) {
        set((s) => ({ errors: { ...s.errors, [pairingId]: t("settings.devices.pending.none") } }));
        return;
      }
      const ok = await act(pairingId, (client) => client.answerPending(pairingId, choice, grants));
      if (ok) set((s) => ({ unticked: without(s.unticked, pairingId) }));
    },

    async findPeers() {
      // An older daemon, no overlay, no answer: no pick list, and the address is typed.
      const overlay = await Promise.resolve()
        .then(() => deps.client.overlayPeers())
        .catch(() => null);
      set({ overlay: overlay ?? null });
    },

    pairOpened({ device_kind: kind, pairing_id, code, url, expires_at }) {
      // Only a kind this level draws; the daemon's own frame, so its fields are taken as given.
      if (kind === "pc" || kind === "phone") {
        set((s) => ({ opened: { ...s.opened, [kind]: { ok: true, pairing_id, code, url: url ?? null, expires_at } } }));
      }
    },

    async revoke(peerId) {
      await act(peerId, (client) => client.revokeDevice(peerId));
    },

    async send(peerId, text) {
      const words = text.trim();
      if (!words) return;
      const name = get().view?.peers.find((p) => p.peer_id === peerId)?.name ?? t("settings.devices.thatComputer");
      const { sendMessage, turn } = deps.client;
      const talking = {
        change: (change: (c: Conversation) => Conversation) =>
          set((s) => ({ conversations: { ...s.conversations, [peerId]: change(s.conversations[peerId] ?? IDLE) } })),
        sentence: sentenceOf,
      };
      if (!sendMessage || !turn) {
        talking.change((c) => ({ ...appendLines(c, [{ kind: "you", text: words }]), phase: "error", problem: t("settings.devices.conv.noRelay") }));
        return;
      }
      await converse({ sendMessage, turn }, peerId, name, words, talking);
    },
  };
});

/** Those who show the join form, or may in a moment. */
let nearby = 0;

/**
 * Read the list now and follow the bus until the returned stop is called. Counted: the bus is
 * followed once for any number of holders and let go with the last. `near`: the private network's other devices
 * too, for the join form; who only tells how the devices stand leaves that program alone.
 */
export function startDevices(near = true): () => void {
  // Once per opening, not per nudge: it asks the overlay, and the list of addresses rarely moves.
  if (near && nearby++ === 0) void useDevices.getState().findPeers();
  const stop = reader.hold();
  let held = near;
  return () => {
    if (held) nearby -= 1;
    held = false;
    stop();
  };
}

export function resetDevicesForTests(): void {
  reader.reset();
  nearby = 0;
  deps = LIVE;
  useDevices.setState({ ...EMPTY_DEVICES });
}

function without<T>(map: Readonly<Record<string, T>>, key: string): Record<string, T> {
  const next = { ...map };
  delete next[key];
  return next;
}

