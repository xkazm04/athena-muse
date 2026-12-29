// What the person does to a design by hand, as the changes the daemon takes. It checks each one again, gives the
// final id and answers with the round, whose `changed` names what is new.

import type { LabChange, LabPoint } from "../../../lib/contract";

/** A short id from a name; the daemon gives another where one is taken. */
const idOf = (kind: "p" | "a", name: string): string => {
  const bare = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 36);
  return `${kind}_${bare || "mine"}`;
};

/** The daemon's longest name of a decision, in letters, and the longest sentence a thought is taken with. */
export const NAME = 44;
export const SENTENCE = 240;
/** The daemon's longest text of a decision. */
export const TEXT = 600;

/** What was typed, as a name and, when it is too long for one, all of it as the text. A name that was cut says so. */
export function said(typed: string, most = NAME): { name: string; text?: string } {
  const words = typed.replace(/\s+/g, " ").trim();
  if (words.length <= most) return { name: words };
  const cut = words.slice(0, most).lastIndexOf(" ");
  return { name: `${words.slice(0, cut > most / 2 ? cut : most - 1).replace(/[\s,;:.–-]+$/, "")}…`, text: words };
}

/** A decision under an area, and what it rests on. Its text is its name until somebody says more. */
export function addPoint(area: string, name: string, more: { group?: string; text?: string; on?: readonly string[]; carries?: readonly string[] } = {}): LabChange[] {
  const id = idOf("p", name);
  return [
    { do: "point_add", id, area, name, text: more.text || name, ...(more.group ? { group: more.group } : {}) },
    ...(more.on ?? []).map((on): LabChange => tie(id, on)),
    ...(more.carries ?? []).map((point): LabChange => tie(point, id)),
  ];
}
export const addArea = (name: string, beside?: string): LabChange => ({ do: "area_add", id: idOf("a", name), name, about: name, ...(beside ? { beside } : {}) });
export const rename = (id: string, name: string): LabChange => ({ do: "point_change", id, name });
/** The words a decision is reworded from: the whole sentence, where its name is only the short form of it. */
export const wordsOf = (p: Pick<LabPoint, "name" | "text">): string => (saysMore(p) ? p.name : p.text || p.name);
/** Whether the text says more than the name does, so that new words for the name leave it standing. */
export const saysMore = (p: Pick<LabPoint, "name" | "text">): boolean => !!p.text && p.text !== p.name && said(p.text).name !== p.name;
/** New words for a decision; null when they are the old ones. A text that only repeated the old name goes with it. One
 *  that says more stays, unless new words for it are given as well: a view shows both, so that no old sentence is left
 *  standing under a new name unseen. A name too long for one stands whole before the text: nothing typed is lost. */
export function reword(p: Pick<LabPoint, "id" | "name" | "text">, typed: string, text = saysMore(p) ? p.text : ""): LabChange | null {
  const now = said(typed);
  if (!now.name) return null;
  const more = text.trim();
  const all = !now.text || more.startsWith(now.text) ? more || now.name : `${now.text} ${more}`.trim();
  if (now.name === p.name && all === p.text) return null;
  return { do: "point_change", id: p.id, ...(now.name === p.name ? {} : { name: now.name }), ...(all && all !== p.text ? { text: all } : {}) };
}
/** The person looked at it: it still holds, whatever changed under it. */
export const hold = (id: string): LabChange => ({ do: "hold", id });
export const renameArea = (id: string, name: string): LabChange => ({ do: "area_change", id, name });
export const move = (id: string, area: string): LabChange => ({ do: "point_move", id, area });
export const regroup = (id: string, group: string): LabChange => ({ do: "point_change", id, group });
export const takeOut = (id: string): LabChange => ({ do: "point_out", id, why: "Taken out by hand." });
export const takeAreaOut = (id: string): LabChange => ({ do: "area_out", id, why: "Taken out by hand." });
/** What stands for the reason of a tie the person made: they were not asked for one, so none is shown. */
export const NO_WHY = "Tied by hand.";
/** `point` rests on `on`. */
export const tie = (point: string, on: string, why = NO_WHY): LabChange => ({ do: "link", point, on, why });
export const untie = (point: string, on: string): LabChange => ({ do: "unlink", point, on });
/** Two decisions that do not go together. She asks about it next. */
export const clash = (a: string, b: string, why = "They do not go together."): LabChange => ({ do: "clash", a, b, why });
