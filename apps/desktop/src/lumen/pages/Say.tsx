// What is typed under a page: told, wished or asked, and her answer. It takes the words from the question box
// (`useAskHandler`), as the lab does, and puts the two buttons beside it: at once, or shown first (shell/Way.tsx).

import { useCallback, useMemo, type FC } from "react";
import * as api from "../../lib/api";
import type { ChangeWay, PageView } from "../../lib/contract";
import type { MessageKey } from "../locale/t";
import { useAskBeside } from "../shell/api";
import { WayButtons } from "../shell/Way";

export interface SayProps {
  space: string;
  view: PageView;
  onView: (view: PageView) => void;
}

const SAYS: Record<ChangeWay, MessageKey> = { do: "say.way.do.says", ask: "say.way.ask.says" };

export const Say: FC<SayProps> = ({ space, view, onView }) => {
  const mode = view.change_mode ?? "do";
  const setMode = useCallback((to: ChangeWay) => {
    onView({ ...view, change_mode: to }); // the button is pressed at once
    void api.changePageMode(space, to).then(onView, () => onView(view));
  }, [space, view, onView]);
  const beside = useMemo(() => <WayButtons way={mode} onWay={setMode} name="say.way" says={SAYS} told="athena.page.way.told" />, [mode, setMode]);
  useAskBeside(beside);
  return null;
};
