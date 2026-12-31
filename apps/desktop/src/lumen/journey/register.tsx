// The build-up's stage owner (ADR 0092): the stage, how each intake lays it out, and the blueprint's
// archetypes, by name (registry.ts).

import { PAGES } from "../shell/pages";
import { registerStage } from "../shell/registry";
import { Canvas } from "./archetypes/Canvas";
import { Flow } from "./archetypes/Flow";
import { MapArchetype } from "./archetypes/Map";
import { Matrix } from "./archetypes/Matrix";
import { Pipeline } from "./archetypes/Pipeline";
import { Ledger, Timeline } from "./archetypes/Simple";
import { registerArchetype, registerIntake } from "./registry";
import { BuildStage } from "./Stage";
import "./journey.css";

let done = false;

export function registerBuildStage(): void {
  registerStage({ key: "build", ...PAGES.build, Component: BuildStage });
  if (done) return;
  done = true;
  // An interview keeps the center column with wings; the other four give the panel the stage's width.
  registerIntake("interview", { wide: false });
  registerIntake("pick", { wide: true });
  registerIntake("calibrate", { wide: true });
  registerIntake("sort", { wide: true });
  registerIntake("place", { wide: true });
  registerArchetype("flow", { Component: Flow });
  registerArchetype("ledger", { Component: Ledger });
  registerArchetype("timeline", { Component: Timeline });
  registerArchetype("canvas", { Component: Canvas });
  registerArchetype("pipeline", { Component: Pipeline });
  registerArchetype("matrix", { Component: Matrix });
  registerArchetype("map", { Component: MapArchetype });
  // An archetype with no drawing of its own is drawn as a flow (Blueprint.tsx).
}
