import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { App, AppTool } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { OfferedApps, argvOf, useDeviceApps } from "./apps";

vi.mock("../../../lib/api");

const READ: AppTool = { name: "list_scenes", description: "Lists the scenes", access: "auto" };
const ACT: AppTool = { name: "render_scene", description: "Renders one scene", access: "gated" };

const app = (over: Partial<App> = {}): App => ({
  app_id: "app_0001",
  kind: "mcp_http",
  label: "Gravitone",
  slug: "gravitone",
  address: "http://127.0.0.1:8080/",
  status: "ok",
  tools: [READ, ACT],
  remotes: [],
  sealed: false,
  ...over,
});

/** Words the screen never says: how an app is spoken to is the daemon's business. */
const BANNED = ["mcp", "stdio"];
const bannedIn = (text: string) => BANNED.filter((w) => text.toLowerCase().includes(w));

const mount = async (list: App[]) => {
  vi.mocked(api.deviceApps).mockResolvedValue(list);
  render(<OfferedApps />);
  await act(async () => undefined);
};
const row = () => document.querySelector<HTMLElement>('[data-role="device-app"]')!;

beforeEach(() => useDeviceApps.getState().reset());
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("apps this computer offers", () => {
  it("says what offering means, and that there are none yet", async () => {
    await mount([]);
    expect(screen.getByText(/Paired computers with the “use the apps this computer offers” permission can use/)).toBeTruthy();
    expect(screen.getByText("No apps on this computer yet.")).toBeTruthy();
  });

  it("says why the list could not be read, and reads again", async () => {
    vi.mocked(api.deviceApps).mockRejectedValueOnce(new DaemonError(500, "bad_request", "The daemon is unwell."));
    render(<OfferedApps />);
    await act(async () => undefined);
    expect(screen.getByRole("alert").textContent).toContain("The daemon is unwell.");
    vi.mocked(api.deviceApps).mockResolvedValue([app()]);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Read again" })));
    expect(row()).toBeTruthy();
  });

  it("adds only the two program kinds, with the offer switch and the output folder, then looks once", async () => {
    await mount([]);
    vi.mocked(api.addDeviceApp).mockResolvedValue(app({ offered: true, output_dir: "D:/renders", status: "unchecked" }));
    vi.mocked(api.probeDeviceApp).mockResolvedValue(app({ offered: true, output_dir: "D:/renders" }));
    fireEvent.click(screen.getByRole("button", { name: "Add an app" }));
    const form = screen.getByRole("form", { name: "Add an app" });
    const kinds = within(form).getAllByRole("radio");
    expect(kinds.map((b) => b.textContent)).toEqual([expect.stringContaining("An app on this computer"), expect.stringContaining("A tool she starts")]);
    fireEvent.click(kinds[0]!);
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: "http://127.0.0.1:8080/" } });
    fireEvent.change(within(form).getByLabelText("Output folder (optional)"), { target: { value: "D:/renders" } });
    const offer = within(form).getByRole("switch");
    expect(offer.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(offer);
    expect(offer.getAttribute("aria-checked")).toBe("true");
    vi.mocked(api.deviceApps).mockResolvedValue([app({ offered: true, output_dir: "D:/renders" })]);
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Add this app" })));
    expect(api.addDeviceApp).toHaveBeenCalledWith({ kind: "mcp_http", address: "http://127.0.0.1:8080/", output_dir: "D:/renders", offered: true });
    expect(api.probeDeviceApp).toHaveBeenCalledWith("app_0001");
    expect(row().textContent).toContain("Offered to paired computers");
    expect(row().textContent).toContain("D:/renders");
    expect(screen.queryByRole("form", { name: "Add an app" })).toBeNull();
  });

  it("sends a tool's command as its arguments, and an access key only for the app here, never shown back", async () => {
    expect(argvOf("notes-tool --serve")).toEqual(["notes-tool", "--serve"]);
    expect(argvOf("notes tool\n--serve\n\n")).toEqual(["notes tool", "--serve"]);
    await mount([]);
    vi.mocked(api.addDeviceApp).mockResolvedValue(app());
    vi.mocked(api.probeDeviceApp).mockResolvedValue(app());
    fireEvent.click(screen.getByRole("button", { name: "Add an app" }));
    const form = screen.getByRole("form", { name: "Add an app" });
    fireEvent.click(within(form).getAllByRole("radio")[0]!);
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: "http://127.0.0.1:8080/" } });
    const key = within(form).getByLabelText("Access key (optional)") as HTMLInputElement;
    expect(key.type).toBe("password");
    fireEvent.change(key, { target: { value: "sk-test-not-a-secret" } });
    vi.mocked(api.deviceApps).mockResolvedValue([app()]);
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Add this app" })));
    expect(api.addDeviceApp).toHaveBeenCalledWith({ kind: "mcp_http", address: "http://127.0.0.1:8080/", token: "sk-test-not-a-secret", offered: false });
    expect(document.body.innerHTML).not.toContain("sk-test-not-a-secret");
  });

  it("a refused add keeps the form open with the daemon's reason", async () => {
    await mount([]);
    vi.mocked(api.addDeviceApp).mockRejectedValue(new DaemonError(400, "bad_request", "Nothing answers at that address."));
    fireEvent.click(screen.getByRole("button", { name: "Add an app" }));
    const form = screen.getByRole("form", { name: "Add an app" });
    fireEvent.click(within(form).getAllByRole("radio")[1]!);
    fireEvent.change(within(form).getByLabelText("Command"), { target: { value: "notes-tool --serve" } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Add this app" })));
    expect(api.addDeviceApp).toHaveBeenCalledWith({ kind: "mcp_stdio", argv: ["notes-tool", "--serve"], offered: false });
    expect(within(form).getByRole("alert").textContent).toContain("Nothing answers at that address.");
  });
});

describe("changing what this computer offers", () => {
  it("the offer is a switch on the row", async () => {
    await mount([app({ offered: true, output_dir: "D:/renders" })]);
    const offer = screen.getByRole("switch", { name: /Offer Gravitone to paired computers/ });
    expect(offer.getAttribute("aria-checked")).toBe("true");
    expect(row().textContent).toContain("Offered to paired computers");
    vi.mocked(api.patchDeviceApp).mockResolvedValue(app({ offered: false, output_dir: "D:/renders" }));
    await act(async () => fireEvent.click(offer));
    expect(api.patchDeviceApp).toHaveBeenCalledWith("app_0001", { offered: false });
    expect(screen.getByRole("switch", { name: /Offer Gravitone to paired computers/ }).getAttribute("aria-checked")).toBe("false");
    expect(row().dataset.offered).toBe("no");
    expect(row().textContent).toContain("Kept to this computer");
  });

  it("the output folder is changed in place, and emptied to clear it", async () => {
    await mount([app({ offered: true, output_dir: "D:/renders" })]);
    expect(row().textContent).toContain("Files from D:/renders");
    fireEvent.click(screen.getByRole("button", { name: "Change Gravitone's output folder" }));
    const form = screen.getByRole("form", { name: "Gravitone's output folder" });
    const field = within(form).getByLabelText("Output folder") as HTMLInputElement;
    expect(field.value).toBe("D:/renders");
    vi.mocked(api.patchDeviceApp).mockResolvedValue(app({ offered: true }));
    fireEvent.change(field, { target: { value: "   " } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Save folder" })));
    expect(api.patchDeviceApp).toHaveBeenCalledWith("app_0001", { output_dir: "" });
    expect(screen.queryByRole("form", { name: "Gravitone's output folder" })).toBeNull();
    expect(row().textContent).toContain("No output folder");
  });

  it("a refused folder keeps the form open with the reason", async () => {
    await mount([app({ offered: true })]);
    vi.mocked(api.patchDeviceApp).mockRejectedValue(new DaemonError(400, "bad_request", "That output folder does not exist."));
    fireEvent.click(screen.getByRole("button", { name: "Change Gravitone's output folder" }));
    const form = screen.getByRole("form", { name: "Gravitone's output folder" });
    fireEvent.change(within(form).getByLabelText("Output folder"), { target: { value: "D:/nowhere" } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Save folder" })));
    expect(api.patchDeviceApp).toHaveBeenCalledWith("app_0001", { output_dir: "D:/nowhere" });
    expect(within(form).getByRole("alert").textContent).toContain("That output folder does not exist.");
    expect(screen.getByRole("form", { name: "Gravitone's output folder" })).toBeTruthy();
  });

  it("is looked at again on request, and removed only after it asks", async () => {
    await mount([app({ status: "unchecked", tools: [] })]);
    vi.mocked(api.probeDeviceApp).mockResolvedValue(app());
    await act(async () => fireEvent.click(within(row()).getByRole("button", { name: "Check" })));
    expect(api.probeDeviceApp).toHaveBeenCalledWith("app_0001");
    expect(row().textContent).toContain("2 tools");
    fireEvent.click(within(row()).getByRole("button", { name: "2 tools" }));
    expect(row().textContent).toContain("list_scenes");
    expect(row().textContent).toContain("asks you first");
    vi.mocked(api.removeDeviceApp).mockResolvedValue(undefined);
    fireEvent.click(within(row()).getByRole("button", { name: "Remove" }));
    expect(api.removeDeviceApp).not.toHaveBeenCalled();
    const ask = screen.getByRole("group", { name: "Remove Gravitone?" });
    expect(ask.textContent).toContain("Paired computers can no longer use Gravitone.");
    vi.mocked(api.deviceApps).mockResolvedValue([]);
    await act(async () => fireEvent.click(within(ask).getByRole("button", { name: "Remove it" })));
    expect(api.removeDeviceApp).toHaveBeenCalledWith("app_0001");
    expect(screen.queryByRole("group", { name: "Remove Gravitone?" })).toBeNull();
    expect(screen.getByText("No apps on this computer yet.")).toBeTruthy();
  });
});

describe("words the screen never uses", () => {
  it("nowhere in the offered apps, their forms or their tools", async () => {
    await mount([app({ offered: true, output_dir: "D:/renders" }), app({ app_id: "app_0002", kind: "mcp_stdio", label: "Notes", tools: [] })]);
    const seen: string[] = [document.body.textContent ?? ""];
    for (const b of screen.getAllByRole("button", { name: /tools?$/ })) fireEvent.click(b);
    seen.push(document.body.textContent ?? "");
    fireEvent.click(screen.getByRole("button", { name: "Add an app" }));
    for (const kind of within(screen.getByRole("form", { name: "Add an app" })).getAllByRole("radio")) {
      fireEvent.click(kind);
      seen.push(document.body.textContent ?? "");
      seen.push([...document.querySelectorAll("[placeholder],[aria-label]")].map((e) => `${e.getAttribute("placeholder") ?? ""} ${e.getAttribute("aria-label") ?? ""}`).join(" "));
    }
    // The tool names are the app's own words, shown as it named them; everything else is ours.
    for (const text of seen) expect(bannedIn(text.replace(/list_scenes|render_scene/g, ""))).toEqual([]);
  });
});
