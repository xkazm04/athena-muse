// The ways to show what she keeps for the projects and what she knows of the person, three of each (ADR 0228). Each is a
// component without props that fills its box, reads the page's stores itself, and goes by `#athena/projects/{id}` for the
// project that is open.

import { Circles } from "./Circles";
import { Mosaic } from "./Mosaic";
import { ProjectsTable, YouTable } from "./Table";
import { Threads } from "./Threads";
import type { Try } from "./types";
import { Words } from "./Words";

export const PROJECTS_TRIES: readonly Try[] = [
  { id: "mosaic", label: "keeps.try.mosaic", Component: Mosaic },
  { id: "table", label: "keeps.try.table", Component: ProjectsTable },
  { id: "threads", label: "keeps.try.threads", Component: Threads },
];

export const YOU_TRIES: readonly Try[] = [
  { id: "words", label: "keeps.try.words", Component: Words },
  { id: "table", label: "keeps.try.table", Component: YouTable },
  { id: "circles", label: "keeps.try.circles", Component: Circles },
];
