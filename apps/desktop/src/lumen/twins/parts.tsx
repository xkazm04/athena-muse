// Pieces every twin page uses: the head's kicker, a read's panel state, a chip, one message of a
// conversation, the copy button, and the panels shown while a twin is read or could not be.

import { useEffect, useState, type ReactNode } from "react";
import type { MissionTurn, TwinDetail } from "../../lib/contract";
import type { Route } from "../../main/route";
import { useMain } from "../../main/store";
import { t } from "../locale/t";
import { PanelGrid } from "../shell/Panel";
import type { PanelDef, PanelState } from "../shell/types";
import { byHand, channelName, reasonName, sureness, when } from "./format";
import { loadTwin, useTwinsData, type Read } from "./store";

export const go = (route: Route) => useMain.getState().navigate(route);

/** The panel state a read is in: reading until it answers, refused with no value, else ready. */
export function stateOf<T>(r: Read<T> | undefined, empty = false): PanelState {
  if (!r || ((r.load === "idle" || r.load === "loading") && !r.value)) return "loading";
  if (r.load === "error" && !r.value) return "error";
  return empty ? "empty" : "ready";
}

/** One twin, read when its page opens (again each time, so it is never stale). */
export function useTwin(id: string): Read<TwinDetail> {
  const r = useTwinsData((s) => s.twins[id]);
  useEffect(() => {
    void loadTwin(id);
  }, [id]);
  return r ?? { value: null, load: "loading", problem: "" };
}

/** While a twin is read, or when it could not be: the page's panels say so, with a retry. */
export function TwinGate({ id, r, spans }: { id: string; r: Read<TwinDetail>; spans: number[] }) {
  const state = stateOf(r);
  const panels: PanelDef[] =
    state === "error"
      ? [{ id: "twin", title: t("twins.twin"), span: 12, state: "error", problem: r.problem, retry: () => void loadTwin(id) }]
      : spans.map((span, i) => ({ id: `wait-${i}`, title: t("twins.reading"), span, state: "loading", wait: t("twins.reading") }));
  return <PanelGrid panels={panels} label={t("twins.panels")} />;
}

export function Chip({ children, tone }: { children: ReactNode; tone?: "good" | "warn" | "bad" | "quiet" }) {
  return (
    <span className="lm-tw-chip" data-tone={tone}>
      {children}
    </span>
  );
}

/** Words the person sends themselves: copied out, with what it did. */
export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  return (
    <button
      type="button"
      className="lm-btn"
      onClick={() =>
        void (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("no clipboard"))).then(
          () => setCopied("yes"),
          () => setCopied("no"),
        )
      }
    >
      {copied === "yes" ? t("twins.copied") : copied === "no" ? t("twins.copy.failed") : t("twins.copy")}
    </button>
  );
}

/** One message of a mission or a rehearsal: the other side's words (theirs, shown as they came), or the
 *  twin's with how the send rule ruled on it. */
export function Turn({ turn, channel, actions }: { turn: MissionTurn; channel?: string; actions?: ReactNode }) {
  const twin = turn.side === "twin";
  const decision =
    turn.decision === "sent_alone" ? <Chip tone="good">{t("twins.turn.alone")}</Chip> : turn.decision === "waits" ? <Chip tone="warn">{turn.draft ? t("twins.turn.waits") : t("twins.turn.signed")}</Chip> : null;
  return (
    <li className="lm-tw-turn" data-side={turn.side}>
      <div className="lm-tw-turn__h">
        <b>{twin ? t("twins.turn.twin") : t("twins.turn.other")}</b>
        <span>{when(turn.at)}</span>
        {decision}
        {turn.mark ? <Chip tone="quiet">{t(turn.mark === "me" ? "twins.mark.me" : turn.mark === "edited" ? "twins.mark.edited" : "twins.mark.not_me")}</Chip> : null}
      </div>
      <p className="lm-tw-turn__t" dir="auto">{turn.mark === "edited" && turn.edited_text ? turn.edited_text : turn.text}</p>
      {twin && (turn.confidence !== undefined || turn.reason || turn.risks?.length) ? (
        <p className="lm-tw-turn__m">
          {turn.confidence !== undefined ? <span>{sureness(turn.confidence, turn.bar)}</span> : null}
          {turn.reason ? <span>{reasonName(turn.reason)}</span> : null}
          {turn.risks?.map((r) => (
            <span key={r} data-warn="">
              {r}
            </span>
          ))}
        </p>
      ) : null}
      {turn.learned ? <p className="lm-tw-turn__m">{t("twins.turn.learned", { what: turn.learned })}</p> : null}
      {twin && channel && byHand(channel as never) && turn.draft ? <p className="lm-tw-turn__m">{t("twins.byHand", { channel: channelName("whatsapp") })}</p> : null}
      {actions ? <div className="lm-tw-acts">{actions}</div> : null}
    </li>
  );
}

/** A problem said in the daemon's words, under a form. */
export function Problem({ text }: { text: string }) {
  return text ? (
    <p className="lm-tw-problem" role="alert">
      {text}
    </p>
  ) : null;
}
