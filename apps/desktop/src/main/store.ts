// The main window's state: one small store over the daemon. Every action goes through `api`; the
// daemon stays the truth and the store only mirrors what it last answered.

import { create } from "zustand";
import * as api from "../lib/api";
import { inTurn } from "../lib/cards";
import { SETUP_SPACE } from "../lib/setup";
import {
  CORE,
  type AppEvent,
  type Card,
  type EngineStatus,
  type LedgerPage,
  type ReportView,
  type Routine,
  type RoutineBody,
  type RoutineRun,
  type SettingsView,
  type Site,
  type SpaceCounts,
  type SpaceSummary,
} from "../lib/contract";
import { DaemonError } from "../lib/daemon";
import { gathered, joined, resetJoined } from "../lib/joined";
import { alike, kept } from "../lib/kept";
import { reasonOf } from "../lumen/locale/said";
import { forgetEchoes, isEcho } from "../lumen/settings/echo";
import { notifyFinds, notifyNudge, notifyPaper, notifyUsage } from "../lib/notify";
import { readShelf } from "../lumen/athenas/shelf";
import { around, readLost } from "../lumen/shell/around";
import { voiceEvent } from "../lumen/voice/status";
import { applyLook } from "../ui/look";
import { parseHash, routeSpace, toHash, type Route } from "./route";

export type Load = "idle" | "reading" | "ready" | "problem";

/** A project's report as the daemon last answered it, and what is happening to it now. */
export interface ReportState {
  load: Load;
  /** Kept on screen through a refresh, and through a refresh that failed (then `problem` says why). */
  view: ReportView | null;
  problem: string;
  composing: boolean;
  /** Why the last recompose did not land, verbatim; the report on screen stands. */
  composeProblem: string;
}

export const REPORT_IDLE: ReportState = { load: "idle", view: null, problem: "", composing: false, composeProblem: "" };

/** A project's routines (business Phase 2): what Athena does there on her own, as the daemon last said. */
export interface RoutinesState {
  load: Load;
  /** Kept on screen through a refresh; a `routine` event replaces one in place. */
  list: Routine[];
  problem: string;
}

export const ROUTINES_IDLE: RoutinesState = { load: "idle", list: [], problem: "" };

export { reasonOf };

/** How many resolved cards the Athena view keeps. */
export const DECIDED_SHOWN = 12;

interface Data {
  engine: EngineStatus | null;
  spaces: SpaceSummary[];
  spacesLoad: Load;
  spacesProblem: string;
  active: string;
  waiting: Card[];
  resolved: Card[];
  ledger: LedgerPage | null;
  ledgerProblem: string;
  coreCounts: SpaceCounts | null;
  route: Route;
  /** The name of the project just erased here whose files another program still held; "" otherwise. */
  erasedLeft: string;
  /** Settings (ADR 0012) as the daemon last answered; `null` until it has. */
  settings: SettingsView | null;
  /** Why Settings could not be read, verbatim; "" when it was. */
  settingsProblem: string;
  /** Bumped when what Athena keeps may have changed (`memory_changed`, a finished turn): Lumen's memory
   *  place reads its rows again. */
  memoryRev: number;
  /** The same for one project's memory alone, by project id. */
  memoryRevs: Record<string, number>;
  /** Counts what may have changed the needs, which are no projects: their list is read again. */
  needsRev: number;
  /** The last finished turn, numbered so a repeat is new: her page reads its days again. */
  turnDone: { space: string; turn?: string; n: number };
  /** Counts the lines added to the conversation outside any project between turns: the thread on Home reads it
   *  again (`lumen/partner/store.ts`). */
  partnerRev: number;
  /** Moves when what she does behind a build-up came to something. */
  buildupsRev: number;
  /** Counts `resync`: events were missed, so whatever waits for one reads again. */
  resynced: number;
  /** Counts the cards filed and resolved: an open drawer that lists what they change reads again. */
  cardsRev: number;
  /** Counts what may change the ways she can think (a plan read, an engine or a setting chosen), and friends who came or
   *  went: the bar at home reads them again (ADR 0118). */
  waysRev: number;
  /** The daemon said that the free trial moved. */
  trialRev: number;
  friendsRev: number;
  /** Moves when what is known of a newer version may be another. */
  updatesRev: number;
  /** Counts the times an update of Athena herself moved on. */
  renewalRev: number;
  /** Moves when a key was saved or removed, or Athena asked for one (ADR 0223). */
  keysRev: number;
  /** Counts each project's `space_changed` events, by project id: what its page read is read again. Its
   *  `updated` alone does not say it: it counts whole seconds, and not all that changes moves it. */
  spaceRevs: Record<string, number>;
  /** Counts each project's `both_changed` events: how it stands on another computer, or who is in charge, moved. */
  bothRevs: Record<string, number>;
  /** Counts the times an offer of another computer of the person came or went. */
  offersRev: number;
  /** The last `app` event (a project's apps changed; "" for this computer's own), numbered so a repeat is
   *  new: a project's page reads its apps again. */
  appsChanged: { space: string; n: number };
  /** A project's sites (ADR 0014), by project id, as the daemon last answered or a `site` event said. */
  sites: Record<string, Site[]>;
  /** The last `wheel` event (her browser's tab moved on, closed, or timed out), numbered so a repeat is new. */
  wheel: { tab: number; state: string; n: number } | null;
  /** A project's report (business Phase 1), by project id; only projects that keep records have one. */
  reports: Record<string, ReportState>;
  /** A project's routines, by project id; read when its page opens. */
  routines: Record<string, RoutinesState>;
}

interface Actions {
  setEngine: (e: EngineStatus) => void;
  loadEngine: () => Promise<void>;
  loadSpaces: () => Promise<void>;
  /** Reads again what an event named: one project by itself, or all of them with no id. */
  followSpace: (id?: string) => Promise<void>;
  loadActive: () => Promise<void>;
  loadCards: () => Promise<void>;
  loadLedger: () => Promise<void>;
  loadCoreCounts: () => Promise<void>;
  loadAll: () => Promise<void>;
  setActive: (spaceId: string) => Promise<void>;
  createSpace: (name: string) => Promise<SpaceSummary>;
  updateSpace: (id: string, patch: api.SpacePatch) => Promise<SpaceSummary>;
  eraseSpace: (id: string) => Promise<void>;
  clearErasedLeft: () => void;
  navigate: (route: Route) => void;
  /** Called on hashchange; keeps the store in step with the address bar. */
  syncRoute: (hash: string) => void;
  handleEvent: (e: AppEvent) => void;
  /** Reads Settings and paints its look on this window. */
  loadSettings: () => Promise<void>;
  /** A write's answer: the whole view, and its look painted. */
  putSettings: (view: SettingsView) => void;
  /** Reads a project's sites; the daemon looks again at stale ones and says so with `site` events. */
  loadSites: (spaceId: string) => Promise<void>;
  /** A site as a look or a sign-in answered it. */
  putSite: (spaceId: string, site: Site) => void;
  /** Reads a project's report; a refresh keeps the last one on screen. */
  loadReport: (spaceId: string) => Promise<void>;
  /** Asks Athena to arrange the report again; a refusal keeps the last one and says why. */
  composeReport: (spaceId: string) => Promise<void>;
  /** Pins or unpins one part of the report (kept by id through a recompose); throws on a refusal. */
  pinBlock: (spaceId: string, blockId: string, on: boolean) => Promise<void>;
  /** Reads a project's routines; a refresh keeps the list on screen. */
  loadRoutines: (spaceId: string) => Promise<void>;
  /** Every project's at once, for a page of all of them; throws when they cannot be read. */
  loadEveryRoutine: () => Promise<void>;
  /** One routine as the daemon answered it (a change, or a `routine` event): replaced in place. */
  putRoutine: (routine: Routine) => void;
  /** Pause, resume or give it its page; answers the routine and throws on a refusal. */
  changeRoutine: (routineId: string, body: RoutineBody) => Promise<Routine>;
  /** Runs it now; the run it recorded becomes its last run. Throws on a refusal. */
  runRoutine: (routineId: string) => Promise<RoutineRun>;
}

export type MainState = Data & Actions;

const initial = (): Data => ({
  engine: null,
  spaces: [],
  spacesLoad: "idle",
  spacesProblem: "",
  active: CORE,
  waiting: [],
  resolved: [],
  ledger: null,
  ledgerProblem: "",
  coreCounts: null,
  route: parseHash(typeof window === "undefined" ? "" : window.location.hash),
  erasedLeft: "",
  settings: null,
  settingsProblem: "",
  memoryRev: 0,
  memoryRevs: {},
  needsRev: 0,
  turnDone: { space: "", turn: "", n: 0 },
  partnerRev: 0,
  buildupsRev: 0,
  resynced: 0,
  waysRev: 0,
  trialRev: 0,
  friendsRev: 0,
  updatesRev: 0,
  renewalRev: 0,
  keysRev: 0,
  cardsRev: 0,
  spaceRevs: {},
  bothRevs: {},
  offersRev: 0,
  appsChanged: { space: "", n: 0 },
  sites: {},
  wheel: null,
  reports: {},
  routines: {},
});

const putSpace = (list: SpaceSummary[], s: SpaceSummary) =>
  list.some((x) => x.id === s.id) ? list.map((x) => (x.id === s.id ? s : x)) : [...list, s];

/** What events named since the last read of the projects. Up to `ONE_BY_ONE` of them are read one by one, in
 *  about a millisecond each; more are read as the whole list, which with hundreds of projects is forty. */
const ONE_BY_ONE = 3;

/** The projects whose report and sites stay in the window once they were opened: the last ones. An earlier one
 *  is read again when it is opened again, so a day of going through hundreds does not add up. */
export const HELD = 8;

function heldLast<T>(map: Record<string, T>, id: string, value: T): Record<string, T> {
  const others = Object.entries(map).filter(([key]) => key !== id);
  return Object.fromEntries([...others.slice(-(HELD - 1)), [id, value]]);
}
const named = new Set<string>();
let every = false;

/** The list's own order (the daemon's): the one changed last first. */
const newestChanged = (a: SpaceSummary, b: SpaceSummary) => b.updated.localeCompare(a.updated);

const counted = (revs: Record<string, number>, ids: Iterable<string>) => {
  const next = { ...revs };
  for (const id of ids) next[id] = (next[id] ?? 0) + 1;
  return next;
};

const newestResolved = (a: Card, b: Card) => (b.resolved ?? b.created).localeCompare(a.resolved ?? a.created);

export const useMain = create<MainState>()((set, get) => ({
  ...initial(),

  setEngine: (engine) => set({ engine }),

  loadEngine: () =>
    joined("engine", async () => {
      set({ engine: await api.engine() });
    }),

  loadSpaces: () => {
    every = true;
    return joined("spaces", readSpaces);
  },

  followSpace: (id) => {
    if (id === SETUP_SPACE) return Promise.resolve(); // setting up a device is a conversation and no project
    if (id === undefined) every = true;
    else named.add(id);
    return gathered("spaces", () => joined("spaces", readSpaces));
  },

  loadActive: () =>
    joined("active", async () => {
      try {
        set({ active: (await api.activeSpace()).space_id });
      } catch {
        // the pill keeps what it had; the next active_space event corrects it
      }
    }),

  loadCards: () =>
    joined("cards", async () => {
      try {
        const [waiting, resolved] = await Promise.all([api.cards("waiting"), api.cards("resolved", { limit: DECIDED_SHOWN })]);
        const decided = [...resolved].sort(newestResolved).slice(0, DECIDED_SHOWN);
        set({ waiting: kept(get().waiting, inTurn(waiting), (c) => c.id), resolved: kept(get().resolved, decided, (c) => c.id) });
      } catch {
        // cards are shown again on the next event
      }
    }),

  loadLedger: () =>
    joined("ledger", async () => {
      try {
        set({ ledger: await api.ledger(), ledgerProblem: "" });
      } catch (e) {
        set({ ledgerProblem: reasonOf(e, "Could not read what it cost") });
      }
    }),

  loadCoreCounts: () =>
    joined("coreCounts", async () => {
      try {
        const [episodes, facts] = await Promise.all([api.memory(CORE, "episode", 1), api.memory(CORE, "fact", 1)]);
        set({ coreCounts: { episodes: episodes.total, facts: facts.total } });
      } catch {
        // counts stay unknown; the core level says so
      }
    }),

  loadAll: async () => {
    followClock();
    const s = get();
    await Promise.all([
      s.loadSettings(),
      s.loadSpaces(),
      s.loadActive(),
      s.loadCards(),
      s.loadLedger(),
      s.loadCoreCounts(),
    ]);
  },

  setActive: async (spaceId) => {
    set({ active: (await api.setActiveSpace(spaceId)).space_id });
  },

  createSpace: async (name) => {
    const created = await api.createSpace({ name });
    set({ spaces: putSpace(get().spaces, created) });
    return created;
  },

  updateSpace: async (id, patch) => {
    const updated = await api.updateSpace(id, patch);
    set({ spaces: putSpace(get().spaces, updated) });
    return updated;
  },

  eraseSpace: async (id) => {
    const name = get().spaces.find((s) => s.id === id)?.name ?? "";
    const { left } = await api.eraseSpace(id);
    set({ spaces: get().spaces.filter((s) => s.id !== id), erasedLeft: left ? name : "" });
    if (routeSpace(get().route) === id) get().navigate({ view: "projects" });
    void get().loadCards();
    void get().loadActive();
  },

  clearErasedLeft: () => set({ erasedLeft: "" }),

  navigate: (route) => {
    set({ route });
    const hash = toHash(route);
    if (typeof window !== "undefined" && window.location.hash !== hash) window.location.hash = hash;
  },

  syncRoute: (hash) => set({ route: parseHash(hash) }),

  handleEvent: (e) => {
    const s = get();
    switch (e.type) {
      case "resync": {
        // Events were missed (the daemon started again, or this window fell behind, ADR 0084): read
        // again what is held, and move each number a page watches.
        forgetEchoes();
        set({
          resynced: s.resynced + 1,
          cardsRev: s.cardsRev + 1,
          waysRev: s.waysRev + 1,
          trialRev: s.trialRev + 1,
          updatesRev: s.updatesRev + 1,
          friendsRev: s.friendsRev + 1,
          keysRev: s.keysRev + 1,
          offersRev: s.offersRev + 1,
          spaceRevs: counted(s.spaceRevs, s.spaces.map((p) => p.id)),
          memoryRev: s.memoryRev + 1,
          memoryRevs: counted(s.memoryRevs, s.spaces.map((p) => p.id)),
          turnDone: { ...s.turnDone, n: s.turnDone.n + 1 },
          appsChanged: { space: "", n: s.appsChanged.n + 1 },
        });
        const gone = () => undefined; // what cannot be read now is read on the next event
        void s.loadSpaces().then(() => {
          const open = openReport(get());
          if (open) void get().loadReport(open);
        });
        void s.loadActive();
        void s.loadCards();
        void s.loadLedger();
        void s.loadCoreCounts();
        void s.loadSettings();
        void s.loadEngine().catch(gone);
        void readShelf();
        for (const id of Object.keys(s.sites)) void s.loadSites(id).catch(gone);
        const held = Object.keys(s.routines);
        if (held.length > ONE_BY_ONE) void s.loadEveryRoutine().catch(gone);
        else for (const id of held) void s.loadRoutines(id);
        break;
      }
      case "space_changed": {
        if (e.space_id === CORE) break; // core is no project: `memory_changed` tells what it keeps
        // The open project's report follows its kinds: a kind added or dropped changes what it shows.
        const open = openReport(s);
        const before = open ? kindsOf(s.spaces, open) : "";
        if (e.space_id) moveSpace(e.space_id);
        void s.followSpace(e.space_id).then(() => {
          if (open && get().reports[open] && kindsOf(get().spaces, open) !== before) void get().loadReport(open);
        });
        if (e.erased) {
          // its cards went with it, and Athena may have been working there
          void s.loadCards();
          void s.loadActive();
          if (e.space_id && routeSpace(s.route) === e.space_id) s.navigate({ view: "projects" });
        }
        break;
      }
      case "active_space":
        set({ active: e.space_id ?? CORE });
        break;
      case "card_filed":
      case "card_resolved": {
        const at = e.card?.space_id;
        moveCards();
        void gathered("cards", s.loadCards);
        if (at !== CORE) void s.followSpace(at); // its count of what waits
        // The report's cards part shows what waits in this project.
        const open = openReport(s);
        if (open && (at === undefined || at === open)) void gathered(`report ${open}`, () => s.loadReport(open));
        break;
      }
      case "report":
      case "records_changed": {
        // what waits in each project is counted from its records
        if (e.type === "records_changed") void s.followSpace(e.space_id);
        // Its figures are computed on read: Athena arranged it again, or its records changed.
        const open = openReport(s);
        if (open && e.space_id === open) void gathered(`report ${open}`, () => s.loadReport(open));
        break;
      }
      case "page_changed":
        // with another version or another set of rules, other days on it are the person's to act on
        if (e.space_id) void s.followSpace(e.space_id);
        break;
      case "engine":
        set({ waysRev: s.waysRev + 1, updatesRev: s.updatesRev + 1 });
        if (e.status) set({ engine: e.status });
        else void s.loadEngine().catch(() => undefined);
        // A key saved or removed, or an engine chosen: what Settings can offer has changed.
        void s.loadSettings();
        break;
      case "settings":
        if (!e.look) set({ waysRev: s.waysRev + 1, updatesRev: s.updatesRev + 1 });
        // A look chosen in either window: paint it here too.
        if (e.look) {
          const view = get().settings;
          if (view) s.putSettings({ ...view, look: e.look });
          else applyLook(e.look);
        } else void s.loadSettings();
        break;
      case "usage":
        // Told once by the daemon, about a plan, a budget or a change of account; a changed usage setting
        // says so here too, and Settings' view carries the project limit.
        // A plan's limits are reckoned with these settings, so the ways are read whoever changed one; whoever changed it
        // here has the rest already.
        set({ waysRev: s.waysRev + 1 });
        void notifyUsage(e);
        if (isEcho(e)) break;
        set({ updatesRev: s.updatesRev + 1 });
        void s.loadSettings();
        break;
      case "trial":
        // it is one of the ways she can think, and whether it can be chosen stands in the settings
        set({ waysRev: s.waysRev + 1, trialRev: s.trialRev + 1 });
        void s.loadSettings();
        break;
      case "friends":
        set({ friendsRev: s.friendsRev + 1 });
        break;
      case "renewal":
        set({ renewalRev: s.renewalRev + 1 });
        break;
      case "keys":
        set({ keysRev: s.keysRev + 1 });
        break;
      case "both_changed":
        if (e.space_id) set({ bothRevs: counted(s.bothRevs, [e.space_id]) });
        else set({ offersRev: s.offersRev + 1 });
        break;
      case "turn_done":
        if (e.space_id !== CORE) void s.followSpace(e.space_id);
        else void gathered("coreCounts", s.loadCoreCounts);
        void gathered("ledger", s.loadLedger);
        set({ turnDone: { space: e.space_id ?? "", turn: e.turn_id ?? "", n: s.turnDone.n + 1 } });
        moveMemory(e.space_id ?? CORE);
        break;
      case "buildup_changed": {
        const { route } = s;
        set({ buildupsRev: s.buildupsRev + 1 });
        void notifyPaper(e, route.view === "buildup" && route.id === e.buildup_id);
        break;
      }
      case "partner":
        // She said something first, or a task handed over came to an end; with a nudge, told while away.
        set({ partnerRev: s.partnerRev + 1 });
        void notifyNudge(e);
        break;
      case "memory_changed":
        // A memory written, changed, forgotten or restored (ADR 0084): the counts and the memory place follow.
        if (e.space_id !== CORE) void s.followSpace(e.space_id);
        if (!e.space_id) void gathered("coreCounts", s.loadCoreCounts);
        moveMemory(e.space_id ?? CORE);
        break;
      case "site":
        if (e.space_id !== undefined && e.site) s.putSite(e.space_id, e.site);
        // the first thing in a project that was empty: how it stands changes (ADR 0106)
        if (s.spaces.some((one) => one.id === e.space_id && one.empty)) void s.followSpace(e.space_id);
        break;
      case "wheel":
        if (e.wheel) set({ wheel: { tab: e.wheel.tab, state: e.wheel.state, n: (s.wheel?.n ?? 0) + 1 } });
        break;
      case "routine":
        // The one routine changes in place: no reload, nothing else on the page moves.
        if (e.routine) s.putRoutine(e.routine);
        // Its run found something: the project's row counts it, and one notification says so while away.
        if (e.finds) {
          void s.followSpace(e.space_id ?? e.routine?.space_id);
          void notifyFinds(e);
        }
        break;
      case "voice":
      case "voice_session":
        // The voice's state and a ChatGPT session's moments (ADR 0069), for Lumen's voice (ADR 0096).
        voiceEvent(e);
        break;
      case "athenas_changed":
        void readShelf();
        break;
      case "app":
        set({ appsChanged: { space: e.space_id ?? "", n: s.appsChanged.n + 1 } });
        break;
    }
  },

  loadSites: (spaceId) =>
    joined(`sites ${spaceId}`, async () => {
      const sites = await api.spaceSites(spaceId);
      set({ sites: heldLast(get().sites, spaceId, sites) });
    }),

  putSite: (spaceId, site) => {
    const list = get().sites[spaceId] ?? [];
    const next = list.some((x) => x.origin === site.origin)
      ? list.map((x) => (x.origin === site.origin ? site : x))
      : [...list, site];
    set({ sites: { ...get().sites, [spaceId]: next } });
  },

  loadReport: (spaceId) =>
    joined(`report ${spaceId}`, async () => {
      const at = () => get().reports[spaceId] ?? REPORT_IDLE;
      const put = (patch: Partial<ReportState>) => set({ reports: heldLast(get().reports, spaceId, { ...at(), ...patch }) });
      // Only the first read shows placeholders; a refresh keeps the report on screen.
      if (!at().view) put({ load: "reading", problem: "" });
      try {
        put({ view: await api.spaceReport(spaceId), load: "ready", problem: "" });
      } catch (e) {
        put({ load: "problem", problem: reasonOf(e, "Could not read the report") });
      }
    }),

  composeReport: async (spaceId) => {
    const at = () => get().reports[spaceId] ?? REPORT_IDLE;
    const put = (patch: Partial<ReportState>) => set({ reports: heldLast(get().reports, spaceId, { ...at(), ...patch }) });
    put({ composing: true, composeProblem: "" });
    try {
      put({ view: await api.composeReport(spaceId), load: "ready", problem: "", composing: false });
    } catch (e) {
      put({ composing: false, composeProblem: reasonOf(e, "Athena could not arrange the report") });
    }
  },

  pinBlock: async (spaceId, blockId, on) => {
    const view = get().reports[spaceId]?.view;
    const pinned = (view?.pinned ?? []).filter((p) => p !== blockId);
    const next = await api.setReportPins(spaceId, on ? [...pinned, blockId] : pinned);
    const at = get().reports[spaceId] ?? REPORT_IDLE;
    set({ reports: heldLast(get().reports, spaceId, { ...at, view: next, load: "ready", problem: "" }) });
  },

  loadRoutines: (spaceId) =>
    joined(`routines ${spaceId}`, async () => {
      const at = () => get().routines[spaceId] ?? ROUTINES_IDLE;
      const put = (patch: Partial<RoutinesState>) => set({ routines: { ...get().routines, [spaceId]: { ...at(), ...patch } } });
      if (at().load !== "ready") put({ load: "reading", problem: "" });
      try {
        put({ list: (await api.spaceRoutines(spaceId)) ?? [], load: "ready", problem: "" });
      } catch (e) {
        put({ load: "problem", problem: reasonOf(e, "Could not read what Athena does on her own") });
      }
    }),

  loadEveryRoutine: () =>
    joined("routines", async () => {
      const list = (await api.everyRoutine()) ?? [];
      const routines: Record<string, RoutinesState> = {};
      for (const s of get().spaces) routines[s.id] = { list: [], load: "ready", problem: "" };
      for (const r of list) (routines[r.space_id] ??= { list: [], load: "ready", problem: "" }).list.push(r);
      set({ routines });
    }),

  putRoutine: (routine) => {
    const at = get().routines[routine.space_id];
    // Only a project whose page has read its routines keeps them; another one reads them when it opens.
    if (!at) return;
    const list = at.list.some((r) => r.id === routine.id)
      ? at.list.map((r) => (r.id === routine.id ? routine : r))
      : [...at.list, routine];
    set({ routines: { ...get().routines, [routine.space_id]: { ...at, list } } });
  },

  changeRoutine: async (routineId, body) => {
    const changed = await api.changeRoutine(routineId, body);
    get().putRoutine(changed);
    return changed;
  },

  runRoutine: async (routineId) => {
    const run = await api.runRoutine(routineId);
    for (const at of Object.values(get().routines)) {
      const found = at.list.find((r) => r.id === routineId);
      if (found) get().putRoutine({ ...found, last_run: run, ...(run.outcome === "ran" ? { last_success: run } : {}) });
    }
    return run;
  },

  loadSettings: () =>
    joined("settings", async () => {
      try {
        get().putSettings(await api.settings());
      } catch (e) {
        // The look stays as painted; the Settings page says why it could not read.
        set({ settingsProblem: reasonOf(e, "Could not read the settings") });
      }
    }),

  putSettings: (view) => {
    const settings = alike(get().settings, view);
    applyLook(settings.look);
    set({ settings, settingsProblem: "" });
  },

}));

/** Reads the projects events named, or all of them: one read at a time (`joined`), so an answer never puts back
 *  what a newer one brought. */
async function readSpaces(): Promise<void> {
  const { getState: get, setState: set } = useMain;
  // Only the first read shows "reading"; a refresh keeps the field on screen.
  if (get().spacesLoad !== "ready") set({ spacesLoad: "reading", spacesProblem: "" });
  const ids = [...named];
  const few = !every && ids.length <= ONE_BY_ONE && get().spacesLoad === "ready";
  named.clear();
  every = false;
  try {
    // whoever asked while it was being read, and joined it, is answered before it ends
    if (few && (await readFew(ids))) return void (every || named.size ? await readSpaces() : undefined);
    const all = await api.spaces();
    set({ spaces: kept(get().spaces, all, (s) => s.id), spacesLoad: "ready", spacesProblem: "", needsRev: get().needsRev + 1 });
  } catch (e) {
    set({ spacesLoad: "problem", spacesProblem: reasonOf(e, "Could not read your projects") });
  }
}

/** Reads these projects by themselves; false when one of them could not be read. A need answers as one, and
 *  only moves the needs; one that is gone leaves the list. */
async function readFew(ids: string[]): Promise<boolean> {
  let answers: (SpaceSummary | null)[];
  try {
    answers = await Promise.all(
      ids.map((id) =>
        api.space(id).catch((e: unknown) => {
          if (e instanceof DaemonError && e.error === "unknown_ref") return null;
          throw e;
        }),
      ),
    );
  } catch {
    return false;
  }
  const { spaces, needsRev } = useMain.getState();
  let next = spaces;
  let needs = false;
  answers.forEach((space, i) => {
    const had = next.some((s) => s.id === ids[i]);
    if (space && space.life !== "once") next = putSpace(next, space);
    else if (had) next = next.filter((s) => s.id !== ids[i]);
    if (!space ? !had : space.life === "once" || !had) needs = true; // a need, or one just kept as a project
  });
  if (next !== spaces) next = kept(spaces, [...next].sort(newestChanged), (s) => s.id);
  useMain.setState({ spaces: next, ...(needs ? { needsRev: needsRev + 1 } : {}) });
  return true;
}

/** Moves a number a page watches: at once for a first event, then once for all of a burst. Each project's is its
 *  own, so what happens in another one never holds this one's back. */
const moveSpace = (id: string) =>
  void gathered(`rev ${id}`, async () => useMain.setState({ spaceRevs: counted(useMain.getState().spaceRevs, [id]) }));
const moveMemory = (id: string) =>
  void gathered(`memory rev ${id}`, async () => {
    const s = useMain.getState();
    useMain.setState({ memoryRev: s.memoryRev + 1, memoryRevs: counted(s.memoryRevs, [id]) });
  });
const moveCards = () => void gathered("cards rev", async () => useMain.setState({ cardsRev: useMain.getState().cardsRev + 1 }));

/** The project whose page is open, when its report has been read (only projects that keep records). */
function openReport(s: MainState): string | undefined {
  // a project's phase shows its report
  const id = s.route.view === "lumen" ? routeSpace(s.route) : undefined;
  return id && s.reports[id] ? id : undefined;
}

const kindsOf = (spaces: SpaceSummary[], id: string): string =>
  [...(spaces.find((x) => x.id === id)?.kinds ?? [])].sort().join(",");

/** How often the window looks whether the local day turned. */
const CLOCK_MS = 60_000;
let unfollow: (() => void) | null = null;

/** The waiting counts and the open report's figures are computed on read, and time alone changes them (a
 *  due date passes): they are read again when the local day turns and when the person comes back to the
 *  window, never while it is hidden (standing/SinceStrip.tsx's pattern). Started once. */
function followClock(): void {
  if (unfollow || typeof window === "undefined") return;
  const today = () => new Date().toDateString();
  let day = today();
  const read = () => {
    if (document.visibilityState === "hidden") return;
    day = today();
    const s = useMain.getState();
    void s.loadSpaces();
    const open = openReport(s);
    if (open) void s.loadReport(open);
  };
  const timer = setInterval(() => {
    if (today() !== day) read();
  }, CLOCK_MS);
  window.addEventListener("athena:back", read);
  document.addEventListener("visibilitychange", read);
  unfollow = () => {
    clearInterval(timer);
    window.removeEventListener("athena:back", read);
    document.removeEventListener("visibilitychange", read);
    unfollow = null;
  };
}

/** Tests start from a clean store. */
export function resetMain(): void {
  unfollow?.();
  resetJoined();
  named.clear();
  every = false;
  useMain.setState(initial());
}

/** When a project was last used: its last turn, or its last change if later. */
export const usedAt = (project: SpaceSummary): string => project.used ?? project.updated;

/** The project used last comes first. */
export const byUse = (a: SpaceSummary, b: SpaceSummary): number => usedAt(b).localeCompare(usedAt(a));

export const isClosed = (project: SpaceSummary): boolean => project.phase === "closed";

/** Project name for a space id, or "Core". */
export function whereName(spaces: SpaceSummary[], spaceId: string): string {
  if (spaceId === CORE) return "Core";
  return spaces.find((s) => s.id === spaceId)?.name ?? "A project that is gone";
}

// What her turn touches here (lumen/shell/around.ts). A look she chose stands on its project at once, so the frame wears
// it before the projects are read again (a need's summary is the need store's, which follows the turn's `look`).
around.cards = () => void useMain.getState().loadCards();
around.wear = (id, character) => useMain.setState(({ spaces }) => (spaces.some((s) => s.id === id) ? { spaces: spaces.map((s) => (s.id === id ? { ...s, character } : s)) } : {}));
useMain.subscribe((state, before) => {
  if (state.resynced !== before.resynced) readLost(); // any may have ended
  else if (state.turnDone !== before.turnDone) readLost(state.turnDone.turn ?? "");
});
