// The words of the lists behind a number, of taking back, and of what was done by hand.

import { andList } from "../../locale/format";
import { isolated, t } from "../../locale/t";
import type { ListOf } from "./names";

/** Names in quotation marks: three of them, and how many others. */
export const quoted = (names: readonly string[], most = 3): string => {
  const q = (n: string) => `“${isolated(n)}”`;
  return names.length <= most ? andList(names.map(q)) : andList([...names.slice(0, most - 1).map(q), t("lab.names.others", { n: names.length - most + 1 })]);
};
const said = (names: readonly string[]) => ({ n: names.length, names: quoted(names) });

export const titleOf = (which: ListOf, n: number): string => {
  if (typeof which === "object") return which.title;
  switch (which) {
    case "again":
      return t("lab.list.again", { n });
    case "drafts":
      return t("lab.drafts", { n });
    case "open":
      return t("lab.open.n", { n });
    case "loose":
      return t("lab.loose", { n });
    case "ideas":
      return t("lab.list.ideas", { n });
    case "clash":
      return t("lab.list.clash", { n });
  }
};

export const WHY = {
  changed: (names: readonly string[]) => t("lab.list.why.changed", said(names)),
  gone: (names: readonly string[]) => t("lab.list.why.gone", said(names)),
  against: (names: readonly string[]) => t("lab.list.why.against", { names: quoted(names) }),
};

export const BACK = {
  /** The step before the one just taken back, named on the button that takes it back as well. */
  too: (step: string) => (step ? t("lab.back.too", { step }) : t("lab.back.too.none")),
  older: (step: string) => (step ? t("lab.back.older", { step }) : t("lab.back.older.none")),
  /** Another question came to the front: the one before it is not lost. */
  waits: (ask: string) => t("lab.back.waits", { ask: isolated(ask) }),
};

export const HAND = {
  out: (names: readonly string[]) => t("lab.hand.out", { names: quoted(names) }),
  added: (names: readonly string[]) => t("lab.hand.added", { names: quoted(names) }),
  changed: (names: readonly string[]) => t("lab.hand.changed", { names: quoted(names) }),
  holds: (names: readonly string[]) => t("lab.hand.holds", said(names)),
  kept: (names: readonly string[]) => (names.length === 1 ? t("lab.told.keep", { names: quoted(names) }) : t("lab.told.keep.all", { n: names.length })),
  left: (names: readonly string[]) => (names.length === 1 ? t("lab.told.leave", { names: quoted(names) }) : t("lab.told.leave.all", { n: names.length })),
  settled: (pairs: readonly (readonly [string, string])[]) => pairs.map((pair) => t("lab.hand.settled", { names: quoted(pair) })).join(" "),
  back: (names: string) => t("lab.hand.back", { names }),
  /** What was taken back is done once more: a thing taken out is out again, so nothing is said to stand. */
  again: (names: string) => (names ? t("lab.hand.again", { names }) : t("lab.hand.again.none")),
};
