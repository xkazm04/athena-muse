// What waits on the person: beads on her line, and the first of it in its own words. It is looked at in the main window;
// not now is all that can be said to it here, and changes nothing outside.

import { useMemo } from "react";
import { openInMain } from "../../lib/windows";
import { kindOf, nameOf, sinceOf } from "../home/words";
import { t } from "../locale/t";
import { useTalk } from "../partner/live";
import { BEADS, notNow, tell, toldOf, useSmall, waitsOf } from "./store";

function useWaits() {
  const view = useSmall((s) => s.view);
  const spaces = useSmall((s) => s.spaces);
  return useMemo(() => waitsOf({ view, spaces }), [view, spaces]);
}

/** Her line under the words, with a bead for each thing that waits. A bead tells its thing, but not over an answer. */
export function Beads() {
  const waits = useWaits();
  const told = useSmall((s) => s.told);
  const answers = useTalk((s) => !!s.talk);
  const now = answers ? undefined : toldOf(waits, told);
  return (
    <div className="lm-small__her" data-waits={waits.length ? "" : undefined} role={waits.length ? "group" : undefined} aria-label={waits.length ? t("home.waits") : undefined}>
      {waits.slice(0, BEADS).map((w) =>
        answers ? (
          <i key={w.key} />
        ) : (
          <button key={w.key} type="button" aria-label={nameOf(w)} title={nameOf(w)} aria-current={now?.key === w.key || undefined} onClick={() => tell(w.key)}>
            <i />
          </button>
        ),
      )}
    </div>
  );
}

export function Waiting() {
  const waits = useWaits();
  const told = useSmall((s) => s.told);
  const thing = toldOf(waits, told);
  if (!thing) return null;
  const { kind, space_id, ref } = thing;
  const beside = [thing.where?.name, sinceOf(thing, Date.now())].filter(Boolean);
  return (
    <div className="lm-small__under">
      <div className="lm-small__wait">
        <small>{kindOf(thing)}</small>
        <p dir="auto">{nameOf(thing)}</p>
        {beside.length ? (
          <small>
            {beside.map((words, i) => (
              <bdi key={i}>{words}</bdi>
            ))}
          </small>
        ) : null}
      </div>
      <div className="lm-small__ways">
        <button type="button" className="lm-small__look" onClick={() => void openInMain({ thing: { kind, space_id, ref } })}>
          {t("small.look")}
        </button>
        <button type="button" onClick={() => notNow(thing)}>
          {t("home.do.later")}
        </button>
      </div>
    </div>
  );
}
