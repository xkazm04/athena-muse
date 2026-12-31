// What the daemon tells once by an event, as a notice: a plan or a budget, what a schedule found, a paper that waits for
// the signature. Away from the window the system tells the same (lib/notify.ts).

import type { AppEvent } from "../../lib/contract";
import type { Route } from "../../main/route";
import { useMain } from "../../main/store";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { tell } from "./store";

const go = (route: Route) => () => useMain.getState().navigate(route);
/** A repeat of an event is news again. */
let n = 0;

export function tellEvent(e: AppEvent): void {
  if (e.type === "usage" && e.notice?.words) {
    const { source, kind, words, words_code } = e.notice;
    const monitoring: Route = { view: "monitoring" };
    tell({
      id: `usage ${kind} ${source}`,
      about: `${++n}`,
      kind: "news",
      urgency: "soon",
      words: () => said(words, words_code),
      acts: [{ label: () => t("notices.see"), run: go(monitoring) }],
    });
  } else if (e.type === "routine" && e.finds?.words) {
    const { space_id: id, name, words, words_code } = e.finds;
    tell({
      id: `finds ${id} ${name}`,
      about: `${++n}`,
      kind: "news",
      urgency: "soon",
      words: () => said(words, words_code),
      acts: [{ label: () => t("notices.project"), run: go({ view: "project", id }) }],
      // its own page has a row for it
      there: (r) => (r.view === "project" || r.view === "lumen") && r.id === id,
    });
  } else if (e.type === "buildup_changed" && e.waits && e.buildup_id) {
    const id = e.buildup_id;
    tell({
      id: `paper ${id}`,
      kind: "asks",
      urgency: "soon",
      words: () => t("interview.ready"),
      acts: [{ label: () => t("notices.read"), run: go({ view: "buildup", id }) }],
      there: (r) => r.view === "buildup" && r.id === id,
    });
  }
}
