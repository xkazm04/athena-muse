// What she did while she answered, one step in words: the same in the thread on Home and in a day on Athena's page.

import type { LivePart } from "../../athena/store";
import { t } from "../locale/t";

export function stepOf(p: LivePart, label: (cardId: string) => string | undefined): string {
  switch (p.kind) {
    case "text":
      return t("places.step.wrote");
    case "tool":
      return p.label;
    case "card": {
      const what = label(p.id);
      return what ? t("places.step.card.what", { what }) : t("places.step.card");
    }
    case "blocks":
      return t("places.step.parts", { n: p.shown.blocks.length });
    default:
      return t("places.step.unknown");
  }
}
