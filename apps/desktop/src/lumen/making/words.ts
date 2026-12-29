// What she says while somebody is being made (ADR 0192): her last answer and what she asks after it, both from the
// daemon as codes, and where the page itself has something to tell, its own words.

import type { Making } from "../../lib/contract";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { idOf, type PlaceId } from "./places";
import { notOf } from "./Pictures";
import type { Whys } from "./whys";

/** What she answered last, if nothing was said since. A question of hers in there is one that was answered. `since`:
 *  only what came after that moment. */
export function answered(m: Making, since = ""): string {
  const last = m.said[m.said.length - 1];
  if (last?.by !== "athena" || last.text_code?.code.startsWith("makings.ask.") || last.at <= since) return "";
  return said(last.text, last.text_code);
}

/** What it costs stands beside what one presses, so it is not in the question too. */
const asked = (m: Making): string => (!m.ask ? "" : m.ask.id === "round" ? t("codes.makings.ask.round") : m.ask.id === "draw" && !m.draws.why ? t("codes.makings.ask.draw") : said(m.ask.text, m.ask.text_code));
const both = (...parts: string[]): string => parts.filter(Boolean).join(" ");

/** All of a round is there, and nobody can live in any of it. */
export function allUnfit(m: Making, n: number, whys: Whys): boolean {
  const round = m.rounds.find((r) => r.n === n);
  return !!round?.pictures.length && round.pictures.every((picture) => notOf({ place: "", key: idOf(picture), picture }, whys));
}

/** `name`: one that was thought of already. */
export function saysAt(place: PlaceId, m: Making, name = ""): string {
  const draws = m.doing?.what === "pictures";
  switch (place) {
    case "talk":
      if (draws && !m.ask) return t("making.say.draws");
      // the question of another place is asked there
      if (m.ask && m.ask.id !== "who" && m.ask.id !== "draw" && !m.ask.field) return both(answered(m), t("making.say.else"));
      return both(answered(m), asked(m)) || t("making.say.else");
    case "pictures":
      if (draws) return m.rounds.some((r) => r.pictures.length) ? both(answered(m), t("making.say.draws.more")) : t("making.say.draws");
      // something was said since: these are still there to be kept, and another round is an offer
      if (m.ask?.id === "draw" && !m.draws.why && m.rounds.some((r) => r.pictures.length)) return both(answered(m), t("making.say.changed"));
      return both(answered(m), asked(m));
    case "alive":
      if (m.card) return name ? t("making.say.woke.name", { name }) : t("making.say.woke");
      if (m.doing?.what === "lids") return t("making.say.second");
      if (m.kept?.lids) return t("making.say.both");
      return m.draws.why ? t(m.chosen.eyes === "lids" ? "making.say.second.open" : "making.say.second.shut") : asked(m);
    case "day":
      return t("making.say.day");
    case "yours":
      return m.step === "done" ? t("making.say.done", { name: m.card?.name ?? "" }) : name ? t("making.say.name", { name }) : t("codes.makings.ask.name");
  }
}
