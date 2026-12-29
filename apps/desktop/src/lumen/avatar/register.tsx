// Her page on the shell's stage. The page brings the whole stage of the first meeting with it, so the app reads its
// code when the window is quiet (stages.tsx), or when somebody goes there before that.

import { lazy, Suspense, useState, type ComponentType } from "react";
import { PAGES } from "../shell/pages";
import { registerStage } from "../shell/registry";
import type { StageProps } from "../shell/types";

/** The page, once its code is here: then it is drawn with the first picture, and nothing stands empty before it. */
let here: ComponentType<StageProps> | null = null;

export const bringAvatar = () => import("./AvatarPlace").then((m) => (here = m.AvatarPlace));

const OnItsWay = lazy(() => bringAvatar().then((page) => ({ default: page })));

function AvatarStage(props: StageProps) {
  // whoever came before the code did keeps the page they have: another component in its place would begin it anew
  const [Page] = useState(() => here ?? OnItsWay);
  return (
    <Suspense fallback={null}>
      <Page {...props} />
    </Suspense>
  );
}

export function registerAvatar(): void {
  registerStage({ key: "avatar", ...PAGES.avatar, Component: AvatarStage, whole: true });
}
