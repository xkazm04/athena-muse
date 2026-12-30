// The project's twin on its page (ADR 0210): the one place where a twin begins, and where it is paused and its
// limits are reached without going further. None: what a twin is, and the way to begin one with her here; a proposal of
// hers waits for the signature. Being set up: her open question, and the way on. Live: each line with its level (a press
// opens its limits beside it), what waits for the person, and Pause.

import type { SpaceSummary } from "../../../lib/contract";
import { isClosed } from "../../../main/store";
import { useAppEvents } from "../../../ui";
import { t } from "../../locale/t";
import { openSheet } from "../../shell/state";
import type { PanelDef } from "../../shell/types";
import { ChannelRows } from "../../twins/Channels";
import { stateName } from "../../twins/format";
import { go, Problem, useProposal, useTwinIn } from "../../twins/parts";
import { onTwinsEvent } from "../../twins/store";
import { pausedLine, useToggle } from "../../twins/Twin";

const PANEL = "twin";

/** The panel; null where a closed project never had a twin, and for a need, which has none. */
export function useTwinPanel(project: SpaceSummary): PanelDef | null {
  const found = useTwinIn(project.id);
  const proposed = useProposal(project.id);
  useAppEvents(onTwinsEvent);
  const twin = found.at === "twin" ? found.twin : null;
  const { problem, busy, toggle } = useToggle(twin);
  const closed = isClosed(project);
  const open = () => go({ view: "twin", space: project.id });
  const base = { id: PANEL, title: t("twins.twin"), span: 4, focusable: false } satisfies Partial<PanelDef>;

  if (project.life === "once") return null;
  if (found.at === "problem") return { ...base, state: "error", problem: found.problem, retry: found.retry };
  if (!twin && closed) return null;
  if (found.at === "reading") return { ...base, state: "loading", wait: t("twins.reading") };
  if (!twin && proposed)
    return {
      ...base,
      state: "ready",
      sub: t("twins.proposed.sub"),
      body: (
        <div className="lm-pl-stack">
          <p className="lm-tw-lead" dir="auto">
            {String(proposed.args.why ?? "")}
          </p>
          <div className="lm-pl-actions">
            <button type="button" className="lm-btn" data-primary="" onClick={() => openSheet(proposed.id)}>
              {t("twins.sign")}
            </button>
          </div>
        </div>
      ),
    };
  if (!twin)
    return {
      ...base,
      state: "empty",
      empty: t("twins.none"),
      body: (
        <button type="button" className="lm-btn" onClick={open}>
          {t("twins.start")}
        </button>
      ),
    };

  if (twin.state === "setting_up")
    return {
      ...base,
      sub: t("twins.readiness", { n: twin.readiness }),
      state: "ready",
      body: (
        <div className="lm-pl-stack">
          <p className="lm-tw-lead" dir="auto">
            {twin.ask?.text ?? t(twin.ready ? "twins.setup.ready" : "twins.setup.title")}
          </p>
          {closed ? null : (
            <div className="lm-pl-actions">
              <button type="button" className="lm-btn" data-primary="" onClick={open}>
                {t("twins.goOn")}
              </button>
            </div>
          )}
        </div>
      ),
    };
  const paused = twin.state === "paused";
  return {
    ...base,
    sub: paused ? pausedLine(twin) : stateName(twin.state),
    // a line's level and limits open beside the rows
    focusable: true,
    span: 6,
    rows: 2,
    state: "ready",
    body: (
      <div className="lm-pl-stack">
        <ChannelRows twin={twin} panel={PANEL} />
        <div className="lm-pl-actions">
          <button type="button" className="lm-btn" onClick={open}>
            {t("twins.open")}
          </button>
          {paused && closed ? null : (
            <button type="button" className="lm-btn" disabled={busy} onClick={toggle}>
              {t(paused ? "twins.resume" : "twins.pause")}
            </button>
          )}
          {twin.waiting_count ? (
            <button type="button" className="lm-link lm-pl-waiting" onClick={open}>
              {t("twins.card.waiting", { n: twin.waiting_count })}
            </button>
          ) : null}
        </div>
        <Problem text={problem} />
      </div>
    ),
  };
}
