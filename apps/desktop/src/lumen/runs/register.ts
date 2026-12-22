// What agent runs add to the shell: how their merge card reads on the sheet.

import { registerCard } from "../shell/registry";
import { describeRunCard } from "./card";

/** Registers the merge card's describer; answers the function that takes it back. */
export function registerRuns(): () => void {
  return registerCard("run_merge", describeRunCard);
}
