// The projects and engines tests start from. A test says only what matters to it.

import type { EngineStatus, SpaceSummary } from "../lib/contract";

export const engine: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };

export const aProject = (over: Partial<SpaceSummary> = {}): SpaceSummary => ({
  id: "spc_a",
  name: "Music channel",
  brief: "A channel that releases a track a week",
  apps: [],
  hue: 210,
  created: "2026-12-01T10:00:00Z",
  updated: "2026-12-01T10:00:00Z",
  counts: { episodes: 0, facts: 0 },
  ...over,
});
