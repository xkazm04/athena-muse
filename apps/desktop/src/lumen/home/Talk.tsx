// Everything the two of them said, over Home: the one conversation outside any project (ADR 0119), whole and going on
// while it is open. What was begun in it and is not kept yet stands beside it, with when it goes.

import { useEffect } from "react";
import { useMain } from "../../main/store";
import { t } from "../locale/t";
import { NeedList } from "../needs/NeedList";
import { useNeeds } from "../needs/store";
import { Refusal } from "../places/parts";
import { useTalk } from "../partner/live";
import { loadTalk, usePartner } from "../partner/store";
import { Thread } from "../partner/Thread";
import { Over } from "./Over";
import { talkRead } from "./store";
import { closeTalk, useWhole } from "./whole";

export function WholeTalk({ onRead }: { /** It was read here: it need not hang from the line any more. */ onRead: () => void }) {
  const open = useWhole((s) => s.open);
  // left open, it is not there when they come back
  useEffect(() => () => void (useMain.getState().route.view === "home" || closeTalk()), []);
  return open ? (
    <Talk
      onClose={() => {
        onRead();
        closeTalk();
      }}
    />
  ) : null;
}

function Talk({ onClose }: { onClose: () => void }) {
  const load = usePartner((s) => s.load);
  const problem = usePartner((s) => s.problem);
  const bare = usePartner((s) => !s.turns.length);
  const talking = useTalk((s) => s.talk !== null);
  const needs = useNeeds((s) => s.needs);
  useEffect(() => talkRead, []);
  return (
    <Over title={t("home.talk.all")} onClose={onClose}>
      <div className="lm-ours" data-beside={needs.length ? "" : undefined}>
        <div className="lm-ours__said">
          {load === "problem" ? (
            <p className="lm-ours__quiet">
              <Refusal text={problem || t("partner.problem")} />
              <button type="button" className="lm-link" onClick={() => void loadTalk()}>
                {t("panel.retry")}
              </button>
            </p>
          ) : null}
          {bare && !talking && load !== "ready" ? load === "problem" ? null : <p className="lm-ours__quiet">{t("partner.reading")}</p> : <Thread />}
        </div>
        {needs.length ? (
          <aside aria-label={t("once.list")}>
            <h3>{t("once.list")}</h3>
            <NeedList needs={needs} />
          </aside>
        ) : null}
      </div>
    </Over>
  );
}
