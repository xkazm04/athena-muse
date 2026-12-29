// Who stands on the line while somebody is made (ADR 0192). She is the one of the whole window and asks here, until
// somebody comes out of a picture: from then on that one stands there, at every place that is about them, and she is
// back when the talk goes on. Nobody is worn by that; the page only shows a guest.

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { motionStilled } from "../../ui/look";
import { useHer } from "../her/store";
import type { ViewStore } from "../meeting/view";
import type { Mood } from "./Alive";
import { createHer, type Her } from "./her";
import type { Pose } from "./places";
import { asleepOn } from "./waking";
import type { WakingAt } from "./useWaking";

interface How {
  root: RefObject<HTMLElement>;
  behind: RefObject<HTMLElement>;
  string: RefObject<HTMLElement>;
  view: ViewStore;
  pose: Pose;
}

export function useSeat({ root, behind, string, view, pose }: How): Her | null {
  const alive = useHer((s) => s.her);
  const [her, setHer] = useState<Her | null>(null);
  const now = useRef(pose);
  now.current = pose;

  // she sits down before the page is drawn, and has left when the next page has a seat for her
  useLayoutEffect(() => {
    const made = createHer({ root: root.current!, behind: behind.current!, string: string.current! }, view, { alive, calm: motionStilled(), pose: now.current });
    setHer(made);
    return () => {
      setHer(null);
      useHer.setState({ guest: null });
      made.dispose();
    };
  }, [root, behind, string, view, alive]);
  useEffect(() => {
    if (!her) return;
    const size = () => her.resize();
    addEventListener("resize", size);
    return () => removeEventListener("resize", size);
  }, [her]);
  useLayoutEffect(() => her?.go(pose), [her, pose]);
  return her;
}

/** `guest`: who was made, while the page is about them; `room`: the place is for somebody who is not there yet. */
export function useStanding(her: Her | null, { root, pose, guest, room, at, mood, works }: { root: RefObject<HTMLElement>; pose: Pose; guest: string | null; room: boolean; at: WakingAt; mood: Mood | null; works: boolean }): void {
  const now = useRef(pose);
  now.current = pose;
  /** The waking has the stage for itself. */
  const own = at === "works" || at === "wakes";
  useEffect(() => {
    // where nobody is to be seen, nobody is asked to come
    if (!own && !room) useHer.setState({ guest });
  }, [guest, own, room]);
  useEffect(() => {
    const alive = her?.alive;
    if (!alive || own) return;
    if (room) alive.stage.to({ show: 0, lid: 1 }, 6);
    else if (mood === "sleeping") {
      alive.stage.to({ show: 0.21, lid: 1 }, 13);
      alive.stage.to(asleepOn(alive, root.current!, now.current.line), 1.9);
    } else {
      alive.stage.to({ show: 1, lid: 0 }, 4);
      her.go(now.current);
    }
    alive.moves(4);
  }, [her, room, own, mood, root]);
  const doing = mood === "sleeping" ? "resting" : (mood ?? (works ? "working" : "resting"));
  useEffect(() => {
    if (!her?.alive || own) return;
    her.alive.doing(doing);
    return () => her.alive?.doing("resting");
  }, [her, own, doing]);
}
