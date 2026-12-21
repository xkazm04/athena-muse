// English words for speaking and hearing on this computer. Keys start with "voice." so no two files can claim the same one.

import type { Entry } from "./entry";

export const voice = {} as const satisfies Record<string, Entry>;
