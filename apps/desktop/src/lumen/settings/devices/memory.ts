// What the devices page says about memory replication toward one computer (ADR 0017). Words only: the
// numbers come from `GET /devices` `peers[].memory`, `null` until the first pull.

import type { MemoryState, PeerView } from "../../../lib/fleet";
import { comma } from "../../locale/format";
import { t, type MessageKey } from "../../locale/t";
import { ago } from "./words";

const PROBLEM: Readonly<Record<Exclude<MemoryState, "ok">, MessageKey>> = {
  not_shared: "settings.devices.mem.not_shared",
  removed_there: "settings.devices.mem.removed_there",
  unreachable: "settings.devices.mem.unreachable",
};

/** The short line under a computer: when it last pulled, or the replication's own word when it did not. */
export function memoryCaption(peer: PeerView, now: number): string | null {
  const memory = peer.memory ?? null;
  if (peer.kind !== "pc" || memory === null) return null;
  if (memory.state !== "ok") return t("settings.devices.mem.problem", { words: t(PROBLEM[memory.state]) });
  return memory.last_pull_at ? t("settings.devices.mem.synced", { when: ago(memory.last_pull_at, now) }) : t("settings.devices.mem.notSynced");
}

/** The fact in full: how it stands, how many came across, when, and any conflicts kept aside. */
export function memoryWords(peer: PeerView, now: number): string | null {
  const memory = peer.memory ?? null;
  if (peer.kind !== "pc" || memory === null) return null;
  const parts = [
    memory.state === "ok" ? t("settings.devices.mem.inStep") : t(PROBLEM[memory.state]),
    t("settings.devices.mem.pulled", { n: memory.pulled }),
    t("settings.devices.mem.last", { when: ago(memory.last_pull_at, now) }),
  ];
  if (memory.deferred > 0) parts.push(t("settings.devices.mem.waiting", { n: memory.deferred }));
  if (memory.conflicts > 0) parts.push(t("settings.devices.mem.conflicts", { n: memory.conflicts }));
  return parts.join(comma());
}
