// The window's first colour (index.html): there before any script or sheet of hers, so it repeats three colours and
// three hours. This holds them to where they belong: palettes.css and the clock.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PREF_KEYS } from "../lumen/prefs";
import { paletteAt } from "../lumen/theme/clock";
import type { Palette } from "../lumen/theme/palette";

const html = readFileSync(resolve("index.html"), "utf8");
const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
const css = readFileSync(resolve("src/lumen/theme/palettes.css"), "utf8");
const [night, dusk, day] = [...css.matchAll(/--lm-mt-bg:\s*(#[0-9a-f]{6});/g)].map((m) => m[1]!);
const GROUND: Record<Palette, string> = { lumen: night!, dune: dusk!, pearl: day! };

const hex = (rgb: string) => `#${rgb.match(/\d+/g)!.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`;
/** What the window is painted with, once its page has run the script in its head. */
function first(): string {
  document.documentElement.style.background = "";
  new Function(script)();
  return hex(document.documentElement.style.background || document.documentElement.style.backgroundColor);
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  document.documentElement.removeAttribute("style");
});

describe("the window's first colour", () => {
  it("is night for somebody who has not met her", () => {
    expect(first()).toBe(GROUND.lumen);
  });

  it.each(["lumen", "dune", "pearl"] as const)("is the ground of %s for somebody who chose it", (palette) => {
    localStorage.setItem(PREF_KEYS.palette, palette);
    expect(first()).toBe(GROUND[palette]);
  });

  it("goes by the clock at every hour, when the clock decides", () => {
    localStorage.setItem(PREF_KEYS.palette, "lumen");
    localStorage.setItem("athena.lumen.lightBy", "clock");
    vi.useFakeTimers();
    for (let h = 0; h < 24; h++) {
      const at = new Date(2026, 11, 27, h, 30);
      vi.setSystemTime(at);
      expect(first(), `${h}:30`).toBe(GROUND[paletteAt(at)]);
    }
  });

  it("is night when nothing can be kept", () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(first()).toBe(GROUND.lumen);
    get.mockRestore();
  });

  it("is what the app's own window opens with, too", () => {
    const conf = JSON.parse(readFileSync(resolve("src-tauri/tauri.conf.json"), "utf8")) as { app: { windows: { label: string; backgroundColor?: string }[] } };
    expect(conf.app.windows.find((w) => w.label === "main")!.backgroundColor).toBe(GROUND.lumen);
  });
});
