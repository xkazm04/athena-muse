import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import * as windows from "../../lib/windows";
import { Shell } from "../App";
import { parseHash, toHash, type Route } from "../route";
import { resetMain, useMain } from "../store";
import { depthOf, Lamp, trailOf } from "./Depth";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/daemon")>()),
  subscribe: vi.fn(() => () => undefined),
}));

async function start(route: Route) {
  window.location.hash = toHash(route);
  useMain.setState({ route });
  await act(async () => {
    render(<Shell />);
  });
}

beforeEach(() => {
  resetMain();
  vi.mocked(api.chores).mockResolvedValue([]);
  vi.mocked(api.twins).mockResolvedValue({ twins: [], week: { sent: 0, held: 0, cost_usd: 0 } } as never);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("routes and depth", () => {
  it("lands on home when the address is empty, and #home round-trips", () => {
    expect(parseHash("")).toEqual({ view: "home" });
    expect(parseHash("#")).toEqual({ view: "home" });
    expect(toHash(parseHash("#home"))).toBe("#home");
  });

  it("measures depth: surface 0, a place 1, one thing in it 2, a page under that 3", () => {
    expect(depthOf({ view: "home" })).toBe(0);
    expect(depthOf({ view: "chores" })).toBe(1);
    expect(depthOf({ view: "settings", item: null })).toBe(1);
    expect(depthOf({ view: "chore", id: "c" })).toBe(2);
    expect(depthOf({ view: "memory", id: "spc_a" })).toBe(3);
    expect(depthOf({ view: "twin_draft", id: "t", draft: "d" })).toBe(3);
  });

  it("names the trail down to where you are", () => {
    const names = { space: () => "Taxes", chore: () => "A parent's care", twin: () => "Office twin" };
    expect(trailOf({ view: "home" }, names)).toEqual([]);
    expect(trailOf({ view: "memory", id: "spc_a" }, names).map((c) => c.label)).toEqual(["Projects", "Taxes", "Memory"]);
    expect(trailOf({ view: "chore", id: "care-circle" }, names).map((c) => c.label)).toEqual(["Chores", "A parent's care"]);
    expect(trailOf({ view: "twin_voice", id: "t" }, names).map((c) => c.label)).toEqual(["Twins", "Office twin", "Its voice"]);
  });
});

// The older frame stays only around the twins and Settings (ADR 0099); every other place is Lumen's.
describe("the frame", () => {
  it("a place has the bar, the rail and the dock; the dock marks it and rises to home", async () => {
    await start({ view: "twins" });
    const bar = screen.getByRole("banner");
    expect(within(bar).getByText("Twins").getAttribute("aria-current")).toBe("location");
    const dock = screen.getByRole("navigation", { name: "Main" });
    expect(within(dock).getByRole("link", { name: "Twins" }).getAttribute("aria-current")).toBe("page");
    expect(document.querySelector(".m-rail")?.getAttribute("data-depth")).toBe("1");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Rise to Athena" })));
    expect(useMain.getState().route).toEqual({ view: "home" });
  });

  it("her pill opens her window", async () => {
    await start({ view: "twins" });
    fireEvent.click(screen.getByRole("button", { name: "Talk to Athena" }));
    expect(windows.toggleAthena).toHaveBeenCalled();
  });
});

describe("the engine lamp", () => {
  it.each([
    ["claude_code", "Claude Code"],
    ["muse_code", "Muse Code"],
    ["muse", "Muse"],
  ] as const)("names %s as %s, with the model in its title", (engine, label) => {
    useMain.setState({ engine: { engine, model: "m-1", key: "absent", simulated: false } });
    render(<Lamp />);
    const lamp = screen.getByText(label);
    expect(lamp.getAttribute("title")).toBe("m-1");
    expect(lamp.getAttribute("data-tone")).toBe("success");
  });

  it("says Simulated whenever replies are simulated", () => {
    useMain.setState({ engine: { engine: "scripted", model: "", key: "absent", simulated: true } });
    render(<Lamp />);
    expect(screen.getByText("Simulated").getAttribute("data-tone")).toBe("warning");
  });
});
