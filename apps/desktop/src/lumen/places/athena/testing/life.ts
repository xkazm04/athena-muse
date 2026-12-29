// A made-up life for the tests of Athena's page: a daemon of a few lines that answers as the routes do, by words, by day,
// for one place or for all of them. A test changes `life` before it opens the page, or while it is open.

import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, vi } from "vitest";
import * as api from "../../../../lib/api";
import { type AloneDay, type AloneItem, type AppEvent, type Card, CORE, type JournalDay, type MemoryRow, type SpaceSummary, type TidiedDay, type TidiedLine, type TidiedOlder, type Turn } from "../../../../lib/contract";
import { DaemonError, subscribe } from "../../../../lib/daemon";
import { resetMain } from "../../../../main/store";
import { aProject } from "../../../../testing/made";
import { type MainState, openShell } from "../../../../testing/shell";
import { herIn } from "../../../her/testing/quiet";
import { CALM } from "../../../setup/tone";
import { resetShell } from "../../../shell/state";
import { resetTurn } from "../../../shell/turn";
import { PAGE_HOURS, pageDayOf } from "../model";
import { resetAthena } from "../store";

/** Monday, 28 December 2026, six in the evening. */
export const NOW = new Date(2026, 11, 28, 18).getTime();
export const at = (day: number, hour = 10, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();
export const FLAT = "spc_flat";
export const flat = aProject({ id: FLAT, name: "Flat in Vinohrady", counts: { facts: 1, episodes: 1 } });
export const site = aProject({ id: "spc_site", name: "The studio's site", counts: { facts: 0, episodes: 0 } });

export const did = (id: string, over: Partial<AloneItem> = {}): AloneItem => ({ id, kind: "schedule", at: at(28), what: "Found two flats", why: "Two rooms", outcome: "ok", space_id: FLAT, ...over });
export const fact = (id: string, line: string, over: Partial<MemoryRow> = {}): MemoryRow => ({ id, space_id: CORE, kind: "fact", line, created: at(28, 9), by: "athena", ...over });
export const page = (day: number, words: string): JournalDay => ({ day: `2026-12-${day}`, page: words, at: at(day, 17), projects: [] });
export const turn = (id: string, role: Turn["role"], text: string, over: Partial<Turn> = {}): Turn => ({ id, role, text, space_id: CORE, created: at(28, 11), ...over }) as Turn;

interface Life {
  spaces: SpaceSummary[];
  pages: JournalDay[];
  did: AloneItem[];
  kept: MemoryRow[];
  gone: MemoryRow[];
  turns: Turn[];
  cards: Card[];
  /** Every word of a memory, where it is more than its line; and the exchange it came from. */
  whole: Record<string, string>;
  exchange: Record<string, MemoryRow>;
  /** What she tidied by herself, place by place. */
  tidied: Record<string, { on: boolean; days: (Omit<TidiedDay, "lines"> & { lines: Omit<TidiedLine, "space_id">[] })[]; older?: TidiedOlder }>;
}
export let life: Life;

/** Gives answers as the daemon does: what comes is never the object that came before. */
function answers(call: unknown): void {
  const mock = vi.mocked(call as (...a: unknown[]) => Promise<unknown>);
  const say = mock.getMockImplementation()!;
  mock.mockImplementation(async (...a) => structuredClone(await say(...a)));
}

const inside = (iso: string, since?: string, until?: string) => (!since || iso >= since) && (!until || iso < until);
const newest = <T extends { created: string }>(rows: T[]) => [...rows].sort((a, b) => b.created.localeCompare(a.created));
const dayOf = (iso: string) => pageDayOf(Date.parse(iso), PAGE_HOURS);

/** The counts by day, out of what she did, as `GET /alone/days` gives them: without the looks that found nothing. */
function sums(): AloneDay[] {
  const days = new Map<string, Map<string, AloneDay["projects"][number]>>();
  for (const i of life.did) {
    if (i.outcome === "nothing") continue;
    const day = days.get(dayOf(i.at)) ?? new Map<string, AloneDay["projects"][number]>();
    days.set(dayOf(i.at), day);
    const of = day.get(i.space_id ?? "") ?? (i.space_id ? { space_id: i.space_id } : {});
    of[i.outcome] = (of[i.outcome] ?? 0) + 1;
    day.set(i.space_id ?? "", of);
  }
  return [...days].map(([day, projects]) => ({ day, projects: [...projects.values()] })).sort((a, b) => b.day.localeCompare(a.day));
}

export function begin(): void {
  life = {
    spaces: [flat, site],
    pages: [page(28, "The bank's letter came, and two of seven flats are left.\n\nYou asked about the deposit three times."), page(26, "Thursday's guests are six.")],
    did: [
      did("look"),
      did("idle", { what: "Looked 50 times in a row, nothing new", outcome: "nothing" }),
      did("run", { kind: "run", what: "Built a piece, which waits for your signature", why: "Make the first page readable", outcome: "waiting", at: at(28, 1), space_id: site.id }),
      did("mem_lift", { kind: "memory", what: "Kept: It has no lift.", why: undefined, at: at(26), undo: { space_id: FLAT, mem_id: "mem_lift" } }),
    ],
    kept: [
      fact("mem_worry", "The deposit worries you."),
      fact("mem_petr", "Petr eats no fish.", { created: at(26), by: "person", was: { line: "Petr eats everything.", since: at(2), until: at(26) } }),
      fact("mem_short", "Write to me in short sentences.", { created: at(1), always: true, by: "person" }),
      fact("mem_lift", "It has no lift.", { space_id: FLAT, created: at(26) }),
      fact("ep_bank", "What does the bank ask for?", { kind: "episode", turn_id: "ask", created: at(28, 11), space_id: FLAT }),
    ],
    gone: [fact("mem_gone", "You want two balconies.")],
    turns: [
      turn("ask", "person", "What does the bank ask for?", { space_id: FLAT }),
      turn("reply", "athena", "Ten years of income.", { space_id: FLAT, created: at(28, 11, 1), duration_ms: 4200, cost_usd: 0.0123 }),
      turn("ask2", "person", "And the deposit?", { space_id: FLAT, created: at(28, 12) }),
      turn("reply2", "athena", "Three rents at most.", { space_id: FLAT, created: at(28, 12, 1) }),
    ],
    cards: [{ id: "crd_1", space_id: FLAT, action: "record_put", label: "Keep the bank's offer", args: {}, state: "approved", created: at(28, 11), resolved: at(28, 12), outcome: "Done." } as Card],
    whole: {},
    exchange: {},
    tidied: {},
  };
  localStorage.clear();
  document.documentElement.setAttribute("data-motion", "calm");
  Object.assign(window, { innerWidth: 1440, innerHeight: 900 });
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  resetShell();
  resetTurn();
  resetMain();
  resetAthena();
  herIn("home");
  vi.mocked(api.openDay).mockResolvedValue({});
  vi.mocked(api.needs).mockResolvedValue({ needs: [] });
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.conversationPage).mockResolvedValue({ turns: [], earlier: 0 });
  vi.mocked(api.spaces).mockImplementation(async () => life.spaces);
  vi.mocked(api.listAgents).mockResolvedValue([]);
  vi.mocked(api.usageSettings).mockResolvedValue([]);
  vi.mocked(api.reusePlaybooks).mockResolvedValue([]);
  vi.mocked(api.spaceRules).mockResolvedValue({ rules: [{ id: "r", covers: "Changing the project's brief", source: "catalog" }] } as never);
  vi.mocked(api.memoryConflicts).mockResolvedValue({ conflicts: [], total: 0 });
  vi.mocked(api.journal).mockImplementation(async (before, limit = 60) => {
    const all = life.pages.filter((p) => !before || p.day < before);
    return { days: all.slice(0, limit), more: all.length > limit };
  });
  vi.mocked(api.alone).mockImplementation(async (_before, _limit, day) => ({ items: life.did.filter((i) => dayOf(i.at) === day), more: false }));
  vi.mocked(api.aloneDays).mockImplementation(async (before, limit = 60) => {
    const all = sums().filter((d) => !before || d.day < before);
    return { days: all.slice(0, limit), more: all.length > limit };
  });
  vi.mocked(api.conversationBetween).mockImplementation(async (since, until) => ({ turns: life.turns.filter((x) => inside(x.created, since, until)), earlier: 0 }));
  vi.mocked(api.cards).mockImplementation(async (state, { since, until } = {}) => (state === "resolved" ? life.cards.filter((c) => inside(c.resolved!, since, until)) : []));
  vi.mocked(api.memory).mockImplementation(async (ref, kind, limit = 100, { words, since, until, before, everywhere } = {}) => {
    const place = newest(life.kept.filter((m) => m.kind === kind && (everywhere || m.space_id === ref)));
    const looked = place.filter((m) => inside(m.created, since, until) && (words ?? "").toLowerCase().split(/\s+/).every((w) => `${m.line} ${m.was?.line ?? ""}`.toLowerCase().includes(w)));
    const rest = before ? looked.slice(looked.findIndex((m) => m.id === before) + 1) : looked;
    const standing = life.kept.filter((m) => m.always && (m.space_id === ref || m.space_id === CORE));
    const room = { used: standing.filter((m) => m.space_id === ref).reduce((n, m) => n + m.line.length, 0), of: 2000 };
    return { rows: rest.slice(0, limit), showing: Math.min(limit, rest.length), total: looked.length, ...(kind === "fact" && !everywhere ? { standing, room } : {}) };
  });
  vi.mocked(api.tidied).mockImplementation(async () => {
    const all = Object.values(life.tidied);
    const last = all.flatMap((p) => p.days.map((d) => d.day)).sort().pop();
    const older = all.flatMap((p) => p.older ?? []).reduce((a, b) => ({ read: a.read + b.read, of: a.of + b.of }), { read: 0, of: 0 });
    return { on: life.tidied[CORE]?.on ?? true, ...(last ? { last } : {}), ...(older.of ? { older } : {}) };
  });
  vi.mocked(api.tidiedDay).mockImplementation(async (day) => ({
    day,
    lines: Object.entries(life.tidied).flatMap(([space_id, { days }]) => days.filter((d) => d.day === day).flatMap((d) => d.lines.map((line) => ({ ...line, space_id })))),
  }));
  vi.mocked(api.forgotten).mockImplementation(async (ref) => life.gone.filter((m) => m.space_id === ref).map((m) => ({ ...m, deleted: at(28, 8), restore_until: at(29, 8) })));
  vi.mocked(api.memoryDetail).mockImplementation(async (ref, id) => {
    const row = life.kept.find((m) => m.id === id && m.space_id === ref);
    if (!row) throw new DaemonError(404, "unknown_ref", "no such memory here");
    return { row, text: life.whole[id] ?? row.line, ...(life.exchange[id] ? { exchange: life.exchange[id] } : {}) };
  });
  vi.mocked(api.deleteMemory).mockImplementation(async (_ref, id) => {
    life.gone.push(...life.kept.filter((m) => m.id === id));
    life.kept = life.kept.filter((m) => m.id !== id);
    return {} as never;
  });
  vi.mocked(api.restoreMemory).mockImplementation(async (_ref, id) => {
    const back = life.gone.find((m) => m.id === id)!;
    life.gone = life.gone.filter((m) => m.id !== id);
    life.kept.push(back);
    return back as never;
  });
  for (const read of [api.spaces, api.journal, api.alone, api.aloneDays, api.conversationBetween, api.cards, api.memory, api.tidied, api.tidiedDay, api.forgotten, api.memoryDetail]) answers(read);
  for (const change of [api.editMemory, api.holdMemory, api.undoMemory, api.moveMemory, api.makeCore, api.addMemory, api.dropJournal, api.setCoreRecall]) vi.mocked(change as () => Promise<unknown>).mockResolvedValue({});
}

/** Opens the window at an address of the page, and waits until nothing on it is being read. */
export async function open(hash = "#athena", over: MainState = {}): Promise<void> {
  await openShell(hash, { spaces: life.spaces, settings: { person: { name: "" }, tone: { writing: CALM }, manner: { checkins: "off" }, locale: {}, look: {} } as never, ...over });
  await waitFor(() => expect(document.querySelector(".lm-ath")).toBeTruthy());
  await read();
}
export const read = () => waitFor(() => expect(document.querySelector('.lm-ath [aria-busy="true"]')).toBeNull());

export const click = (el: Element) => act(async () => void fireEvent.click(el));
export const press = (key: string, over: KeyboardEventInit = {}) => act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key, ...over }));
export const button = (name: string | RegExp) => screen.getByRole("button", { name });
export const type = (el: Element, value: string) => act(async () => void fireEvent.change(el, { target: { value } }));
export const h2 = () => screen.getByRole("heading", { level: 2 }).textContent;
/** The daemon says that something changed. */
export const tells = (e: Partial<AppEvent>) => act(async () => vi.mocked(subscribe).mock.calls.forEach(([on]) => on(e as AppEvent)));
