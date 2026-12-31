// The person's projects, as every list of them reads them.

import type { SpaceSummary } from "./contract";

/** When a project was last used: its last turn, or its last change if later. */
export const usedAt = (project: SpaceSummary): string => project.used ?? project.updated;

/** The project used last comes first. */
export const byUse = (a: SpaceSummary, b: SpaceSummary): number => usedAt(b).localeCompare(usedAt(a));

export const isClosed = (project: SpaceSummary): boolean => project.phase === "closed";
