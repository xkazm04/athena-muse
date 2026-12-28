// How filling a page goes, part by part, and the first values she asks for. W1.7 builds it; nothing shows it
// yet.

import type { FC } from "react";
import type { Fill, FillAsk, OwnSet } from "../../lib/contract";

export interface FillingProps {
  fill: Fill;
  /** The names of the parts and of the values. */
  own: OwnSet;
  /** A value she asked for, typed. */
  onValue: (ask: FillAsk, value: unknown) => Promise<void>;
  /** They would rather bring a file it stands in. */
  onFile: (ask: FillAsk) => void;
  onStop: () => void;
}

export const Filling: FC<FillingProps> = () => null;
