// A project's own page in its place: hers in the frame, or the plain view while she has none, with the line
// under it, the versions behind it and how the filling goes. W1.3 builds it; nothing shows it yet.

import type { FC } from "react";
import type { PageView } from "../../lib/contract";

export interface PageProps {
  space: string;
  name: string;
  view: PageView;
  /** A newer view came with an answer; a `page_changed` event brings one too. */
  onView: (view: PageView) => void;
  /** Words for her conversation: what was typed here and does not belong to the page. */
  onAsk: (words: string) => void;
}

export const Page: FC<PageProps> = () => null;
