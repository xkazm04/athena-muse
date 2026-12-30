// What an answer would do, and what it did, in sentences that name what they are about: each name is the way there.

import { comma } from "../../locale/format";
import { t, type MessageKey } from "../../locale/t";
import type { LabChanged, LabEnded, LabWhat } from "../../../lib/contract";
import type { Would } from "../views/would";

export interface Way {
  id: string;
  name: string;
}
/** Words, between them the names one can go to, and names that are said once they are asked for. */
export type Words = readonly (string | Way | { more: readonly Way[] })[];

/** Names said one after the other before the rest is asked for. */
const NAMED = 2;
/** Stands in a sentence of the catalog where its names come. */
const HERE = "\u0001";

type NameOf = (id: string) => string | undefined;
type Say = (sentence: string, ids: readonly string[], most?: number) => void;
function saying(nameOf: NameOf): { out: (Words[number])[]; says: Say } {
  const out: (Words[number])[] = [];
  const says: Say = (sentence, ids, most = NAMED) => {
    const named = ids.flatMap((id) => (nameOf(id) ? [{ id, name: nameOf(id)! }] : []));
    if (!named.length) return;
    // one more than that is said as well: "and 1 more" is no shorter
    const shown = named.length > most + 1 ? named.slice(0, most) : named;
    const [before = "", after = ""] = sentence.split(HERE);
    out.push(before, ...shown.flatMap((n, i) => (i ? [comma(), n] : [n])), ...(shown.length < named.length ? [" ", { more: named.slice(shown.length) }] : []), `${after} `);
  };
  return { out, says };
}

/** Under each answer's round: what is new first, what is to be looked at again last. */
const DID: readonly (readonly [LabWhat, MessageKey])[] = [
  ["new", "lab.round.new"],
  ["changed", "lab.round.changed"],
  ["out", "lab.round.out"],
  ["clash", "lab.round.clash"],
  ["shaken", "lab.round.shaken"],
];
/** With what rests on something it changed or took out and was not looked at since. */
export const shakenBy = (changed: readonly LabChanged[], again: ReadonlyMap<string, readonly string[]>): LabChanged[] => {
  const by = new Set(changed.filter((c) => c.what === "changed" || c.what === "out").map((c) => c.id));
  const said = new Set(changed.filter((c) => c.what === "shaken").map((c) => c.id));
  return [...changed, ...[...again].filter(([id, about]) => !said.has(id) && about.some((x) => by.has(x))).map(([id]) => ({ id, what: "shaken" as const }))];
};
/** What a step did, and which clashes ended with it. `nameOf` also knows what it took out. */
export function didSay(changed: readonly LabChanged[], nameOf: NameOf, ended: readonly LabEnded[] = []): Words {
  const { out, says } = saying(nameOf);
  for (const [what, key] of DID) says(t(key, { names: HERE }), changed.filter((c) => c.what === what).map((c) => c.id));
  // the two that go together again, and what settled it
  for (const e of ended) says(`${t("lab.hand.settled", { names: HERE })} ${e.why}`.trimEnd(), [e.a, e.b]);
  return out.length ? out.filter((x) => x !== "") : [t("lab.says.would.none")];
}

/** `nameOf` says what stands on the map under an id. */
export function wouldSay(would: Would, nameOf: NameOf): Words {
  const { out, says } = saying(nameOf);
  for (const a of would.areas) {
    const n = would.adds.filter((x) => x.area === a.id).length;
    says(n ? t("lab.says.would.area", { name: HERE, n }) : t("lab.says.would.area.bare", { name: HERE }), [a.id]);
  }
  const fresh = new Set(would.areas.map((a) => a.id));
  const adds = would.adds.filter((a) => !fresh.has(a.area)).map((a) => a.id);
  for (const [key, ids] of [["adds", adds], ["changes", [...would.changes.keys()]], ["moves", [...would.moves.keys()]], ["outs", [...would.outs]]] as const) if (ids.length) says(t(`lab.says.would.${key}`, { names: HERE }), ids);
  // the two of a pair are said together, one pair after the other
  for (const c of would.clashes) says(t("lab.says.would.clash", { names: HERE }), [c.a, c.b]);
  if (would.again.length) says(t("lab.says.would.again", { names: HERE }), would.again);
  for (const k of would.also) out.push(`${t(`lab.says.would.${k}`)} `);
  return out.length ? out.filter((x) => x !== "") : [t("lab.says.would.none")];
}
