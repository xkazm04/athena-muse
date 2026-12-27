// What is under way while they talk, in the free corner beside the labels (talk/work.ts). The picture above these
// words is the stage's; here it says what it is and how far she is. A touch goes there at once: whatever has not
// been asked by then stays in Settings.

import { t } from "../../locale/t";
import { dirFor, ownDir, useLast, useView, type Part } from "./part";

export function Corner({ view, meeting }: Part) {
  const work = useView(view, (v) => (v.lay.corner.wide ? v.work : null));
  const { last, on } = useLast(work?.shown ? work : null);
  const own = ownDir();
  return (
    <div className="lm-mt-work" data-apart="" data-on={on ? "" : undefined} data-at={last?.at}>
      <button type="button" disabled={!on} onClick={() => meeting?.leave()}>
        <span className="lm-mt-work__what" dir={dirFor(last?.title) ?? own}>
          {last?.title}
        </span>
        <span className="lm-mt-work__says" dir={own}>
          <span>{last?.says}</span>
          <span>{t("meet.work.open")}</span>
        </span>
      </button>
      <p className="lm-mt-sr" role="status">
        {on ? last?.says : ""}
      </p>
    </div>
  );
}
