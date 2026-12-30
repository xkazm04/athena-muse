// A computer's room in figures (portable ADR 0143, ADR 0017 here): its own daemon measures them. What could not be
// measured is `null` and is left out, never told as zero; a phone runs no daemon and has none.

import type { GpuVitals, Vitals } from "../../../lib/vitals";
import { numberFormat } from "../../locale/format";
import { t } from "../../locale/t";

const pct = (n: number) => `${Math.round(n)}%`;

/** Megabytes as gigabytes a person reads: whole above 10, one decimal below. */
export function gbFigure(mb: number): string {
  const gb = mb / 1024;
  const n = gb >= 10 ? Math.round(gb) : Math.round(gb * 10) / 10;
  return numberFormat({ maximumFractionDigits: 1 }).format(n);
}

export const gb = (mb: number) => t("settings.devices.v.gb", { size: gbFigure(mb) });

/** One GPU in a line: its name, then whatever of its memory and load was measured. */
export function gpuWords(gpu: GpuVitals): string {
  const parts = [gpu.name];
  if (gpu.vram_total_mb !== null) {
    parts.push(
      gpu.vram_used_mb !== null
        ? t("settings.devices.v.vram", { used: gbFigure(gpu.vram_used_mb), total: gb(gpu.vram_total_mb) })
        : t("settings.devices.v.vramTotal", { total: gb(gpu.vram_total_mb) }),
    );
  }
  if (gpu.util_pct !== null) parts.push(t("settings.devices.v.busy", { pct: pct(gpu.util_pct) }));
  return parts.join(" · ");
}

/** All that was measured, on one line; "" when nothing was. */
export function figuresOf(v: Vitals | null | undefined): string {
  if (!v) return "";
  return [
    v.cpu_pct === null ? "" : t("settings.devices.v.cpu", { pct: pct(v.cpu_pct) }),
    v.ram_pct === null ? "" : v.ram_total_mb === null ? t("settings.devices.v.ram", { pct: pct(v.ram_pct) }) : t("settings.devices.v.ramOf", { pct: pct(v.ram_pct), total: gb(v.ram_total_mb) }),
    ...(v.gpus ?? []).map(gpuWords),
    v.power === "battery" ? (v.battery_pct === null ? t("settings.devices.v.battery") : t("settings.devices.v.batteryPct", { pct: `${v.battery_pct}%` })) : "",
    v.disk_free_mb === null ? "" : t("settings.devices.v.diskFree", { size: gb(v.disk_free_mb) }),
  ]
    .filter(Boolean)
    .join(" · ");
}
