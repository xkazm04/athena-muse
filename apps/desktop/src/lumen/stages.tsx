// Who draws each stage. The shell's stand-ins are registered here; a wave 1 track replaces its line with
// its own owner (setup, buildup-stage, use, develop), and the use track registers its block renderers
// beside it. See shell/README.md.

import { PlannedStage } from "./shell/PlannedStage";
import { registerStage } from "./shell/registry";
import type { StageProps } from "./shell/types";
import { UseStage } from "./shell/UseStage";
import { SetupStage, setupSteps } from "./setup/SetupStage";

/** The setup's own steps, in its order (DESIGN.md "First run"). */
export const SETUP_STEPS = ["engine", "tone", "twin", "ready"] as const;

export function registerShellStages(): void {
  registerStage({ key: "use", Component: UseStage, blueprint: "panels" });
  registerStage({ key: "build", Component: (p: StageProps) => <PlannedStage {...p} stage="build" />, blueprint: "key", planned: true });
  registerStage({ key: "develop", Component: (p: StageProps) => <PlannedStage {...p} stage="develop" />, blueprint: "none", planned: true });
  registerStage({ key: "setup", Component: SetupStage, steps: setupSteps, palette: true, blueprint: "key" });
}

registerShellStages();
