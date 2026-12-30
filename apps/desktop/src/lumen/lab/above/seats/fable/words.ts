// Every word this view shows or reads aloud. English only; a sentence with a number in it is a function of the number.

import type { AboveState, ImpactHow } from "../../design";

const n = (count: number, one: string, many: string): string => `${count.toLocaleString("en")} ${count === 1 ? one : many}`;
const list = (names: readonly string[], most = 3): string => {
  const shown = names.slice(0, most);
  const rest = names.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} and ${rest} more`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}` : (shown[0] ?? "");
};

export const W = {
  view: "The design from above",
  back: "Back to the map",
  whole: "The whole design",
  find: "Find a place",
  ties: "What rests on what",
  send: "Say it",
  here: "you are here",
  fresh: "new",
  goThere: "Go there on the map",
  openHere: "Open it here",
  up: "One level up",
  unpick: "Let go of all",
  take: "Take it",
  leave: "Leave it",
  out: "Leave these out",
  backIn: "Put these back",
  youSaid: "You said",
  asks: "She asks",
  keys: "Arrows move, Space picks, Enter goes there, O opens, Esc back",
  keysImpact: "Arrows move, C next clash, X leaves one out, Enter goes there",
  state: { kept: "decided", draft: "proposed", open: "waits for you", empty: "not written" } satisfies Record<AboveState, string>,
  how: { clash: "clash", changes: "change", again: "look again", helps: "it helps" } satisfies Record<ImpactHow, string>,
  howFull: { clash: "Clashes", changes: "Has to change", again: "Look at it again", helps: "It helps" } satisfies Record<ImpactHow, string>,

  places: (count: number) => n(count, "place", "places"),
  more: (count: number) => `and ${count.toLocaleString("en")} more`,
  under: (count: number) => `${n(count, "place", "places")} under it`,
  summary: (places: number, open: number, empty: number) => [n(places, "place", "places"), open ? `${open.toLocaleString("en")} wait for you` : "", empty ? `${empty.toLocaleString("en")} not written yet` : ""].filter(Boolean).join(", "),
  reach: (hits: number, places: number, areas: number, of: number, added: number) =>
    `It touches ${hits.toLocaleString("en")} of ${n(places, "place", "places")} in ${areas} of ${n(of, "area", "areas")}${added ? ` and adds ${added}` : ""}.`,
  count: (how: ImpactHow, count: number) => `${count} ${{ clash: count === 1 ? "clash" : "clashes", changes: count === 1 ? "change" : "changes", again: "to look at again", helps: count === 1 ? "it helps" : "it helps" }[how]}`,
  added: (count: number) => `${count} new`,
  takeWithout: (count: number) => `Take it without ${count}`,
  found: (count: number) => (count ? n(count, "place fits", "places fit") : "Nothing fits"),
  about: (names: readonly string[]) => `About ${list(names)}`,
  sayAbout: (names: readonly string[]) => `Say something about ${list(names, 2)}`,
  sayNew: "Say what is new, or press places and say something about them",
  sayAnswer: "Answer her, or say what should be different",
  restsOn: (names: readonly string[]) => `Rests on ${list(names, 4)}.`,
  carries: (names: readonly string[]) => `${list(names, 4)} ${names.length === 1 ? "rests" : "rest"} on it.`,
  inside: (path: readonly string[]) => path.join(" \u203a "),
  speaks: (nth: number) => `She speaks of it, ${nth}.`,
  hitsIn: (by: Record<ImpactHow, number>) =>
    (["clash", "changes", "again", "helps"] as const)
      .filter((h) => by[h])
      .map((h) => W.count(h, by[h]))
      .join(", "),
  /** What a screen reader says of one place. */
  row: (o: { name: string; state: AboveState; under: number; path: readonly string[]; here: boolean; fresh: boolean; how?: ImpactHow; why?: string; out: boolean }) =>
    [
      o.name,
      o.path.length ? `in ${o.path.join(", ")}` : "",
      o.fresh ? W.fresh : W.state[o.state],
      o.under ? W.under(o.under) : "",
      o.here ? W.here : "",
      o.how ? `${W.howFull[o.how]}: ${o.why ?? ""}` : "",
      o.out ? "left out" : "",
    ]
      .filter(Boolean)
      .join(". "),
};
