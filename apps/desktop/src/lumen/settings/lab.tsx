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
