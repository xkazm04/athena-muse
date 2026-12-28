// The line under a page: the last entries in words, by day, each with Undo, and the rest behind it. What she
// says about an entry comes from Say.tsx (W1.9). W1.3 builds it; nothing shows it yet.

import type { FC } from "react";
import type { PageChange } from "../../lib/contract";

export interface UnderProps {
  /** The newest first; the line shows the first few. */
  changes: PageChange[];
  /** What she says just now: one short sentence, and the line of `changes` it is about, if any. */
  said?: { words: string; change?: number };
  /** She is looking what else an entry changes. */
  looking: boolean;
  /** Takes line `n` back whole; rejects with the reason when a later line touched the same. */
  onUndo: (n: number) => Promise<void>;
  /** Opens the whole list. */
  onAll: () => void;
}

export const Under: FC<UnderProps> = () => null;
