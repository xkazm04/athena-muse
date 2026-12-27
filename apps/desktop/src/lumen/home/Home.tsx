// Home (ADR 0117): where the window opens, and where she is. The line lies across it, she is above it, and what
// belongs to the person hangs from it or lies below. There are three of them for now, to be compared, and they are
// one place seen from three distances. All of them stand on one read of the daemon and are drawn before she is there.

import "./home.css";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { reasonOf, useMain } from "../../main/store";
import { motionStilled } from "../../ui/look";
import { Seat } from "../her/Seat";
import { useHer } from "../her/store";
import { t, useLocale } from "../locale/t";
import { loadNeeds, startNeed, useNeeds } from "../needs/store";
import { HomePanels } from "../places/Home";
import { useAskHandler, usePrompts, useStageHead } from "../shell/api";
import { withRefs } from "../shell/Dock";
import type { HeadSpec } from "../shell/state";
import { runTurn } from "../shell/turn";
import type { Prompt } from "../shell/types";
import { useWheel } from "./Distance";
import { Far } from "./Far";
import { type Living, useHomeKind } from "./kind";
import { findsOf, momentsOf, newsOf, placesOf, thingsOf } from "./model";
import { Near } from "./Near";
import { poseFor } from "./poses";
import { Reply, useReplyHere } from "./Reply";
import { Say } from "./Say";
import { followHome, loadHome, useHome } from "./store";
import { Today } from "./Today";
import type { HomeProps } from "./types";

export function HomePlace() {
  const kind = useHomeKind((s) => s.kind);
  return kind === "panels" ? <HomePanels /> : <LivingHome kind={kind} />;
}

/** The window's size, as large as the page is laid out. */
function useWindow(): { w: number; h: number } {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const again = () => setSize(read());
    addEventListener("resize", again);
    return () => removeEventListener("resize", again);
  }, []);
  return size;
}

/** This moment, again every half minute: what is now moves on by itself. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => !document.hidden && setNow(Date.now()), 30_000);
    return () => clearInterval(tick);
  }, []);
  return now;
}

/** What stands there goes before the next one comes; she is on her way meanwhile. */
const LEAVES_MS = 170;

function useShown(kind: Living): Living {
  const [shown, setShown] = useState(kind);
  useEffect(() => {
    if (shown === kind) return;
    if (motionStilled()) return setShown(kind);
    const soon = setTimeout(() => setShown(kind), LEAVES_MS);
    return () => clearTimeout(soon);
  }, [kind, shown]);
  return shown;
}

const PAGES = { near: Near, day: Today, far: Far } as const;

function LivingHome({ kind }: { kind: Living }) {
  const { w, h } = useWindow();
  const mirror = useLocale() === "ar";
  const shown = useShown(kind);
  const stand = useMemo(() => poseFor(kind, w, h), [kind, w, h]);
  const pose = useMemo(() => poseFor(shown, w, h), [shown, w, h]);
  const wheel = useWheel(kind);
  const says = useReplyHere();
  const now = useNow();
  const { view, load, seen, looked } = useHome();
  const there = useHer((s) => s.seen === "home");
  const spaces = useMain((s) => s.spaces);
  const name = useMain((s) => s.settings?.person?.name ?? "");
  const needs = useNeeds((s) => s.needs);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    void loadNeeds();
    return followHome();
  }, []);

  // what is typed here is a need: its page opens and she answers there
  useAskHandler(async (text, refs) => {
    setProblem("");
    try {
      await startNeed(withRefs(text, refs.map((r) => r.label)));
    } catch (e) {
      setProblem(reasonOf(e, t("once.ask.problem")));
      return "back";
    }
    return true;
  });
  useStageHead(useMemo<HeadSpec>(() => ({ kicker: [t("brand.name"), t("places.home")], title: t("places.home") }), []));
  usePrompts(
    useMemo<Prompt[]>(
      () => [
        { label: t("places.home.prompt.start"), run: () => useMain.getState().navigate({ view: "buildup", id: null }) },
        { label: t("places.home.prompt.know"), run: () => runTurn(t("places.home.prompt.know")) },
      ],
      [],
    ),
  );

  const props = useMemo<HomeProps | null>(() => {
    if (!view) return null;
    const places = placesOf(spaces, needs);
    const moments = momentsOf(view, places, seen, looked);
    return { view, places, things: thingsOf(view, places), finds: findsOf(view, places), moments, news: newsOf(view, moments, looked), now, name, w, h, pose, mirror };
  }, [view, spaces, needs, seen, looked, now, name, w, h, pose, mirror]);

  const Page = PAGES[shown];
  return (
    <div className="lm-home" data-kind={shown} data-there={there || undefined} data-says={says || undefined} style={{ "--lm-home-ly": `${pose.ly}px` } as CSSProperties} onWheel={wheel}>
      <Seat id="home" stand={stand} />
      <i className="lm-home__line" aria-hidden="true" />
      <h1 className="lm-home__title">{t("places.home")}</h1>
      <div key={shown} className="lm-home__page" data-leaves={shown !== kind || undefined}>
        {problem ? (
          <Say w={w} h={h} role="alert" text={problem} />
        ) : props ? (
          <Page {...props} />
        ) : load === "problem" ? (
          <Say w={w} h={h} role="alert" text={`${t("home.problem")} `}>
            <button type="button" className="lm-home__quiet" onClick={() => void loadHome()}>
              {t("home.again")}
            </button>
          </Say>
        ) : null}
      </div>
      {says ? <Reply /> : null}
    </div>
  );
}
