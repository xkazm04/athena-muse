// What is lit from above and what is said of it: a decision with all that waits for it, or everything on one list. Pure.

import type { Lab } from "../../../lib/contract";
import { t } from "../../locale/t";
import { calledOf, pointOf } from "../model";
import type { Again } from "../views/again";
import { stopsOf, whyOf, type WalkOf } from "../mind/walk";
import type { Lit } from "./design";

export type Shown =
  /** One after the other; `nth` of them is lit with what waits for it. */
  | { of: "open"; nth: number }
  | { of: Exclude<WalkOf, "open"> }
  /** What she speaks of, or what the person wished to see. */
  | { of: "led"; ids: readonly string[]; read?: boolean };

export interface Saying {
  lit: Lit[];
  /** The one it is about; null for a list. */
  id: string | null;
  head: string;
  text: string;
  why: readonly string[];
  /** How many there are, and which of them this is. */
  n: number;
  nth: number;
}

export function sayingOf(shown: Shown, lab: Lab, again: Again): Saying | null {
  if (shown.of === "led" && shown.read) {
    const [id] = shown.ids;
    const point = id ? pointOf(lab, id) : undefined;
    const text = point ? point.text : (lab.areas.find((a) => a.id === id)?.about ?? "");
    const head = (id && calledOf(lab, id)) || "";
    return { lit: shown.ids.map((id) => ({ id })), id: id ?? null, head, text: text !== head ? text : "", why: [], n: 1, nth: 0 };
  }
  if (shown.of === "led") return { lit: shown.ids.map((id) => ({ id })), id: null, head: "", text: "", why: [], n: shown.ids.length, nth: 0 };
  const stops = stopsOf(shown.of, lab, again) ?? [];
  if (!stops.length) return null;
  if (shown.of !== "open") {
    const ids = [...new Set(stops.flatMap((s) => s.points))];
    return { lit: ids.map((id) => ({ id, tone: shown.of === "clash" ? "bad" : "you" })), id: null, head: HEADS[shown.of](stops.length), text: "", why: [], n: stops.length, nth: 0 };
  }
  const nth = ((shown.nth % stops.length) + stops.length) % stops.length;
  const stop = stops[nth]!;
  const point = pointOf(lab, stop.id);
  return { lit: [{ id: stop.id }, ...stop.about.filter((id) => id !== stop.id).map((id): Lit => ({ id, tone: "soft" }))], id: stop.id, head: calledOf(lab, stop.id) ?? "", text: point && point.text !== point.name ? point.text : "", why: whyOf("open", stop, lab), n: stops.length, nth };
}

const HEADS: Record<Exclude<WalkOf, "open">, (n: number) => string> = {
  again: (n) => t("lab.map.again", { n }),
  clash: (n) => t("lab.line.clash", { n }),
  drafts: (n) => t("lab.drafts", { n }),
  loose: (n) => t("lab.loose", { n }),
  ideas: (n) => t("lab.ideas.n", { n }),
};
