// What she is on, for how long, and a way to end it.

import { useEffect, useState } from "react";
import { t } from "../locale/t";
import { stop } from "./store";

/** Seconds on one wait after which it is said that this one takes longer: real engines need 6 to 26. */
const LONG_S = 40;

/** The seconds are seen, not heard: they change. */
export function Wait({ words, since, end = true }: { words: string; since: string | number; end?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const from = typeof since === "number" ? since : Date.parse(since);
  const n = Math.max(0, Math.floor((now - from) / 1000));
  return (
    <div className="lm-lab-wait">
      <p className="lm-lab-wait__words" role="status">
        <i className="lm-lab-wait__dot" aria-hidden="true" />
        {words}
      </p>
      <p className="lm-lab-wait__since">
        {n ? <span aria-hidden="true">{t("lab.since", { n })}</span> : null}
        {end ? (
          <button type="button" className="lm-link" onClick={() => void stop()}>
            {t("lab.stop")}
          </button>
        ) : null}
      </p>
      {n >= LONG_S ? <p className="lm-lab-wait__long">{t("lab.long")}</p> : null}
    </div>
  );
}
