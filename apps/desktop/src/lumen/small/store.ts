// What her small window knows (ADR 0225): the person's settings, their projects, the cards she filed, and whether it can
// answer at all. The reply itself is the talk's (partner/live.ts), as on Home. It reads little, and anew each time it
// comes up.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { AppEvent, Card, EngineStatus, Focus, HomeView, SettingsView, SpaceSummary } from "../../lib/contract";
import { getConnection } from "../../lib/daemon";
import { showcase } from "../../lib/dev/devModes";
import { gathered } from "../../lib/joined";
import { localKey } from "../../lib/local";
import { hideThisWindow } from "../../lib/windows";
import { needsSetup } from "../../main/firstRun";
import { applyLook } from "../../ui/look";
import { isMany, placesOf, restOf, thingsOf, type Wait } from "../home/things";
import { reasonOf } from "../locale/said";
import { applyLocale, isLocale, setLocale, t } from "../locale/t";
import { resetTalk, useTalk } from "../partner/live";
import { around, readLost } from "../shell/around";
import { setDraft, useDrafts } from "../shell/drafts";
import { keyIn } from "../shell/keys/shape";
import { runTurn, useComing } from "../shell/turn";
import { beginHold, canHear, cancelHold, finishHold, holding, useHear } from "../voice/hold";
import { loadVoice, useVoiceStatus, voiceEvent } from "../voice/status";

/** What was written and not sent, and why: a key belongs in its own field, a command to the main window. */
export type Kept = "key" | "command" | null;

interface Small {
  phase: "waking" | "down" | "up";
  /** Why it is down. */
  error: unknown;
  /** The two of them have not met: there is nobody to answer yet. */
  unmet: boolean;
  engine: EngineStatus | null;
  settings: SettingsView | null;
  spaces: SpaceSummary[];
  /** What waits on the person, as Home reads it. */
  view: HomeView | null;
  /** Which of it is told: the one they chose; "" for none, since they said not now; null for the first. */
  told: string | null;
  /** The cards that wait, and those decided while they were in sight, by id. */
  cards: Readonly<Record<string, Card>>;
  kept: Kept;
  /** What the person said a reply was about, until the daemon took it, and why it did not. */
  moving: Focus | null;
  unmoved: string;
}

const NONE: Small = { phase: "waking", error: null, unmet: false, engine: null, settings: null, spaces: [], view: null, told: null, cards: {}, kept: null, moving: null, unmoved: "" };
export const useSmall = create<Small>()(() => ({ ...NONE }));
const set = useSmall.setState;

/** As the main window decides it: what is needed first is an engine, except in a world that was made to be looked at. */
const meet = (engine: EngineStatus) => set({ engine, unmet: !showcase() && needsSetup(engine) });

function wear(settings: SettingsView): void {
  applyLook(settings.look);
  const locale: unknown = settings.locale?.locale;
  if (isLocale(locale)) {
    setLocale(locale);
    applyLocale(locale);
  }
  set({ settings });
}

const readSettings = async () => wear(await api.settings());
const readSpaces = async () => set({ spaces: (await api.spaces()) ?? [] });
async function readCards(): Promise<void> {
  const waiting = (await api.cards("waiting")) ?? [];
  set(({ cards }) => {
    // one that waited and is not listed was decided somewhere: how, its event says
    const left = Object.values(cards).filter((c) => c.state !== "waiting");
    return { cards: Object.fromEntries([...left, ...waiting].map((c) => [c.id, c])) };
  });
}
const readWaits = async () => set({ view: await api.home() });
around.cards = () => void readCards().catch(() => undefined);

/** All of it. What cannot be read stands as it was. */
const readAll = () => Promise.allSettled([readSettings(), readSpaces(), readCards(), readWaits(), loadVoice()]);

export async function wake(): Promise<void> {
  set({ phase: "waking", error: null });
  try {
    await getConnection();
    meet(await api.engine());
    await readAll();
    set({ phase: "up" });
  } catch (error) {
    set({ phase: "down", error });
  }
}

/** The daemon's word that something changed. */
export function heard(e: AppEvent): void {
  if (e.type === "engine" && e.status) return meet(e.status);
  voiceEvent(e);
  if (WAITS.has(e.type)) void gathered("small.waits", quietly(readWaits));
  if (e.type === "turn_done") return readLost(e.turn_id ?? "");
  const { card } = e;
  if (card && (e.type === "card_filed" || e.type === "card_resolved")) return set(({ cards }) => ({ cards: { ...cards, [card.id]: card } }));
  if (e.type === "settings") return void gathered("small.settings", quietly(readSettings));
  if (e.type === "space_changed") return void gathered("small.spaces", quietly(readSpaces));
  if (e.type === "resync") {
    readLost();
    void readAll();
  }
}
/** After these something else may wait. */
const WAITS: ReadonlySet<AppEvent["type"]> = new Set(["card_filed", "card_resolved", "space_changed", "turn_done"]);
const quietly = (read: () => Promise<void>) => () => read().catch(() => undefined);

// ---------- the line ----------------------------------------------------------------------------------

/** The talk outside any project: where the main window sends what is said on Home. */
const TALK = "";
export const useWords = (): string => useDrafts((s) => s.texts[TALK] ?? "");

/** What stands in the line. A key never does. */
export function write(words: string): void {
  const key = keyIn(words) !== null;
  setDraft(TALK, key ? "" : words);
  set({ kept: key ? "key" : null });
}

export function say(): void {
  const words = (useDrafts.getState().texts[TALK] ?? "").trim();
  if (!words) return;
  if (/^\/key-/i.test(words)) return set({ kept: "command" });
  set({ kept: null, moving: null, unmoved: "" });
  void runTurn(words);
}

/** She is still at it or listens, or words are not sent: a click elsewhere does not put the window away. */
export const isBusy = (): boolean => holding() || useComing.getState().turns[TALK] !== undefined || !!useDrafts.getState().texts[TALK]?.trim();

/** An answer that was put away is there again for so long, for a click elsewhere puts away more than one wanted. */
export const ANSWER_STAYS_MS = 2 * 60_000;
let away = 0;

export function putAway(now = Date.now()): void {
  away = now;
  cancelHold();
  void hideThisWindow();
}

/** The window comes up, or the person comes back to it. */
export function comes(now = Date.now()): void {
  if (away && now - away > ANSWER_STAYS_MS && !useComing.getState().turns[TALK]) {
    resetTalk();
    set({ kept: null, moving: null, unmoved: "" });
  }
  if (away) set({ told: null });
  away = 0;
  const { phase, engine } = useSmall.getState();
  if (phase === "down") return void wake();
  // they may have met in the other window since
  if (engine) meet(engine);
  if (phase === "up") void readAll();
}

// ---------- what waits --------------------------------------------------------------------------------

/** So many are beads on her line; the rest is counted in the main window. */
export const BEADS = 12;

export function waitsOf({ view, spaces }: Pick<Small, "view" | "spaces">): Wait[] {
  if (!view) return [];
  const places = placesOf(spaces, []);
  // much that is behind its day has no name of its own: the first of it stands for it
  return thingsOf(view, places).flatMap((w) => (isMany(w) ? restOf(w, places).slice(0, 1) : [w]));
}

const LATER = "athena.small.later";
const today = () => new Date().toDateString();
/** What was put off until tomorrow, by its key. */
function putOff(): readonly string[] {
  try {
    const { day, keys } = JSON.parse(localStorage.getItem(localKey(LATER)) ?? "{}") as { day?: string; keys?: string[] };
    return day === today() && Array.isArray(keys) ? keys : [];
  } catch {
    return [];
  }
}
/** Which of them is told: the one they chose, else the first that was not put off. */
export function toldOf(waits: readonly Wait[], told: string | null): Wait | undefined {
  if (told !== null) return waits.find((w) => w.key === told);
  const later = putOff();
  return waits.find((w) => !later.includes(w.key));
}
/** Not now: it is quiet for today, and so is the window until it is called again. The bead stays. */
export function notNow(thing: Wait): void {
  try {
    localStorage.setItem(localKey(LATER), JSON.stringify({ day: today(), keys: [...new Set([...putOff(), thing.key])] }));
  } catch {
    // storage blocked: it is told again the next time
  }
  set({ told: "" });
}
export const tell = (told: string): void => set({ told });

// ---------- voice, while the shortcut or the microphone is held ---------------------------------------

/** Hearing is turned on, so there is something to hold for. */
export const useHears = (): boolean => useVoiceStatus((s) => !!s.status && s.status.hear.engine !== "off");

let held = false;
/** The shell says that the shortcut is held, or let go. `was`: the person was in the window already, so letting go of a
 *  shortcut that nobody listened to puts it away, as a short press does. */
export async function shortcut(on: boolean, was: boolean): Promise<void> {
  held = on;
  if (!on) return holding() ? finishHold() : was && useHear.getState().phase === "idle" ? putAway() : undefined;
  if (!useVoiceStatus.getState().loaded) await loadVoice();
  if (held && canHear().ok) await beginHold("key");
}

let taken = 0;
useHear.subscribe(({ heard }) => {
  if (heard.seq === taken) return;
  taken = heard.seq;
  // it waits in the line for the person to send it, after what stood there
  if (heard.text) write([useDrafts.getState().texts[TALK]?.trim(), heard.text].filter(Boolean).join(" "));
});

/** The person says what the reply was about. It shows at once; refused, what it was stands again. */
export async function sayAbout(replyId: string, focus: Focus): Promise<void> {
  set({ moving: focus, unmoved: "" });
  try {
    const now = (await api.setPartnerFocus(replyId, focus))?.focus ?? focus;
    useTalk.setState(({ talk }) => (talk?.turnId === replyId ? { talk: { ...talk, focus: now } } : {}));
  } catch (e) {
    set({ unmoved: reasonOf(e, t("partner.about.problem")) });
  }
  set({ moving: null });
}

export function resetSmall(): void {
  away = 0;
  held = false;
  set({ ...NONE });
}
