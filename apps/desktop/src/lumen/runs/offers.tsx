// The finished piece's rows that are read live, and what the sheet offers when something of the person's
// stands in its way (ADR 0173): each refusal comes with what they can press, and the hold stays the only
// signature.

import { useContext, useRef, useState } from "react";
import * as api from "../../lib/api";
import type { RunWay } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { said } from "../locale/said";
import { t, type MessageKey } from "../locale/t";
import { useVersions } from "../openwork/data";
import { HowItWas, WhatChanged } from "../openwork/look";
import { ownWords } from "../openwork/versions";
import { useRead } from "../places/load";
import { Fixed } from "../shell/fixed";
import type { OfferContext } from "../shell/types";
import "../openwork/openwork.css";

/** "Version 13 (now: version 12)", read live until the card is signed: the piece itself is the newest one then. */
export function Becomes({ space }: { space: string }) {
  const [load] = useVersions(space);
  const fixed = useContext(Fixed);
  const last = useRef<number | undefined>(undefined);
  if (!fixed && load.state === "ready") last.current = load.data.versions[0]?.n;
  const now = last.current;
  return now ? t("runs.card.becomes.n", { n: now + 1, now }) : t("runs.card.becomes.day");
}

/** Why it did not go in by itself although the person gave their word for that: read before the hold. */
function Waits({ space, run }: { space: string; run: string }) {
  // read once as the card is opened: without an answer the card stands as it was filed
  const [load] = useRead(async () => (await api.agentRuns(space))?.runs.find((r) => r.id === run) ?? null, `waits:${run}`, "");
  const mine = load.state === "ready" ? load.data : null;
  return mine?.waits && mine.status === "review" ? <p role="note">{t("openwork.runs.waits", { why: said(mine.waits, mine.waits_code) })}</p> : null;
}

/** The piece itself, and what it changes, opened in the sheet. */
export function LookAtPiece({ space, run }: { space: string; run: string }) {
  const [shown, setShown] = useState<"look" | "changes" | null>(null);
  const button = (what: "look" | "changes", key: MessageKey) => (
    <button type="button" className="lm-btn lm-sheet__copy" aria-expanded={shown === what} onClick={() => setShown(shown === what ? null : what)}>
      {t(key)}
    </button>
  );
  return (
    <div className="ow-onsheet">
      <Waits space={space} run={run} />
      <span className="ow-acts">
        {button("look", "runs.card.look")}
        {button("changes", "runs.card.changes")}
      </span>
      {shown === "look" ? <HowItWas space={space} version={run} piece /> : shown === "changes" ? <WhatChanged space={space} version={run} /> : null}
    </div>
  );
}

/** What a signature may not send, or not there: it is left out, or goes in here once nothing is sent any more. */
const NOT_SENT: ReadonlySet<string> = new Set(
  ["key", "home", "mail", "large", "apart", "ahead", "missing", "refused", "refused_unsaid"].map((one) => `runs.waits_${one}`).concat("runs.word_remote"),
);

export function Offers({ space, run, code, problem, decline, cleared, settled }: OfferContext & { space: string; run: string }) {
  const [load] = useVersions(space);
  const [seeing, setSeeing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [told, setTold] = useState<{ words: string; bad?: boolean } | null>(null);
  const act = (doing: () => Promise<string>, then: "cleared" | "settled") => {
    setBusy(true);
    setTold(null);
    doing()
      .then(
        (words) => {
          setSeeing(false);
          if (then === "settled") return settled(words);
          setTold({ words: `${words} ${t("runs.way.signAgain")}` });
          cleared();
        },
        (e: unknown) => setTold({ words: reasonOf(e, t("runs.way.problem")), bad: true }),
      )
      .finally(() => setBusy(false));
  };
  const version = (what: "keep" | "show") => () => api.changeVersions(space, { act: what }).then((a) => (a.told ? said(a.told.said, a.told.said_code) : ""));
  const way = (how: RunWay) => () => api.runWay(run, how).then((a) => said(a.said, a.said_code));
  const button = (key: MessageKey, onClick: () => void, pressed?: boolean) => (
    <button key={key} type="button" className="lm-btn" disabled={busy} aria-expanded={pressed} onClick={onClick}>
      {t(key)}
    </button>
  );
  const see = button("runs.way.see", () => setSeeing(!seeing), seeing);
  const data = load.state === "ready" ? load.data : null;
  const which = code ?? (data?.apart === "state" ? "runs.merge_branch" : data?.own ? "runs.merge_dirty" : "");

  let words = problem;
  let acts: React.ReactNode[] = [];
  if (which === "runs.merge_dirty") {
    words = data?.own ? ownWords(data.own, data.versions[0]) : problem;
    acts = [button("runs.way.keep", () => act(version("keep"), "cleared")), see];
  } else if (which === "runs.merge_branch") {
    words ||= t("openwork.versions.apart");
    acts = [button("runs.way.show", () => act(version("show"), "cleared"))];
  } else if (which === "runs.merge_in_way" || which === "runs.merge_in_way_keep") {
    acts = [button("runs.way.keepBoth", () => act(way("keep_both"), "cleared"))];
    if (which === "runs.merge_in_way") acts.push(button("runs.way.takePiece", () => act(way("take_piece"), "cleared")));
  } else if (which === "runs.merge_conflict") {
    acts = [button("runs.way.again", () => act(way("again"), "settled")), button("runs.way.leave", decline)];
  }
  else if (NOT_SENT.has(which)) {
    const back = () => api.stopPutsIn(space).then(() => t("runs.way.unsent.done"));
    acts = [button("runs.way.leave", decline), button("runs.way.unsent", () => act(back, "cleared"))];
  }
  if (!words && !told) return null;
  return (
    <div className="ow-onsheet ow-onsheet--offer">
      {told ? (
        <p role={told.bad ? "alert" : "status"} dir="auto">
          {told.words}
        </p>
      ) : (
        <p role={problem ? "alert" : "note"} dir="auto">
          {words}
        </p>
      )}
      {acts.length && (!told || told.bad) ? <span className="ow-acts">{acts}</span> : null}
      {seeing ? <WhatChanged space={space} version="own" /> : null}
    </div>
  );
}
