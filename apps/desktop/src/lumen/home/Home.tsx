// Home (ADRs 0117, 0214): where the window opens, and where she is. The line lies across it, she is above it, and what
// belongs to the person hangs from it or lies below: one thing at a time. It stands on one read of the daemon and is
// drawn before she is there.

import "./home.css";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useMain } from "../../main/store";
import { Seat } from "../her/Seat";
import { useHer } from "../her/store";
import { t, useLocale } from "../locale/t";
import { loadNeeds, useNeeds } from "../needs/store";
import { HomePanels } from "../places/Home";
import { usePrompts, useStageHead } from "../shell/api";
import type { HeadSpec } from "../shell/state";
import { Letters } from "../sent/Letters";
import { runTurn } from "../shell/turn";
import type { Prompt } from "../shell/types";
import { keepPlace, useHomeKind } from "./kind";
import { findsOf, momentsOf, placesOf, thingsOf } from "./model";
import { DidAll, DidThread } from "./Did";
import { Near } from "./Near";
import { useNow } from "./now";
import { poseFor } from "./poses";
import { Reply, Told, useReplyHere } from "./Reply";
import { Say } from "./Say";
import { followHome, loadHome, useHome } from "./store";
import type { HomeProps } from "./types";

export function HomePlace() {
  const kind = useHomeKind((s) => s.kind);
  return kind === "panels" ? <HomePanels /> : <LivingHome />;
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

function LivingHome() {
  const { w, h } = useWindow();
  const mirror = useLocale() === "ar";
  useEffect(() => keepPlace(true), []);
  const pose = useMemo(() => poseFor("near", w, h), [w, h]);
  const { all, shown: words, line } = useReplyHere();
  const says = line || words.length > 0;
  const now = useNow();
  const { view, load, seen, looked } = useHome();
  const there = useHer((s) => s.seen === "home");
  const spaces = useMain((s) => s.spaces);
  const needs = useNeeds((s) => s.needs);

  useEffect(() => {
    void loadNeeds();
    return followHome();
  }, []);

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
    return { view, places, things: thingsOf(view, places), finds: findsOf(view, places), moments: momentsOf(view, places, seen, looked), now, w, h, pose, mirror };
  }, [view, spaces, needs, seen, looked, now, w, h, pose, mirror]);

  return (
    <div className="lm-home" data-there={there || undefined} data-says={says || undefined} style={{ "--lm-home-ly": `${pose.ly}px` } as CSSProperties}>
      <Seat id="home" stand={pose} />
      <i className="lm-home__line" aria-hidden="true" />
      <h1 className="lm-home__title">{t("places.home")}</h1>
      <div className="lm-home__page">
        {props ? (
          <>
            <Near {...props} />
            <DidThread places={props.places} now={now} />
            <Letters now={now} />
          </>
        ) : load === "problem" ? (
          <Say w={w} h={h} role="alert" text={`${t("home.problem")} `}>
            <button type="button" className="lm-home__quiet" onClick={() => void loadHome()}>
              {t("home.again")}
            </button>
          </Say>
        ) : null}
      </div>
      {says ? <Reply shown={words} /> : null}
      <Told all={all} />
      <DidAll now={now} />
    </div>
  );
}
