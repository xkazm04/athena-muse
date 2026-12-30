// What the person does to a design by hand, as the changes the daemon takes. It checks each one again, gives the
// final id and answers with the round, whose `changed` names what is new.

import type { LabArea, LabChange, LabPoint } from "../../../lib/contract";

/** A short id from a name; the daemon gives another where one is taken. */
const idOf = (kind: "p" | "a", name: string): string => {
  const bare = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 36);
  return `${kind}_${bare || "mine"}`;
};

/** The daemon's longest name of a decision, in letters. */
export const NAME = 44;
/** The daemon's longest name of an area. */
export const AREA_NAME = 30;
/** Lines of a field for that much. */
export const rowsFor = (words: string): number => Math.max(3, Math.min(9, words.split("\n").reduce((n, line) => n + Math.ceil((line.length + 1) / 38), 0)));

/** What was typed, as a name and, when it is too long for one, all of it as the text. A name that was cut says so. */
export function said(typed: string, most = NAME): { name: string; text?: string } {
  const words = typed.replace(/\s+/g, " ").trim();
  if (words.length <= most) return { name: words };
  const cut = words.slice(0, most).lastIndexOf(" ");
  return { name: `${words.slice(0, cut > most / 2 ? cut : most - 1).replace(/[\s,;:.–-]+$/, "")}…`, text: words };
}

/** A decision in an area, or as a part of another, and what it rests on. Its text is its name until somebody says more. */
export function addPoint(area: string, name: string, more: { group?: string; text?: string; under?: string; on?: readonly string[]; carries?: readonly string[] } = {}): LabChange[] {
  const id = idOf("p", name);
  return [
    { do: "point_add", id, area, name, text: more.text || name, ...(more.under ? { under: more.under } : {}), ...(more.group ? { group: more.group } : {}) },
    ...(more.on ?? []).map((on): LabChange => tie(id, on)),
    ...(more.carries ?? []).map((point): LabChange => tie(point, id)),
  ];
}
export const addArea = (name: string, about = name, beside?: string): LabChange => ({ do: "area_add", id: idOf("a", name), name, about, ...(beside ? { beside } : {}) });
export const rename = (id: string, name: string): LabChange => ({ do: "point_change", id, name });
/** Whether the text says more than the name does: the name is not only the short form of it. */
const saysMore = (p: Pick<LabPoint, "name" | "text">): boolean => !!p.text && p.text !== p.name && said(p.text).name !== p.name;
/** A decision as the one text it is to a person: all it says, its name in the first line where that is not said in it. */
export const thoughtOf = (p: Pick<LabPoint, "name" | "text">): string => (saysMore(p) ? `${p.name}\n${p.text}` : p.text || p.name);
/** That text as the daemon keeps it. The first line is the name; one too long for a name stands whole before the rest. */
export function kept(typed: string, most = NAME): { name: string; text: string } {
  const [first = "", ...more] = typed.trim().split("\n");
  const { name, text } = said(first, most);
  const rest = more.join(" ").replace(/\s+/g, " ").trim();
  return { name, text: [text, rest].filter(Boolean).join(" ") || name };
}
/** New words for a decision, in place of all it said: what is not in them is gone. Null when they are the old ones. */
export function reword(p: Pick<LabPoint, "id" | "name" | "text" | "open">, typed: string): LabChange | null {
  const { name, text } = kept(typed);
  if (!name || (name === p.name && text === (p.text || p.name))) return null;
  // who says what it is has decided it
  return { do: "point_change", id: p.id, ...(p.open ? { open: false } : {}), ...(name === p.name ? {} : { name }), ...(text === p.text ? {} : { text }) };
}
/** An area as the one text it is to a person: its name, and what it is about where that says more. */
export const areaWords = (a: Pick<LabArea, "name" | "about">): string => (a.about && a.about !== a.name ? `${a.name}\n${a.about}` : a.name);
export function rewordArea(a: Pick<LabArea, "id" | "name" | "about">, typed: string): LabChange | null {
  const { name, text } = kept(typed, AREA_NAME);
  if (!name || (name === a.name && text === (a.about || a.name))) return null;
  return { do: "area_change", id: a.id, ...(name === a.name ? {} : { name }), ...(text === a.about ? {} : { about: text }) };
}
/** Letters of a thought that stands whole on the map, though its name had to be cut. */
const WHOLE = 90;
export const nameOnMap = (p: Pick<LabPoint, "name" | "text">): string => (p.name.endsWith("…") && p.text.length <= WHOLE && !saysMore(p) ? p.text : p.name);
/** The person looked at it: it still holds, whatever changed under it. */
export const hold = (id: string): LabChange => ({ do: "hold", id });
export const renameArea = (id: string, name: string): LabChange => ({ do: "area_change", id, name });
export const move = (id: string, area: string, under?: string): LabChange => ({ do: "point_move", id, area, ...(under ? { under } : {}) });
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
