import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SettingsView } from "../lib/contract";
import { choosePref, DEFAULT_PREFS, fromSettings, persistToSettings, PREF_KEYS, readLocalPrefs, resolvePrefs, setPrefsPersist, tryOn, useLocalPrefs, useTrying } from "./prefs";

const view = (extra: Record<string, unknown>) => ({ ...extra }) as unknown as SettingsView;

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
});

afterEach(() => setPrefsPersist(() => undefined));

describe("Lumen's preferences", () => {
  it("starts from the defaults: Lumen, English, floating replies", () => {
    expect(resolvePrefs(null, {})).toEqual({ palette: "lumen", form: "flock", accent: "own", locale: "en", reply: "float" });
    expect(DEFAULT_PREFS.reply).toBe("float");
  });

  it("reads the palette and the locale from the settings, and ignores what it does not know", () => {
    expect(fromSettings(view({ look: { palette: "pearl" }, locale: { locale: "ar", dir: "rtl" } }))).toEqual({ palette: "pearl", accent: "own", locale: "ar" });
    expect(fromSettings(view({ look: { palette: "sepia", form: "cat", accent: 720 }, locale: { locale: "fr", dir: "ltr" } }))).toEqual({ accent: "own" });
    expect(fromSettings(view({}))).toEqual({});
  });

  it("reads her form and the person's own colour, the first hue too, and a look without one has the palette's", () => {
    expect(fromSettings(view({ look: { form: "stone", accent: 0 } }))).toEqual({ form: "stone", accent: 0 });
    expect(resolvePrefs(view({ look: { form: "stone" } }), { accent: 40 }).accent).toBe("own");
  });

  it("hands her form and the colour to the look, and a refusal leaves the one before it", async () => {
    const api = await import("../lib/api");
    const look = vi.spyOn(api, "setLook").mockResolvedValue({} as SettingsView);
    setPrefsPersist(persistToSettings);
    await choosePref("form", "stone");
    await choosePref("accent", 0);
    await choosePref("accent", "own");
    expect(look.mock.calls.map(([b]) => b)).toEqual([{ form: "stone" }, { accent: 0 }, { accent: "own" }]);
    look.mockRejectedValueOnce(new Error("no"));
    await expect(choosePref("form", "ink")).rejects.toThrow("no");
    expect(useLocalPrefs.getState().session).toEqual({ form: "stone", accent: "own" });
    expect(readLocalPrefs()).toMatchObject({ form: "stone", accent: "own" });
    look.mockRestore();
  });

  it("puts what they only look at over everything, and forgets it at once", () => {
    tryOn({ accent: 86 });
    expect(useTrying.getState()).toEqual({ accent: 86 });
    tryOn({});
    expect(useTrying.getState()).toEqual({});
  });

  it("follows the person's clock when they left the light to it", () => {
    const clock = view({ look: { palette: "lumen", light_by: "clock" } });
    const at = (h: number, m = 0) => fromSettings(clock, new Date(2026, 11, 27, h, m)).palette;
    expect([at(6, 59), at(7), at(16, 59), at(17), at(20, 59), at(21), at(0)]).toEqual(["lumen", "pearl", "pearl", "dune", "dune", "lumen", "lumen"]);
  });

  it("hands the palette to the look and the locale to its own route, and keeps the reply here", async () => {
    const api = await import("../lib/api");
    const look = vi.spyOn(api, "setLook").mockResolvedValue({} as SettingsView);
    const loc = vi.spyOn(api, "setLocale").mockResolvedValue({} as SettingsView);
    await persistToSettings({ palette: "dune", locale: "ar", reply: "corner" });
    // a palette chosen by hand holds: the clock does not change it any more (ADR 0109)
    expect(look).toHaveBeenCalledWith({ palette: "dune", light_by: "hand" });
    expect(loc).toHaveBeenCalledWith("ar");
    await persistToSettings({ reply: "header" });
    expect(look).toHaveBeenCalledTimes(1);
    look.mockRestore();
    loc.mockRestore();
  });

  it("puts the settings over this window's choice, and this session's choice over both", () => {
    const local = { palette: "dune" as const, reply: "header" as const };
    expect(resolvePrefs(view({ look: { palette: "pearl" } }), local)).toMatchObject({ palette: "pearl", reply: "header" });
    expect(resolvePrefs(view({ look: { palette: "pearl" } }), local, { palette: "lumen" })).toMatchObject({ palette: "lumen" });
  });

  it("keeps a choice on this computer and hands it to the settings when wired", () => {
    const persist = vi.fn();
    setPrefsPersist(persist);
    useLocalPrefs.getState().set("reply", "corner");
    expect(localStorage.getItem(PREF_KEYS.reply)).toBe("corner");
    expect(readLocalPrefs()).toEqual({ reply: "corner" });
    expect(useLocalPrefs.getState().session).toEqual({ reply: "corner" });
    expect(persist).toHaveBeenCalledWith({ reply: "corner" });
  });

  it("drops a stored value it does not know", () => {
    localStorage.setItem(PREF_KEYS.palette, "sepia");
    expect(readLocalPrefs()).toEqual({});
  });
});
