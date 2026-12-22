// A project's apps, on its page (ADR 0025, ADR 0026, ADR 0099): listed by kind with what the last look
// found; added kind first (an address, a command as its arguments, an access key only for the app on
// this computer and never shown back), then looked at once; a refusal beside the form; one layer down,
// looked at again, removed on a hold, and a paired computer's copy attached from what it offers or
// detached on a hold; and an `app` event reading the list again. The pure body an add sends is in
// places.test.tsx.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { App, AppTool, EngineStatus, OfferedApp, SpaceSummary } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
import type { DevicesView } from "../../../lib/fleet";
import { Shell } from "../../../main/App";
import { resetMain, useMain } from "../../../main/store";
import { setLocale } from "../../locale/t";
import { useLocalPrefs } from "../../prefs";
import { resetShell } from "../../shell/state";
import { resetTurn } from "../../shell/turn";
import { resetVoice } from "../../shell/words";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/daemon")>()),
  getConnection: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  streamRun: vi.fn(),
}));

// --- fixtures (invented) ---

const engine: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };
const A: SpaceSummary = {
  id: "spc_a",
  name: "Studio",
  brief: "Render the week's scenes",
  apps: [],
  hue: 210,
  created: "2026-12-01T10:00:00Z",
  updated: "2026-12-10T10:00:00Z",
  counts: { episodes: 2, facts: 3 },
};

const LIST: AppTool = { name: "list_scenes", description: "Lists the scenes", access: "auto" };
const RENDER: AppTool = { name: "render_scene", description: "Renders one scene", access: "gated" };
const PUBLISH: AppTool = { name: "publish", description: "Publishes a finished scene", access: "gated" };

const app = (over: Partial<App> = {}): App => ({
  app_id: "app_0001",
  kind: "mcp_http",
  label: "Gravitone",
  slug: "gravitone",
  address: "http://127.0.0.1:8080/",
  status: "ok",
  tools: [LIST, RENDER],
  remotes: [],
  sealed: false,
  ...over,
});
const STUDIO_COPY = { peer_id: "dev_0000000000a2", device: "Studio PC", remote_app_id: "app_b001", status: "ok" as const, tools: [LIST, RENDER, PUBLISH] };
const FOUR: App[] = [
  app({ app_id: "web_aaaaaaaaaa", kind: "website", label: "example.com", slug: "example_com", address: "https://example.com", status: "unchecked", tools: [] }),
  app({ app_id: "web_bbbbbbbbbb", kind: "local_page", label: "localhost:3000", slug: "localhost_3000", address: "http://localhost:3000", status: "unreachable", tools: [], reason: "Nothing answers at localhost:3000." }),
  app({ remotes: [STUDIO_COPY] }),
  app({ app_id: "app_0002", kind: "mcp_stdio", label: "Notes", slug: "notes", address: "notes-tool --serve", argv: ["notes-tool", "--serve"], status: "refused", tools: [], reason: "The tool stopped as it started." }),
];

const devices = (): DevicesView =>
  ({
    ok: true,
    self: { device_id: "dev_0000000000a1", name: "Study PC" },
    peers: [
      { peer_id: "dev_0000000000a2", name: "Studio PC", kind: "pc", grants: ["chat", "apps"], created: "2026-10-20T09:00:00Z", expires: null, last_seen: null },
      { peer_id: "dev_0000000000a3", name: "Phone", kind: "phone", grants: ["chat"], created: "2026-10-20T09:00:00Z", expires: null, last_seen: null },
    ],
    pending: [],
    beacon: { on: false, url: null },
    overlay: { state: "up" },
    listener: { up: true, address: null, port: 17491, error: null },
    joining: [],
  }) as unknown as DevicesView;

const OFFERED: OfferedApp = { app_id: "app_b001", kind: "mcp_http", label: "Gravitone", tools: [LIST, RENDER, PUBLISH], has_output: false };

async function open(apps: App[]) {
  vi.mocked(api.spaceApps).mockResolvedValue(apps);
  window.location.hash = "#projects/spc_a";
  resetMain();
  useMain.setState({ spaces: [A], spacesLoad: "ready", engine, active: "", waiting: [] });
  await act(async () => {
    render(<Shell />);
  });
}

const appsPanel = () => screen.getByRole("region", { name: "Apps" });
const rowNames = () => [...appsPanel().querySelectorAll(".lm-pl-stack > .lm-rows > .lm-row")].map((r) => [r.querySelector("b")!.textContent, r.querySelector("small")!.textContent, r.querySelector(".lm-pl-state")!.textContent]);

/** Opens one app's record, one layer down. */
async function openApp(label: string) {
  await act(async () => void fireEvent.click(within(appsPanel()).getByRole("button", { name: new RegExp(`^${label}`) })));
  return screen.getByRole("region", { name: label });
}

/** Holds a hold-to-confirm button until it fills (motion stilled, so a moment is enough). */
async function hold(button: HTMLElement) {
  await act(async () => {
    fireEvent.pointerDown(button);
    await new Promise((r) => setTimeout(r, 40));
  });
}

/** The add form, past its kind. */
async function addForm(kind: string) {
  await act(async () => void fireEvent.click(within(appsPanel()).getByRole("button", { name: "Add an app" })));
  await act(async () => void fireEvent.click(within(screen.getByRole("group", { name: "What is it?" })).getByRole("button", { name: new RegExp(`^${kind}`) })));
  return screen.getByRole("form", { name: kind });
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.retention).mockResolvedValue({ space_id: "spc_a", kept: [], stopped: [], elsewhere: "", erase: "Erasing Studio removes its memory." });
  vi.mocked(api.spaceRoutines).mockResolvedValue([]);
  vi.mocked(api.spaceSites).mockResolvedValue([]);
  vi.mocked(api.listAgents).mockResolvedValue([]);
  vi.mocked(api.devices).mockResolvedValue(devices());
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
  document.documentElement.removeAttribute("data-motion");
});

describe("a project's apps", () => {
  it("lists the four kinds in plain words with what the last look found, their tools and their copies", async () => {
    await open(FOUR);
    expect(api.spaceApps).toHaveBeenCalledWith("spc_a");
    expect(rowNames()).toEqual([
      ["example.com", "A website", "not checked yet"],
      ["localhost:3000", "A page on this computer", "can't reach"],
      ["Gravitone", "An app on this computer · 2 tools · 1 copy on another computer", "ok"],
      ["Notes", "A tool she starts · 0 tools", "refused"],
    ]);
    expect(appsPanel().querySelector(".lm-ph")!.textContent).toContain("4 apps");
  });

  it("opens one a layer down with where it is, what the last look found and why, and its tools with their marks", async () => {
    await open(FOUR);
    const notes = await openApp("Notes");
    expect(within(notes).getByText("notes-tool --serve")).toBeTruthy();
    expect(within(notes).getByText(/refused · The tool stopped as it started\./)).toBeTruthy();
    expect(within(notes).getByText("It offers no tools yet. Look again once it is running.")).toBeTruthy();
    await act(async () => void fireEvent.keyDown(window, { key: "Escape" }));
    const gravitone = await openApp("Gravitone");
    const tools = [...gravitone.querySelectorAll(".lm-pl-list li")].map((li) => li.textContent);
    expect(tools).toEqual(["list_sceneson its own · Lists the scenes", "render_sceneasks you first · Renders one scene"]);
  });

  it("says why the apps could not be read, and reads again", async () => {
    vi.mocked(api.spaceApps).mockRejectedValueOnce(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    window.location.hash = "#projects/spc_a";
    resetMain();
    useMain.setState({ spaces: [A], spacesLoad: "ready", engine, active: "", waiting: [] });
    await act(async () => {
      render(<Shell />);
    });
    expect(within(appsPanel()).getByRole("alert").textContent).toContain("not reachable");
    vi.mocked(api.spaceApps).mockResolvedValue(FOUR);
    await act(async () => void fireEvent.click(within(appsPanel()).getByRole("button", { name: "Try again" })));
    expect(rowNames()).toHaveLength(4);
  });

  it("an app event for this project reads its apps again; another project's does not", async () => {
    await open([]);
    expect(within(appsPanel()).getByText("No apps yet: websites and pages she opens, and programs on this computer she can use.")).toBeTruthy();
    vi.mocked(api.spaceApps).mockResolvedValue([FOUR[0]!]);
    await act(async () => useMain.getState().handleEvent({ type: "app", space_id: "spc_other" }));
    expect(api.spaceApps).toHaveBeenCalledTimes(1);
    await act(async () => useMain.getState().handleEvent({ type: "app", space_id: "spc_a" }));
    expect(api.spaceApps).toHaveBeenCalledTimes(2);
    expect(rowNames().map((r) => r[0])).toEqual(["example.com"]);
  });
});

describe("adding an app, kind first", () => {
  it("offers the four kinds in plain words, and Cancel goes back", async () => {
    await open([]);
    await act(async () => void fireEvent.click(within(appsPanel()).getByRole("button", { name: "Add an app" })));
    const which = screen.getByRole("group", { name: "What is it?" });
    expect([...which.querySelectorAll(".lm-row b")].map((b) => b.textContent)).toEqual(["A website", "A page on this computer", "An app on this computer", "A tool she starts"]);
    await act(async () => void fireEvent.click(within(which).getByRole("button", { name: "Cancel" })));
    expect(screen.queryByRole("group", { name: "What is it?" })).toBeNull();
  });

  it("a website posts its address and nothing else, then is looked at once and says what was found", async () => {
    await open([FOUR[3]!]);
    const added = app({ app_id: "web_aaaaaaaaaa", kind: "website", label: "example.com", slug: "example_com", address: "https://example.com", status: "unchecked", tools: [] });
    vi.mocked(api.addSpaceApp).mockResolvedValue(added);
    const look = deferred<App>();
    vi.mocked(api.probeSpaceApp).mockReturnValueOnce(look.promise);
    const form = await addForm("A website");
    expect(within(form).queryByLabelText(/Access key/)).toBeNull();
    const submit = within(form).getByRole("button", { name: "Add it" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: " https://example.com " } });
    await act(async () => void fireEvent.click(submit));
    expect(api.addSpaceApp).toHaveBeenCalledWith("spc_a", { kind: "website", address: "https://example.com" });
    expect(screen.getByText("example.com is added. Athena is looking at it…")).toBeTruthy();
    await act(async () => look.resolve({ ...added, status: "ok" }));
    expect(api.probeSpaceApp).toHaveBeenCalledTimes(1);
    expect(api.probeSpaceApp).toHaveBeenCalledWith("spc_a", "web_aaaaaaaaaa");
    expect(screen.getByText("example.com is added. Athena looked: ok.")).toBeTruthy();
    expect(rowNames().map((r) => r.join(" | "))).toEqual(["Notes | A tool she starts · 0 tools | refused", "example.com | A website | ok"]);
    await act(async () => void fireEvent.click(within(appsPanel()).getByRole("button", { name: "Done" })));
    expect(within(appsPanel()).getByRole("button", { name: "Add an app" })).toBeTruthy();
  });

  it("the first app on a project with none keeps the line that says what was found", async () => {
    await open([]);
    expect(appsPanel().getAttribute("data-state")).toBe("empty");
    const added = app({ app_id: "web_cccccccccc", kind: "local_page", label: "localhost:3999", slug: "localhost_3999", address: "http://localhost:3999", status: "unchecked", tools: [] });
    vi.mocked(api.addSpaceApp).mockResolvedValue(added);
    vi.mocked(api.probeSpaceApp).mockResolvedValue({ ...added, status: "ok" });
    const form = await addForm("A page on this computer");
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: "http://localhost:3999" } });
    await act(async () => void fireEvent.click(within(form).getByRole("button", { name: "Add it" })));
    // the panel is no longer empty, and what was found is still said in it
    expect(appsPanel().getAttribute("data-state")).toBe("ready");
    expect(within(appsPanel()).getByRole("status").textContent).toContain("localhost:3999 is added. Athena looked: ok.");
    expect(rowNames().map((r) => r.join(" | "))).toEqual(["localhost:3999 | A page on this computer | ok"]);
  });

  it("a page on this computer posts its address, and says plainly when Athena could not reach it", async () => {
    await open([FOUR[0]!]);
    const added = app({ app_id: "web_bbbbbbbbbb", kind: "local_page", label: "localhost:3000", slug: "localhost_3000", address: "http://localhost:3000", status: "unchecked", tools: [] });
    vi.mocked(api.addSpaceApp).mockResolvedValue(added);
    vi.mocked(api.probeSpaceApp).mockResolvedValue({ ...added, status: "unreachable", reason: "Nothing answers at localhost:3000." });
    const form = await addForm("A page on this computer");
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: "http://localhost:3000" } });
    await act(async () => void fireEvent.click(within(form).getByRole("button", { name: "Add it" })));
    expect(api.addSpaceApp).toHaveBeenCalledWith("spc_a", { kind: "local_page", address: "http://localhost:3000" });
    expect(screen.getByText("localhost:3000 is added. Athena looked: can't reach.")).toBeTruthy();
    // wiring a page on this computer writes its site: the sites are read again
    expect(vi.mocked(api.spaceSites).mock.calls.length).toBeGreaterThan(1);
  });

  it("an app on this computer carries its access key, typed in a password field and never shown back", async () => {
    const KEY = "gt_live_0123456789abcdef";
    await open([]);
    const added = app({ sealed: true, status: "unchecked" });
    vi.mocked(api.addSpaceApp).mockResolvedValue(added);
    vi.mocked(api.probeSpaceApp).mockResolvedValue({ ...added, status: "ok" });
    const form = await addForm("An app on this computer");
    const key = within(form).getByLabelText("Access key (if it asks for one)") as HTMLInputElement;
    expect(key.type).toBe("password");
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: "http://127.0.0.1:8080/" } });
    fireEvent.change(key, { target: { value: KEY } });
    fireEvent.change(within(form).getByLabelText("Name (optional)"), { target: { value: " Gravitone " } });
    await act(async () => void fireEvent.click(within(form).getByRole("button", { name: "Add it" })));
    expect(api.addSpaceApp).toHaveBeenCalledWith("spc_a", { kind: "mcp_http", address: "http://127.0.0.1:8080/", token: KEY, label: "Gravitone" });
    expect(document.body.innerHTML).not.toContain(KEY);
    const record = await openApp("Gravitone");
    expect(within(record).getByText("http://127.0.0.1:8080/")).toBeTruthy();
    expect(document.body.innerHTML).not.toContain(KEY);
    for (const input of document.querySelectorAll("input")) expect(input.value).not.toContain(KEY);
  });

  it("an access key goes only with the app on this computer, and a tool she starts posts its command as its arguments", async () => {
    await open([FOUR[0]!]);
    const added = FOUR[3]!;
    vi.mocked(api.addSpaceApp).mockResolvedValue(added);
    vi.mocked(api.probeSpaceApp).mockResolvedValue(added);
    const form = await addForm("A tool she starts");
    expect(within(form).queryByLabelText(/Access key/)).toBeNull();
    expect(within(form).queryByLabelText("Address")).toBeNull();
    fireEvent.change(within(form).getByLabelText("Command, one argument per line"), { target: { value: "notes tool\n--serve\n" } });
    await act(async () => void fireEvent.click(within(form).getByRole("button", { name: "Add it" })));
    expect(api.addSpaceApp).toHaveBeenCalledWith("spc_a", { kind: "mcp_stdio", argv: ["notes tool", "--serve"] });
    expect(screen.getByText("Notes is added. Athena looked: refused.")).toBeTruthy();
  });

  it("a refusal stays in place beside the form, which keeps what was typed", async () => {
    await open([]);
    vi.mocked(api.addSpaceApp).mockRejectedValue(new DaemonError(400, "bad_request", "An address starts with http:// or https://."));
    const form = await addForm("A website");
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: "ftp://example.com" } });
    await act(async () => void fireEvent.click(within(form).getByRole("button", { name: "Add it" })));
    const still = screen.getByRole("form", { name: "A website" });
    expect(within(still).getByRole("alert").textContent).toBe("An address starts with http:// or https://.");
    expect((within(still).getByLabelText("Address") as HTMLInputElement).value).toBe("ftp://example.com");
    expect(api.probeSpaceApp).not.toHaveBeenCalled();
  });

  it("says so when it was added but could not be looked at", async () => {
    await open([FOUR[3]!]);
    const added = FOUR[0]!;
    vi.mocked(api.addSpaceApp).mockResolvedValue(added);
    vi.mocked(api.probeSpaceApp).mockRejectedValue(new DaemonError(503, "bad_request", "Her browser is not open."));
    const form = await addForm("A website");
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: "https://example.com" } });
    await act(async () => void fireEvent.click(within(form).getByRole("button", { name: "Add it" })));
    expect(screen.getByText("example.com is added, but Athena could not look at it: Her browser is not open.")).toBeTruthy();
    expect(rowNames().map((r) => r[0])).toEqual(["Notes", "example.com"]);
  });
});

describe("one app, a layer down", () => {
  it("looks again on request, and a refused look stays beside it", async () => {
    await open(FOUR);
    vi.mocked(api.probeSpaceApp).mockResolvedValueOnce({ ...FOUR[1]!, status: "ok", reason: undefined });
    const page = await openApp("localhost:3000");
    await act(async () => void fireEvent.click(within(page).getByRole("button", { name: "Look again" })));
    expect(api.probeSpaceApp).toHaveBeenCalledWith("spc_a", "web_bbbbbbbbbb");
    expect(within(page).getAllByText(/^ok/).length).toBeGreaterThan(0);
    expect(rowNames()[1]).toEqual(["localhost:3000", "A page on this computer", "ok"]);
    vi.mocked(api.probeSpaceApp).mockRejectedValueOnce(new DaemonError(503, "bad_request", "Her browser is not open."));
    await act(async () => void fireEvent.click(within(page).getByRole("button", { name: "Look again" })));
    expect(within(page).getByRole("alert").textContent).toBe("Her browser is not open.");
  });

  it("removes only when held, then says it is gone and the list no longer has it", async () => {
    await open(FOUR);
    vi.mocked(api.removeSpaceApp).mockResolvedValue(undefined);
    const page = await openApp("example.com");
    const remove = within(page).getByRole("button", { name: "Hold to remove example.com" });
    fireEvent.click(remove);
    expect(api.removeSpaceApp).not.toHaveBeenCalled();
    await hold(remove);
    expect(api.removeSpaceApp).toHaveBeenCalledWith("spc_a", "web_aaaaaaaaaa");
    expect(within(screen.getByRole("region", { name: "example.com" })).getByText("example.com is no longer one of this project's apps.")).toBeTruthy();
    expect(rowNames().map((r) => r[0])).toEqual(["localhost:3000", "Gravitone", "Notes"]);
  });

  it("adds a paired computer's copy: asks that computer what it offers, then posts the one picked", async () => {
    await open([app()]);
    expect(api.devices).toHaveBeenCalled();
    vi.mocked(api.peerOffers).mockResolvedValue([OFFERED]);
    vi.mocked(api.attachRemote).mockResolvedValue(app({ remotes: [STUDIO_COPY] }));
    const page = await openApp("Gravitone");
    // a phone is never offered: only the paired computers
    expect(within(page).queryByRole("button", { name: /Phone/ })).toBeNull();
    await act(async () => void fireEvent.click(within(page).getByRole("button", { name: "Add Studio PC's copy" })));
    expect(api.peerOffers).toHaveBeenCalledWith("dev_0000000000a2");
    expect(within(page).getByText("Which of Studio PC's apps is the same as Gravitone?")).toBeTruthy();
    await act(async () => void fireEvent.click(within(page).getByRole("button", { name: /Use this one/ })));
    expect(api.attachRemote).toHaveBeenCalledWith("spc_a", "app_0001", { peer_id: "dev_0000000000a2", remote_app_id: "app_b001" });
    expect(within(page).getByText("on Studio PC")).toBeTruthy();
    expect(within(page).queryByRole("button", { name: "Add Studio PC's copy" })).toBeNull();
    expect(rowNames()[0]![1]).toBe("An app on this computer · 2 tools · 1 copy on another computer");
  });

  it("says plainly when a paired computer cannot be asked, or offers nothing", async () => {
    await open([app()]);
    vi.mocked(api.peerOffers).mockRejectedValueOnce(new DaemonError(502, "bad_request", "Studio PC did not answer."));
    const page = await openApp("Gravitone");
    await act(async () => void fireEvent.click(within(page).getByRole("button", { name: "Add Studio PC's copy" })));
    expect(within(page).getByRole("alert").textContent).toBe("Studio PC did not answer.");
    vi.mocked(api.peerOffers).mockResolvedValueOnce([]);
    await act(async () => void fireEvent.click(within(page).getByRole("button", { name: "Add Studio PC's copy" })));
    expect(within(page).getByText("Studio PC offers no apps to this computer yet. On Studio PC, add one in Settings, Devices.")).toBeTruthy();
  });

  it("stops using a paired computer's copy only when held; a refused detach stays in place, saying why", async () => {
    await open([app({ remotes: [STUDIO_COPY] })]);
    vi.mocked(api.detachRemote).mockRejectedValueOnce(new DaemonError(409, "bad_request", "Studio PC's copy is in use by a running chore."));
    const page = await openApp("Gravitone");
    const copy = page.querySelector<HTMLElement>(".lm-pl-copy")!;
    expect(copy.textContent).toContain("on Studio PC");
    expect(copy.textContent).toContain("ok · 3 tools");
    fireEvent.click(within(copy).getByRole("button", { name: "Hold to stop using it" }));
    expect(api.detachRemote).not.toHaveBeenCalled();
    await hold(within(copy).getByRole("button", { name: "Hold to stop using it" }));
    expect(api.detachRemote).toHaveBeenCalledWith("spc_a", "app_0001", "dev_0000000000a2");
    expect(within(copy).getByRole("alert").textContent).toBe("Studio PC's copy is in use by a running chore.");
    expect(page.querySelector(".lm-pl-copy")).toBeTruthy();
  });

  it("a held detach takes the copy away and the paired computer can be added again", async () => {
    await open([app({ remotes: [STUDIO_COPY] })]);
    vi.mocked(api.detachRemote).mockResolvedValue([app()]);
    const page = await openApp("Gravitone");
    await hold(within(page).getByRole("button", { name: "Hold to stop using it" }));
    expect(page.querySelector(".lm-pl-copy")).toBeNull();
    expect(within(page).getByRole("button", { name: "Add Studio PC's copy" })).toBeTruthy();
    expect(rowNames()[0]![1]).toBe("An app on this computer · 2 tools");
  });
});

describe("words the screen never uses", () => {
  it("nowhere in the apps, the kinds, the add form or an app's record", async () => {
    const banned = ["mcp", "stdio", "record", "hands", "token"];
    const said = () => banned.filter((w) => appsPanel().textContent!.toLowerCase().includes(w));
    await open(FOUR);
    expect(said()).toEqual([]);
    await act(async () => void fireEvent.click(within(appsPanel()).getByRole("button", { name: "Add an app" })));
    expect(said()).toEqual([]);
    await act(async () => void fireEvent.click(within(screen.getByRole("group", { name: "What is it?" })).getByRole("button", { name: /^An app on this computer/ })));
    expect(said()).toEqual([]);
    await openApp("Gravitone");
    expect(said()).toEqual([]);
  });
});
