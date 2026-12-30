// The one place that knows who there is and what is true of her (ADR 0192): the fourteen, whose tables were found by
// eye (meeting/forms.ts, meeting/stage/places.ts, avatar/tones.ts, meeting/films.json), and those
// on this computer, whose answers come out of their manifests by the rules beside this file. Everything else asks
// here by her id, so another kind of Athena needs this one place.
//
// Her name, her line and who made her are a stranger's words. `nameOf` and `lineOf` are for the page, as text. What a
// model hears of her is `seenFor`, `toldOf` and `calledBy`, and none of them carries a word a stranger wrote.

import { useMemo } from "react";
import type { AthenaCard, AthenaForm, AthenaManifest } from "../../lib/contract";
import { TONES, type Tone } from "../avatar/tones";
import { said } from "../locale/said";
import { isolated, t, useLocale, type MessageKey } from "../locale/t";
import { ALL_FORMS, type Chimes, DEFAULT_FORM, FORMS, isBuiltIn } from "../meeting/forms";
import { type PlaceOf, PLACE_OF } from "../meeting/stage/places";
import type { Light } from "../meeting/types";
import { toneOf } from "./light";
import { isMatter, type Matter } from "./matters";
import { placeOf } from "./place";
import { seenOf } from "./seen";
import { cardOf, manifestHere, neverHere, standOf, type Stand, useShelf } from "./shelf";
import { heraldOf } from "./sounds";

export { readShelf, standOf, useStand, wears, type Stand } from "./shelf";

/** She can be offered. One whose files turn out not to be drawable keeps her seat: it stays empty, and whoever chooses
 *  her is told why somebody else comes. */
const isWell = (c: AthenaCard): boolean => !neverHere(c);

/** Everybody the person can choose from: the fourteen, then their own. */
export const everyone = (): AthenaForm[] => [...ALL_FORMS, ...useShelf.getState().cards.filter(isWell).map((c) => c.id)];

/** The same for a component, with their names: another list only when somebody came, went, or is called something else,
 *  or when the person reads another language. */
export function useEveryone(): readonly { id: AthenaForm; name: string }[] {
  const who = useShelf((s) => JSON.stringify(s.cards.filter(isWell).map((c) => [c.id, c.name])));
  const locale = useLocale();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `everyone` and `nameOf` read what these two stand for
  return useMemo(() => everyone().map((id) => ({ id, name: nameOf(id) })), [who, locale]);
}

// ---------- in words ----------

/** What a stranger wrote, as it stands in a line of ours: signs that nobody sees could turn the rest of it round. The
 *  two that join and part letters inside a word stay. */
const plain = (words: string | undefined): string => (words ?? "").replace(/(?![\u200c\u200d])[\p{Cc}\p{Cf}]/gu, "").trim();

const manifestOf = (id: AthenaForm): AthenaManifest | undefined => manifestHere(id);
const matterOf = (id: AthenaForm): Matter | undefined => {
  const said = cardOf(id)?.matter ?? manifestOf(id)?.matter;
  return isMatter(said) ? said : undefined;
};

/** Her name, for the page. */
export function nameOf(id: AthenaForm): string {
  if (isBuiltIn(id)) return t(FORMS[id].name);
  return plain(cardOf(id)?.name ?? manifestOf(id)?.name) || t("athenas.nameless");
}

/** The words by which a person calls her aloud. They lean what the ears write, so they are heard by a model: a name
 *  goes there only when the person gave it to an Athena of their own. Any other is called by her place in the row. */
export const calledBy = (id: AthenaForm): string[] => (isBuiltIn(id) || (cardOf(id)?.came === "made_here" && plain(cardOf(id)?.name)) ? [nameOf(id)] : []);

/** What she says of herself when she comes, by what she is made of. Never the words of her package: a voice reads
 *  this out, and a voice is a model. */
export function toldOf(id: AthenaForm): string {
  if (isBuiltIn(id)) return t(`meet.line.form.${id}` as MessageKey);
  const matter = matterOf(id);
  return t(matter ? `athenas.line.${matter}` : "athenas.line.own");
}

/** The same where it is only read: in the words that came with her, when there are any. */
export function lineOf(id: AthenaForm): string {
  const own = isBuiltIn(id) ? "" : plain(cardOf(id)?.line ?? manifestOf(id)?.line);
  return own ? isolated(own) : toldOf(id);
}

/** What her mind is told the person sees. */
export function seenFor(id: AthenaForm): string {
  const { who } = standOf(id);
  if (isBuiltIn(who)) return FORMS[who].seen;
  return seenOf(cardOf(who)?.made ?? manifestOf(who)?.made, matterOf(who));
}

/** Why the one who was chosen does not stand there, and who does; null when she does. */
export function whyNot(id: AthenaForm, { who, why }: Stand = standOf(id)): string | null {
  if (!why) return null;
  const card = cardOf(id);
  const name = plain(card?.name) || t("athenas.chosen");
  const reason = why === "broken" && card?.broken ? said(card.broken, card.broken_code) : t(`athenas.why.${why}`);
  return t("athenas.why", { name, reason, other: nameOf(who) });
}

export function herald(id: AthenaForm, chimes: Chimes): void {
  if (isBuiltIn(id)) FORMS[id].herald(chimes);
  else heraldOf(matterOf(id), chimes);
}

// ---------- where she stands, and in what light ----------

/** Worked out once for each manifest: these are asked for with every picture. */
const worked = new WeakMap<AthenaManifest, PlaceOf>();
/** Where each stood last: while another version of her manifest is read, whoever stands there does not jump. */
const stood = new Map<AthenaForm, PlaceOf>();
function workedOut(id: AthenaForm): PlaceOf | null {
  const manifest = manifestOf(id);
  if (!manifest) return cardOf(id) ? (stood.get(id) ?? null) : null;
  const there = worked.get(manifest);
  if (there) return there;
  const now = placeOf(manifest.places);
  worked.set(manifest, now);
  stood.set(id, now);
  return now;
}

/** Where she lies on the stage. One whose manifest is gone stands where the one she starts with would. */
export const placeFor = (id: AthenaForm): PlaceOf => (isBuiltIn(id) ? PLACE_OF[id] : (workedOut(id) ?? PLACE_OF[DEFAULT_FORM]));

/** The light behind the app while she is worn. */
export function toneFor(id: AthenaForm, light: Light): Tone {
  if (isBuiltIn(id)) return TONES[id][light];
  const manifest = manifestOf(id);
  return (manifest && toneOf(manifest, light)) ?? TONES[DEFAULT_FORM][light];
}

/** The light in which she is asked for: one without a form for the day stands in a window of her night. */
export const lightFor = (id: AthenaForm, light: Light): Light => (light === "day" && !isBuiltIn(id) && manifestOf(id)?.day === false ? "night" : light);
