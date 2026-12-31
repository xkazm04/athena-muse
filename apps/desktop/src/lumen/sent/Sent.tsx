// The place in the frame where a report somebody sent opens (ADR 0221). What draws it comes with the first one.

import { lazy, Suspense, useEffect } from "react";
import { followSent, useSent } from "./store";

const Report = lazy(() => import("./Report").then((m) => ({ default: m.Reading })));

export function Sent() {
  useEffect(followSent, []);
  const open = useSent((s) => s.open);
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <Report open={open} />
    </Suspense>
  );
}
