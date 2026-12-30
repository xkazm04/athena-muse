// A wish of the person's, done: the map goes there at once and one line says where it went, for the eye and for a screen
// reader. What was no wish after all can still be said to Athena from that line.

import { create } from "zustand";
import { t, type MessageKey } from "../../locale/t";
import { calledIn, impactOf } from "../above/impact";
import { useStanding } from "../above/standing";
import { nameOf } from "../model";
import { stepBack, useLab } from "../store";
import { namesOf } from "../words";
import { show, useView } from "../views/Switch";
import { fromAbove, useLead } from "./lead";
import { stepInto, stepOut, stopLeading, tour } from "./leading";
import { useWalking, walk } from "./walk";
import { wishOf, type Around, type Wish } from "./wish";

interface Line {
  /** What the person said, as it can still go to Athena; null where there is no doubt what they meant. */
  words: string | null;
  said: string;
}
interface WishedState {
  line: Line | null;
  /** What she has just asked about. */
  which: Around["which"];
  /** What was shown or opened last, when it was one thing: "read it". */
  it: string | null;
}
const NONE: WishedState = { line: null, which: null, it: null };
export const useWished = create<WishedState>()(() => NONE);

// the next thing that happens to the design takes the line's place
useLab.subscribe((s, was) => {
  if (s.id !== was.id) useWished.setState(NONE);
  else if (s.told !== was.told || s.saying !== was.saying || s.move !== was.move || s.refused !== was.refused) useWished.setState({ line: null, which: null });
});

const DEPTHS: Record<1 | 2 | 3, MessageKey> = { 1: "lab.mind.depth.1", 2: "lab.mind.depth.2", 3: "lab.mind.depth.3" };

/** Does what the words wish of the map, or answers false: then they are for Athena. */
export function obey(text: string): boolean {
  const { lab, ask } = useLab.getState();
  if (!lab) return false;
  const { which, it } = useWished.getState();
  const view = useView.getState().view;
  const impact = impactOf(lab);
  const goes = !!useWalking.getState().which || !!useLead.getState().over;
  const wish = wishOf(text, lab, { ask, which, above: view === "above", impact: !!impact, goes, answered: lab.last?.ask ? lab.last.changed.map((c) => c.id).filter((id) => nameOf(lab, id)) : [] });
  if (!wish) return false;
  // where they want to look is not where she goes on
  stopLeading();
  const line = (said: string, more: Partial<WishedState> = {}, words: string | null = text) => useWished.setState({ line: { words, said }, which: null, ...more });
  if (wish.as === "undo") {
    // a step of the design is told, with the way forward again, where every other one is
    const busy = useLab.getState().move !== null;
    const back = busy ? "busy" : (stepBack() ?? "none");
    if (back === "busy" || back === "none" || back === "place") line(t(`lab.wish.undo.${back}`), {}, null);
    else useWished.setState({ line: null, which: null });
    return true;
  }
  const { lead } = useLead.getState();
  if (!lead) {
    line(t("lab.wish.noMap"));
    return true;
  }
  /** `most`: the line has room for two names beside a question. */
  const named = (ids: readonly string[], most?: number) => namesOf(ids.flatMap((id) => (id.startsWith("ask:") ? t("lab.wish.asked") : (nameOf(lab, id) ?? []))), most);
  /** Which one of what something new touches it came to, and what is to be done there. */
  const at = (id: string) => line(t("lab.wish.touches", { what: t(`lab.above.kind.${impact?.hits.find((h) => h.id === id)?.how ?? "new"}`), name: calledIn(lab, id) ?? "" }), { it: id });
  const go = (w: Exclude<Wish, { as: "undo" }>): void => {
    switch (w.as) {
      case "decide":
        // on whichever view they look at it
        lead.begin("theirs");
        if (lead.walk) lead.walk(w.which);
        else walk(w.which);
        return line(t(`lab.wish.decide.${w.which}`));
      case "view":
        show(w.view);
        return line(t(`lab.wish.${w.view}`), {}, null);
      case "into": {
        if (w.id === null) {
          const was = useStanding.getState().middle;
          if (view === "above") show("canvas");
          return line(t(stepOut(lab) ? "lab.wish.up" : view === "above" ? "lab.wish.canvas" : "lab.wish.whole.is"), was ? { it: was } : {}, null);
        }
        lead.begin("theirs");
        stepInto(lab, w.id, lead);
        return line(t("lab.wish.into", { name: named([w.id]) }), { it: w.id });
      }
      case "move":
        lead.begin("theirs");
        return line(t(lead.move?.(w.x, w.y) ? "lab.wish.move" : "lab.wish.move.all"), {}, null);
      case "next": {
        const through = lead.through?.();
        if (!through) return lead.next?.(w.by) ? useWished.setState({ line: null, which: null }) : line(t("lab.wish.next.none"));
        const to = through.next(w.by);
        return to ? at(to) : line(t("lab.wish.touches.end"), {}, null);
      }
      case "tour":
        useWished.setState({ line: null, which: null });
        return void tour();
      case "touches":
        return fromAbove((over) => {
          const to = over.through?.()?.first(w.kind);
          if (to) at(to);
          else line(t("lab.wish.touches.none"));
        });
      case "out": {
        const id = lead.through?.()?.leaveOut(w.out);
        if (!id) return line(t("lab.wish.out.none"));
        return line(t(w.out ? "lab.wish.leftOut" : "lab.wish.putBack", { name: calledIn(lab, id) ?? "" }), { it: id });
      }
      case "take": {
        const through = lead.through?.();
        if (!through) return line(t("lab.wish.next.none"));
        useWished.setState({ line: null, which: null });
        return w.take ? through.take() : through.leave();
      }
      case "zoom":
        lead.begin("theirs");
        lead.zoom(w.by);
        return line(t(w.by > 0 ? "lab.wish.in" : "lab.wish.out"), {}, null);
      case "whole":
        lead.begin("theirs");
        lead.show([], "whole");
        return line(t("lab.wish.whole"), {}, null);
      case "back":
        lead.begin("theirs");
        lead.back();
        return line(t("lab.wish.back"), {}, null);
      case "depth":
        lead.begin("theirs");
        lead.depth(w.depth);
        return line(t("lab.wish.depth", { what: t(DEPTHS[w.depth]) }));
      case "show":
        lead.begin("theirs");
        lead.show(w.ids, w.near);
        return line(t("lab.wish.show", { names: named(w.ids) }), { it: w.ids.length === 1 ? w.ids[0]! : null });
      case "rest":
        lead.begin("theirs");
        lead.show(w.ids, "area");
        return line(t("lab.wish.show", { names: named([w.id]) }), { it: w.id });
      case "which":
        lead.begin("theirs");
        lead.show(w.ids, w.near);
        return line(t("lab.wish.which", { names: named(w.ids, 2) }), { which: { ids: w.ids, read: w.read }, it: null });
      case "waits":
        if (!w.ids.length) return line(t("lab.wish.waits.none"));
        lead.begin("theirs");
        lead.show(w.ids, w.near);
        return line(t("lab.wish.waits", { names: named(w.ids) }), { it: w.ids.length === 1 ? w.ids[0]! : null });
      case "read": {
        const id = w.id ?? it;
        const name = id && nameOf(lab, id);
        if (!name) return line(t("lab.wish.read.none"));
        lead.begin("theirs");
        lead.read(id);
        return line(t("lab.wish.read", { name }), { it: id });
      }
      case "close":
        lead.begin("theirs");
        lead.read(null);
        return line(t("lab.wish.close"), {}, null);
    }
  };
  go(wish);
  return true;
}
