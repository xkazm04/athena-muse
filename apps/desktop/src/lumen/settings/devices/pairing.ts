// What is read off a pairing window and the private network: how long a code lives, how it is read out, and which
// computers can be picked.

import type { PairingWindow } from "../../../lib/fleet";
import { parseStamp } from "../../../lib/time";
import type { DevicesState } from "./store";

/** How long a pairing window lives (`pairing.py` `WINDOW_TTL_S`): the ring's full turn. */
export const WINDOW_MS = 300_000;

/** Milliseconds left on a window at `now`; 0 once it ran out or when its time cannot be read. */
export function msLeft(window: Pick<PairingWindow, "expires_at">, now: number): number {
  const at = parseStamp(window.expires_at);
  return at === null ? 0 : Math.max(0, at.getTime() - now);
}

/** A six-character code read out in two halves, `7Q4K2P` as `7Q4-K2P`. The daemon ignores the dash. */
export function groupCode(code: string): string {
  return /^[A-Z0-9]{6}$/i.test(code) ? `${code.slice(0, 3)}-${code.slice(3)}` : code;
}

/** Phones never hold the code a computer types: they are not offered as the first computer. */
const PHONE_OS = new Set(["ios", "android"]);

/**
 * The join form's pick list: the online computers on the private network, as `GET /devices/overlay` named
 * them, with its own footer when the daemon cut the list. Empty when the route was not read: the address
 * is then typed.
 */
export function joinPicks(overlay: DevicesState["overlay"]): { rows: Array<{ name: string; ip: string }>; footer: string } {
  if (!overlay || overlay.state !== "up") return { rows: [], footer: "" };
  const rows = overlay.peers.filter((p) => p.online && p.ip && !PHONE_OS.has(p.os.toLowerCase()));
  return { rows: rows.map((p) => ({ name: p.name, ip: p.ip })), footer: overlay.footer };
}

/** A window that can still be shown: there, not run out, and not one this person already answered. */
export function isLive(window: PairingWindow | undefined, now: number, spent: readonly string[]): window is PairingWindow {
  return window !== undefined && msLeft(window, now) > 0 && !spent.includes(window.pairing_id);
}
