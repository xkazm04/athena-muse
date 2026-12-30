// "Set up with Athena", the end of the devices page (ADR 0017, portable ADR 0140 WP4).
//
// For a person who is not technical: one press opens a conversation in her window. She speaks first, says
// what she found, explains what Tailscale is before she proposes installing it, and walks the steps; every
// step that changes this computer is a card the person signs. Nothing here decides anything: this section
// only opens the door (`lib/setup.ts`) and says when it could not.

import { useState } from "react";
import { openSetup } from "../../../lib/setup";
import { startSetupInAthena } from "../../../lib/windows";
import { t } from "../../locale/t";
import { Refused, Section } from "../parts";
import { reasonOf } from "../reads";

export interface SetupDoors {
  /** Opens the conversation on this device's daemon. */
  open?: () => Promise<unknown>;
  /** Hands it to her window; false when this page is not running in the Athena app. */
  hand?: () => Promise<boolean>;
}

/** The press, and what came of it: the connection needs the same door when there is no private network yet. */
export function useSetup({ open = openSetup, hand = startSetupInAthena }: SetupDoors = {}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const press = async () => {
    setBusy(true);
    setProblem("");
    try {
      await open();
      if (!(await hand())) setProblem(t("settings.devices.setup.notApp"));
    } catch (e) {
      setProblem(reasonOf(e, t("settings.devices.setup.failed")));
    } finally {
      setBusy(false);
    }
  };
  return { busy, problem, press };
}

export function SetupSection(doors: SetupDoors) {
  const { busy, problem, press } = useSetup(doors);

  return (
    <Section title={t("settings.devices.setup.title")} hint={t("settings.devices.setup.hint")}>
      <div className="lm-st-acts">
        <button type="button" className="lm-btn lm-st-mini" disabled={busy} onClick={() => void press()}>
          {busy ? t("settings.devices.setup.opening") : t("settings.devices.setup.open")}
        </button>
      </div>
      <Refused reason={problem} />
    </Section>
  );
}
