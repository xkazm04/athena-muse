// The four parts of Athena's page, in the order they are read. The days and the projects are hers; what she knows of the
// person, and how the two of them are with each other, are the person's too, and wear their colour.

import type { AthenaIn } from "../../../main/route";

export const PLACES: readonly AthenaIn[] = ["days", "projects", "you", "us"];
export const NAME = { days: "athena.days", projects: "athena.projects", you: "athena.you", us: "athena.us" } as const;
export const isYours = (k: AthenaIn): boolean => k === "you" || k === "us";
