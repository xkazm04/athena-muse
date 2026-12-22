// The twins track registers its stage, and how the trusted frame shows a twin's draft.

import { registerCard, registerStage } from "../shell/registry";
import { describeTwinCard } from "./card";
import { TwinsStage } from "./TwinsStage";

export function registerTwins(): void {
  registerStage({ key: "twins", Component: TwinsStage, blueprint: "none" });
  registerCard("twin_send", describeTwinCard);
  registerCard("twin_send_web", describeTwinCard);
}
