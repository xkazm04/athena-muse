// Whether something of hers stands in the window. Until then her line does (Waking.tsx), so the window is never
// empty between its first moment and the first meeting, whose stage, voice and ears have to be loaded.

import { create } from "zustand";

export const useFirstPicture = create<{ here: boolean }>(() => ({ here: false }));

/** The page that has the window for itself is drawn, or gone again. */
export const firstPicture = (here: boolean): void => useFirstPicture.setState({ here });
