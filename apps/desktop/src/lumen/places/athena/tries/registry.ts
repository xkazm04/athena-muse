// The ways each of the four parts of Athena's page can be shown (ADR 0228), while the owner decides between them. A part has
// one row here; the first of it is what a build shows. A component has the page under the part's name for itself, reads the
// page's stores and the address itself, and takes nothing.

import { DaysTable } from "./days/DaysTable";
import { Range } from "./days/Range";
import { Year } from "./days/Year";
import { PROJECTS_TRIES, YOU_TRIES } from "./keeps";
import type { Try } from "./keeps/types";
import { ProjectsNow, YouNow } from "./now";
import { Agreement } from "./us/Agreement";
import { Desk } from "./us/Desk";
import { Thread } from "./us/Thread";

export type { Try };

export const TRIES: Record<"days" | "projects" | "you" | "us", readonly Try[]> = {
  days: [
    { id: "year", label: "athena.try.year", Component: Year },
    { id: "range", label: "athena.try.range", Component: Range },
    { id: "table", label: "athena.try.table", Component: DaysTable },
  ],
  // the lists of before stand last, to compare with; they go with the ways that are not chosen
  projects: [...PROJECTS_TRIES, { id: "now", label: "athena.try.now", Component: ProjectsNow }],
  you: [...YOU_TRIES, { id: "now", label: "athena.try.now", Component: YouNow }],
  us: [
    { id: "desk", label: "athena.try.desk", Component: Desk },
    { id: "agreement", label: "athena.try.agreement", Component: Agreement },
    { id: "thread", label: "athena.try.thread", Component: Thread },
  ],
};
