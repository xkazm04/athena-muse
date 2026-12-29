// The page where an Athena of one's own is made, on the shell's stage. It brings the first meeting's stage with it, so
// the app reads its code only when somebody goes there.

import { lazy, Suspense } from "react";
import { PAGES } from "../shell/pages";
import { registerStage } from "../shell/registry";
import type { StageProps } from "../shell/types";

const Page = lazy(() => import("./MakingPlace").then((m) => ({ default: m.MakingPlace })));

const MakingStage = (props: StageProps) => (
  <Suspense fallback={null}>
    <Page {...props} />
  </Suspense>
);

export function registerMaking(): void {
  registerStage({ key: "making", ...PAGES.making, Component: MakingStage, whole: true });
}
