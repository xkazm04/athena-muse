// What she looks after is looked at again when the window is opened or comes to the front (ADR 0189). How often that
// is at most, the daemon says; no model is asked.

import { useEffect } from "react";
import * as api from "../../lib/api";
import { useMain } from "../../main/store";

export function useFresh(): void {
  const any = useMain((s) => s.spaces.some((x) => x.looked));
  useEffect(() => {
    if (!any) return;
    const look = () => void api.freshMany().catch(() => undefined); // what stood before stands on
    look();
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [any]);
}
