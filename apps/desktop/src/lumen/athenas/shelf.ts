// Who is on this computer beside the fourteen, and whether she can stand there (ADR 0192). The daemon keeps them
// (`GET /athenas`); this window reads them when it starts and whenever it hears `athenas_changed` (main/store.ts).
//
// Whoever is worn is also remembered here, with her manifest: the next start puts the light behind the app and her
// name on the page before the daemon has said anything, so nothing flashes. When she cannot be had, the one who
// always can stands there, the person's choice stays as it is, and she comes back by herself when she can.

import { create } from "zustand";
import * as api from "../../lib/athenas";
import type { AthenaCard, AthenaForm, AthenaManifest } from "../../lib/contract";
import { DaemonError, nextBackoff, onLink, getLink, RECONNECT_MIN_MS } from "../../lib/daemon";
import { joined } from "../../lib/joined";
import { localKey } from "../../lib/local";
import { DEFAULT_FORM, isBuiltIn, isOwn } from "../meeting/forms";
import { isManifest, manifestOf } from "./manifest";
import { isMatter } from "./matters";

/** Why the one who was chosen does not stand there. `gone`: she is not on this computer. `broken`: she is, and cannot
 *  be shown. `later`: this version cannot show her yet: she brings a program of her own, and this window runs none, or
 *  she is made of something it cannot draw. `away`: the service does not answer. */
export type Why = "gone" | "broken" | "later" | "away";

interface Shelf {
  /** Nobody has answered yet, the last reading stands, or the service did not answer. */
  reading: "not_yet" | "here" | "away";
  /** Those beside the fourteen, in the order the daemon has them. */
  cards: readonly AthenaCard[];
  manifests: Readonly<Record<string, AthenaManifest>>;
  /** Her own files could not be had or drawn, though she is on the shelf. */
  trouble: Readonly<Record<string, Why>>;
}

/** Ms after which a service that says nothing counts as one that does not answer. It is still listened to. Not a
 *  setting: nobody could say what it does, and it only decides when a sentence appears. */
export const LATE_MS = 4000;

const WORN_KEY = "athena.lumen.worn";

function remembered(): { card: AthenaCard; manifest: AthenaManifest } | null {
  try {
    const kept = JSON.parse(window.localStorage.getItem(localKey(WORN_KEY)) ?? "null") as { card?: AthenaCard; manifest?: unknown } | null;
    const id = kept?.card?.id;
    return kept?.card && typeof id === "string" && isOwn(id) && isManifest(kept.manifest, id) ? { card: kept.card, manifest: kept.manifest } : null;
  } catch {
    return null;
  }
}

function first(): Shelf {
  const was = typeof window === "undefined" ? null : remembered();
  return { reading: "not_yet", cards: was ? [was.card] : [], manifests: was ? { [was.card.id]: was.manifest } : {}, trouble: {} };
}

export const useShelf = create<Shelf>()(first);

export const cardOf = (id: AthenaForm): AthenaCard | undefined => useShelf.getState().cards.find((c) => c.id === id);
export const manifestHere = (id: AthenaForm): AthenaManifest | undefined => useShelf.getState().manifests[id];

const without = <T>(all: Readonly<Record<string, T>>, id: string): Record<string, T> => Object.fromEntries(Object.entries(all).filter(([k]) => k !== id));

// ---------- who stands there ----------

/** Why she can never stand there as she is. Her body is a picture and numbers of a matter this app draws, or she is
 *  not for this window: the windows run the app's own scripts and nothing else (ADR 0121). */
export function neverHere(card: AthenaCard | undefined, manifest?: AthenaManifest): "broken" | "later" | null {
  if (card?.broken !== undefined) return "broken";
  const strange = [card, manifest].some((said) => said && !isMatter(said.matter));
  return strange || manifest?.code !== undefined ? "later" : null;
}

export interface Stand {
  /** She stands there: the one who was chosen, or the one who can always be had. */
  who: AthenaForm;
  /** Somebody else was chosen, and this is why she does not stand there. */
  why?: Why;
  /** It is not known yet whether she can be had: whoever is there stays, and nobody comes. */
  waits?: true;
}

/** Who stands where `id` was chosen. */
export function standOf(id: AthenaForm, { reading, cards, manifests, trouble }: Shelf = useShelf.getState()): Stand {
  if (isBuiltIn(id)) return { who: id };
  const card = cards.find((c) => c.id === id);
  if (reading === "here" && !card) return { who: DEFAULT_FORM, why: "gone" };
  const why = neverHere(card, manifests[id]) ?? trouble[id] ?? (reading === "away" && !manifests[id] ? "away" : undefined);
  if (why) return { who: DEFAULT_FORM, why };
  return manifests[id] ? { who: id } : { who: id, waits: true };
}

/** The same for a component; it is drawn again only when somebody else stands there, or for another reason. */
export function useStand(id: AthenaForm): Stand {
  const key = useShelf((s) => {
    const { who, why, waits } = standOf(id, s);
    // her manifest says how she lights the app, so another version of her is somebody new
    return JSON.stringify([who, why ?? null, waits ?? false, s.cards.find((c) => c.id === who)?.digest ?? null]);
  });
  const [who, why, waits] = JSON.parse(key) as [AthenaForm, Why | null, boolean];
  return { who, ...(why ? { why } : {}), ...(waits ? { waits } : {}) };
}

// ---------- reading ----------

let worn: AthenaForm | null = null;
let wait = RECONNECT_MIN_MS;
let again: ReturnType<typeof setTimeout> | undefined;
/** What the shelf held when a file of hers was asked for, by its digest: another version is another file. */
const versionOf = (id: AthenaForm): string => cardOf(id)?.digest ?? "";

/** Whether anything about her can only be right once the service answers. */
const isMissed = (): boolean => worn !== null && !isBuiltIn(worn) && standOf(worn).why === "away";

/** While she who is worn is missed because of the service, it is asked again, ever less often. */
function lookAgain(): void {
  clearTimeout(again);
  if (!isMissed()) return;
  again = setTimeout(() => void readShelf(), wait);
  wait = nextBackoff(wait);
}

/** Reads who is here. Never throws; asked for several times at once it is one reading. */
export const readShelf = (): Promise<void> =>
  joined("athenas", async () => {
    const late = setTimeout(() => {
      if (useShelf.getState().reading === "not_yet") useShelf.setState({ reading: "away" });
    }, LATE_MS);
    try {
      take((await api.athenas()).athenas.filter((c) => isOwn(c.id)));
    } catch {
      // whoever was read before is still here: the service is what is missing, not she
      useShelf.setState({ reading: "away" });
    } finally {
      clearTimeout(late);
    }
    if (worn && !isBuiltIn(worn)) await fetchManifest(worn);
    lookAgain();
  });

function take(cards: readonly AthenaCard[]): void {
  const was = useShelf.getState();
  const same = (id: string) => was.cards.find((c) => c.id === id)?.digest === cards.find((c) => c.id === id)?.digest;
  const kept = <T>(all: Readonly<Record<string, T>>, keep: (id: string, one: T) => boolean): Record<string, T> => Object.fromEntries(Object.entries(all).filter(([id, one]) => keep(id, one)));
  const here = new Set(cards.map((c) => c.id));
  useShelf.setState({
    reading: "here",
    cards,
    manifests: kept(was.manifests, (id) => here.has(id) && same(id)),
    // the service answers again, so what was missing because of it is asked for once more; what broke stays broken
    trouble: kept(was.trouble, (id, why) => here.has(id) && same(id) && why !== "away"),
  });
  wait = RECONNECT_MIN_MS;
}

/** What a refused or a lost file of hers means. */
const whyOf = (e: unknown): Why => (e instanceof DaemonError && e.status > 0 && e.status !== 401 ? "broken" : "away");

/** Her files could not be had, or nothing could be drawn from them: from now on the other one stands there. */
export function troubled(id: AthenaForm, why: Why): void {
  if (isBuiltIn(id) || useShelf.getState().trouble[id] === why) return;
  useShelf.setState((s) => ({ trouble: { ...s.trouble, [id]: why } }));
  if (why === "away") lookAgain();
}
/** The same out of what went wrong. What followed from a reason that is known already is no new one. */
export function troubledBy(id: AthenaForm, e: unknown): void {
  if (e instanceof DaemonError || !useShelf.getState().trouble[id]) troubled(id, whyOf(e));
}
/** Her files were late and are here now. Who cannot be drawn from them stays broken until another version comes. */
export function untroubled(id: AthenaForm): void {
  if (useShelf.getState().trouble[id] === "away") useShelf.setState((s) => ({ trouble: without(s.trouble, id) }));
}

/** Her manifest, read once for each version of her. Null when it cannot be had; the shelf then says why. */
export async function fetchManifest(id: AthenaForm): Promise<AthenaManifest | null> {
  const here = manifestHere(id);
  if (here) return here;
  if (isBuiltIn(id) || neverHere(cardOf(id)) || (useShelf.getState().reading === "here" && !cardOf(id))) return null;
  await joined(`athena ${id} manifest`, async () => {
    const version = versionOf(id);
    try {
      const found = manifestOf(await (await api.athenaFile(id, "manifest.json")).text(), id);
      if (versionOf(id) !== version) return;
      if (!found) return troubled(id, "broken");
      useShelf.setState((s) => ({ manifests: { ...s.manifests, [id]: found } }));
      untroubled(id);
    } catch (e) {
      if (versionOf(id) === version) troubledBy(id, e);
    }
  });
  return manifestHere(id) ?? null;
}

// ---------- the one who is worn ----------

function remember(): void {
  if (worn === null) return;
  const [card, manifest] = [cardOf(worn), manifestHere(worn)];
  try {
    if (isBuiltIn(worn)) window.localStorage.removeItem(localKey(WORN_KEY));
    else if (card && manifest) window.localStorage.setItem(localKey(WORN_KEY), JSON.stringify({ card, manifest }));
  } catch {
    // storage blocked: the next start waits for the service
  }
}

/** She is worn from now on: what is needed to draw her is brought, and kept for the next start. */
export function wears(id: AthenaForm): void {
  if (worn === id) return;
  worn = id;
  wait = RECONNECT_MIN_MS;
  remember();
  if (!isBuiltIn(id) && useShelf.getState().reading === "here") void fetchManifest(id);
  lookAgain();
}

/** Starts reading. Answers how it is ended. */
export function keepShelf(): () => void {
  void readShelf();
  const kept = useShelf.subscribe((s, was) => {
    if (s.cards !== was.cards || s.manifests !== was.manifests) remember();
  });
  // the service came back: whoever was missed because of it can be had again
  const linked = onLink(() => {
    if (!getLink() && (useShelf.getState().reading !== "here" || isMissed())) void readShelf();
  });
  return () => {
    kept();
    linked();
    clearTimeout(again);
  };
}

/** Calls `go` once, as soon as there is anybody beside the fourteen. Answers how it is called off. */
export function whenSomebody(go: () => void): () => void {
  if (useShelf.getState().cards.length) {
    go();
    return () => {};
  }
  const off = useShelf.subscribe((s) => {
    if (!s.cards.length) return;
    off();
    go();
  });
  return off;
}

/** Tests begin with what storage holds now. */
export function resetShelf(): void {
  clearTimeout(again);
  worn = null;
  wait = RECONNECT_MIN_MS;
  useShelf.setState(first(), true);
}
