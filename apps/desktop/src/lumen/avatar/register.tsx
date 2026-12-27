// Her page on the shell's stage. The page brings the whole stage of the first meeting with it, so the app reads its
// code only when somebody goes there.

import { lazy, Suspense } from "react";
import { registerStage } from "../shell/registry";
import type { StageProps } from "../shell/types";

const Page = lazy(() => import("./AvatarPlace").then((m) => ({ default: m.AvatarPlace })));

const AvatarStage = (props: StageProps) => (
  <Suspense fallback={null}>
    <Page {...props} />
  </Suspense>
);

export function registerAvatar(): void {
  registerStage({ key: "avatar", Component: AvatarStage, whole: true, blueprint: "none" });
}
