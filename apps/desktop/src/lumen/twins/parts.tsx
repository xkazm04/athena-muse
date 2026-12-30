// Pieces every twin page uses: the twin a project has, the way to a page of it and back to the project, a read's
// panel state, a chip, one message of a conversation, the copy button, and the panel shown while a twin is read or
// could not be.

import { useEffect, useState, type ReactNode } from "react";
import type { Card, MissionTurn, SpaceSummary, TwinDetail } from "../../lib/contract";
import type { TwinRoute } from "../../main/route";
import { useMain } from "../../main/store";
import { t } from "../locale/t";
import { useLumen } from "../shell/api";
import { PanelGrid } from "../shell/Panel";
import type { PanelState } from "../shell/types";
import { byHand, channelName, reasonName, sureness, when } from "./format";
import { idIn, loadPage, loadTwin, useTwinsData, type Read } from "./store";

/** The one door to a page of a project's twin. */
export const go = (route: TwinRoute) => useMain.getState().navigate(route);

/** Its own name, where it has one: a twin that was given none carries its project's. */
export const nameIn = (project: SpaceSummary | null, twin: TwinDetail): string => (twin.name && twin.name !== project?.name ? twin.name : t("twins.twin"));

/** Back, and to where for whoever does not see where they are. */
function Back({ to, name }: { to: () => void; name: string }) {
  const whole = t("twins.back", { name });
  return (
    <button type="button" className="lm-btn" title={whole} aria-label={whole} onClick={to}>
      {t("layers.back")}
    </button>
  );
}

export const ToProject = ({ project }: { project: SpaceSummary }) => <Back name={project.name} to={() => useMain.getState().navigate({ view: "project", id: project.id })} />;

/** The way back from a page in the twin. */
export function ToTwin({ twin }: { twin: TwinDetail }) {
  const { project } = useLumen();
  return <Back name={nameIn(project, twin)} to={() => go({ view: "twin", space: twin.space_id })} />;
}

/** The panel state a read is in: reading until it answers, refused with no value, else ready. */
export function stateOf<T>(r: Read<T> | undefined, empty = false): PanelState {
  if (!r || ((r.load === "idle" || r.load === "loading") && !r.value)) return "loading";
  if (r.load === "error" && !r.value) return "error";
  return empty ? "empty" : "ready";
}

/** Every twin there is, read when somebody asks (again each time, so it is never stale). */
export function useTwinRows() {
  useEffect(() => {
    void loadPage();
  }, []);
  return useTwinsData((s) => s.page);
}

export interface Stuck {
  problem: string;
  retry: () => void;
}
export type Found = { at: "reading" } | ({ at: "problem" } & Stuck) | { at: "none" } | { at: "twin"; twin: TwinDetail };

/** The twin of a project, or that it has none: it has one at most (ADR 0207). */
export function useTwinIn(space: string): Found {
  const rows = useTwinRows();
  const id = useTwinsData((s) => idIn(s, space));
  const r = useTwinsData((s) => (id ? s.twins[id] : undefined));
  useEffect(() => {
    if (id) void loadTwin(id);
  }, [id]);
  if (r?.value) return { at: "twin", twin: r.value };
  if (id) return r?.load === "error" ? { at: "problem", problem: r.problem, retry: () => void loadTwin(id) } : { at: "reading" };
  if (rows.load === "error") return { at: "problem", problem: rows.problem, retry: () => void loadPage() };
  return rows.load === "ready" ? { at: "none" } : { at: "reading" };
}

/** Her proposal of a twin for the project, while it waits for the signature. */
export const useProposal = (space: string): Card | undefined => useMain((s) => s.waiting.find((c) => c.action === "twin_add" && c.space_id === space));

/** While a twin is read, or when it could not be. */
export function TwinWait({ problem }: { problem?: Stuck }) {
  return (
    <PanelGrid
      label={t("twins.twin")}
      panels={[{ id: "twin", title: t("twins.twin"), span: 12, state: problem ? "error" : "loading", wait: t("twins.reading"), ...problem }]}
    />
  );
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
