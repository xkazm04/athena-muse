// How the trusted frame shows the trust a schedule asks for (`site_trust`, LIFECYCLE.md, 5): the site,
// the page it reads and the schedule that wants it, by name.

import type { Card } from "../../lib/contract";
import { t } from "../locale/t";
import type { CardView } from "../shell/types";

const str = (v: unknown) => (typeof v === "string" ? v : "");

export function describeTrustCard(card: Card): CardView {
  const a = card.args;
  return {
    fields: [
      [t("standing.card.site"), str(a.origin)],
      // a page that moved: where it was, beside where it is now
      ...(str(a.was) ? [[t("standing.card.was"), str(a.was)] as [string, string]] : []),
      [t("standing.card.page"), str(a.url)],
      [t("standing.card.schedule"), str(a.schedule)],
    ],
  };
}
