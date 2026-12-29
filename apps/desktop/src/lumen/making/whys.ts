// Why nobody can come alive from a picture, in a sentence, and what one can press then (ADR 0192). None of them ends
// a making.

import type { Why } from "../athenas/alive";
import { t } from "../locale/t";

/** `slow`: the picture took longer to look at than anybody waits for. */
export type Not = Why | "slow";
export type Whys = Readonly<Record<string, Not | undefined>>;

export const whyWords = (why: Not): { says: string; does: string } => ({ says: t(`making.why.${why}`), does: t(`making.why.${why}.do`) });
