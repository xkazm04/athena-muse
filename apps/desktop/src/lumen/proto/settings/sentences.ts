// The page in words: which sentences there are, and what stands in the place of a word that can be changed. A sentence
// is one message with slots, so each language orders it as it needs; a slot has the name of the control behind it.

import type { MessageKey } from "../../locale/en";
import { t } from "../../locale/t";
import { maybe } from "./controls";
import type { Control, Group } from "./model";

export interface Line {
  /** Its message, by the last part of its name. */
  id: string;
  group: Group;
}

type Look = (id: string) => Control | undefined;
const raw = (c: Control | undefined) => (c?.raw ?? "").replace(/"/g, "");

/** The sentences in order. One that can read in two ways chooses by how things stand. */
const LINES: readonly [Group, string | ((of: Look) => string)][] = [
  ["mind", (of) => (raw(of("engine")).startsWith("scripted") ? "engine.sim" : "engine")],
  ["mind", "local"],
  ["mind", "keys"],
  ["mind", "plans"],
  ["mind", "spend"],
  ["manner", (of) => (raw(of("name")) ? "name" : "name.none")],
  ["manner", "style"],
  ["manner", (of) => (raw(of("checkins")) === "off" || !of("partner_quiet_from") ? "checkins" : "checkins.quiet")],
  ["manner", "voice"],
  ["manner", "tells"],
  ["manner", (of) => (raw(of("questions_first")) === "false" ? "asks.none" : "asks")],
  ["reach", "accounts"],
  ["reach", "links"],
  ["reach", "people"],
  ["reach", "web"],
  ["reach", "devices"],
  ["work", "portfolio"],
  ["work", "night"],
  ["work", "awake"],
  ["work", "runs"],
  ["work", "pages"],
  ["work", "pictures"],
  ["work", "lab"],
  ["look", "look"],
  ["look", "letters"],
  ["look", "effects"],
  ["look", "form"],
  ["keeps", (of) => (raw(of("retention")) ? "retention" : "retention.all")],
  ["keeps", "folder"],
  ["keeps", "needs"],
  ["keeps", "export"],
];

export const linesOf = (of: Look): Line[] => LINES.map(([group, id]) => ({ group, id: typeof id === "string" ? id : id(of) }));

export type Piece = string | { slot: string };

/** A sentence as its words and its slots, in the order of the language that is read. */
export const piecesOf = (id: string): Piece[] =>
  t(`pp.settings.w.${id}` as MessageKey)
    .split(/(\{\w+\})/)
    .filter(Boolean)
    .map((p) => (p.startsWith("{") ? { slot: p.slice(1, -1) } : p));

/** How a control reads inside a sentence. */
export function phrase(c: Control): string {
  const of = (value: string) => maybe(`pp.settings.v.${c.id}.${value}`);
  switch (c.id) {
    case "name":
    case "links":
      return (raw(c) ? c.value : of("none")) ?? "";
    case "people":
      return (raw(c) === "0" ? of("none") : raw(c) ? t("settings.data.projects", { n: Number(raw(c)) }) : c.value) ?? t("pp.settings.kind.unknown");
    case "retention":
      return (raw(c) ? c.value : of("all")) ?? "";
    case "folder":
      return of(raw(c) ? "here" : "nowhere") ?? "";
  }
  return maybe(`pp.settings.v.${c.id}`) ?? of(raw(c).split(" ")[0]!) ?? c.value ?? t("pp.settings.kind.unknown");
}

/** A choice of a control as it would read there. */
export const phraseOf = (c: Control, value: string, label: string) => maybe(`pp.settings.v.${c.id}.${value}`) ?? label;
