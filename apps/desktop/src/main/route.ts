// Hash routes of the main window. `core` stands for the core space in a path (the wire's "").
// A leading slash is accepted (`#/chores`) and written without one, like every other route. Every address
// but the twins' and Settings' lands in Lumen (ADR 0099): a project's phases, the setup, a build-up, and the
// places (home, the projects, a project's own page, memory, her book, the chores, Think lab). `#stage/...`, the chore
// onboarding the build-up superseded, lands on the build-up's first question.

import { CORE, CORE_ITEM } from "../lib/contract";
import type { Phase } from "../lumen/shell/types";

export type Route =
  /** Lumen's home (ADR 0099): what waits, the projects, and every place. The default landing. */
  | { view: "home" }
  /** Every project (the bar's "N more"). */
  | { view: "projects" }
  /** A project's own page: its name and brief, routines, sites, apps, agents, memory and erase. */
  | { view: "project"; id: string }
  /** Core memory, what Athena knows in every project (`#projects/core`). */
  | { view: "core" }
  /** What Athena keeps in a project or in core (`#projects/<id>/memory`). */
  | { view: "memory"; id: string }
  /** Her book (ADR 0024, ADR 0099): the conversation; `page` opens one page by its key ("p3", "costs", ...). */
  | { view: "athena"; page?: string }
  /** The chore library and what she does on her own in every project. */
  | { view: "chores" }
  /** One chore, open over the library. */
  | { view: "chore"; id: string }
  /** Think lab's door (ADR 0101): begin a design, and the designs there are. A design itself opens at its
   *  project's address. */
  | { view: "lab" }
  /** Who she is on the screen, in which light, and the person's own colour (ADR 0123): `#avatar/<step>`, a
   *  step being one of its questions; without one, the first. */
  | { view: "avatar"; step: string | null }
  /** The twins page (Passport): the stat strip, the wallet and the ledger. */
  | { view: "twins" }
  /** One twin: its setup while it is being issued (`null` for `#twin/new`), else its open document. */
  | { view: "twin"; id: string | null }
  /** The nested pages: its voice, one mission as a script, one draft beside the message it answers, and
   * the new entry (giving it a mission). */
  | { view: "twin_voice"; id: string }
  | { view: "twin_entry"; id: string }
  | { view: "twin_mission"; id: string; mission: string }
  | { view: "twin_draft"; id: string; draft: string }
  /** Settings (ADR 0012): the overview (`null`), or one setting's level by name (`#settings/look`). */
  | { view: "settings"; item: string | null }
  /** Lumen (ADR 0085): a project on the stage, `#p/<id>/<phase>`; `#lumen` (no id) opens the active project.
   *  A null phase follows the project's own (delivered and closed open in Develop). */
  | { view: "lumen"; id: string | null; phase: Phase | null }
  /** The first meeting (ADR 0113), `#meet`: she introduces herself, and is set up in a conversation. It has
   *  the whole window. */
  | { view: "meet" }
  /** The main settings on plain pages, `#setup/<step>` (engine, tone, twin, ready); the setup track draws it. */
  | { view: "setup"; step: string | null }
  /** A build-up (ADR 0092): `#start` asks for the sentence (`null`), `#build/<id>` is one before its project. */
  | { view: "buildup"; id: string | null };

const LUMEN_PHASES: readonly string[] = ["build", "use", "develop"];
const isPhase = (v: string | undefined): v is Phase => v !== undefined && LUMEN_PHASES.includes(v);

/** An address kept from an older shell that now names another place: the window writes the new one in its
 *  stead (`#stage/new` becomes `#start`). */
export const isRedirected = (hash: string): boolean => /^#\/?stage(\/|$)/.test(hash);

/** `id` is a space id or CORE (""). */
export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  if (parts.length === 0 || parts[0] === "home") return { view: "home" };
  if (parts[0] === "athena") return parts[1] ? { view: "athena", page: parts[1] } : { view: "athena" };
  if (parts[0] === "chores") return parts[1] ? { view: "chore", id: parts[1] } : { view: "chores" };
  // the chore onboarding (onboarding v2) is superseded by the build-up: every one of its addresses starts one
  if (parts[0] === "stage") return { view: "buildup", id: null };
  if (parts[0] === "lab") return { view: "lab" };
  if (parts[0] === "avatar") return { view: "avatar", step: parts[1] ?? null };
  if (parts[0] === "twins") return { view: "twins" };
  if (parts[0] === "settings") return { view: "settings", item: parts[1] ?? null };
  if (parts[0] === "lumen") return { view: "lumen", id: null, phase: null };
  if (parts[0] === "p") return { view: "lumen", id: parts[1] ?? null, phase: parts[1] && isPhase(parts[2]) ? parts[2] : null };
  if (parts[0] === "meet") return { view: "meet" };
  if (parts[0] === "setup") return { view: "setup", step: parts[1] ?? null };
  if (parts[0] === "start") return { view: "buildup", id: null };
  if (parts[0] === "build") return { view: "buildup", id: parts[1] ?? null };
  if (parts[0] === "twin") return twinRoute(parts.slice(1));
  if (parts[0] !== "projects" || parts.length === 1) return { view: "projects" };
  const ref = parts[1] ?? "";
  const id = ref === CORE_ITEM ? CORE : ref;
  if (parts[2] === "memory") return { view: "memory", id };
  if (id === CORE) return { view: "core" };
  return { view: "project", id };
}

/** `#twin/new`: a twin's describe step, before there is a twin. */
export const TWIN_NEW = "new";

function twinRoute([id, what, sub]: string[]): Route {
  if (!id) return { view: "twins" };
  if (id === TWIN_NEW) return { view: "twin", id: null };
  if (what === "voice") return { view: "twin_voice", id };
  if (what === "entry") return { view: "twin_entry", id };
  if (what === "mission" && sub) return { view: "twin_mission", id, mission: sub };
  if (what === "draft" && sub) return { view: "twin_draft", id, draft: sub };
  return { view: "twin", id };
}

/** The twins page and its nested pages, which share one store and one stylesheet. */
export const isTwinRoute = (r: Route): r is Extract<Route, { view: `twin${string}` }> => r.view.startsWith("twin");

const ref = (id: string) => (id === CORE ? CORE_ITEM : encodeURIComponent(id));

export function toHash(route: Route): string {
  switch (route.view) {
    case "home":
      return "#home";
    case "athena":
      return route.page ? `#athena/${encodeURIComponent(route.page)}` : "#athena";
    case "chores":
      return "#chores";
    case "chore":
      return `#chores/${encodeURIComponent(route.id)}`;
    case "lab":
      return "#lab";
    case "avatar":
      return route.step ? `#avatar/${encodeURIComponent(route.step)}` : "#avatar";
    case "twins":
      return "#twins";
    case "settings":
      return route.item === null ? "#settings" : `#settings/${encodeURIComponent(route.item)}`;
    case "twin":
      return `#twin/${route.id === null ? TWIN_NEW : encodeURIComponent(route.id)}`;
    case "twin_voice":
      return `#twin/${encodeURIComponent(route.id)}/voice`;
    case "twin_entry":
      return `#twin/${encodeURIComponent(route.id)}/entry`;
    case "twin_mission":
      return `#twin/${encodeURIComponent(route.id)}/mission/${encodeURIComponent(route.mission)}`;
    case "twin_draft":
      return `#twin/${encodeURIComponent(route.id)}/draft/${encodeURIComponent(route.draft)}`;
    case "core":
      return "#projects/core";
    case "project":
      return `#projects/${ref(route.id)}`;
    case "memory":
      return `#projects/${ref(route.id)}/memory`;
    case "lumen":
      if (route.id === null) return "#lumen";
      return `#p/${encodeURIComponent(route.id)}${route.phase ? `/${route.phase}` : ""}`;
    case "meet":
      return "#meet";
    case "setup":
      return route.step ? `#setup/${encodeURIComponent(route.step)}` : "#setup";
    case "buildup":
      return route.id === null ? "#start" : `#build/${encodeURIComponent(route.id)}`;
    default:
      return "#projects";
  }
}

/** The space a route is about, when it is about one project (not core). */
export function routeSpace(route: Route): string | undefined {
  if ((route.view === "project" || route.view === "memory") && route.id !== CORE) return route.id;
  if (route.view === "lumen" && route.id) return route.id;
  return undefined;
}

/** Lumen's address for a project (ADR 0085); the phase follows the project's own when it is left out. */
export const lumenRoute = (id: string | null, phase: Phase | null = null): Route => ({ view: "lumen", id, phase });
