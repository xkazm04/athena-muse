// How her mind is told what the person sees when a package is worn: "They see you as ...". It is put together here
// out of the closed lists in `made`, and of nothing else. Her name, her line and who made her are a stranger's words
// and never come this way (ADR 0192).

import type { AthenaColour, AthenaCrop, AthenaEyes, AthenaFace, AthenaHeart, AthenaMade, AthenaPose } from "../../lib/contract";
import type { Matter } from "./matters";

const MATTER: Record<Matter, string> = { embers: "glowing embers" };
const CROP: Record<AthenaCrop, string> = { face: "a face", bust: "a head and shoulders", half: "a figure from the waist up" };
const COLOUR: Record<AthenaColour, string> = {
  ember: "the orange of embers",
  gold: "gold",
  rose: "rose",
  red: "red",
  violet: "violet",
  blue: "blue",
  cyan: "cyan",
  green: "green",
  silver: "silver",
  white: "white",
};
const POSE: Record<AthenaPose, string> = {
  front: "facing them",
  turned_left: "turned a little to the left",
  turned_right: "turned a little to the right",
  looking_down: "looking down",
  looking_up: "looking up",
};
const FACE: Record<AthenaFace, string> = { plane: "a smooth face", lines: "a face drawn in lines", matter: "a face of the same" };
const EYES: Record<AthenaEyes, string> = { iris: "open eyes", slit: "narrow eyes", lids: "lowered lids", glow: "eyes that only glow" };
const HEART: Record<AthenaHeart, string | null> = { throat: "a warm light in the throat", chest: "a warm light in the chest", none: null };

const OWN = "a figure that was made for them";

const has = <K extends string>(list: Record<K, unknown>, key: unknown): key is K => typeof key === "string" && Object.hasOwn(list, key);

/** A list for a model, which reads English whatever the person's language is (for the page there is `andList` in locale/format.ts). */
const listed = (words: readonly string[]): string => words.reduce((all, word) => `${all}, ${word}`);

/** `matter`: of a package that does not say how she was made. A word that is not in its list is left out. */
export function seenOf(made: AthenaMade | undefined, matter: Matter | undefined): string {
  if (!made) return has(MATTER, matter) ? `a face made of ${MATTER[matter]}` : OWN;
  const of = has(MATTER, made.matter) ? ` made of ${MATTER[made.matter]}` : "";
  const isWord = (word: string | false | null): word is string => !!word;
  const parts = [
    `${has(CROP, made.crop) ? CROP[made.crop] : "a figure"}${of}`,
    has(COLOUR, made.colour) && `in ${COLOUR[made.colour]}`,
    has(POSE, made.pose) && POSE[made.pose],
  ];
  const holds = [has(FACE, made.face) && FACE[made.face], has(EYES, made.eyes) && EYES[made.eyes], has(HEART, made.heart) && HEART[made.heart]].filter(isWord);
  const last = holds.pop();
  const held = last ? ` with ${holds.length ? `${listed(holds)} and ` : ""}${last}` : "";
  return `${listed(parts.filter(isWord))},${held}`.replace(/,$/, "");
}
