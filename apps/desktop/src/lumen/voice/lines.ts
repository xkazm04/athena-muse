// Her voice lines (voicelines): a line of hers from the catalog comes with a voice line of its own, shorter
// and more direct than the text, written to be heard. The text is `key`; the voice line is `key.say`. Her text
// follows the writing tone; her voice lines follow the talking tone the setup keeps:
//
// - detail: "short" says `key.say`. "gist" says its first sentence, so every `.say` puts the point first.
//   "full" says `key.say.full` where the text holds more than `.say` says, else `.say`.
// - delivery: "friendly" is how every `.say` is written. "plain" and "warm" say `key.say.plain` or
//   `key.say.warm` where the words themselves change with it: her greetings, the ends of a phase, and
//   Settings' voice sample. A line has a full variant or delivery variants, never both, so no setting is
//   ever lost to another.
//
// A voice line is never longer than its text, holds no bracket, symbol or list, and fills only slots its text
// fills (`lines.test.ts`). It goes through `t()` like any word, so a future Arabic voice can say the Arabic;
// the voices on this computer speak English only today, and skip a line they cannot read, as before.

import type { TalkDelivery, TalkingTone } from "../../lib/contract";
import { useMain } from "../../main/store";
import { en } from "../locale/en";
import { t, translate, type MessageKey, type Vars } from "../locale/t";
import type { Line } from "../shell/words";
import { sentences } from "./readout";

export type { Line } from "../shell/words";

/** A catalog key with a voice line beside it: `${key}.say` is in the catalog too. */
export type SpokenKey = { [K in MessageKey]: `${K}.say` extends MessageKey ? K : never }[MessageKey];

type Talking = Pick<TalkingTone, "detail" | "delivery">;

const has = (key: string): key is MessageKey => key in en;

/** The catalog key of the voice line said for `key` under the talking tone. */
export function voiceKey(key: SpokenKey, talking?: Partial<Talking>): MessageKey {
  const say = `${key}.say` as const;
  const full = `${say}.full`;
  const delivery = `${say}.${talking?.delivery ?? "friendly"}`;
  if (talking?.detail === "full" && has(full)) return full;
  if (has(delivery)) return delivery;
  return say as MessageKey;
}

/** The voice line for `key` under the talking tone: the gist is its first sentence. */
export function voiceLine(key: SpokenKey, vars?: Vars, talking?: Partial<Talking>): string {
  const words = t(voiceKey(key, talking), vars);
  return talking?.detail === "gist" ? (sentences(words)[0] ?? words) : words;
}

/**
 * Her line from the catalog: its text, and its voice line under the talking tone she keeps when it is said.
 * Worded then, not now: a stage's first line is shown before her settings arrive.
 */
export function line(key: SpokenKey, vars?: Vars): Line {
  return { text: t(key, vars), spoken: () => voiceLine(key, vars, useMain.getState().settings?.tone?.talking) };
}

/**
 * Settings' voice sample, a voice line with no text on screen: in the tone's delivery, so the sample is heard
 * as her lines will be, and whole whatever the detail (the gist of a sample would be "Hello."). In English,
 * the language the voices on this computer speak, as the setup's samples are.
 */
export function sampleLine(delivery?: TalkDelivery): string {
  return translate("en", voiceKey("settings.voice.sampleText", { detail: "short", delivery }));
}
