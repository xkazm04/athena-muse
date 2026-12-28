import { useEffect, useState } from "react";

/** This moment, again every half minute: what is now moves on by itself. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => !document.hidden && setNow(Date.now()), 30_000);
    return () => clearInterval(tick);
  }, []);
  return now;
}
