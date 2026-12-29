// Whether anything in the app leads to the page where an Athena of one's own is made (ADR 0192). `MAKING_OPEN` in
// src/athena/contracts/makings.py is the switch for the window and the daemon both; a test turns it here. An Athena
// that is being made already keeps her page: only the ways in are gone.

import { create } from "zustand";
import { MAKING_OPEN } from "../../lib/contract";

const useSwitch = create<{ open: boolean }>(() => ({ open: MAKING_OPEN }));

export const isMakingOpen = (): boolean => useSwitch.getState().open;
export const useMakingOpen = (): boolean => useSwitch((s) => s.open);
/** For tests. */
export const openMaking = (open: boolean): void => useSwitch.setState({ open });
