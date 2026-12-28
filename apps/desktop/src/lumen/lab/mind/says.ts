// What an answer would do, in a sentence that names what it is about: each name is the way there.

import { comma } from "../../locale/format";
import { t } from "../../locale/t";
import type { Would } from "../views/would";

/** Words, and between them the names one can go to. */
export type Words = readonly (string | { id: string; name: string })[];

/** Names said one after the other before the rest is a number. */
const NAMED = 2;
/** Stands in a sentence of the catalog where its names come. */
const HERE = "\u0001";

/** `nameOf` says what stands on the map under an id. */
export function wouldSay(would: Would, nameOf: (id: string) => string | undefined): Words {
  const out: (string | { id: string; name: string })[] = [];
  const says = (sentence: string, ids: readonly string[]) => {
    const named = ids.flatMap((id) => (nameOf(id) ? [{ id, name: nameOf(id)! }] : []));
    // one more than that is said as well: "and 1 more" is no shorter
    const shown = named.length > NAMED + 1 ? named.slice(0, NAMED) : named;
    const [before = "", after = ""] = sentence.split(HERE);
    out.push(before, ...shown.flatMap((n, i) => (i ? [comma(), n] : [n])), shown.length < named.length ? ` ${t("lab.says.more", { n: named.length - shown.length })}` : "", `${after} `);
  };
  for (const a of would.areas) {
    const n = would.adds.filter((x) => x.area === a.id).length;
    says(n ? t("lab.says.would.area", { name: HERE, n }) : t("lab.says.would.area.bare", { name: HERE }), [a.id]);
  }
  const fresh = new Set(would.areas.map((a) => a.id));
  const adds = would.adds.filter((a) => !fresh.has(a.area)).map((a) => a.id);
  for (const [key, ids] of [["adds", adds], ["changes", [...would.changes.keys()]], ["moves", [...would.moves.keys()]], ["outs", [...would.outs]]] as const) if (ids.length) says(t(`lab.says.would.${key}`, { names: HERE }), ids);
  if (would.clashes.length) out.push(`${t("lab.says.would.clashes", { n: would.clashes.length })} `);
  if (would.again.length) out.push(`${t("lab.says.would.again", { n: would.again.length })} `);
  for (const k of would.also) out.push(`${t(`lab.says.would.${k}`)} `);
  return out.length ? out.filter((x) => x !== "") : [t("lab.says.would.none")];
}
