// What this window remembers of the shares it made and the invitations it made (ADR 0066). The daemon
// in this build has no route that lists a person's shared projects or their unused invitations (both come
// with people phase 2), so the page keeps the ids its own answers gave, here in the window's storage, and
// says so on screen. Only ids, names, a role and a date are kept: never an invitation's envelope.

import { create } from "zustand";
import type { PeopleRole } from "../../../lib/contract";
import { localKey } from "../../../lib/local";

export interface KnownShare {
  share_id: string;
  /** The project's own id, when this window shared it. */
  space_id?: string;
  /** The project's name as it was when it was shared or joined. */
  project: string;
  /** This window shared it (the person owns it), rather than joined it. */
  mine: boolean;
  /** The person left it from this window. */
  left?: boolean;
}

export interface KnownInvite {
  invite_id: string;
  share_id: string;
  role: PeopleRole;
  expires: string;
  withdrawn?: boolean;
}

const SHARES = "athena.lumen.people.shares";
const INVITES = "athena.lumen.people.invites";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown) => typeof v === "string" && v.length > 0;

function shareOk(v: unknown): v is KnownShare {
  return isObj(v) && str(v.share_id) && typeof v.project === "string" && typeof v.mine === "boolean";
}

function inviteOk(v: unknown): v is KnownInvite {
  return isObj(v) && str(v.invite_id) && str(v.share_id) && (v.role === "viewer" || v.role === "contributor") && typeof v.expires === "string";
}

function read<T>(name: string, ok: (v: unknown) => v is T): T[] {
  try {
    const raw = window.localStorage.getItem(localKey(name));
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter(ok) : [];
  } catch {
    return [];
  }
}

function write(name: string, list: readonly unknown[]): void {
  try {
    window.localStorage.setItem(localKey(name), JSON.stringify(list));
  } catch {
    // storage blocked: the list holds for this session only
  }
}

interface KnownState {
  shares: KnownShare[];
  invites: KnownInvite[];
  /** Adds a share, or updates the one with its id. */
  share: (s: KnownShare) => void;
  left: (shareId: string) => void;
  forget: (shareId: string) => void;
  invite: (i: KnownInvite) => void;
  withdrawn: (inviteId: string) => void;
  /** Tests start from what storage holds now. */
  reread: () => void;
}

export const useKnown = create<KnownState>()((set, get) => {
  const keepShares = (shares: KnownShare[]) => {
    write(SHARES, shares);
    set({ shares });
  };
  const keepInvites = (invites: KnownInvite[]) => {
    write(INVITES, invites);
    set({ invites });
  };
  return {
    shares: read(SHARES, shareOk),
    invites: read(INVITES, inviteOk),
    share: (s) => {
      const rest = get().shares.filter((x) => x.share_id !== s.share_id);
      keepShares([...rest, s]);
    },
    left: (shareId) => keepShares(get().shares.map((x) => (x.share_id === shareId ? { ...x, left: true } : x))),
    forget: (shareId) => {
      keepShares(get().shares.filter((x) => x.share_id !== shareId));
      keepInvites(get().invites.filter((x) => x.share_id !== shareId));
    },
    invite: (i) => keepInvites([...get().invites.filter((x) => x.invite_id !== i.invite_id), i]),
    withdrawn: (inviteId) => keepInvites(get().invites.map((x) => (x.invite_id === inviteId ? { ...x, withdrawn: true } : x))),
    reread: () => set({ shares: read(SHARES, shareOk), invites: read(INVITES, inviteOk) }),
  };
});
