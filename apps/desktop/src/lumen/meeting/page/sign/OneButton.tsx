// "One button": it hangs from the line under her sentence and fills while it is held.

import { t } from "../../../locale/t";
import { Mark } from "../marks";
import { Pill, Under } from "./Hold";
import type { Face } from "./registry";

export function OneButton({ deck, meeting }: Face) {
  const label = t("meet.paper.hold", { engine: deck.engine });
  return (
    <>
      <i className="lm-mt-sign__thread" aria-hidden="true" />
      {deck.problem ? null : (
        <Pill deck={deck} meeting={meeting} label={label}>
          <Mark id={deck.mark} />
          {label}
        </Pill>
      )}
      <Under deck={deck} meeting={meeting} />
    </>
  );
}
