import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SettingsView } from "../lib/contract";
import { DEFAULT_PREFS, fromSettings, PREF_KEYS, readLocalPrefs, resolvePrefs, setPrefsPersist, useLocalPrefs } from "./prefs";

const view = (extra: Record<string, unknown>) => ({ ...extra }) as unknown as SettingsView;

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
});

afterEach(() => setPrefsPersist(() => undefined));

describe("Lumen's preferences", () => {
  it("starts from the defaults: Lumen, English, floating replies", () => {
    expect(resolvePrefs(null, {})).toEqual({ palette: "lumen", locale: "en", reply: "float" });
    expect(DEFAULT_PREFS.reply).toBe("float");
  });

  it("reads the settings' fields once the contract carries them, and ignores what it does not know", () => {
    expect(fromSettings(view({ look: { palette: "pearl" }, locale: "ar", reply: "corner" }))).toEqual({ palette: "pearl", locale: "ar", reply: "corner" });
    expect(fromSettings(view({ look: { palette: "sepia", reply: "header" }, locale: "fr" }))).toEqual({ reply: "header" });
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
