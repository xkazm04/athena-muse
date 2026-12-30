// What can be said about somebody who is being made, one by one (ADR 0192): the answers the page shows when the
// person touches a part that is decided already. What she asks herself brings its answers with it (`MakingAsk`).

import type { AthenaColour, AthenaCrop, AthenaEyes, AthenaFace, AthenaHeart, AthenaPose, MakingChosen, MakingField } from "../../lib/contract";
import { t, type MessageKey } from "../locale/t";

/** What she is made of is the same for everybody, so nobody is asked. */
export type Part = Exclude<MakingField, "matter">;

export const COLOURS = ["ember", "gold", "rose", "red", "violet", "blue", "cyan", "green", "silver", "white"] as const satisfies readonly AthenaColour[];
const VALUES: { readonly [K in Part]: readonly NonNullable<MakingChosen[K]>[] } = {
  colour: COLOURS,
  face: ["plane", "lines", "matter"] satisfies AthenaFace[],
  crop: ["face", "bust", "half"] satisfies AthenaCrop[],
  eyes: ["iris", "glow", "slit", "lids"] satisfies AthenaEyes[],
  heart: ["throat", "chest", "none"] satisfies AthenaHeart[],
  pose: ["front", "turned_left", "turned_right", "looking_down", "looking_up"] satisfies AthenaPose[],
};
export const PARTS = Object.keys(VALUES) as readonly Part[];
export const isPart = (field: string | undefined): field is Part => field !== undefined && field in VALUES;

export interface Answer {
  value: string;
  label: string;
  says?: string;
}
const SAID: ReadonlySet<Part> = new Set(["eyes", "face"]);

/** An answer in words, as the daemon says it. */
export const wordFor = (part: Part, value: string): string => t(`codes.makings.ask.${part}.${value}` as MessageKey);
export const asksFor = (part: Part): string => t(`codes.makings.ask.${part}`);
export const answersFor = (part: Part): Answer[] => [
  ...VALUES[part].map((value) => ({ value, label: wordFor(part, value), ...(SAID.has(part) ? { says: t(`codes.makings.ask.${part}.${value}.says` as MessageKey) } : {}) })),
  { value: "any", label: t("codes.makings.ask.any") },
];
