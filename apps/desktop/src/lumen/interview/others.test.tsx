// The other ways a project begins, one press from the first question: over it and closed with Escape, an empty project by
// its name, and no room for one more.
import { act, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { SettingsView } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { isTauri, pickFolder } from "../../lib/windows";
import { resetMain, useMain } from "../../main/store";
import { aProject } from "../../testing/made";
import { type MainState, openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { resetSession } from "../journey/session";
import { resetShell } from "../shell/state";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const A = aProject({ id: "spc_a", name: "Taxes" });
const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const others = () => screen.queryByRole("region", { name: "Other ways to begin" });
const name = () => within(screen.getByRole("region", { name: "Only a name" }));

async function open(over: MainState = {}) {
  await openShell("#start", { spaces: [A], ...over });
  await click(screen.getByRole("button", { name: "Begin another way" }));
}

beforeEach(() => {
  resetShell();
  resetSession();
  resetMain();
  // the page of a new project reads much, and none of it matters here
  for (const f of Object.values(api)) if (vi.isMockFunction(f)) f.mockImplementation(() => new Promise(() => undefined));
  vi.mocked(api.buildUps).mockResolvedValue([]);
  vi.mocked(api.many).mockResolvedValue({ state: "none", projects: [], left: [] });
});
tidy();

describe("the other ways to begin", () => {
  it("lie over the first question, and Escape goes back to it", async () => {
    await open();
    expect(others()).toBeTruthy();
    expect(within(others()!).getAllByRole("heading").map((h) => h.textContent)).toEqual(["Other ways to begin", "Work on a folder", "All your projects at once", "Only a name"]);
    await act(async () => void fireEvent.keyDown(document.activeElement!, { key: "Escape" }));
    expect(others()).toBeNull();
    expect(useMain.getState().route).toEqual({ view: "buildup", id: null });
  });

  it("take a folder from the system's own dialog into the field, and read it only when asked to", async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(pickFolder).mockResolvedValueOnce("D:\\code\\relay").mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("no dialog"));
    await open();
    const box = () => within(within(others()!).getByRole("region", { name: "Work on a folder" }));
    const field = () => box().getByRole<HTMLInputElement>("textbox");
    await click(box().getByRole("button", { name: "Choose folder" }));
    expect(pickFolder).toHaveBeenCalledWith("Folder of a project");
    expect(field().value).toBe("D:\\code\\relay");
    expect(api.adoptFolder).not.toHaveBeenCalled();
    // closed without one, or not opened at all: what stands there stays, and can be typed over
    await click(box().getByRole("button", { name: "Choose folder" }));
    await click(box().getByRole("button", { name: "Choose folder" }));
    expect(field().value).toBe("D:\\code\\relay");
    fireEvent.change(field(), { target: { value: "D:\\code\\forma" } });
    await click(box().getByRole("button", { name: "Read it" }));
    expect(api.adoptFolder).toHaveBeenCalledWith({ path: "D:\\code\\forma" });
  });

  it("have no such button in a browser, which has no such dialog", async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    await open();
    expect(within(others()!).queryByRole("button", { name: "Choose folder" })).toBeNull();
    expect(within(others()!).getByRole("textbox", { name: "Folder of a project" })).toBeTruthy();
  });

  it("make an empty project by its name and open its page; a refusal stays by the field", async () => {
    await open();
    vi.mocked(api.createSpace).mockRejectedValueOnce(new DaemonError(409, "bad_request", "A project by that name exists."));
    fireEvent.change(name().getByRole("textbox"), { target: { value: "Taxes" } });
    await click(name().getByRole("button", { name: "Make it" }));
    expect(name().getByRole("alert").textContent).toBe("A project by that name exists.");
    const made = aProject({ id: "spc_c", name: "Move house" });
    vi.mocked(api.createSpace).mockResolvedValue(made);
    vi.mocked(api.spaces).mockResolvedValue([A, made]);
    fireEvent.change(name().getByRole("textbox"), { target: { value: "  Move house " } });
    await click(name().getByRole("button", { name: "Make it" }));
    expect(api.createSpace).toHaveBeenLastCalledWith({ name: "Move house" });
    expect(useMain.getState().route).toEqual({ view: "project", id: "spc_c" });
  });

  it("are closed at as many open projects as the limit allows, and say why; closed ones do not count", async () => {
    const full = Array.from({ length: 10 }, (_, i) => aProject({ id: `spc_${i}`, name: `Project ${i}` }));
    const settings = { projects_max: 11, look: { theme: "dark", type_scale: "standard", motion: "system", palette: "lumen" } } as SettingsView;
    await open({ spaces: [...full, aProject({ id: "spc_x", name: "Shut", phase: "closed" })], settings });
    const field = () => name().getByRole("textbox") as HTMLInputElement;
    expect(field().disabled).toBe(false);
    await act(async () => useMain.setState({ settings: { ...settings, projects_max: 10 } }));
    expect(field().disabled).toBe(true);
    expect(within(others()!).getByText(/^10 projects are open, the most the limit allows/)).toBeTruthy();
  });

  it("are not offered for a round of a project that is there", async () => {
    await openShell("#p/spc_a/buildup", { spaces: [A], active: "spc_a" });
    expect(screen.queryByRole("button", { name: "Begin another way" })).toBeNull();
  });
});
