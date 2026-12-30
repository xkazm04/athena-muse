// What Think lab says about a lab in the reader's language: what she is on, what a round changed, what
// belongs to a point, and a mark in words for whoever does not see it. Names are the design's own.

import type { Lab, LabChange, LabDoing, LabHeld, LabRound, LabTool, LabToolName, LabTrouble, LabWhat } from "../../lib/contract";
import { andList } from "../locale/format";
import { said } from "../locale/said";
import { isolated, t, type MessageKey } from "../locale/t";
import { areaOf, ideaOf, nameOf, pointOf, tiesOf, type Marks } from "./model";
import { HAND, quoted } from "./views/names.words";

/** Names past this many are counted: a line is read in one look. */
const NAMED = 3;

/** Names in a sentence: all of them while they are few, else the first ones and how many others. */
export function namesOf(names: readonly string[], most = NAMED): string {
  if (names.length <= most) return andList(names.map(isolated));
  const first = Math.max(1, most - 1);
  return andList([...names.slice(0, first).map(isolated), t("lab.ties.others", { n: names.length - first })]);
}
const named = (lab: Lab, ids: readonly string[]) => ids.flatMap((id) => nameOf(lab, id) ?? []);

/** "Take out", with how many rest on it, right on it and in the end. */
export const takeOutWords = (near: number, all: number): string => t(!near ? "lab.map.out" : all > near ? "lab.map.out.far" : "lab.map.out.near", { n: near, all });

/** What she is on, in a sentence. `talks`: what she writes is no question but her next turn. */
export function doingWords(lab: Lab, d: LabDoing, talks = false): string {
  const about = d.about;
  switch (d.what) {
    case "asks":
      return t(talks ? "lab.doing.answer" : lab.areas.length || lab.asks.length ? "lab.doing.asks" : "lab.doing.first");
    case "drafts":
      return about ? t("lab.doing.drafts.about", { about }) : t("lab.doing.drafts");
    case "words":
      return t("lab.doing.words");
    case "map":
      return t("lab.doing.map");
    case "sheet":
      return t("lab.doing.sheet");
    case "beside":
      return t("lab.doing.beside");
    case "reach":
      return t("lab.doing.reach");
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

const pairIs = (e: { a: string; b: string }, c: { a: string; b: string }): boolean => (e.a === c.a && e.b === c.b) || (e.a === c.b && e.b === c.a);

/** What a round changed, with names: one line, heard once after it. `before`, the lab it was made on, still
 *  names what the round took away for good and says what a shaken point rested on. "" when that is not known. */
export function roundWords(lab: Lab, { changed, source, ended = [] }: Pick<LabRound, "changed" | "source" | "ended">, before?: Lab): string {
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
  // a clash that is gone is news: it was the one thing in the design that could not stay
  const settled = (before?.clashes ?? []).filter((c) => !lab.clashes.some((d) => d.id === c.id) && !ended.some((e) => pairIs(e, c)));
  const over = settled.flatMap((c): [string, string][] => {
    const [a, b] = [name(c.a), name(c.b)];
    return typeof a === "string" && typeof b === "string" ? [[a, b]] : [];
  });
  for (const e of ended) {
    const pair = [name(e.a), name(e.b)].flat();
    // what settled it is hers to say, and stands under the names it is about
    if (pair.length === 2) lines.push([HAND.settled([[pair[0]!, pair[1]!]]), source === "undo" ? "" : e.why].filter(Boolean).join(" "));
  }
  if (over.length) lines.push(HAND.settled(over));
  return lines.length ? lines.join(" ") : before ? t("lab.round.none") : "";
}

/** What the person's words brought to the map after her answer; "" when there is nothing to say of it. */
export function putWords(lab: Lab, round: LabRound, before?: Lab): string {
  const dropped = round.dropped ? t("lab.dropped", { n: round.dropped }) : "";
  // asked first, she offers it: it is on the map once they say yes
  const what = round.changed.length || round.ended?.length ? t("lab.put", { what: roundWords(lab, round, before) }) : lab.offer ? t("lab.offer.ready", { n: lab.offer.parts.length }) : "";
  return [what, dropped].filter(Boolean).join(" ");
}

/** What she looked up because the person asked, before what she says of it. */
export const lookedWords = (round: LabRound): string => (round.looked_up ? t("lab.told.looked", { what: round.looked_up }) : "");

/** What a round of changes by hand did, by name. */
function handWords(lab: Lab, round: LabRound, before?: Lab): string {
  const of = (what: LabWhat) => round.changed.filter((c) => c.what === what).flatMap((c) => nameOf(lab, c.id) ?? (before && nameOf(before, c.id)) ?? []);
  const [out, added, changed, holds] = [of("out"), of("new"), of("changed"), of("kept")];
  return out.length ? HAND.out(out) : added.length ? HAND.added(added) : changed.length ? HAND.changed(changed) : holds.length ? HAND.holds(holds) : t("lab.hand.tied");
}

/** At most `most` letters, cut between words, with a sign that it was cut. */
export const shortened = (text: string, most = 60): string => (text.length > most ? `${text.slice(0, most - 1).replace(/\s+\S*$/, "").trimEnd()}…` : text);

/** Letters of a step's name on a button. */
const STEP = 34;
/** A step by what it was about, short enough for the button that takes it back. */
export function stepName(lab: Lab, round: LabRound): string {
  const names = round.changed.filter((c) => c.what !== "shaken").flatMap((c) => nameOf(lab, c.id) ?? []);
  const what = round.answer ?? round.idea ?? round.said ?? names[0] ?? round.ask ?? "";
  return what ? quoted([shortened(what, STEP)]) : "";
}

/** What the person did in a round, in a sentence that names it. */
export function didWords(lab: Lab, round: LabRound, back?: LabRound, before?: Lab): string {
  if (round.source === "undo" || round.source === "again") {
    const names = back && !back.answer ? back.changed.filter((c) => c.what !== "shaken").flatMap((c) => nameOf(lab, c.id) ?? (before && nameOf(before, c.id)) ?? []) : [];
    const what = back?.answer ?? back?.idea ?? back?.said;
    if (round.source === "again") return what ? HAND.again(quoted([what])) : names.length ? HAND.again(quoted(names)) : HAND.again("");
    return what ? t("lab.told.undo", { what }) : names.length ? HAND.back(quoted(names)) : t("lab.told.undone");
  }
  if (round.source === "offer") return [round.took ? t("lab.told.took", { n: round.took }) : "", round.left ? t("lab.told.left", { n: round.left }) : ""].filter(Boolean).join(" ");
  if (round.source === "words" && round.said) return t("lab.told.words", { said: round.said });
  if (round.idea) return t(round.taken ? "lab.told.idea" : "lab.told.idea.no", { idea: round.idea });
  if (round.source === "hand") return handWords(lab, round, before);
  if (round.source === "keep") {
    const of = (what: LabWhat) => round.changed.filter((c) => c.what === what).flatMap((c) => (pointOf(lab, c.id) ?? (before && pointOf(before, c.id)))?.name ?? []);
    const kept = of("kept");
    return kept.length ? HAND.kept(kept) : HAND.left(of("out"));
  }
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
