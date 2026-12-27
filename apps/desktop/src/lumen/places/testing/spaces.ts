// The two projects of the places' tests.

import type { SpaceSummary } from "../../../lib/contract";
import { aProject } from "../../../testing/made";

export const space = (over: Partial<SpaceSummary> = {}) =>
  aProject({ name: "Taxes", brief: "File the year's return", updated: "2026-12-10T10:00:00Z", counts: { episodes: 2, facts: 3 }, ...over });

export const A = space();
export const B = space({ id: "spc_b", name: "Garden", brief: "", hue: 120, updated: "2026-12-20T10:00:00Z" });
