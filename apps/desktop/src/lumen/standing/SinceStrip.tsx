// What changed in a static project since the person last looked (LIFECYCLE.md, 5), above its overview:
// new finds, routine runs and dates come due, newest first; absent when there is nothing. It is seen when
// the person marks it; leaving the project, hiding the window or putting it away marks it only when every
// change was on screen, and only up to when that answer was read. The project's other pages are not leaving it.

import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { ChangeItem, SinceAnswer } from "../../lib/contract";
import { useMain } from "../../main/store";
import { said } from "../locale/said";
import { t, wordsDir } from "../locale/t";
import { since } from "../places/load";
import { useNow } from "../places/project/Routines";
import { BackstopOffer } from "./Backstop";
import { useHere } from "../shell/words";
import { useStanding } from "./state";
import "./standing.css";

/** How often it is read again while the project is open: a date comes due without an event. */
export const REREAD_MS = 60_000;
const DEFAULT_LINES = 3;

/** Projects whose changes were all on screen and are not marked yet: when that answer was read. */
const owed = new Map<string, string>();
/** What each was last marked up to, so one answer is marked once. */
const sent = new Map<string, string>();
/** The window is put away: what arrives now is not on screen. */
let away = false;

export function resetSince(): void {
  owed.clear();
  sent.clear();
  away = false;
}

function send(spaceId: string): void {
  const until = owed.get(spaceId);
  if (until === undefined) return;
  owed.delete(spaceId);
  sent.set(spaceId, until);
  void Promise.resolve(api.markSeen(spaceId, until)).catch(() => sent.delete(spaceId));
}

const sendAll = () => [...owed.keys()].forEach(send);

// Outside the strip, so the project is marked as it is left from any of its pages, with the strip gone.
useHere.subscribe((now, was) => {
  if (was.id !== null && now.id !== was.id) send(was.id);
});
window.addEventListener("athena:away", () => {
  sendAll();
  away = true;
});
window.addEventListener("athena:back", () => {
  away = false;
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") sendAll();
});

const keyOf = (c: ChangeItem) => `${c.kind} ${c.at} ${c.title} ${JSON.stringify(c.code ?? null)}`;
const counted = (list: ChangeItem[]) => list.reduce((m, c) => m.set(keyOf(c), (m.get(keyOf(c)) ?? 0) + 1), new Map<string, number>());

/** A project's own strip: another project's answer, fold and failure never carry over. */
export function SinceStrip({ spaceId, offer = true }: { spaceId: string; offer?: boolean }) {
  return <Strip key={spaceId} spaceId={spaceId} offer={offer} />;
}

/** `offer`: whether the task entry is asked here; the work view asks it itself. */
function Strip({ spaceId, offer }: { spaceId: string; offer: boolean }) {
  const [answer, setAnswer] = useState<SinceAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(0);
  const now = useNow();
  const loadRoutines = useMain((s) => s.loadRoutines);
  const loadStanding = useStanding((s) => s.load);
  const routines = useMain((s) => s.routines[spaceId]?.list);
  const report = useMain((s) => s.reports[spaceId]?.view);
  // Read after what it follows, not before it and again after each: this strip reads the routines itself, and
  // a page with a report starts that read as this one does.
  const settled = useMain((s) => {
    const own = s.routines[spaceId]?.load;
    return (own === "ready" || own === "problem") && s.reports[spaceId]?.load !== "reading";
  });
  const scheduled = routines?.some((r) => r.kind === "fetch") ?? false;
  // a run that ended, and records that changed, are read again
  const ran = routines?.map((r) => r.last_run?.id ?? "").join(" ") ?? "";
  /** Every change that has been on screen, and how many alike. */
  const shown = useRef(new Map<string, number>());

  const reread = useCallback(() => setN((x) => x + 1), []);

  useEffect(() => {
    if (spaceId) void loadRoutines(spaceId);
  }, [spaceId, loadRoutines]);

  useEffect(() => {
    if (scheduled) void loadStanding();
  }, [scheduled, loadStanding]);

  useEffect(() => {
    if (!spaceId || !settled) return;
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
  }, [spaceId, settled, ran, report, n]);

  const changes = answer?.changes ?? [];
  const lines = answer?.lines ?? DEFAULT_LINES;
  const rest = changes.length - lines;
  const list = open ? changes : changes.slice(0, lines);
  const title = answer?.since ? t("standing.since.title") : t("standing.since.first");

  useEffect(() => {
    if (failed) {
      owed.delete(spaceId); // a read that failed marks nothing
      return;
    }
    if (!answer || away || document.visibilityState === "hidden") return;
    const all = answer.changes;
    for (const [key, n] of counted(open ? all : all.slice(0, answer.lines ?? DEFAULT_LINES))) {
      shown.current.set(key, Math.max(n, shown.current.get(key) ?? 0));
    }
    const whole = [...counted(all)].every(([key, n]) => (shown.current.get(key) ?? 0) >= n);
    if (all.length && whole && sent.get(spaceId) !== answer.at) owed.set(spaceId, answer.at);
  }, [spaceId, answer, open, failed]);

  useEffect(() => {
    const visible = () => {
      if (document.visibilityState !== "hidden") reread();
    };
    const timer = setInterval(reread, REREAD_MS);
    window.addEventListener("athena:back", reread);
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearInterval(timer);
      window.removeEventListener("athena:back", reread);
      document.removeEventListener("visibilitychange", visible);
      if (useHere.getState().id !== spaceId) send(spaceId); // the project is left, not one of its pages
    };
  }, [spaceId, reread]);

  // pressing the button counts as having seen the whole list as read
  const mark = () => {
    if (!answer) return;
    owed.set(spaceId, answer.at);
    send(spaceId);
    setAnswer({ ...answer, changes: [] });
    setOpen(false);
  };

  return (
    <>
      {offer && scheduled ? <BackstopOffer /> : null}
      {failed ? (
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
