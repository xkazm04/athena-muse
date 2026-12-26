// What keeps running with the window closed (GET /standing), read where it is shown: above a static
// project's overview and on its page. One copy, so an answer given in one place shows in the other.

import { create } from "zustand";
import * as api from "../../lib/api";
import type { StandingView } from "../../lib/contract";

interface Standing {
  view: StandingView | null;
  /** Reads it; a failed read keeps what was read before. */
  load: () => Promise<void>;
  /** The person's yes or no to the Task Scheduler entry; throws the daemon's refusal. */
  answer: (agree: boolean) => Promise<void>;
  /** The person's yes or no to keeping the computer awake while she works; throws the daemon's refusal. */
  answerAwake: (agree: boolean) => Promise<void>;
}

export const useStanding = create<Standing>((set) => ({
  view: null,
  load: async () => {
    try {
      const view = await api.standing();
      if (view) set({ view });
    } catch {
      // the panel says when the schedules themselves cannot be read
    }
  },
  answer: async (agree) => {
    set({ view: await api.answerBackstop(agree) });
  },
  answerAwake: async (agree) => {
    set({ view: await api.answerAwake(agree) });
  },
}));
