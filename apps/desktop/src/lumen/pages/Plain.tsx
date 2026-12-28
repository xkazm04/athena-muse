// The plain view: a project's own kinds as lists, its figures with their sentences, and every field to be
// filled by hand. It stands before she has written a page, and when hers cannot be shown. W1.3 builds it;
// nothing shows it yet.

import type { FC } from "react";
import type { PageActBody, PageActed, PageView } from "../../lib/contract";

export interface PlainProps {
  /** Its `records` are there while no version is shown. */
  view: PageView;
  /** One press; rejects with the reason when it was not kept. */
  onAct: (act: Omit<PageActBody, "n">) => Promise<PageActed>;
}

export const Plain: FC<PlainProps> = () => null;
