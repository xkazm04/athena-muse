// Settings, Think lab (ADR 0101), and the read of the daemon's whole catalogue of limits (`GET /usage/settings`), which
// the lab was the first to show. Only what the daemon answers is shown, each with its range.

import { useEffect, useState } from "react";
import * as api from "../../lib/api";
import type { UsageSetting } from "../../lib/contract";
import { t } from "../locale/t";
import { readBehind } from "../motion/turns";
import { echoAnswered, expectEcho, noEcho } from "./echo";
import { Field } from "./parts";
import { createRead, panelState } from "./reads";
import type { ItemDef } from "./types";

export const useLabSettings = createRead(() => api.usageSettings());

let writing = 0;
let crossed = false;

/** Changes one of them. The answer is the whole list, so the event that follows it here has nothing to add. */
export async function setLimit(key: string, value: UsageSetting["value"] | null): Promise<void> {
  const echo = expectEcho();
  crossed ||= writing > 0;
  writing += 1;
  try {
    const list = await api.setUsageSetting(key, value ?? null);
    echoAnswered(echo);
    useLabSettings.getState().put(list);
  } catch (e) {
    noEcho(echo);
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

export function useLabItem(): ItemDef {
  const read = useLabSettings();
  const { load } = read;
  useEffect(() => readBehind(useLabSettings.getState().value !== null, load), [load]);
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
