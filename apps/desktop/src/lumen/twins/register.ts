// The twins track registers its stage. How the trusted frame shows a twin's draft comes with the window (stages.tsx).

import { PAGES } from "../shell/pages";
import { registerStage } from "../shell/registry";
import { TwinsStage } from "./TwinsStage";

export function registerTwins(): void {
  registerStage({ key: "twins", ...PAGES.twins, Component: TwinsStage });
}
