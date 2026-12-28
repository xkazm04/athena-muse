// What is typed under a page: told, wished or asked, and her answer. It takes the words from the question box
// (`useAskHandler`), as the lab does. W1.9 builds it; nothing shows it yet.

import type { FC } from "react";
import type { PageCarried, PageSaid } from "../../lib/contract";

export interface SayProps {
  space: string;
  /** What they pointed at before they typed: "kind:key", or the key of a figure or a list. */
  about: string[];
  /** The entries just made that she has not looked further from: she carries them on once they pause. */
  entries: number[];
  /** The page changed with her answer, or with what she carried on. */
  onChanged: (what: PageSaid | PageCarried) => void;
  /** The words belong in her conversation and changed nothing here. */
  onElsewhere: (words: string) => void;
}

export const Say: FC<SayProps> = () => null;
