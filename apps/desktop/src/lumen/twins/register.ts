// The twins track registers its stage. How the trusted frame shows a twin's draft comes with the window (stages.tsx).

import { registerStage } from "../shell/registry";
import { TwinsStage } from "./TwinsStage";

export function registerTwins(): void {
  registerStage({ key: "twins", Component: TwinsStage, blueprint: "none" });
}
