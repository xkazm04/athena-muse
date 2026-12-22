// What changed in a static project since the person last looked (LIFECYCLE.md, 5), above its overview:
// new finds, routine runs and dates come due, newest first; absent when there is nothing. It is seen when
// the person marks it, leaves the project, or puts the window away; only what was shown is marked.

import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { ChangeItem, SinceAnswer } from "../../lib/contract";
import { useMain } from "../../main/store";
import { said } from "../locale/said";
import { t, wordsDir } from "../locale/t";
import { since } from "../places/load";
import { useNow } from "../places/project/Routines";
import { BackstopOffer } from "./Backstop";
import { useStanding } from "./state";
import "./standing.css";

/** How often it is read again while the project is open: a date comes due without an event. */
export const REREAD_MS = 60_000;
const DEFAULT_LINES = 3;

export function SinceStrip({ spaceId }: { spaceId: string }) {
  const [answer, setAnswer] = useState<SinceAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(0);
  const now = useNow();
  const loadRoutines = useMain((s) => s.loadRoutines);
  const loadStanding = useStanding((s) => s.load);
  const routines = useMain((s) => s.routines[spaceId]?.list);
  const report = useMain((s) => s.reports[spaceId]?.view);
  const scheduled = routines?.some((r) => r.kind === "fetch") ?? false;
  // a run that ended, and records that changed, are read again
  const ran = routines?.map((r) => r.last_run?.id ?? "").join(" ") ?? "";
  const shown = useRef(false);

  const reread = useCallback(() => setN((x) => x + 1), []);

  useEffect(() => {
    if (spaceId) void loadRoutines(spaceId);
  }, [spaceId, loadRoutines]);

  useEffect(() => {
    if (scheduled) void loadStanding();
  }, [scheduled, loadStanding]);

  useEffect(() => {
    if (!spaceId) return;
    let live = true;
    void Promise.resolve(api.changesSince(spaceId)).then(
      (got) => {
        if (!live) return;
        setAnswer(got ?? { changes: [] });
        setFailed(false);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [spaceId, ran, report, n]);

  const changes = answer?.changes ?? [];
  shown.current = changes.length > 0;

  const seen = useCallback(() => {
    if (!shown.current) return;
    shown.current = false;
    void Promise.resolve(api.markSeen(spaceId)).catch(() => undefined);
  }, [spaceId]);

  useEffect(() => {
    const hidden = () => {
      if (document.visibilityState === "hidden") seen();
    };
    const timer = setInterval(reread, REREAD_MS);
    window.addEventListener("athena:away", seen);
    window.addEventListener("athena:back", reread);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      clearInterval(timer);
      window.removeEventListener("athena:away", seen);
      window.removeEventListener("athena:back", reread);
      document.removeEventListener("visibilitychange", hidden);
      seen(); // leaving the project
    };
  }, [seen, reread]);

  const mark = () => {
    seen();
    setAnswer((a) => (a ? { ...a, changes: [] } : a));
    setOpen(false);
  };

  const lines = answer?.lines ?? DEFAULT_LINES;
  const rest = changes.length - lines;
  const list = open ? changes : changes.slice(0, lines);
  const title = answer?.since ? t("standing.since.title") : t("standing.since.first");

  return (
    <>
      {scheduled ? <BackstopOffer /> : null}
      {failed && !answer ? (
        <p className="lm-st-problem" role="alert">
          {t("standing.since.problem")}
          <button type="button" className="lm-link" onClick={reread}>
            {t("standing.since.retry")}
          </button>
        </p>
      ) : null}
      {changes.length ? (
        <section className="lm-since" aria-label={title}>
          <header>
            <b>{title}</b>
            <span>{t("standing.since.count", { n: changes.length })}</span>
            <span className="lm-since__sp" />
            {rest > 0 ? (
              <button type="button" className="lm-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                {open ? t("standing.since.less") : t("standing.since.more", { n: rest })}
              </button>
            ) : null}
            <button type="button" className="lm-btn" onClick={mark}>
              {t("standing.since.seen")}
            </button>
          </header>
          <ul>
            {list.map((c, i) => (
              <li key={`${c.kind} ${c.at} ${c.title} ${i}`} data-kind={c.kind}>
                <b dir={wordsDir(c.title)} title={c.title}>
                  {c.title}
                </b>
                <span>{wordsFor(c)}</span>
                <time dateTime={c.at}>{since(c.at, now)}</time>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

function wordsFor(change: ChangeItem): string {
  if (change.code) return said("", change.code);
  return change.kind === "note" ? t("standing.since.find") : t("standing.since.kept");
}
