// How she works, the person's standing word (ADR 0211): finished work goes into the project's branch by itself, and is
// sent on when that was said too. Given by a hold on what was read, taken back with one press.

import { useCallback, useState } from "react";
import * as api from "../../lib/api";
import type { AgentRun, PutsInView } from "../../lib/contract";
import { reasonOf } from "../../main/store";
import { useStay } from "../both/read";
import { said } from "../locale/said";
import { t } from "../locale/t";
import { day, stamp } from "../places/load";
import { HoldButton } from "../shell/parts";
import { useMirrored, type Mirrored } from "./swarms";

export interface PutsInHandle {
  /** The data is null where nothing was said about it; `none`: she does not know this yet. */
  load: Mirrored<PutsInView | null>;
  reload: () => void;
  put: (view: PutsInView) => void;
}

/** `on` false (no folder) reads nothing. */
export function usePutsIn(id: string, on: boolean): PutsInHandle {
  const { load, reload, put } = useMirrored<PutsInView | null>(id, async () => (await api.putsIn(id)) ?? null, t("openwork.puts.problem"), on);
  return { load, reload, put: useCallback((view: PutsInView) => put(() => view), [put]) };
}

export const viewOf = (h: PutsInHandle): PutsInView | null => (h.load.state === "ready" ? h.load.data : null);

/** The row of the summary: where finished work goes. */
export function putsInWords({ given, reason, reason_code }: PutsInView): string {
  if (!given) return t("openwork.puts.row.off");
  return reason ? t("openwork.puts.row.held", { why: said(reason, reason_code) }) : t("openwork.puts.row.on", { branch: given.branch });
}

/** Who put a finished run in, when it was not a signature: with the day of the word where it is known to be that one. */
export function byWord(run: AgentRun, view: PutsInView | null): string {
  const since = view?.given?.since;
  return since && run.ended && Date.parse(since) <= Date.parse(run.ended) ? t("openwork.runs.byWord.day", { day: day(since) }) : t("openwork.runs.byWord");
}

export function PutsIn({ space, handle, closed }: { space: string; handle: PutsInHandle; closed: boolean }) {
  const { load, reload, put } = handle;
  const stay = useStay<HTMLFieldSetElement>();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState("");
  /** The address the tick was set for: another one is not ticked. */
  const [sendTo, setSendTo] = useState<string | null>(null);
  const view = viewOf(handle);
  if (load.state === "none" || (load.state === "ready" && !view) || (closed && !view?.given)) return null;
  const act = async (doing: Promise<PutsInView>) => {
    setBusy(true);
    setRefused("");
    try {
      put(await doing);
      setSendTo(null);
    } catch (e) {
      setRefused(reasonOf(e, t("openwork.puts.refused")));
    } finally {
      setBusy(false);
      reload();
    }
  };
  const why = view?.reason ? (
    <p className="ow-warn" role="status" dir="auto">
      {said(view.reason, view.reason_code)}
    </p>
  ) : null;
  const { given, branch, remote } = view ?? {};
  const push = remote !== undefined && sendTo === remote;
  const may = !!branch && !view?.reason;
  return (
    <fieldset {...stay} className="ow-field ow-puts">
      <legend>{t("openwork.puts.title")}</legend>
      {load.state === "reading" ? <p className="ow-meta">{t("openwork.puts.reading")}</p> : null}
      {load.state === "problem" ? (
        <p className="ow-warn" role="alert">
          <span dir="auto">{load.reason}</span>{" "}
          <button type="button" className="lm-link" onClick={reload}>
            {t("panel.retry")}
          </button>
        </p>
      ) : null}
      {given ? (
        <div className="ow-consent">
          <p>{t("openwork.puts.since", { when: stamp(given.since), branch: given.branch })}</p>
          {given.push && given.remote ? <p>{t("openwork.puts.sent", { remote: given.remote })}</p> : null}
          <p className="ow-meta">{given.today ? t("openwork.puts.today", { n: given.today }) : t("openwork.puts.today.none")}</p>
          {why}
          <button type="button" className="ow-mini" disabled={busy} onClick={() => void act(api.stopPutsIn(space))}>
            {t("openwork.puts.stop")}
          </button>
        </div>
      ) : view ? (
        <div className="ow-consent">
          <p>{t("openwork.puts.off.branch")}</p>
          {branch ? <p>{t("openwork.puts.off.into", { branch })}</p> : null}
          {may && remote ? (
            <>
              <label className="ow-puts__send">
                <input type="checkbox" checked={push} disabled={busy} onChange={(e) => setSendTo(e.target.checked ? remote : null)} />
                <span>{t("openwork.puts.send", { remote })}</span>
              </label>
              <p className="ow-meta">{t("openwork.puts.send.seen")}</p>
            </>
          ) : null}
          <p>{t("openwork.puts.off.else")}</p>
          {why ?? (branch ? null : <p className="ow-warn">{t("openwork.puts.noBranch")}</p>)}
          {may ? (
            // what is read changes while it is held: the hold begins again
            <HoldButton key={JSON.stringify([branch, push, remote])} disabled={busy} onDone={() => act(api.givePutsIn(space, push ? { branch, push, remote } : { branch, push }))}>
              {t("openwork.puts.hold")}
            </HoldButton>
          ) : null}
        </div>
      ) : null}
      {refused ? (
        <p className="ow-warn" role="alert" dir="auto">
          {refused}
        </p>
      ) : null}
    </fieldset>
  );
}
