// What Think lab says about a lab in the reader's language: what she is on, what a round changed, what
// belongs to a point, and a mark in words for whoever does not see it. Names are the design's own.

import type { Lab, LabChange, LabChanged, LabDoing, LabWhat } from "../../lib/contract";
import { andList } from "../locale/format";
import { t, type MessageKey } from "../locale/t";
import { areaOf, ideaOf, nameOf, pointOf, tiesOf, type Marks } from "./model";

/** Names past this many are counted: a line is read in one look. */
const NAMED = 3;

/** Names in a sentence: all of them while they are few, else the first ones and how many others. */
export function namesOf(names: readonly string[], most = NAMED): string {
  if (names.length <= most) return andList(names);
  const said = Math.max(1, most - 1);
  return andList([...names.slice(0, said), t("lab.ties.others", { n: names.length - said })]);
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

/** What a round changed, with names: one line, heard once after it. */
export function roundWords(lab: Lab, changed: readonly LabChanged[]): string {
  const said = ORDER.flatMap((what) => {
    const names = named(lab, changed.filter((c) => c.what === what).map((c) => c.id));
    return names.length ? [t(WHAT[what], { names: namesOf(names) })] : [];
  });
  return said.length ? said.join(" ") : t("lab.round.none");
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
