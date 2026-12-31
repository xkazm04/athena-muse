// The whole talk of the two of them stands over Home (Talk.tsx) while this says so. It is opened from her reply, from the
// end of her thread, from a moment that happened in it, and from her small window.

import { create } from "zustand";

export const useWhole = create<{ open: boolean }>()(() => ({ open: false }));

export const openTalk = (): void => useWhole.setState({ open: true });
export const closeTalk = (): void => useWhole.setState({ open: false });
