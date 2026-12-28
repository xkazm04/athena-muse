// Which version of a page is open while its prototypes stand side by side (ADR NEXT-sp): the page there was before
// ("now") or one of three new ones. Kept on this computer. All of `proto/` goes once one of each is chosen.

import { create } from "zustand";
import { localKey } from "../../lib/local";
import type { StageKey } from "../shell/types";

export type ProtoPage = "projects" | "book" | "devices" | "monitoring" | "settings";
export type New = "one" | "two" | "three";
export type ProtoKind = New | "now";

/** Devices and Monitoring had no page of their own before. */
export const KINDS: Record<ProtoPage, readonly ProtoKind[]> = {
  projects: ["one", "two", "three", "now"],
  book: ["one", "two", "three", "now"],
  devices: ["one", "two", "three"],
  monitoring: ["one", "two", "three"],
  settings: ["one", "two", "three", "now"],
};
export const isProtoPage = (stage: StageKey): stage is ProtoPage => stage in KINDS;

const KEY = "athena.lumen.proto.";
/** What opens until somebody chooses: a new one; the tests of the pages there were still ask for those. */
const first = (page: ProtoPage): ProtoKind => (import.meta.env.MODE === "test" && KINDS[page].includes("now") ? "now" : "one");

function kept(page: ProtoPage): ProtoKind {
  try {
    const v = window.localStorage.getItem(localKey(KEY + page)) as ProtoKind | null;
    return v && KINDS[page].includes(v) ? v : first(page);
  } catch {
    return first(page);
  }
}

interface Protos {
  kinds: Record<ProtoPage, ProtoKind>;
  /** How many open prototypes seat her on the page itself: the dock's corner has none of her then. */
  seated: number;
  choose(page: ProtoPage, kind: ProtoKind): void;
}

export const useProto = create<Protos>()((set, get) => ({
  kinds: Object.fromEntries(Object.keys(KINDS).map((p) => [p, kept(p as ProtoPage)])) as Record<ProtoPage, ProtoKind>,
  seated: 0,
  choose(page, kind) {
    set({ kinds: { ...get().kinds, [page]: kind } });
    try {
      window.localStorage.setItem(localKey(KEY + page), kind);
    } catch {
      // it stays chosen while the window is open
    }
  },
}));
