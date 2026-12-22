// Who draws each stage: each stage's owner registers it here (setup, build-up, use with its block
// renderers, develop, settings, the twins, and the places: home, projects, a project's page, memory, her
// book, the chores). See shell/README.md.

import { DevelopStage } from "./develop/DevelopStage";
import { registerBuildStage } from "./journey/register";
import { registerPlaces } from "./places/register";
import { registerRuns } from "./runs/register";
import { registerStage } from "./shell/registry";
import { registerStanding } from "./standing/register";
import { SettingsStage } from "./settings/SettingsStage";
import { SetupStage, setupSteps } from "./setup/SetupStage";
import { registerTwins } from "./twins/register";
import { registerUse } from "./use/register";

/** The setup's own steps, in its order (DESIGN.md "First run"). */
export const SETUP_STEPS = ["engine", "tone", "twin", "ready"] as const;

export function registerShellStages(): void {
  registerUse();
  registerBuildStage();
  registerStage({ key: "develop", Component: DevelopStage, blueprint: "none" });
  registerStage({ key: "setup", Component: SetupStage, steps: setupSteps, palette: true, blueprint: "key" });
  registerStage({ key: "settings", Component: SettingsStage, palette: true, blueprint: "none" });
  registerTwins();
  registerPlaces();
  registerRuns();
  registerStanding();
}

registerShellStages();
