// The conversation outside any project, on Home (docs/features/partner.md): what the two of them said, the
// newest at the bottom and in view, her reply written in place. What it is about stands at its head. It keeps
// to the bottom while the person is there, and stays where they are when they read back.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMain } from "../../main/store";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { Go } from "../places/parts";
import { runTurn } from "../shell/turn";
import { About } from "./About";
import { Exchange } from "./Exchange";
import { plainOf } from "./exchanges";
import { useTalk } from "./live";
import { lastExchange, saidOf, type Said } from "./model";
import { openDay, usePartner } from "./store";
import "./partner.css";

/** How many exchanges stand in the thread before "Show earlier", and how many more each press brings. Not a
 *  setting: it changes only how much is drawn, never what is kept or read. */
export const THREAD_STEP = 20;
/** Within this many pixels of its end the thread is at the end, and follows what comes. */
const NEAR = 48;

/** Each time the person comes to Home the day may be opened: Home comes on screen, or its window is opened,
 *  shown again, or gone back to on another day than it was left. */
export function useVisits(): void {
  const here = useRef({ on: false, day: "" });
  useEffect(() => {
    const today = () => new Date().toDateString();
    const come = () => {
      if (document.visibilityState === "hidden" || (here.current.on && here.current.day === today())) return;
      here.current = { on: true, day: today() };
      void openDay();
    };
    const seen = () => (document.visibilityState === "hidden" ? leave() : come());
    const leave = () => void (here.current.on = false);
    come();
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("athena:away", leave);
    window.addEventListener("athena:back", come);
    window.addEventListener("focus", come);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("athena:away", leave);
      window.removeEventListener("athena:back", come);
      window.removeEventListener("focus", come);
    };
  }, []);
}

const dayOf = (iso: string) => (iso ? new Date(iso).toDateString() : "");

/** The whole of it, pulled open over Home (home/Talk.tsx), which reads it and says a reply to a screen reader. */
export function Thread() {
  const turns = usePartner((s) => s.turns);
  const load = usePartner((s) => s.load);
  const talk = useTalk((s) => s.talk);
  const all = useMemo(() => saidOf(turns, talk), [turns, talk]);
  // where the thread begins to be drawn, once it was read: what comes later never moves it
  const newest = Math.max(0, all.length - THREAD_STEP);
  const [from, setFrom] = useState<number | null>(null);
  useEffect(() => {
    if (load === "ready") setFrom((now) => now ?? newest);
  }, [load, newest]);
  const start = Math.min(from ?? newest, all.length);
  const shown = all.slice(start);
  const now = lastExchange(all);

  const box = useRef<HTMLDivElement>(null);
  /** The thread follows its end; a height to keep the place by while earlier words are put above. */
  const follows = useRef(true);
  const above = useRef<number | null>(null);
  const asked = talk?.n;
  useLayoutEffect(() => {
    follows.current = true; // what was just asked is at the end
  }, [asked]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    if (above.current !== null) {
      el.scrollTop += el.scrollHeight - above.current;
      above.current = null;
    } else if (follows.current) el.scrollTop = el.scrollHeight;
  });
  // the panel changes size with the window, and what is in it with its pictures and faces
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (follows.current) el.scrollTop = el.scrollHeight;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const earlier = useCallback(() => {
    above.current = box.current?.scrollHeight ?? null;
    follows.current = false;
    setFrom(Math.max(0, start - THREAD_STEP));
  }, [start]);

  return (
    <div className="lm-tk" data-lm-stay="">
      <header className="lm-tk__head">
        {now ? <About head replyId={now.reply?.id ?? now.live?.turnId ?? null} focus={now.focus} running={now.live?.running === true} /> : null}
      </header>
      <Blocked />
      <div
        ref={box}
        className="lm-tk__scroll"
        role="region"
        aria-label={t("partner.thread")}
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          follows.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR;
        }}
      >
        {start > 0 ? (
          <button type="button" className="lm-link lm-tk__earlier" onClick={earlier}>
            {t("partner.earlier")}
          </button>
        ) : null}
        {all.length ? (
          <ol className="lm-tk__list">
            {shown.map((x, i) => (
              <Exchange key={x.key} x={x} last={i === shown.length - 1} newDay={x.at !== "" && dayOf(x.at) !== dayOf(shown[i - 1]?.at ?? "")} />
            ))}
          </ol>
        ) : load === "ready" ? (
          <FirstTime />
        ) : null}
      </div>
    </div>
  );
}

/** Nothing was said yet: what this is for, and three ways to begin. */
function FirstTime() {
  const projects = useMain((s) => s.spaces.length > 0);
  const tries = [t("partner.try.free"), ...(projects ? [t("partner.try.projects")] : []), t("partner.try.new")];
  return (
    <div className="lm-tk-none">
      <p>{t("partner.none")}</p>
      <div className="lm-pl-actions" role="group" aria-label={t("partner.try")}>
        {tries.map((words) => (
          <button key={words} type="button" className="lm-btn" onClick={() => void runTurn(words)}>
            {words}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The engine she would answer on cannot run here: why, and the way to put it right, before anybody asks. */
export function Blocked() {
  const why = useMain((s) => s.engine?.blocked);
  return why ? (
    <div className="lm-tk-blocked">
      <p>{t("partner.blocked", { why: said(why) })}</p>
      <Go to={{ view: "settings", item: "engine" }} label={t("partner.settings")} />
    </div>
  ) : null;
}

/** Her words as a screen reader hears them. */
function spokenWords(x: Said): string {
  const words = x.parts.flatMap((p) => {
    if (p.kind === "text") return [plainOf(p.text)];
    if (p.kind === "opening") return p.lines.map((l) => said(l.line, l.line_code));
    return p.kind === "nudge" || p.kind === "handed" ? [said(p.line, p.line_code)] : [];
  });
  const why = x.live?.why ?? (x.reply?.stopped ? said(x.reply.stopped, x.reply.stopped_code) : "");
  return [...words, why].filter(Boolean).join("\n");
}

/** Says a reply once it is whole, and a line she says first once it is there: once each, politely, and
 *  nothing of what stood here before. The words as they are written say nothing. */
export function Announced({ said: all, ready }: { said: readonly Said[]; ready: boolean }) {
  const heard = useRef<Set<string> | null>(null);
  const [news, setNews] = useState("");
  const last = all[all.length - 1];
  const whole = last && !last.live?.running && (last.reply || last.live) ? last : null;
  useEffect(() => {
    if (!heard.current) {
      if (!ready) return;
      heard.current = new Set(all.filter((x) => !x.live?.running).map((x) => x.key));
      return;
    }
    if (!whole || heard.current.has(whole.key)) return;
    heard.current.add(whole.key);
    setNews(spokenWords(whole));
  }, [all, ready, whole]);
  return (
    <span className="lm-announce" aria-live="polite" data-lm-announce="talk">
      {news}
    </span>
  );
}

