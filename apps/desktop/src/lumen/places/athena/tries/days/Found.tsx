// Finding what was said on any day by its words: over what the days are shown on, since it leads to one of them.

import { t } from "../../../../locale/t";
import { Find, SaidRows, useRows, useTyped } from "../../facts";
import { Waiting } from "../../kit";

/** `field` stands in the head of a panel; `hits` has the panel for itself while there are words. */
export function useFound() {
  const [typed, words, setTyped] = useTyped();
  const found = useRows("", "episode", words, { on: words !== "", everywhere: true, step: 24 });
  return {
    field: <Find value={typed} onChange={setTyped} label={t("athena.talk.find")} />,
    hits: words ? (
      <div className="lm-ath-scroll">
        <Waiting part={found} again={found.again} />
        {found.data && !found.data.rows.length ? <p className="lm-ath-quiet" role="status">{t("athena.talk.find.none")}</p> : null}
        <SaidRows rows={found.data?.rows ?? []} />
      </div>
    ) : null,
  };
}
