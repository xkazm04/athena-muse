// TEMPORARY (ADR 0206): two ways to fill the screens of the devices, and a switch between them for whoever decides.
// Once one is picked this file goes, with its three words in the locales and its rules in devices.css, and DevicesPlace.tsx
// says the picked one.

import { create } from "zustand";
import { localKey } from "../../../lib/local";
import { t } from "../../locale/t";

/** She herself, or what she is made of. */
export const WAYS = ["her", "made"] as const;
export type Way = (typeof WAYS)[number];

const KEY = localKey("athena.lumen.tryDevices");
const read = (): Way => {
  try {
    return window.localStorage.getItem(KEY) === "her" ? "her" : "made";
  } catch {
    return "made";
  }
};

export const useTrial = create<{ way: Way }>(() => ({ way: read() }));
function choose(way: Way): void {
  useTrial.setState({ way });
  try {
    window.localStorage.setItem(KEY, way);
  } catch {
    // storage blocked: it holds until the window closes
  }
}

export function Trial() {
  const way = useTrial((s) => s.way);
  return (
    <div className="lm-dl-trial" role="group" aria-label={t("devices.try")}>
      <span aria-hidden="true">{t("devices.try")}</span>
      {WAYS.map((w) => (
        <button key={w} type="button" aria-pressed={w === way} onClick={() => choose(w)}>
          {t(`devices.try.${w}`)}
        </button>
      ))}
    </div>
  );
}
