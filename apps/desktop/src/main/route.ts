// Hash routes of the main window. `core` stands for the core space in a path (the wire's "").
// A leading slash is accepted (`#/projects`) and written without one, like every other route. Every address
// but Settings' lands in Lumen (ADR 0099): a project's phases, its twin, the setup, a build-up, and the
// places (home, the projects, a project's own page, Athena's, Think lab). `#stage/...`, kept
// from before the build-up, lands on its first question, and `#chores/...` on the list of projects. A twin stands
// under its project (ADR 0210): `#projects/<id>/twin/...`; `#twins` and `#twin/...` are addresses from before.

import { CORE, CORE_ITEM } from "../lib/contract";
import { isMakingOpen } from "../lumen/making/open";
import type { Phase } from "../lumen/shell/types";

export type Route =
  /** Lumen's home (ADR 0099): what waits, the projects, and every place. The default landing. */
  | { view: "home" }
  /** Every project (the bar's "N more"). */
  | { view: "projects" }
  /** Every project that lies in one folder of the person's, in one list to check (ADR 0189, `#projects/all`). */
  | { view: "many" }
  /** A project's own page: its name and brief, routines, sites, apps, agents, memory and erase. */
  | { view: "project"; id: string }
  /** Athena's own page (ADR 0197): her portrait, or one of the four places it leads to. `id` is a day there
   *  (2026-12-28), an address kept from her book ("p3", "waiting"), or a project; `turn` one exchange of the day. */
  | AthenaRoute
  /** Think lab's door (ADR 0101): begin a design, and the designs there are. A design itself opens at its
   *  project's address. */
  | { view: "lab" }
  /** Who she is on the screen, in which light, and the person's own colour (ADR 0128): `#avatar/<step>`, a
   *  step being one of its questions; without one, the first. */
  | { view: "avatar"; step: string | null }
  /** The computers and phones she is on. */
  | { view: "devices" }
  /** What her plans and keys have left, and what they were used for. */
  | { view: "monitoring" }
  /** The door to an Athena of one's own (ADR 0192; home while it is switched off, making/open.ts), `#make`: her first question, before there is a project;
   *  `like`: one whose answers it begins with. Whoever is being made opens at her project's address. */
  | { view: "making"; like: string | null }
  /** The twin of a project, `#projects/<space>/twin`: how one begins where there is none, its setup while it is being
   *  set up, else its open document; and the pages in it. */
  | TwinRoute
  /** `#twin/<id>/...`, an address from before a twin stood under its project: it leads to that page there. */
  | { view: "twin_moved"; id: string; page: TwinPart }
  /** Settings (ADR 0012): the overview (`null`), or one setting's level by name (`#settings/look`). */
  | { view: "settings"; item: string | null }
  /** Lumen (ADR 0085): a project on the stage, `#p/<id>/<phase>`; `#lumen` (no id) opens the active project.
   *  A null phase follows the project's own (delivered and closed open in Develop). */
  | { view: "lumen"; id: string | null; phase: Phase | null }
  /** The first meeting (ADR 0113), `#meet`: she introduces herself, and is set up in a conversation. It has
   *  the whole window. */
  | { view: "meet" }
  /** The main settings on plain pages, `#setup/<step>` (engine, tone, ready); the setup track draws it. */
  | { view: "setup"; step: string | null }
  /** A build-up (ADR 0092): `#start` asks for the sentence (`null`), `#build/<id>` is one before its project. */
  | { view: "buildup"; id: string | null };

/** A page of a twin: the twin itself, its voice, the new entry (giving it a mission), one mission as a script, and one
 *  draft beside the message it answers. */
export type TwinPart =
  | { view: "twin" }
  | { view: "twin_voice" }
  | { view: "twin_entry" }
  | { view: "twin_mission"; mission: string }
  | { view: "twin_draft"; draft: string };
export type TwinRoute = TwinPart & { space: string };

export type AthenaIn = "days" | "you" | "projects" | "us";
export interface AthenaRoute {
  view: "athena";
  in?: AthenaIn;
  id?: string;
  turn?: string;
}
const ATHENA_IN: readonly string[] = ["days", "you", "projects", "us"];

/** Her page's addresses, and the ones her book had: a page of the conversation is found among the days, what it
 *  cost stands in Settings, and a project's report on its own page. */
function athenaRoute([where, id, turn]: string[]): Route {
  if (where === "costs") return { view: "settings", item: "costs" };
  if (where === "report") return { view: "lumen", id: null, phase: null };
  if (where === "waiting" || (where && /^p\d+$/.test(where))) return { view: "athena", in: "days", id: where };
  if (!where || !ATHENA_IN.includes(where)) return { view: "athena" };
  const route: AthenaRoute = { view: "athena", in: where as AthenaIn };
  if (id && (where === "days" || where === "projects")) route.id = id;
  if (turn && where === "days") route.turn = turn;
  return route;
}

const LUMEN_PHASES: readonly string[] = ["build", "use", "develop"];
const isPhase = (v: string | undefined): v is Phase => v !== undefined && LUMEN_PHASES.includes(v);

/** An address kept from an older shell that now names another place: the window writes the new one in its
 *  stead (`#stage/new` becomes `#start`, `#chores` becomes `#projects`, `#projects/core` becomes `#athena/you`).
 *  A twin's own old address waits for its project to be found (twins/TwinStage.tsx). */
export const isRedirected = (hash: string): boolean => /^#\/?(stage|chores|twins|settings\/devices|twin\/new|twin(?=\/?$)|projects\/core|projects\/[^/]+\/memory|athena\/(p\d+|costs|waiting|report))(\/|$)/.test(hash);

/** `id` is a space id or CORE (""). */
export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  if (parts.length === 0 || parts[0] === "home") return { view: "home" };
  if (parts[0] === "athena") return athenaRoute(parts.slice(1));
  // `#stage/...` set a project up before the build-up did: every one of its addresses starts a build-up
  if (parts[0] === "stage") return { view: "buildup", id: null };
  if (parts[0] === "lab") return { view: "lab" };
  if (parts[0] === "avatar") return { view: "avatar", step: parts[1] ?? null };
  if (parts[0] === "devices") return { view: "devices" };
  if (parts[0] === "monitoring") return { view: "monitoring" };
  if (parts[0] === "make") return isMakingOpen() ? { view: "making", like: parts[1] ?? null } : { view: "home" };
  if (parts[0] === "settings" && parts[1] === "devices") return { view: "devices" };
  if (parts[0] === "settings") return { view: "settings", item: parts[1] ?? null };
  if (parts[0] === "lumen") return { view: "lumen", id: null, phase: null };
  if (parts[0] === "p") return { view: "lumen", id: parts[1] ?? null, phase: parts[1] && isPhase(parts[2]) ? parts[2] : null };
  if (parts[0] === "meet") return { view: "meet" };
  if (parts[0] === "setup") return { view: "setup", step: parts[1] ?? null };
  if (parts[0] === "start") return { view: "buildup", id: null };
  if (parts[0] === "build") return { view: "buildup", id: parts[1] ?? null };
  if (parts[0] === "twin" && parts[1] && parts[1] !== "new") return { view: "twin_moved", id: parts[1], page: twinPart(parts.slice(2)) };
  if (parts[0] !== "projects" || parts.length === 1) return { view: "projects" };
  if (parts[1] === "all") return { view: "many" };
  const ref = parts[1] ?? "";
  // what she keeps stands on her own page
  if (ref === CORE_ITEM) return { view: "athena", in: "you" };
  if (parts[2] === "memory") return { view: "athena", in: "projects", id: ref };
  if (parts[2] === "twin") return { ...twinPart(parts.slice(3)), space: ref };
  return { view: "project", id: ref };
}

function twinPart([what, sub]: string[]): TwinPart {
  if (what === "voice") return { view: "twin_voice" };
  if (what === "entry") return { view: "twin_entry" };
  if (what === "mission" && sub) return { view: "twin_mission", mission: sub };
  if (what === "draft" && sub) return { view: "twin_draft", draft: sub };
  return { view: "twin" };
}

function twinPath(part: TwinPart): string {
  if (part.view === "twin_mission") return `/mission/${encodeURIComponent(part.mission)}`;
  if (part.view === "twin_draft") return `/draft/${encodeURIComponent(part.draft)}`;
  return part.view === "twin" ? "" : part.view === "twin_voice" ? "/voice" : "/entry";
}

/** A twin's pages, which share one store and one stylesheet. */
export const isTwinRoute = (r: Route): r is Extract<Route, { view: `twin${string}` }> => r.view.startsWith("twin");

const ref = (id: string) => (id === CORE ? CORE_ITEM : encodeURIComponent(id));

export function toHash(route: Route): string {
  switch (route.view) {
    case "home":
      return "#home";
    case "athena":
      return ["#athena", ...[route.in, route.id, route.turn].flatMap((p) => (p ? [encodeURIComponent(p)] : []))].join("/");
    case "lab":
      return "#lab";
    case "avatar":
      return route.step ? `#avatar/${encodeURIComponent(route.step)}` : "#avatar";
    case "making":
      return route.like ? `#make/${encodeURIComponent(route.like)}` : "#make";
    case "devices":
      return "#devices";
    case "monitoring":
      return "#monitoring";
    case "settings":
      return route.item === null ? "#settings" : `#settings/${encodeURIComponent(route.item)}`;
    case "twin":
    case "twin_voice":
    case "twin_entry":
    case "twin_mission":
    case "twin_draft":
      return `#projects/${ref(route.space)}/twin${twinPath(route)}`;
    case "twin_moved":
      return `#twin/${encodeURIComponent(route.id)}${twinPath(route.page)}`;
    case "many":
      return "#projects/all";
    case "project":
      return `#projects/${ref(route.id)}`;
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
  if (route.view === "project" && route.id !== CORE) return route.id;
  if (route.view === "athena" && route.in === "projects") return route.id;
  if (route.view === "lumen" && route.id) return route.id;
  if (isTwinRoute(route) && route.view !== "twin_moved") return route.space;
  return undefined;
}

/** Lumen's address for a project (ADR 0085); the phase follows the project's own when it is left out. */
export const lumenRoute = (id: string | null, phase: Phase | null = null): Route => ({ view: "lumen", id, phase });
