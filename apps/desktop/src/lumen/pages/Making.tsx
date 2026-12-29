// The window's part in writing a page, for every project and wherever the person is: it opens a new page unseen and tells
// the service what it found, and it puts a page that is ready in its place when nobody is at the one that is shown. Beside
// the stage, so that it goes on from one place to the next (docs/features/page-of-her-own.md).

import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { PageAtWork } from "../../lib/contract";
import { useAppEvents } from "../../ui";
import { useLumen } from "../shell/api";
import { Checking } from "./frame/checks/Checking";
import { mayChange } from "./quiet";

/** So often it is asked whether a ready page may take its place. */
const ASK_MS = 1500;
/** After the service could not be told, the page is tried again. */
const AGAIN_MS = 10_000;

export function Making() {
  const { palette } = useLumen();
  const [runs, setRuns] = useState<PageAtWork[]>([]), [round, setRound] = useState(0);
  const asked = useRef(0), later = useRef(0);
  const read = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const got = await api.pagesAtWork();
      if (mine === asked.current && Array.isArray(got)) setRuns(got); // a service older than this window has none
    } catch {
      // the service is away: its return is told (`resync`), and what is known stands until then
    }
  }, []);
  useEffect(() => {
    void read();
    return () => {
      asked.current++;
      clearTimeout(later.current);
    };
  }, [read]);
  useAppEvents((e) => {
    if (e.type === "page_changed" || e.type === "resync") void read();
  });

  const ready = runs.flatMap((r) => (r.run.ready ? [`${r.space_id} ${r.run.ready}`] : [])).join("|");
  useEffect(() => {
    if (!ready) return;
    let over = false, busy = false;
    const go = async () => {
      if (busy) return;
      busy = true;
      try {
        for (const one of ready.split("|")) {
          const [space = "", n] = one.split(" ");
          if ((await mayChange(space)) && !over) await api.usePageVersion(space, Number(n));
        }
      } catch {
        // asked again in a moment
      } finally {
        busy = false;
      }
    };
    void go();
    const often = setInterval(() => void go(), ASK_MS);
    return () => {
      over = true;
      clearInterval(often);
    };
  }, [ready]);

  // one page after the other: two on trial at once would only slow each other down
  const one = runs.find((r) => r.run.step === "trying" && r.run.n);
  if (!one) return null;
  return (
    <Checking
      key={`${one.space_id}:${one.run.id}:${one.run.n}:${round}`} space={one.space_id} n={one.run.n!} language={one.language}
      show={{ look: palette === "pearl" ? "light" : "dark" }} first={one.run.first}
      onView={() => void read()} onFailed={() => (clearTimeout(later.current), (later.current = window.setTimeout(() => (setRound((r) => r + 1), void read()), AGAIN_MS)))}
    />
  );
}
