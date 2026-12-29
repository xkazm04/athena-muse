// Settings, Think lab (ADR 0101), and the read of the daemon's whole catalogue of limits (`GET /usage/settings`), which
// the lab was the first to show. Only what the daemon answers is shown, each with its range.

import { useEffect, useState } from "react";
import * as api from "../../lib/api";
import type { UsageSetting } from "../../lib/contract";
import { t } from "../locale/t";
import { Field } from "./parts";
import { createRead, panelState } from "./reads";
import type { ItemDef } from "./types";

export const useLabSettings = createRead(() => api.usageSettings());

/** So long a change of this window's own may take to come back as an event, once it is answered. */
const ECHO_MS = 2000;
/** The own changes whose event has not come yet, each with when it is waited for no more. */
let echoes: { until: number }[] = [];
let writing = 0;
let crossed = false;

/** Changes one of them. The answer is the whole list, so the event that follows it here has nothing to add. */
export async function setLimit(key: string, value: UsageSetting["value"] | null): Promise<void> {
  const echo = { until: Infinity };
  echoes.push(echo);
  crossed ||= writing > 0;
  writing += 1;
  try {
    const list = await api.setUsageSetting(key, value ?? null);
    echo.until = Date.now() + ECHO_MS;
    useLabSettings.getState().put(list);
  } catch (e) {
    echoes = echoes.filter((x) => x !== echo);
    throw e;
  } finally {
    writing -= 1;
    // answered in whatever order: neither answer needs to know of the other change
    if (!writing && crossed) {
      crossed = false;
      void useLabSettings.getState().load();
    }
  }
}

/** The events were interrupted: none of what is waited for has to come. */
export const forgetEchoes = (): void => void (echoes = []);

/** Whether a `usage` event is the echo of a change made here. One made elsewhere has an event of its own. */
export function isEcho(): boolean {
  echoes = echoes.filter((x) => Date.now() < x.until);
  return echoes.shift() !== undefined;
}

export function useLabItem(): ItemDef {
  const read = useLabSettings();
  const { load } = read;
  useEffect(() => void load(), [load]);
  return {
    id: "lab",
    title: t("lab.title"),
    state: panelState(read),
    problem: read.problem,
    retry: () => void load(),
    about: () => (
      <>
        <p>{t("settings.lab.about")}</p>
        <p>{t("settings.lab.about.cost")}</p>
      </>
    ),
  };
}

/** A number within the daemon's range, kept once it is sent. */
export function Amount({ label, setting, busy, onSet }: { label: string; setting: UsageSetting; busy: boolean; onSet: (n: number) => Promise<unknown> }) {
  const now = Number(setting.value);
  const [own, setOwn] = useState<string | null>(null);
  const n = Number(own);
  const ok = own !== null && own !== "" && n !== now && Number.isInteger(n) && n >= (setting.min ?? 0) && n <= (setting.max ?? Infinity);
  return (
    <form
      className="lm-st-acts"
      onSubmit={(e) => {
        e.preventDefault();
        // a number that was refused stays as it was typed
        if (ok) void onSet(n).then((kept) => kept && setOwn(null));
      }}
    >
      <Field label={label} hint={setting.min !== undefined && setting.max !== undefined ? t("settings.lab.range", { min: setting.min, max: setting.max }) : undefined}>
        {(p) => <input {...p} className="lm-st-input" type="number" inputMode="numeric" min={setting.min} max={setting.max} step={1} value={own ?? String(now)} onChange={(e) => setOwn(e.target.value)} />}
      </Field>
      <button type="submit" className="lm-btn lm-st-mini" disabled={!ok || busy}>
        {t("settings.lab.set")}
      </button>
    </form>
  );
}
