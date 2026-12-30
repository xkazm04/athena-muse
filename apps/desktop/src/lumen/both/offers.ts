// What the person's other computers offer this one (ADR 0206), read when the window opens and whenever an offer comes or
// goes. What is chosen and typed on a card is kept here by offer, so it outlasts the card: another page, another language,
// a device that asks meanwhile. An Athena that does not know of offers answers nothing, and no card is shown.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { BothOffer, BothTakeBody } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { kept } from "../../lib/kept";
import { createMirror } from "../../lib/mirror";
import { notifyOffer } from "../../lib/notify";
import { reasonOf, useMain } from "../../main/store";
import { t } from "../locale/t";
import type { Load } from "../places/load";
import { openProject } from "../places/parts";
import { isArmed } from "../settings/devices/store";

export const keyOf = (o: Pick<BothOffer, "device" | "space_id">): string => `${o.device} ${o.space_id}`;

/** Which folder here: one of those found, the one typed, or none for now. */
export type Where = { is: "found"; path: string } | { is: "typed" } | { is: "later" };
/** The control a refusal stands under. */
export type RefusedAt = "folder" | "way" | "answer";

export interface Draft {
  /** The offer as it was read when the card was opened: what the person reads and what the yes names. Null: not opened. */
  look: Load<BothOffer> | null;
  where: Where;
  typed: string;
  /** "Work here in the same way": signs the commands that `look` shows. */
  same: boolean;
  /** When what is agreed to came before the person (ms). */
  seenAt?: number;
  busy: boolean;
  refused: { at: RefusedAt; why: string } | null;
}

export const NEW: Draft = { look: null, where: { is: "later" }, typed: "", same: false, busy: false, refused: null };

export const useOffers = create<{ offers: BothOffer[]; drafts: Readonly<Record<string, Draft>> }>()(() => ({ offers: [], drafts: {} }));

const draftOf = (key: string): Draft => useOffers.getState().drafts[key] ?? NEW;
function patch(key: string, change: Partial<Draft>): void {
  useOffers.setState((s) => (s.offers.some((o) => keyOf(o) === key) ? { drafts: { ...s.drafts, [key]: { ...(s.drafts[key] ?? NEW), ...change } } } : s));
}

/** The offers that were told, each once for as long as it stands. */
let met = new Set<string>();

function put(list: readonly BothOffer[]): void {
  useOffers.setState((s) => {
    const offers = kept(s.offers, list, keyOf);
    if (offers === s.offers) return s;
    const there = new Set(offers.map(keyOf));
    return { offers, drafts: Object.fromEntries(Object.entries(s.drafts).filter(([key]) => there.has(key))) };
  });
  const before = met;
  met = new Set(list.map(keyOf));
  for (const o of list) if (!before.has(keyOf(o))) void notifyOffer(o.device_name);
}

const reader = createMirror({
  read: () => api.bothOffers(),
  apply: (answer) => put(answer.offers),
  onFail: () => undefined, // not known here, or not reached: the next event asks again
  now: () => Date.now(),
  rereadMinMs: 0,
  follow: () => (moved) => useMain.subscribe((s, was) => s.offersRev !== was.offersRev && moved()),
});

/** Follow the offers until the returned function is called. */
export const followOffers = (): (() => void) => reader.hold();

/** Opens the card, or reads the offer again: the computers are asked now, and the folders here that fit are named. */
export async function lookAt(offer: BothOffer, over: Partial<Draft> = {}): Promise<void> {
  const key = keyOf(offer);
  patch(key, { look: { state: "reading" }, seenAt: undefined, same: false, ...over });
  try {
    const found = (await api.bothOffers(true)).offers.find((o) => keyOf(o) === key);
    if (!found) return patch(key, { look: { state: "problem", reason: t("both.offer.gone", { name: offer.device_name }) } });
    const first = found.repo === undefined ? undefined : found.found?.[0];
    const { where } = draftOf(key);
    // a choice made before stands while it can: the first folder found is chosen for whoever chose nothing
    const lost = where.is === "found" && !found.found?.includes(where.path);
    const fresh = lost || (where.is === "later" && !over.refused);
    patch(key, { look: { state: "ready", data: found }, ...(fresh ? { where: first ? { is: "found", path: first } : { is: "later" } } : {}) });
  } catch (e) {
    patch(key, { look: { state: "problem", reason: reasonOf(e, t("both.offer.problem")) } });
  }
}

/** What is agreed to stands before the person from now on: the yes wakes after the delay. */
export const showOffer = (key: string): void => patch(key, { seenAt: Date.now() });
export const choose = (key: string, change: Partial<Pick<Draft, "where" | "typed" | "same">>): void => patch(key, change);

/** The folder a yes would name; null while the one to be typed is not. */
export function folderOf({ where, typed }: Draft): { path?: string } | null {
  if (where.is === "later") return {};
  const path = where.is === "found" ? where.path : typed.trim();
  return path ? { path } : null;
}

const FOLDER_CODES: ReadonlySet<string> = new Set(["both.other_repo", "both.no_folder_there"]);
function placeOf(e: unknown): RefusedAt {
  const code = e instanceof DaemonError ? (e.code?.code ?? "") : "";
  if (code === "both.stale") return "way";
  return FOLDER_CODES.has(code) || code.startsWith("openwork.adopt.") ? "folder" : "answer";
}

export async function takeOffer(offer: BothOffer): Promise<void> {
  const key = keyOf(offer);
  const draft = draftOf(key);
  const folder = folderOf(draft);
  if (draft.look?.state !== "ready" || draft.busy || !folder || !isArmed(draft.seenAt, Date.now())) return;
  const read = draft.look.data;
  const body: BothTakeBody = { device: offer.device, ...folder, ...(draft.same && read.way ? { way: read.digest } : {}) };
  patch(key, { busy: true, refused: null });
  try {
    await api.takeBoth(offer.space_id, body);
  } catch (e) {
    const refused = { at: placeOf(e), why: reasonOf(e, t("both.refused")) };
    patch(key, { busy: false, refused });
    // other commands than the ones read: they are shown anew, and nothing of them is agreed to
    if (refused.at === "way") await lookAt(offer, { refused });
    return;
  }
  put(useOffers.getState().offers.filter((o) => keyOf(o) !== key));
  void reader.refresh(); // over one that was asked before the yes
  const main = useMain.getState();
  await main.loadSpaces();
  const project = useMain.getState().spaces.find((s) => s.id === offer.space_id);
  if (project) openProject(project);
  else main.navigate({ view: "project", id: offer.space_id });
}

export async function declineOffer(offer: BothOffer): Promise<void> {
  const key = keyOf(offer);
  if (draftOf(key).busy) return;
  patch(key, { busy: true, refused: null });
  try {
    put((await api.declineBoth(offer.space_id, offer.device)).offers);
  } catch (e) {
    // it is offered still: the card stays with why
    patch(key, { busy: false, refused: { at: "answer", why: reasonOf(e, t("both.refused")) } });
  }
}

export function resetOffersForTests(): void {
  reader.reset();
  met = new Set();
  useOffers.setState({ offers: [], drafts: {} });
}
