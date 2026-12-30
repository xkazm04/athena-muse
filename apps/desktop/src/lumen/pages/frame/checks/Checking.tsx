// Tries a page behind the one the person sees and tells the service each time (`pageChecked`): whether it opens, what is to
// be seen, what happens when it is used. What was found is Athena's to mend; what there was no time for is told where the
// page's progress stands (Progress.tsx).

import { useEffect, useRef } from "react";
import * as api from "../../../../lib/api";
import type { PageFinding, PageShowBody, PageView } from "../../../../lib/contract";
import { t, useLocale, type MessageKey } from "../../../locale/t";
import { addressOf, showBody } from "../door";
import { look, LOOKS, opens, OPENS_S } from "./look";
import { tryOut, USES } from "./use";

export interface CheckingProps {
  space: string;
  /** The version that is looked at, and its language. */
  n: number;
  language: string;
  show: PageShowBody;
  /** Nobody knows yet whether it opens: that is told first, since the page may be shown from then on. */
  first?: boolean;
  /** The service was told, and answered how it goes on. */
  onView: (view: PageView) => void;
  /** The service could not be told. */
  onFailed: (error: unknown) => void;
}

/** A computer that had no time for the page has some a little later. */
const AGAIN_MS = 5000;

/** The checks nothing was tried of, in the person's words. */
export function untried(found: readonly PageFinding[]): string[] {
  return found.flatMap((f) => (f.ok === "not_tried" && (f.check in LOOKS || f.check in USES || f.check === "views" || f.check === "places") ? [t(`frame.checks.${f.check}` as MessageKey)] : []));
}

const pause = (ms: number, signal: AbortSignal) => new Promise<void>((done) => {
  const go = setTimeout(done, ms);
  signal.addEventListener("abort", () => (clearTimeout(go), done()), { once: true });
});

/** Does it while the window is in sight, and once more when it was hidden meanwhile: the browser gives what nobody sees no
 *  time, and every check would say that the page is slow. */
async function inSight<T>(work: () => Promise<T>, signal: AbortSignal): Promise<T> {
  for (;;) {
    while (document.hidden && !signal.aborted) await pause(500, signal);
    let hid = false;
    const see = () => void (hid ||= document.hidden);
    document.addEventListener("visibilitychange", see);
    try {
      const done = await work();
      if (!hid || signal.aborted) return done;
    } finally {
      document.removeEventListener("visibilitychange", see);
    }
  }
}

export function Checking(props: CheckingProps) {
  useLocale();
  const at = useRef<HTMLDivElement>(null), now = useRef(props);
  now.current = props;
  const { space, n, language } = props;
  useEffect(() => {
    const stop = new AbortController(), box = at.current!, { signal } = stop;
    const eye = { at: box, show: showBody(box, now.current.show, n, language), ticket: (body: PageShowBody) => api.showPage(space, body), address: addressOf, signal };
    const tell = async (what: Parameters<typeof api.pageChecked>[2]) => {
      const view = await api.pageChecked(space, n, what);
      if (!signal.aborted) now.current.onView(view);
      return view;
    };
    const run = async () => {
      for (let first = !!now.current.first, time = OPENS_S; first; time *= 2) { // a slow computer gets longer each time
        const up = await inSight(() => opens(eye, time), signal);
        if (signal.aborted) return;
        const { run: how } = await tell({ first: up.found, seconds: up.seconds });
        if (how?.step !== "trying" || how.n !== n) return;
        if ((first = !!how.first)) await pause(AGAIN_MS, signal);
        if (signal.aborted) return;
      }
      const seen = await inSight(() => look(eye), signal);
      if (signal.aborted) return;
      const { run: on } = await tell({ found: seen.found, seconds: seen.seconds });
      if (signal.aborted || on?.step !== "trying" || on.n !== n) return; // colours alone were changed: that was all of it
      const used = await inSight(() => tryOut(eye), signal);
      if (signal.aborted) return;
      await tell({ used: used.found, seconds: used.seconds });
    };
    run().catch((e: unknown) => {
      if (!signal.aborted) now.current.onFailed(e);
    });
    return () => stop.abort();
  }, [space, n, language]);
  return <div ref={at} className="lm-ontrial" aria-hidden="true" />;
}
