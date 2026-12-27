// Where one page lies from another: the way it comes in, and the way the one before it goes. It is read from
// the two addresses, so a stage says nothing about it and a new one needs no entry here: an address this file
// does not know lies under home, by its own parts.

import { toHash, type Route } from "../../main/route";

/** `deeper`: into what stood there. `back`: out of it again. `onward`, `before`: a neighbour, in the order the
 *  two have. `across`: neither lies in or beside the other. */
export type Course = "deeper" | "back" | "onward" | "before" | "across";

/** A project's own pages in the order of its stepper. */
const PHASES = ["build", "use", "develop", "page"];

/** The pages one lies in, from the outside in. Pages with the same path are one page: what changes in it is
 *  its own to show (Settings' items, her book, a chore, the setup's questions). */
export function pathOf(route: Route): string[] {
  switch (route.view) {
    case "home":
      return [];
    case "settings":
      return ["settings"];
    case "setup":
      return ["setup"];
    case "avatar":
      return ["avatar"];
    case "athena":
      return ["book"];
    case "chores":
    case "chore":
      return ["chores"];
    case "core":
      return ["memory"];
    case "memory":
      return route.id ? ["projects", route.id, "page", "memory"] : ["memory"];
    case "project":
      return ["projects", route.id, "page"];
    case "lumen":
      return ["projects", route.id ?? "", route.phase ?? "use"];
    case "buildup":
      return ["projects", "+"];
    case "twins":
      return ["twins"];
    default: {
      const parts = toHash(route).replace(/^#/, "").split("/");
      return parts[0] === "twin" ? ["twins", ...parts.slice(1)] : parts;
    }
  }
}

export const samePage = (a: Route, b: Route): boolean => pathOf(a).join("/") === pathOf(b).join("/");

/** The way from one address to another; null when both name the same page. */
export function courseOf(from: Route, to: Route): Course | null {
  const a = pathOf(from);
  const b = pathOf(to);
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same++;
  if (same === a.length) return same === b.length ? null : "deeper";
  if (same === b.length) return "back";
  if (!same) return "across";
  if (a.length !== b.length) return a.length < b.length ? "deeper" : "back";
  const [i, j] = [PHASES.indexOf(a[same]!), PHASES.indexOf(b[same]!)];
  if (same !== a.length - 1 || i < 0 || j < 0) return "across";
  return i < j ? "onward" : "before";
}

type Offset = readonly [x: number, y: number];

/** From where the new page's parts come, and to where the old page goes, in px. A page slides by no more than
 *  a hand's movement: the fade does the change, the way only says where it leads. Written for a page that reads
 *  from the left. */
const WAYS: Record<Course, { from: Offset; to: Offset }> = {
  deeper: { from: [0, 18], to: [0, -10] },
  back: { from: [0, -14], to: [0, 12] },
  onward: { from: [28, 0], to: [-20, 0] },
  before: { from: [-28, 0], to: [20, 0] },
  across: { from: [0, 10], to: [0, 0] },
};

/** The two offsets of a way; a neighbour is on the other side where the page reads from the right. */
export function offsets(course: Course, rtl: boolean): { from: Offset; to: Offset } {
  const { from, to } = WAYS[course];
  const turn = ([x, y]: Offset): Offset => (rtl && x ? [-x, y] : [x, y]);
  return { from: turn(from), to: turn(to) };
}
