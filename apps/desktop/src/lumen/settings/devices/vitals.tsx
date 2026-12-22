// A computer's room, as the devices page says it (portable ADR 0143, ADR 0017 here).
//
// Every computer's daemon measures its own CPU, RAM, GPU, power and disk, decides from them how many
// background tasks fit, and names the reason work has to wait. A row says the gate's one word ("room ok",
// "tight", "full"); a row's details say the figures behind it as facts, beside the presence it states.
//
// Unknown is never zero: a figure the daemon could not measure is `null` on the wire, and here it reads
// "unknown" or is left out, never as an empty bar. A GPU list is left out when the probe could not run
// (`null`) and says "none" when it ran and found none (`[]`). A phone is not measured (it runs no daemon),
// so it has no rows; a computer with no vitals says why in one row: none yet, or none lately.

import { useEffect, type CSSProperties } from "react";
import type { Presence } from "../../../lib/fleet";
import type { GpuVitals, Room, Vitals } from "../../../lib/vitals";
import { t, type MessageKey } from "../../locale/t";
import { Fact } from "./parts";
import { intlLocale } from "./words";

const ROOM_WORD: Readonly<Record<Room, MessageKey>> = {
  ok: "settings.devices.room.ok",
  tight: "settings.devices.room.tight",
  full: "settings.devices.room.full",
};

/** The room as a screen reader says it, where a lone "tight" after a dot would be read as noise. */
const ROOM_SAID: Readonly<Record<Room, MessageKey>> = {
  ok: "settings.devices.room.said.ok",
  tight: "settings.devices.room.said.tight",
  full: "settings.devices.room.said.full",
};

/**
 * The lines at which the gate holds background work (`athena/vitals/__init__.py`): a bar at one is drawn
 * in the warning hue. Not the 85% slot line: between the two the room is "tight" (no further task fits)
 * but nothing is held. CPU holds only after three samples in a row, so one reading at its line means
 * "about to hold", never "held"; the held sentence says when it is.
 */
export const RAM_HOLD_PCT = 92;
export const CPU_HOLD_PCT = 90;

/** How often an open computer's figures are read again: the presence probe's hello beat. */
export const VITALS_REREAD_MS = 30_000;

/** The room word for a caption, or `null` when the room is unknown or nothing was measured. */
export function roomWord(vitals: Vitals | null | undefined): string | null {
  return vitals?.room ? t(ROOM_WORD[vitals.room]) : null;
}

/** A caption with the room word after it, when there is one: "Online · room ok". */
export function withRoom(caption: string, vitals: Vitals | null | undefined): string {
  const room = roomWord(vitals);
  return room ? t("settings.devices.withRoom", { caption, room }) : caption;
}

/** The same, for an accessible name or a sentence: "room is tight"; nothing when unknown. */
export function roomSaid(vitals: Vitals | null | undefined): string | null {
  return vitals?.room ? t(ROOM_SAID[vitals.room]) : null;
}

const pct = (n: number) => `${Math.round(n)}%`;

/** Megabytes as gigabytes a person reads: whole above 10, one decimal below. */
export function gbFigure(mb: number): string {
  const gb = mb / 1024;
  const n = gb >= 10 ? Math.round(gb) : Math.round(gb * 10) / 10;
  return new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 }).format(n);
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

export function powerWords(vitals: Pick<Vitals, "power" | "battery_pct">): string {
  if (vitals.power === "mains") return t("settings.devices.v.mains");
  if (vitals.power === "battery")
    return vitals.battery_pct !== null ? t("settings.devices.v.batteryPct", { pct: `${vitals.battery_pct}%` }) : t("settings.devices.v.battery");
  return t("settings.devices.v.unknown");
}

/**
 * A small bar with its figure beside it. `value` is 0 to 1 (clamped); `null` draws no bar at all, only the
 * words, because an empty bar would say zero.
 */
export function VitalsMeter({ label, value, text, high = false }: { label: string; value: number | null; text: string; high?: boolean }) {
  if (value === null) return <span className="lm-dv-vmeter__text">{text}</span>;
  const fill = Math.min(1, Math.max(0, value));
  return (
    <span className="lm-dv-vmeter" data-high={high ? "" : undefined}>
      <span
        className="lm-dv-vmeter__bar"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(fill * 100)}
        aria-valuetext={text}
      >
        <i style={{ "--fill": fill } as CSSProperties} />
      </span>
      <span className="lm-dv-vmeter__text" aria-hidden="true">
        {text}
      </span>
    </span>
  );
}

/**
 * The facts of a computer's room, inside a `Facts` list. `presence` is the peer's, to tell "not heard
 * lately" (asleep, out of reach) from "none yet" (online, or not checked); this computer passes
 * `"online"`, since it is the one measuring.
 */
export function VitalsFacts({ vitals, presence }: { vitals: Vitals | null | undefined; presence: Presence | null }) {
  if (!vitals) {
    const quiet = presence === "asleep" || presence === "unreachable";
    return <Fact label={t("settings.devices.v.vitals")}>{quiet ? t("settings.devices.v.quiet") : t("settings.devices.v.none")}</Fact>;
  }
  const room = vitals.room ? t(ROOM_WORD[vitals.room]) : t("settings.devices.v.roomUnknown");
  const ramText =
    vitals.ram_pct === null
      ? t("settings.devices.v.ramUnknown")
      : vitals.ram_total_mb !== null
        ? t("settings.devices.v.ramOf", { pct: pct(vitals.ram_pct), total: gb(vitals.ram_total_mb) })
        : t("settings.devices.v.ram", { pct: pct(vitals.ram_pct) });
  return (
    <>
      <Fact label={t("settings.devices.v.room")}>
        {room}
        <span className="lm-dv-sub">{t("settings.devices.v.slots", { n: vitals.slots })}</span>
      </Fact>
      <Fact label={t("settings.devices.v.load")}>
        <span className="lm-dv-load">
          <VitalsMeter
            label={t("settings.devices.v.cpuLabel")}
            value={vitals.cpu_pct === null ? null : vitals.cpu_pct / 100}
            text={vitals.cpu_pct === null ? t("settings.devices.v.cpuUnknown") : t("settings.devices.v.cpu", { pct: pct(vitals.cpu_pct) })}
            high={vitals.cpu_pct !== null && vitals.cpu_pct >= CPU_HOLD_PCT}
          />
          <VitalsMeter
            label={t("settings.devices.v.ramLabel")}
            value={vitals.ram_pct === null ? null : vitals.ram_pct / 100}
            text={ramText}
            high={vitals.ram_pct !== null && vitals.ram_pct >= RAM_HOLD_PCT}
          />
        </span>
      </Fact>
      {vitals.gpus === null ? null : (
        <Fact label={vitals.gpus.length > 1 ? t("settings.devices.v.gpus") : t("settings.devices.v.gpu")}>
          {vitals.gpus.length === 0
            ? t("settings.devices.v.noGpu")
            : vitals.gpus.map((gpu, i) => (
                <span key={i} className="lm-dv-line">
                  {gpuWords(gpu)}
                </span>
              ))}
        </Fact>
      )}
      <Fact label={t("settings.devices.v.power")}>{powerWords(vitals)}</Fact>
      <Fact label={t("settings.devices.v.disk")}>
        {vitals.disk_free_mb === null ? t("settings.devices.v.unknown") : t("settings.devices.v.free", { size: gb(vitals.disk_free_mb) })}
      </Fact>
    </>
  );
}

/** The gate's reason background work waits on that computer, in its own words; nothing when none. */
export function HeldLine({ vitals }: { vitals: Vitals | null | undefined }) {
  if (!vitals?.held) return null;
  return <p className="lm-st-warn lm-dv-held">{vitals.held}</p>;
}

/**
 * The bus says a room's word when it changes, not its figures: while a computer's figures are open, the
 * list is read again on the beat of the hello that carries a peer's.
 */
export function useVitalsReread(active: boolean, load: () => Promise<unknown> | void): void {
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => void load(), VITALS_REREAD_MS);
    return () => clearInterval(timer);
  }, [active, load]);
}
