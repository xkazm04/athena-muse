// What her small window knows (ADR 0225): the person's settings, their projects, the cards she filed, and whether it can
// answer at all. The reply itself is the talk's (partner/live.ts), as on Home. It reads little, and anew each time it
// comes up.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { AppEvent, Card, EngineStatus, Focus, SettingsView, SpaceSummary } from "../../lib/contract";
import { getConnection } from "../../lib/daemon";
import { gathered } from "../../lib/joined";
import { hideThisWindow } from "../../lib/windows";
import { needsSetup } from "../../main/firstRun";
import { applyLook } from "../../ui/look";
import { reasonOf } from "../locale/said";
import { applyLocale, isLocale, setLocale, t } from "../locale/t";
import { resetTalk, useTalk } from "../partner/live";
import { around, readLost } from "../shell/around";
import { setDraft, useDrafts } from "../shell/drafts";
import { keyIn } from "../shell/keys/shape";
import { runTurn, useComing } from "../shell/turn";
import { voiceEvent } from "../voice/status";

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
  /** The cards that wait, and those decided while they were in sight, by id. */
  cards: Readonly<Record<string, Card>>;
  kept: Kept;
  /** What the person said a reply was about, until the daemon took it, and why it did not. */
  moving: Focus | null;
  unmoved: string;
}

const NONE: Small = { phase: "waking", error: null, unmet: false, engine: null, settings: null, spaces: [], cards: {}, kept: null, moving: null, unmoved: "" };
export const useSmall = create<Small>()(() => ({ ...NONE }));
const set = useSmall.setState;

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
around.cards = () => void readCards().catch(() => undefined);

/** All of it. What cannot be read stands as it was. */
const readAll = () => Promise.allSettled([readSettings(), readSpaces(), readCards()]);

export async function wake(): Promise<void> {
  set({ phase: "waking", error: null });
  try {
    await getConnection();
    const engine = await api.engine();
    set({ engine, unmet: needsSetup(engine) });
    await readAll();
    set({ phase: "up" });
  } catch (error) {
    set({ phase: "down", error });
  }
}

/** The daemon's word that something changed. */
export function heard(e: AppEvent): void {
  if (e.type === "engine" && e.status) return set({ engine: e.status, unmet: needsSetup(e.status) });
  voiceEvent(e);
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

/** She is still at it, or words are not sent: a click elsewhere does not put the window away. */
export const isBusy = (): boolean => useComing.getState().turns[TALK] !== undefined || !!useDrafts.getState().texts[TALK]?.trim();

/** An answer that was put away is there again for so long, for a click elsewhere puts away more than one wanted. */
export const ANSWER_STAYS_MS = 2 * 60_000;
let away = 0;

export function putAway(now = Date.now()): void {
  away = now;
  void hideThisWindow();
}

/** The window comes up, or the person comes back to it. */
export function comes(now = Date.now()): void {
  if (away && now - away > ANSWER_STAYS_MS && !useComing.getState().turns[TALK]) {
    resetTalk();
    set({ kept: null, moving: null, unmoved: "" });
  }
  away = 0;
  if (useSmall.getState().phase === "up") void readAll();
}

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
  set({ ...NONE });
}
