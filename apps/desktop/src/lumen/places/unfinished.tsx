// The build-ups that stopped before their signature and belong to no project yet: the sentence, how far
// it got and when it was touched, on Home and on every project's page. Opening one goes on where it
// stood; discarding one is a hold, the app's way of asking for a loss. A growth of a project, and a
// folder's onboarding, belong to their project's Build-up phase instead.

import { useState, type ReactNode } from "react";
import * as api from "../../lib/api";
import type { BuildUp } from "../../lib/contract";
import { reasonOf, useMain } from "../../main/store";
import { counts } from "../journey/Ask";
import { resetSession, useSession } from "../journey/session";
import { t } from "../locale/t";
import { since, useRead } from "./load";
import { Hold, Refusal } from "./parts";

export interface Unfinished {
  items: BuildUp[];
  /** Why the list could not be read, or why one could not be discarded, in the daemon's words. */
  problem: string;
  busy: string;
  discard: (id: string) => Promise<void>;
}

/** The daemon lists the build-ups not signed, newest first; these are the ones with no project yet. It is
 *  read each time the place is shown, and again when the projects change and after a discard. */
export function useUnfinished(): Unfinished {
  const spaces = useMain((s) => s.spaces);
  const [busy, setBusy] = useState("");
  const [refused, setRefused] = useState("");
  const [load, reload, stale] = useRead<BuildUp[]>(
    () => Promise.resolve().then(() => api.buildUps()).then((l) => l ?? []),
    `buildups ${spaces.map((s) => s.id).join(" ")}`,
    t("places.unfinished.problem"),
  );
  const discard = async (id: string) => {
    setBusy(id);
    setRefused("");
    try {
      await api.abandonBuildUp(id);
      // the stage must not show a discarded one from what it still holds (the browser's Back)
      if (useSession.getState().id === id) resetSession();
    } catch (e) {
      setRefused(reasonOf(e, t("journey.discard.problem")));
    }
    reload();
    setBusy("");
  };
  const items = load.state === "ready" ? load.data.filter((b) => !b.grows && !b.space_id && b.state !== "signed") : [];
  return { items, problem: refused || (load.state === "problem" ? load.reason : stale), busy, discard };
}

/** How far one got, in a few words. */
export function howFar(b: BuildUp): string {
  if (b.stopped) return t("places.unfinished.stopped");
  if (!b.plan) return t("places.unfinished.reading");
  if (b.state === "ready") return t("places.unfinished.ready");
  const { answered, total } = counts(b);
  return t("places.unfinished.answered", { n: answered, total });
}

/** One row of the list, as a child of the list it stands in (so a fitted list counts it). */
export function UnfinishedRow({ b, list }: { b: BuildUp; list: Unfinished }) {
  return (
    <div className="lm-pl-unf" role="group" aria-label={b.sentence}>
      <button type="button" className="lm-row lm-pl-unf__open" data-ref={b.sentence} onClick={() => useMain.getState().navigate({ view: "buildup", id: b.id })}>
        <b dir="auto" title={b.sentence}>
          {b.sentence}
        </b>
        <small>
          {howFar(b)} · {since(b.updated)}
        </small>
      </button>
      <Hold label={t("journey.discard.hold")} disabled={list.busy === b.id} onDone={() => list.discard(b.id)} />
    </div>
  );
}

/** What goes with a discard, said once under the rows, and a refusal. */
export function UnfinishedWords({ list, children }: { list: Unfinished; children?: ReactNode }) {
  return (
    <>
      {list.items.length ? <p className="lm-pl-meta">{t("places.unfinished.goes")}</p> : null}
      <Refusal text={list.problem} />
      {children}
    </>
  );
}
