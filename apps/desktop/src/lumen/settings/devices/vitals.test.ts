// A computer's room in figures: what was not measured is left out, and is never told as zero.
import { describe, expect, it, vi } from "vitest";
import { BUS_KINDS, busEventFromJson } from "../../../lib/fleet";
import type { Vitals } from "../../../lib/vitals";
import { devicesHandler } from "./store";
import { figuresOf, gb, gpuWords } from "./vitals";

const VITALS: Vitals = {
  at: "2026-10-24T12:00:00+00:00",
  cpu_pct: 34.5,
  cores: 16,
  ram_total_mb: 65536,
  ram_free_mb: 30000,
  ram_pct: 54.2,
  gpus: [{ name: "RTX 4090", util_pct: 21, vram_total_mb: 24564, vram_used_mb: 1391 }],
  power: "mains",
  battery_pct: null,
  disk_free_mb: 200_000,
  room: "ok",
  slots: 3,
  held: null,
  runs: null,
  sleep: null,
};

describe("a computer's figures", () => {
  it("are written as a person reads them", () => {
    expect([gb(24564), gb(1391)]).toEqual(["24 GB", "1.4 GB"]);
    expect(gpuWords({ name: "Tesla T4", util_pct: null, vram_total_mb: null, vram_used_mb: null })).toBe("Tesla T4");
    expect(figuresOf(VITALS)).toBe("CPU 35% · RAM 54% of 64 GB · RTX 4090 · 1.4 of 24 GB VRAM · 21% busy · 195 GB free on the disk");
    expect(figuresOf({ ...VITALS, gpus: [], power: "battery", battery_pct: 27 })).toBe("CPU 35% · RAM 54% of 64 GB · On battery, 27% · 195 GB free on the disk");
  });

  it("leave out what nobody could measure", () => {
    expect(figuresOf({ ...VITALS, cpu_pct: null, ram_total_mb: null, gpus: null, disk_free_mb: null })).toBe("RAM 54%");
    expect([figuresOf(null), figuresOf({ ...VITALS, cpu_pct: null, ram_pct: null, gpus: null, disk_free_mb: null })]).toEqual(["", ""]);
  });
});

it("are read again when the bus says that a room changed", () => {
  expect(BUS_KINDS).toContain("vitals.changed");
  expect(busEventFromJson(JSON.stringify({ kind: "vitals.changed", room: "full", held: "Waiting for room", slots: 0 }))).toMatchObject({ kind: "vitals.changed", room: "full", slots: 0 });
  const changed = vi.fn();
  devicesHandler(changed)({ kind: "vitals.changed", room: "ok", held: null, slots: 3 });
  expect(changed).toHaveBeenCalledTimes(1);
});
