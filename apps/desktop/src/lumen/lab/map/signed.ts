// What a decision's sign is and its one or two words, the same in every look: what the person has something to do about
// comes first, and a card says one at a time.

import { t } from "../../locale/t";
import type { Signs } from "./look";
import type { Thing } from "./scene";

export type Sign = "clash" | "new" | "changed" | "out" | "again" | "asked" | "fresh" | "idea" | "draft";

export function signOf(thing: Thing, signs: Signs): Sign | null {
  if (signs.clash) return "clash";
  if (signs.ghost) return signs.ghost;
  if (signs.again) return "again";
  if (signs.asked) return "asked";
  if (signs.fresh) return "fresh";
  if (thing.kind === "idea") return "idea";
  return thing.state === "draft" ? "draft" : null;
}

export const signWord = (sign: Sign): string => t(`lab.map.sign.${sign}`);
export const bearsWord = (n: number): string => t("lab.map.bears", { n });
/** How it stands to what is looked at. */
export const tiedWord = (how: "on" | "by"): string => t(how === "on" ? "lab.map.tied.on" : "lab.map.tied.by");
