// A look may carry its palette (ADR NEXT-n, docs/features/lumen.md "One look, worn per situation"): the
// celebration preset names Pearl; a page whose character names a palette wears it on that page only, and
// every other project keeps Lumen's and the setup and Settings the person's, as before; the Look chip
// shows the palette and gives the page its usual one back.
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import { CHARACTER_PRESETS, type Character, type SpacePatch, type SpaceSummary } from "../../lib/contract";
import { FIXTURE } from "../../main/report/reportStates";
import { useMain } from "../../main/store";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { asPreset, fromPreset, withPalette, wornBy } from "../theme/character";
import { resetShell } from "./state";
import { resetTurn } from "./turn";
import { resetVoice } from "./words";
import { aProject } from "../../testing/made";
import { tidy } from "../../testing/tidy";
import { openShell } from "../../testing/shell";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const space = (over: Partial<SpaceSummary> = {}) => aProject({ id: "spc_w", name: "Wedding", brief: "", hue: 120, created: "2026-12-22T10:00:00Z", updated: "2026-12-22T10:00:00Z", kinds: [], ...over });
const CELEBRATION: Character = { ...fromPreset("celebration"), by: "athena", why: "A wedding: warm, unhurried, a little festive." };
const WEDDING = space({ character: CELEBRATION });
const SHOP = space({ id: "spc_s", name: "Shop", hue: 30 });

const frame = () => document.querySelector<HTMLElement>("[data-lumen]")!;
const go = (to: Parameters<ReturnType<typeof useMain.getState>["navigate"]>[0]) => act(async () => useMain.getState().navigate(to));

async function open(hash: string, spaces: SpaceSummary[]) {
  await openShell(hash, { spaces, active: spaces[0]!.id });
}

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  setLocale("en");
  resetShell();
  resetVoice();
  resetTurn();
  vi.mocked(api.spaceReport).mockResolvedValue(FIXTURE);
  vi.mocked(api.spaceRecords).mockResolvedValue([]);
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  // the daemon keeps what it is sent, as the person's
  vi.mocked(api.updateSpace).mockImplementation(async (id: string, patch: SpacePatch) => {
    const next = { ...useMain.getState().spaces.find((s) => s.id === id)! };
    if (patch.character) next.character = patch.character;
    else delete next.character;
    return next;
  });
});
tidy();

describe("a look's palette", () => {
  it("comes with the preset that names one, and is worn as the frame's palette", () => {
    expect(CHARACTER_PRESETS.celebration.palette).toBe("pearl");
    expect(fromPreset("celebration").palette).toBe("pearl");
    expect(fromPreset("ledger")).not.toHaveProperty("palette");
    expect(wornBy(fromPreset("celebration"))["data-palette"]).toBe("pearl");
    expect(wornBy(fromPreset("ledger"))).not.toHaveProperty("data-palette");
    expect(asPreset(fromPreset("celebration"))).toBe(true);
    // the person's own palette again is a tuned look, theirs
    const own = withPalette(CELEBRATION, null);
    expect(own).not.toHaveProperty("palette");
    expect(own.by).toBe("person");
    expect(own).not.toHaveProperty("why");
    expect(asPreset(own)).toBe(false);
    expect(withPalette(own, "dune").palette).toBe("dune");
  });

  it("is worn on its page only: every other project keeps Lumen's, the setup and Settings the person's", async () => {
    useLocalPrefs.getState().set("palette", "dune");
    await open("#p/spc_w/use", [WEDDING, SHOP]);
    expect(frame().dataset.palette).toBe("pearl");
    expect(frame().style.getPropertyValue("--lm-hue")).toBe("345");
    await go({ view: "lumen", id: "spc_s", phase: "use" });
    expect(frame().dataset.palette).toBe("lumen");
    await go({ view: "settings", item: null });
    expect(frame().dataset.palette).toBe("dune");
    await go({ view: "lumen", id: "spc_w", phase: "use" });
    expect(frame().dataset.palette).toBe("pearl");
    await go({ view: "setup", step: null });
    expect(frame().dataset.palette).toBe("dune");
  });

  it("is shown on the Look chip, and the person can give the page its usual one back, or another", async () => {
    await open("#p/spc_w/use", [WEDDING, SHOP]);
    fireEvent.click(screen.getByRole("button", { name: /^This page's look/ }));
    const dialog = screen.getByRole("dialog", { name: "This page's look" });
    const row = within(dialog).getByRole("group", { name: "Palette" });
    expect(within(row).getByRole("button", { name: "Pearl" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(dialog).getByText("This page wears Pearl; every other page keeps its usual one.")).toBeTruthy();

    await act(async () => fireEvent.click(within(row).getByRole("button", { name: "Usual" })));
    const sent = vi.mocked(api.updateSpace).mock.calls.at(-1)![1].character!;
    expect(sent).not.toHaveProperty("palette");
    expect(sent).toMatchObject({ preset: "celebration", hue: 345, by: "person" });
    expect(frame().dataset.palette).toBe("lumen"); // a project's usual palette, given back
    expect(within(row).getByRole("button", { name: "Usual" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(dialog).getByText("This page wears the usual palette.")).toBeTruthy();

    await act(async () => fireEvent.click(within(row).getByRole("button", { name: "Dune" })));
    expect(vi.mocked(api.updateSpace).mock.calls.at(-1)![1].character!.palette).toBe("dune");
    expect(frame().dataset.palette).toBe("dune");
  });
});
