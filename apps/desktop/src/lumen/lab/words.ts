// What Think lab says about a lab in the reader's language: what she is on, what a round changed, what
// belongs to a point, and a mark in words for whoever does not see it. Names are the design's own.

import type { Lab, LabChange, LabChanged, LabDoing, LabHeld, LabRound, LabTool, LabToolName, LabTrouble, LabWhat } from "../../lib/contract";
import { andList } from "../locale/format";
import { said } from "../locale/said";
import { isolated, t, type MessageKey } from "../locale/t";
import { areaOf, ideaOf, nameOf, pointOf, tiesOf, type Marks } from "./model";

/** Names past this many are counted: a line is read in one look. */
const NAMED = 3;

/** Names in a sentence: all of them while they are few, else the first ones and how many others. */
export function namesOf(names: readonly string[], most = NAMED): string {
  if (names.length <= most) return andList(names.map(isolated));
  const first = Math.max(1, most - 1);
  return andList([...names.slice(0, first).map(isolated), t("lab.ties.others", { n: names.length - first })]);
}
const named = (lab: Lab, ids: readonly string[]) => ids.flatMap((id) => nameOf(lab, id) ?? []);

/** What she is on, in a sentence. */
export function doingWords(lab: Lab, d: LabDoing): string {
  const about = d.about;
  switch (d.what) {
    case "asks":
      return t(lab.areas.length ? "lab.doing.asks" : "lab.doing.first");
    case "drafts":
      return about ? t("lab.doing.drafts.about", { about }) : t("lab.doing.drafts");
    case "words":
      return t("lab.doing.words");
    case "lookup":
      return about ? t("lab.doing.lookup.about", { about }) : t("lab.doing.lookup");
    case "picture":
      return about ? t("lab.doing.picture.about", { about }) : t("lab.doing.picture");
  }
}

/** Why something did not work, why nothing is prepared, and why a tool is off: the daemon's reasons. */
export const troubleWords = (trouble: LabTrouble): string => said(trouble.reason, trouble.reason_code);
export const heldWords = (held: LabHeld): string => said(held.reason, held.reason_code);
export const offWords = (name: LabToolName, tool: LabTool): string => (tool.why ? said(tool.why, tool.why_code) : t(name === "pictures" ? "lab.off.pictures" : "lab.off.search"));

/** A point's marks, heard after its name. */
export function stateWords(lab: Lab, id: string, marks: Marks, offered: boolean): string[] {
  const out: string[] = [];
  if (marks.drafts.has(id)) out.push(t("lab.is.draft"));
  const against = marks.clash.get(id);
  if (against) out.push(t("lab.is.clash", { names: namesOf(named(lab, against)) }));
  if (marks.lit.has(id)) out.push(t("lab.is.lit"));
  if (marks.asked.has(id)) out.push(t(offered ? "lab.is.offered" : "lab.is.asked"));
  return out;
}

/** What belongs to the point or idea pointed at, in sentences about "it" (it is the one lit under the
 *  pointer), each with at most `most` names; empty when nothing does. */
export function tiesWords(lab: Lab, id: string, most = NAMED): string[] {
  const idea = ideaOf(lab, id);
  if (idea) {
    const changed = named(lab, idea.touches);
    if (changed.length) return [t("lab.ties.changes", { names: namesOf(changed, most) })];
    const added = idea.changes.flatMap((c) => (c.do === "point_add" || c.do === "area_add" ? [c.name] : []));
    return added.length ? [t("lab.ties.adds", { names: namesOf(added, most) })] : [];
  }
  if (!pointOf(lab, id)) return [];
  const { on, by } = tiesOf(lab, id);
  const against = lab.clashes.flatMap((c) => (c.a === id ? [c.b] : c.b === id ? [c.a] : []));
  const out: string[] = [];
  if (against.length) out.push(t("lab.ties.clash", { names: namesOf(named(lab, against), most) }));
  if (on.length) out.push(t("lab.ties.on", { names: namesOf(named(lab, on.map((l) => l.on)), most) }));
  if (by.length) out.push(t("lab.ties.by", { n: by.length, names: namesOf(named(lab, by.map((l) => l.point)), most) }));
  return out;
}

const WHAT: Record<LabWhat, MessageKey> = {
  new: "lab.round.new",
  changed: "lab.round.changed",
  kept: "lab.round.kept",
  out: "lab.round.out",
  clash: "lab.round.clash",
  shaken: "lab.round.shaken",
};
const ORDER: readonly LabWhat[] = ["clash", "new", "changed", "shaken", "kept", "out"];

/** What a step back did, in its own words: nothing in it is new. */
const BACK: Partial<Record<LabWhat, MessageKey>> = { new: "lab.back.new", changed: "lab.back.changed", out: "lab.back.out" };

/** What a round changed, with names: one line, heard once after it. `before`, the lab it was made on, still
 *  names what the round took away for good and says what a shaken point rested on. "" when that is not known. */
export function roundWords(lab: Lab, { changed, source }: { changed: readonly LabChanged[]; source: LabRound["source"] }, before?: Lab): string {
  const name = (id: string) => nameOf(lab, id) ?? (before && nameOf(before, id)) ?? [];
  const lines = ORDER.flatMap((what) => {
    const ids = changed.filter((c) => c.what === what).map((c) => c.id);
    const names = ids.flatMap(name);
    if (!names.length) return [];
    if (what === "shaken" && before) {
      const gone = new Set(changed.filter((c) => c.what === "out").map((c) => c.id));
      const on = [...new Set(before.links.filter((l) => ids.includes(l.point) && gone.has(l.on)).map((l) => l.on))].flatMap(name);
      if (on.length) return [t("lab.round.shaken.on", { n: names.length, names: namesOf(names), on: namesOf(on) })];
    }
    return [t((source === "undo" && BACK[what]) || WHAT[what], { names: namesOf(names) })];
  });
  // the order and the look have no name of their own: seen by comparing, so only with the lab before it
  if (before && (!before.order !== !lab.order || (!lines.length && JSON.stringify(before.order) !== JSON.stringify(lab.order)))) lines.push(t(lab.order ? "lab.round.order" : "lab.round.order.back"));
  if (before && before.look !== lab.look) lines.push(t(lab.look ? "lab.round.look" : "lab.round.look.back"));
  return lines.length ? lines.join(" ") : before ? t("lab.round.none") : "";
}

/** What she looked up because the person asked, before what she says of it. */
export const lookedWords = (round: LabRound): string => (round.looked_up ? t("lab.told.looked", { what: round.looked_up }) : "");

/** What the person did in a round, in a sentence that names it. */
export function didWords(round: LabRound, back?: LabRound): string {
  if (round.source === "undo") {
    const what = back?.answer ?? back?.idea ?? back?.said;
    return what ? t("lab.told.undo", { what }) : t("lab.told.undone");
  }
  if (round.source === "words" && round.said) return t("lab.told.words", { said: round.said });
  if (round.idea) return t(round.taken ? "lab.told.idea" : "lab.told.idea.no", { idea: round.idea });
  if (round.source === "keep") return t(round.changed.some((c) => c.what === "kept") ? "lab.told.keep" : "lab.told.leave");
  if (round.answer) return t("lab.told.answer", { answer: round.answer });
  return round.ask ? t("lab.told.away", { ask: round.ask }) : "";
}

/** One change of an idea, as what it would do. A change no person would see on its own (its why, its group)
 *  is said as the thing it changes. */
export function wouldWords(lab: Lab, all: readonly LabChange[], c: LabChange): string | null {
  // a change may name something an earlier change of the same idea adds
  const name = (id: string) => nameOf(lab, id) ?? all.flatMap((x) => ((x.do === "point_add" || x.do === "area_add") && x.id === id ? [x.name] : []))[0] ?? "";
  switch (c.do) {
    case "point_add":
      return t("lab.would.add", { name: c.name, area: areaOf(lab, c.area)?.name ?? name(c.area) });
    case "area_add":
      return t("lab.would.area", { name: c.name });
    case "point_change":
    case "area_change":
      return t("lab.would.change", { name: name(c.id) });
    case "point_move":
      return t("lab.would.move", { name: name(c.id), area: name(c.area) });
    case "point_out":
    case "area_out":
      return t("lab.would.out", { name: name(c.id) });
    case "clash":
      return t("lab.would.clash", { a: name(c.a), b: name(c.b) });
    case "link":
      return t("lab.would.link", { name: name(c.point), on: name(c.on) });
    default:
      return null;
  }
}
