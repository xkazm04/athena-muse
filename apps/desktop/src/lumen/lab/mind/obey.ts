// A wish of the person's, done: the map goes there at once and one line says where it went, for the eye and for a screen
// reader. What was no wish after all can still be said to Athena from that line.

import { create } from "zustand";
import { t, type MessageKey } from "../../locale/t";
import { nameOf } from "../model";
import { stepBack, useLab } from "../store";
import { namesOf } from "../words";
import { useLead } from "./lead";
import { stopLeading } from "./leading";
import { walk } from "./walk";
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
  const wish = wishOf(text, lab, { ask, which, answered: lab.last?.ask ? lab.last.changed.map((c) => c.id).filter((id) => nameOf(lab, id)) : [] });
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
  const go = (w: Exclude<Wish, { as: "undo" }>): void => {
    switch (w.as) {
      case "decide":
        walk(w.which);
        return line(t(`lab.wish.decide.${w.which}`));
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
