// English for the layer under a checklist line (COMPOSITION.md 4, 6): its options with pictures and costs,
// a plan to the day, a letter to the guests (a draft only), and a line's cost. Keys start with "detail.".
// The detail package owns this file.

import type { Entry } from "./entry";

export const detail = {} satisfies Record<string, Entry>;
