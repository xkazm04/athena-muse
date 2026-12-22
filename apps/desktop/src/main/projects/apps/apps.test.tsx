import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { App, AppNew, AppTool } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import { OfferedApps } from "../../settings/devices/OfferedApps";
import { resetMain } from "../../store";
import { AddApp } from "./AddApp";
import { KIND_ORDER, argvOf, bodyOf, EMPTY_FORM } from "./words";

vi.mock("../../../lib/api");
vi.mock("../../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/daemon")>()),
  subscribe: vi.fn(() => () => undefined),
}));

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

const BANNED = ["mcp", "stdio", "record", "hands"];
const bannedIn = (text: string) => BANNED.filter((w) => text.toLowerCase().includes(w));

beforeEach(() => {
  resetMain();
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

/** Opens the chooser, picks a kind by its plain words, and returns the form. */
function pick(words: string) {
  fireEvent.click(screen.getByRole("button", { name: "Add app" }));
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${words}`) }));
  return screen.getByRole("form", { name: words });
}

describe("adding an app, kind first", () => {
  const added = vi.fn<(b: AppNew) => Promise<App>>();
  const probe = vi.fn<(id: string) => Promise<App>>();
  const mount = () => render(<AddApp kinds={KIND_ORDER} add={added} probe={probe} />);

  beforeEach(() => {
    added.mockImplementation(async (b) => app({ kind: b.kind, status: "unchecked", tools: [] }));
    probe.mockImplementation(async () => app());
  });

  it("offers the four kinds in plain words", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Add app" }));
    const group = screen.getByRole("group", { name: "What kind of app is it?" });
    const names = within(group)
      .getAllByRole("button")
      .map((b) => b.querySelector(".m-kind__name")?.textContent)
      .filter(Boolean);
    expect(names).toEqual(["A website", "A page on this computer", "An app on this computer", "A tool she starts"]);
  });

  it("a website posts its address and nothing else", async () => {
    mount();
    const form = pick("A website");
    expect(within(form).queryByLabelText(/Access key/)).toBeNull();
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: " https://example.com " } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Add this app" })));
    expect(added).toHaveBeenCalledWith({ kind: "website", address: "https://example.com" });
  });

  it("a page on this computer posts its address", async () => {
    mount();
    const form = pick("A page on this computer");
    expect((within(form).getByLabelText("Address") as HTMLInputElement).placeholder).toBe("http://localhost:3000");
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: "http://localhost:3000" } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Add this app" })));
    expect(added).toHaveBeenCalledWith({ kind: "local_page", address: "http://localhost:3000" });
  });

  it("an app on this computer carries its access key, typed in a password field and never shown back", async () => {
    mount();
    const form = pick("An app on this computer");
    const key = within(form).getByLabelText("Access key (optional)") as HTMLInputElement;
    expect(key.type).toBe("password");
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: "http://127.0.0.1:8080/" } });
    fireEvent.change(key, { target: { value: "s3cret-key-value" } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Add this app" })));
    expect(added).toHaveBeenCalledWith({ kind: "mcp_http", address: "http://127.0.0.1:8080/", token: "s3cret-key-value" });
    expect(document.body.textContent).not.toContain("s3cret-key-value");
  });

  it("a tool she starts posts argv: one part per line, or one line split at its spaces", async () => {
    mount();
    let form = pick("A tool she starts");
    expect(within(form).getByText(/One part per line, the program first\. A single line is split at its spaces\./)).toBeTruthy();
    fireEvent.change(within(form).getByLabelText("Command"), { target: { value: "notes-tool  --serve --port 7" } });
    fireEvent.change(within(form).getByLabelText("Name (optional)"), { target: { value: "Notes" } });
    fireEvent.change(within(form).getByLabelText("Output folder (optional)"), { target: { value: "D:/out" } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Add this app" })));
    expect(added).toHaveBeenLastCalledWith({ kind: "mcp_stdio", argv: ["notes-tool", "--serve", "--port", "7"], label: "Notes", output_dir: "D:/out" });

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    form = pick("A tool she starts");
    fireEvent.change(within(form).getByLabelText("Command"), { target: { value: "notes tool\n--title\nMy notes\n" } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Add this app" })));
    expect(added).toHaveBeenLastCalledWith({ kind: "mcp_stdio", argv: ["notes tool", "--title", "My notes"] });
  });

  it("an access key goes only with the app on this computer", () => {
    const form = { ...EMPTY_FORM, address: "https://example.com", key: "k", command: "a b" };
    expect(bodyOf("website", form)).toEqual({ kind: "website", address: "https://example.com" });
    expect(bodyOf("local_page", form)).toEqual({ kind: "local_page", address: "https://example.com" });
    expect(bodyOf("mcp_stdio", form)).toEqual({ kind: "mcp_stdio", argv: ["a", "b"] });
    expect(bodyOf("mcp_http", form).token).toBe("k");
    expect(argvOf("\n\n")).toEqual([]);
  });

  it("waits while it looks, then shows the tools it found with their marks", async () => {
    let finish: (a: App) => void = () => undefined;
    probe.mockImplementation(() => new Promise<App>((r) => (finish = r)));
    mount();
    const form = pick("An app on this computer");
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: "http://127.0.0.1:8080/" } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Add this app" })));
    expect(screen.getByRole("status").textContent).toContain("Athena is looking at what it offers...");
    await act(async () => finish(app()));
    const found = screen.getByRole("status");
    expect(found.textContent).toContain("Found 2 tools.");
    expect(found.textContent).toContain("list_scenes");
    expect(found.textContent).toContain("on its own");
    expect(found.textContent).toContain("asks you first");
  });

  it("shows why it could not be reached", async () => {
    probe.mockResolvedValue(app({ status: "unreachable", tools: [], reason: "Nothing answers at 127.0.0.1:8080." }));
    mount();
    const form = pick("An app on this computer");
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: "http://127.0.0.1:8080/" } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Add this app" })));
    expect(screen.getByRole("status").textContent).toContain("can't reach");
    expect(screen.getByRole("status").textContent).toContain("Nothing answers at 127.0.0.1:8080.");
  });

  it("a refusal stays in place beside the form", async () => {
    added.mockRejectedValue(new DaemonError(400, "bad_request", "That is a page on this computer: choose that kind."));
    mount();
    const form = pick("A website");
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: "http://localhost:3000" } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Add this app" })));
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("That is a page on this computer: choose that kind.");
    expect(alert.className).toContain("m-error");
    expect(screen.getByRole("form", { name: "A website" })).toBeTruthy();
    expect(probe).not.toHaveBeenCalled();
  });
});

describe("apps this computer offers", () => {
  it("adds only the two program kinds, with the offer switch and the output folder", async () => {
    vi.mocked(api.deviceApps).mockResolvedValue([]);
    vi.mocked(api.addDeviceApp).mockResolvedValue(app({ offered: true, output_dir: "D:/renders" }));
    vi.mocked(api.probeDeviceApp).mockResolvedValue(app({ offered: true, output_dir: "D:/renders" }));
    render(<OfferedApps />);
    await act(async () => undefined);
    expect(screen.getByText(/Paired computers with the “use the apps this computer offers” permission can use/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add app" }));
    const kinds = screen.getAllByRole("button").filter((b) => b.classList.contains("m-kind"));
    expect(kinds.map((b) => b.dataset.kind)).toEqual(["mcp_http", "mcp_stdio"]);
    fireEvent.click(kinds[0]!);
    const form = screen.getByRole("form", { name: "An app on this computer" });
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: "http://127.0.0.1:8080/" } });
    fireEvent.change(within(form).getByLabelText("Output folder (optional)"), { target: { value: "D:/renders" } });
    const offer = within(form).getByRole("switch", { name: "Offer to paired computers" });
    expect(offer.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(offer);
    expect(offer.getAttribute("aria-checked")).toBe("true");
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Add this app" })));
    expect(api.addDeviceApp).toHaveBeenCalledWith({ kind: "mcp_http", address: "http://127.0.0.1:8080/", output_dir: "D:/renders", offered: true });
    expect(api.probeDeviceApp).toHaveBeenCalledWith("app_0001");
    const row = document.querySelector('[data-role="device-app"]')!;
    expect(row.textContent).toContain("Offered to paired computers");
    expect(row.textContent).toContain("D:/renders");
  });
});

describe("changing what this computer offers", () => {
  const mount = async (one: App) => {
    vi.mocked(api.deviceApps).mockResolvedValue([one]);
    render(<OfferedApps />);
    await act(async () => undefined);
    return () => document.querySelector<HTMLElement>('[data-role="device-app"]')!;
  };

  it("the offer is a switch on the row", async () => {
    const row = await mount(app({ offered: true, output_dir: "D:/renders" }));
    const offer = screen.getByRole("switch", { name: "Offer Gravitone to paired computers" });
    expect(offer.getAttribute("aria-checked")).toBe("true");
    expect(row().textContent).toContain("Offered to paired computers");
    vi.mocked(api.patchDeviceApp).mockResolvedValue(app({ offered: false, output_dir: "D:/renders" }));
    await act(async () => fireEvent.click(offer));
    expect(api.patchDeviceApp).toHaveBeenCalledWith("app_0001", { offered: false });
    expect(screen.getByRole("switch", { name: "Offer Gravitone to paired computers" }).getAttribute("aria-checked")).toBe("false");
    expect(row().dataset.offered).toBe("no");
    expect(row().textContent).toContain("Kept to this computer");
  });

  it("the output folder is changed in place, and emptied to clear it", async () => {
    const row = await mount(app({ offered: true, output_dir: "D:/renders" }));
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
    await mount(app({ offered: true }));
    vi.mocked(api.patchDeviceApp).mockRejectedValue(new DaemonError(400, "bad_request", "That output folder does not exist."));
    fireEvent.click(screen.getByRole("button", { name: "Change Gravitone's output folder" }));
    const form = screen.getByRole("form", { name: "Gravitone's output folder" });
    fireEvent.change(within(form).getByLabelText("Output folder"), { target: { value: "D:/nowhere" } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Save folder" })));
    expect(api.patchDeviceApp).toHaveBeenCalledWith("app_0001", { output_dir: "D:/nowhere" });
    expect(screen.getByRole("alert").textContent).toBe("That output folder does not exist.");
    expect(screen.getByRole("form", { name: "Gravitone's output folder" })).toBeTruthy();
  });
});

describe("words the screen never uses", () => {
  it("nowhere in the add form or the offered panel", async () => {
    vi.mocked(api.deviceApps).mockResolvedValue([app({ offered: true, output_dir: "D:/renders" })]);
    render(
      <>
        <AddApp kinds={KIND_ORDER} add={vi.fn()} probe={vi.fn()} />
        <OfferedApps />
      </>,
    );
    await act(async () => undefined);
    const seen: string[] = [document.body.textContent ?? ""];
    for (const add of screen.getAllByRole("button", { name: "Add app" })) fireEvent.click(add);
    seen.push(document.body.textContent ?? "");
    for (const kind of KIND_ORDER) {
      const choice = document.querySelector<HTMLButtonElement>(`.m-kind[data-kind="${kind}"]`)!;
      fireEvent.click(choice);
      seen.push(document.body.textContent ?? "");
      const attrs = [...document.querySelectorAll("[placeholder],[aria-label]")].map((e) => `${e.getAttribute("placeholder") ?? ""} ${e.getAttribute("aria-label") ?? ""}`);
      seen.push(attrs.join(" "));
      fireEvent.click(screen.getAllByRole("button", { name: "Choose another kind" })[0]!);
    }
    for (const text of seen) expect(bannedIn(text)).toEqual([]);
  });
});
