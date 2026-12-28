// One quiet line in the bar when a newer Athena is out: its words open the release's page in the person's browser,
// and the cross puts it away for that version. It announces nothing and never takes the focus.

import { useEffect } from "react";
import { openExternal } from "../../lib/windows";
import { t } from "../locale/t";
import { Icon } from "./parts";
import { followUpdates, putAway, useUpdates } from "./updates";

export function UpdateLine() {
  const found = useUpdates((s) => s.value);
  const away = useUpdates((s) => s.away);
  useEffect(followUpdates, []);
  if (found?.state !== "newer" || !found.latest || !found.url || found.latest === away) return null;
  const { latest, url } = found;
  return (
    <span className="lm-chip lm-update">
      <button type="button" title={t("update.open")} onClick={() => void openExternal(url)}>
        {t("update.out", { version: latest })}
      </button>
      <button type="button" className="lm-x" aria-label={t("update.away", { version: latest })} title={t("update.away", { version: latest })} onClick={() => putAway(latest)}>
        {Icon.x}
      </button>
    </span>
  );
}
