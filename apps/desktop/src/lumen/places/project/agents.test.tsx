// The outside agents that may use a project, on its page (spark agent-leases, ADR 0099): each by the name
// it was given, what it says it is, where it stands and the calls without asking it has used; checking
// before the first answer and a failed read never shown as none; connecting one a layer down (only a
// name and a time when everything is ticked, else exactly the body asked for, nothing sent while the form
// is wrong, a refusal under it); the config shown once, only in its block, copied, and gone on Done or
// Escape; revoking at once; and its notes shown as text. The pure tool names and body are in
// places.test.tsx.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { AgentConnect, AgentLease, App, AppTool, EngineStatus, SpaceSummary } from "../../../lib/contract";
import { DaemonError } from "../../../lib/daemon";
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
  id: "spc_a1",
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
const APPS: App[] = [
  {
    app_id: "app_0001",
    kind: "mcp_http",
    label: "Gravitone",
    slug: "gravitone",
    address: "http://127.0.0.1:8080/",
    status: "ok",
    tools: [LIST, RENDER],
    remotes: [{ peer_id: "dev_0000000000a2", device: "Studio PC", remote_app_id: "app_b001", status: "ok", tools: [LIST, RENDER, PUBLISH] }],
    sealed: false,
  },
  { app_id: "web_aaaaaaaaaa", kind: "website", label: "example.com", slug: "example_com", address: "https://example.com", status: "ok", tools: [], remotes: [], sealed: false },
];

const lease = (over: Partial<AgentLease> = {}): AgentLease => ({
  id: "lse_0001",
  space_id: "spc_a1",
  label: "Claude in the studio",
  state: "connected",
  created: "2026-12-22T09:00:00Z",
  expires: "2026-12-22T13:00:00Z",
  tools: [],
  notes: 2,
  client: "Claude Code",
  ...over,
});
const CONNECTED = lease({ ceiling: { tools: ["gravitone__render_scene"], max_calls: 10, used: 3, deadline: "2026-12-22T10:00:00Z", signed: true } });
const WAITING = lease({ id: "lse_0002", label: "Night builder", state: "waiting", client: undefined, notes: 0, ceiling: { tools: ["gravitone__render_scene"], max_calls: 5, used: 0, deadline: "2026-12-22T10:00:00Z", signed: false } });
const USED_UP = lease({ id: "lse_0003", label: "Renderer", notes: 0, ceiling: { tools: ["gravitone__render_scene"], max_calls: 4, used: 4, deadline: "2026-12-22T10:00:00Z", signed: true } });
const ENDED = lease({ id: "lse_0004", label: "Yesterday's helper", state: "ended", notes: 1 });

const SECRET = "sk-lease-0123456789abcdef";
const CONNECT: AgentConnect = {
  lease: lease({ id: "lse_0009", label: "Builder", client: undefined, notes: 0 }),
  url: "http://127.0.0.1:8765/mcp/lse_0009",
  token: SECRET,
  config: `{"mcpServers":{"athena":{"url":"http://127.0.0.1:8765/mcp/lse_0009","headers":{"Authorization":"Bearer ${SECRET}"}}}}`,
};

async function open(agents: AgentLease[]) {
  vi.mocked(api.listAgents).mockResolvedValue(agents);
  window.location.hash = "#projects/spc_a1";
  resetMain();
  useMain.setState({ spaces: [A], spacesLoad: "ready", engine, active: "", waiting: [] });
  await act(async () => {
    render(<Shell />);
  });
}

const agentsPanel = () => screen.getByRole("region", { name: "Agents" });
const rows = () => [...agentsPanel().querySelectorAll<HTMLElement>(".lm-pl-agent")];
const rowOf = (label: string) => rows().find((r) => r.querySelector("b")?.textContent === label)!;
const standing = (row: HTMLElement) => row.querySelector(".lm-pl-state")!.textContent;

/** The connect form, one layer down in the agents' column, once the project's apps are read. */
async function openConnect() {
  await act(async () => void fireEvent.click(within(agentsPanel()).getByRole("button", { name: "Let an agent use this project" })));
  return screen.getByRole("form", { name: "Let an agent use this project" });
}
const nameField = (form: HTMLElement) => within(form).getByLabelText(/^Name/) as HTMLInputElement;
const notReady = (form: HTMLElement) => form.querySelector("small.lm-pl-meta")?.textContent ?? "";
const connectButton = (form: HTMLElement) => within(form).getByRole("button", { name: "Connect" }) as HTMLButtonElement;

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.retention).mockResolvedValue({ space_id: "spc_a1", kept: [], stopped: [], elsewhere: "", erase: "Erasing Studio removes its memory." });
  vi.mocked(api.spaceRoutines).mockResolvedValue([]);
  vi.mocked(api.spaceSites).mockResolvedValue([]);
  vi.mocked(api.spaceApps).mockResolvedValue(APPS);
  vi.mocked(api.devices).mockResolvedValue({ peers: [] } as never);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
});

describe("the agents a project lets in", () => {
  it("lists each by the name it was given, what it says it is, where it stands and the calls without asking it has used", async () => {
    await open([CONNECTED, WAITING, USED_UP, ENDED]);
    expect(api.listAgents).toHaveBeenCalledWith("spc_a1");
    expect(rows().map((r) => r.querySelector("b")!.textContent)).toEqual(["Claude in the studio", "Night builder", "Renderer", "Yesterday's helper"]);
    expect(rowOf("Claude in the studio").textContent).toContain("says it is Claude Code");
    expect(standing(rowOf("Claude in the studio"))).toMatch(/^Connected, ends /);
    expect(rowOf("Claude in the studio").textContent).toContain("Calls without asking: 3 of 10 used.");
    // not signed yet: it says it waits, and no count is shown
    expect(standing(rowOf("Night builder"))).toBe("Waiting for your signature to run calls unattended");
    expect(rowOf("Night builder").textContent).not.toContain("Calls without asking");
    expect(rowOf("Renderer").textContent).toContain("Calls without asking: 4 of 4 used. Each call asks you now.");
    expect(standing(rowOf("Yesterday's helper"))).toBe("Ended");
    expect(within(rowOf("Yesterday's helper")).queryByRole("button", { name: /Revoke/ })).toBeNull();
    expect(agentsPanel().querySelector(".lm-ph")!.textContent).toContain("3 connected");
  });

  it("checks before the first answer, says a failed read is not none, and reads again on Try again", async () => {
    vi.mocked(api.listAgents).mockReturnValueOnce(new Promise(() => undefined));
    window.location.hash = "#projects/spc_a1";
    resetMain();
    useMain.setState({ spaces: [A], spacesLoad: "ready", engine, active: "", waiting: [] });
    await act(async () => {
      render(<Shell />);
    });
    expect(within(agentsPanel()).getByRole("status").textContent).toBe("Checking for agents…");
    cleanup();
    vi.mocked(api.listAgents).mockRejectedValueOnce(new DaemonError(0, "bad_request", "Athena's background service is not reachable"));
    window.location.hash = "#projects/spc_a1";
    await act(async () => {
      render(<Shell />);
    });
    expect(within(agentsPanel()).getByRole("alert").textContent).toContain("not reachable");
    expect(within(agentsPanel()).queryByText(/Another assistant/)).toBeNull();
    vi.mocked(api.listAgents).mockResolvedValue([CONNECTED]);
    await act(async () => void fireEvent.click(within(agentsPanel()).getByRole("button", { name: "Try again" })));
    expect(rows()).toHaveLength(1);
  });

  it("with none, says what an agent is, and a project that lets in all it may says so", async () => {
    await open([]);
    expect(within(agentsPanel()).getByText(/Another assistant, such as one on your computer that writes code/)).toBeTruthy();
    cleanup();
    await open(Array.from({ length: 8 }, (_, i) => lease({ id: `lse_${i}`, label: `Agent ${i}` })));
    expect((within(agentsPanel()).getByRole("button", { name: "Let an agent use this project" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(agentsPanel()).getByText("A project lets in at most 8 agents at once. Revoke one to let in another.")).toBeTruthy();
  });
});

describe("connecting an agent", () => {
  it("sends only a name and a time when everything is ticked", async () => {
    vi.mocked(api.connectAgent).mockResolvedValue(CONNECT);
    await open([]);
    const form = await openConnect();
    fireEvent.change(nameField(form), { target: { value: "  Builder  " } });
    await act(async () => void fireEvent.click(connectButton(form)));
    expect(api.connectAgent).toHaveBeenCalledWith("spc_a1", { label: "Builder", minutes: 30 });
  });

  it("sends exactly the body asked for: the tools by name and the calls without asking", async () => {
    vi.mocked(api.connectAgent).mockResolvedValue(CONNECT);
    await open([]);
    const form = await openConnect();
    fireEvent.change(nameField(form), { target: { value: "Builder" } });
    fireEvent.click(within(form).getByRole("button", { name: "60 minutes" }));
    fireEvent.click(within(form).getByRole("checkbox", { name: /^The report/ }));
    fireEvent.click(within(form).getByRole("checkbox", { name: /^Let it run some calls without asking/ }));
    // only the calls that ask first may run without asking: one per copy, named where it is
    const freeSet = [...form.querySelectorAll("fieldset")].find((f) => f.querySelector("legend")?.textContent === "Calls it may run without asking")!;
    const free = [...freeSet.querySelectorAll<HTMLElement>(".lm-pl-tick b")].map((b) => `${b.textContent} ${b.nextElementSibling!.textContent}`);
    expect(free).toEqual([
      "render_scene Gravitone · Renders one scene",
      "render_scene Gravitone on Studio PC · Renders one scene",
      "publish Gravitone on Studio PC · Publishes a finished scene",
    ]);
    fireEvent.click(within(form).getByRole("checkbox", { name: /^render_scene\s*Gravitone on Studio PC/ }));
    fireEvent.change(within(form).getByLabelText("Up to this many calls"), { target: { value: "5" } });
    // the time without asking followed the length while it was the length
    expect((within(form).getByLabelText("For this many minutes") as HTMLInputElement).value).toBe("60");
    fireEvent.change(within(form).getByLabelText("For this many minutes"), { target: { value: "45" } });
    fireEvent.change(within(form).getByLabelText("Files up to this many MB"), { target: { value: "200" } });
    await act(async () => void fireEvent.click(connectButton(form)));
    expect(api.connectAgent).toHaveBeenCalledWith("spc_a1", {
      label: "Builder",
      minutes: 60,
      tools: [
        "gravitone__list_scenes",
        "gravitone__render_scene",
        "gravitone_on_studio_pc__list_scenes",
        "gravitone_on_studio_pc__render_scene",
        "gravitone_on_studio_pc__publish",
        "app_fetch",
        "file_list",
        "note_add",
        "note_list",
        "card_status",
      ],
      ceiling: { tools: ["gravitone_on_studio_pc__render_scene"], max_calls: 5, minutes: 45, file_mb: 200 },
    });
  });

  it("will not send without a name, or with calls without asking but none ticked or out of range", async () => {
    await open([]);
    const form = await openConnect();
    expect(connectButton(form).disabled).toBe(true);
    expect(notReady(form)).toBe("Give it a name.");
    fireEvent.change(nameField(form), { target: { value: "Builder" } });
    expect(connectButton(form).disabled).toBe(false);
    for (const box of within(form).getAllByRole("checkbox", { name: /^(The project's apps|Bringing files home|Notes|The report)/ })) fireEvent.click(box);
    expect(notReady(form)).toBe("Tick at least one thing it may use.");
    fireEvent.click(within(form).getByRole("checkbox", { name: /^Notes/ }));
    fireEvent.click(within(form).getByRole("checkbox", { name: /^Let it run some calls without asking/ }));
    expect(notReady(form)).toBe("Tick the calls it may run without asking.");
    fireEvent.click(within(form).getByRole("checkbox", { name: /^render_scene\s*Gravitone ·/ }));
    fireEvent.change(within(form).getByLabelText("Up to this many calls"), { target: { value: "201" } });
    expect(notReady(form)).toBe("Calls without asking: a number from 1 to 200.");
    fireEvent.change(within(form).getByLabelText("Up to this many calls"), { target: { value: "10" } });
    fireEvent.change(within(form).getByLabelText("For this many minutes"), { target: { value: "31" } });
    expect(notReady(form)).toBe("Minutes without asking: a number from 1 to 30.");
    fireEvent.change(within(form).getByLabelText("For this many minutes"), { target: { value: "30" } });
    fireEvent.change(within(form).getByLabelText("Files up to this many MB"), { target: { value: "0" } });
    expect(notReady(form)).toMatch(/^Files without asking: a number of MB from 1 to [\d,]+, or leave it empty\.$/);
    expect(connectButton(form).disabled).toBe(true);
    await act(async () => void fireEvent.submit(form));
    expect(api.connectAgent).not.toHaveBeenCalled();
  });

  it("says it is connecting while it waits, and cannot be pressed twice", async () => {
    let answer!: (c: AgentConnect) => void;
    vi.mocked(api.connectAgent).mockReturnValue(new Promise((r) => (answer = r)));
    await open([]);
    const form = await openConnect();
    fireEvent.change(nameField(form), { target: { value: "Builder" } });
    await act(async () => void fireEvent.click(connectButton(form)));
    const busy = within(form).getByRole("button", { name: "Connecting…" }) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    await act(async () => void fireEvent.submit(form));
    expect(api.connectAgent).toHaveBeenCalledTimes(1);
    await act(async () => answer(CONNECT));
    expect(document.querySelector(".lm-pl-config code")!.textContent).toBe(CONNECT.config);
  });

  it("a refusal stays under the form in the daemon's words, and the form stays", async () => {
    vi.mocked(api.connectAgent).mockRejectedValue(new DaemonError(409, "bad_request", "This project already lets in 8 agents."));
    await open([]);
    const form = await openConnect();
    fireEvent.change(nameField(form), { target: { value: "Builder" } });
    await act(async () => void fireEvent.click(connectButton(form)));
    const still = screen.getByRole("form", { name: "Let an agent use this project" });
    const alert = within(still).getByRole("alert");
    expect(alert.textContent).toBe("This project already lets in 8 agents.");
    expect(connectButton(still).compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(nameField(still).value).toBe("Builder");
  });

  it("shows the config once: only inside its block, never in a name, a title or a value, copied whole, and gone once closed", async () => {
    vi.mocked(api.connectAgent).mockResolvedValue(CONNECT);
    await open([]);
    const form = await openConnect();
    fireEvent.change(nameField(form), { target: { value: "Builder" } });
    vi.mocked(api.listAgents).mockResolvedValue([CONNECT.lease]);
    await act(async () => void fireEvent.click(connectButton(form)));
    const block = document.querySelector(".lm-pl-config code")!;
    expect(block.textContent).toBe(CONNECT.config);
    expect(screen.getByText("Shown once. Paste it into the agent's settings. Revoke ends it.")).toBeTruthy();
    // only in the block: the rest of the page, every name, title and field value is clean
    const outside = document.body.cloneNode(true) as HTMLElement;
    outside.querySelector(".lm-pl-config")!.remove();
    expect(outside.innerHTML).not.toContain(SECRET);
    for (const e of document.querySelectorAll("*")) {
      for (const attr of ["aria-label", "title", "value", "aria-description", "data-ref"]) expect(e.getAttribute(attr) ?? "").not.toContain(SECRET);
    }
    for (const input of document.querySelectorAll("input")) expect(input.value).not.toContain(SECRET);
    expect(document.title).not.toContain(SECRET);
    expect(rowOf("Builder")).toBeTruthy();
    // Copy hands over the config itself
    const write = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText: write }, configurable: true });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Copy" })));
    expect(write).toHaveBeenCalledWith(CONNECT.config);
    expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
    // closed: gone from the page, and the row carries none of it
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Done" })));
    expect(document.body.innerHTML).not.toContain(SECRET);
    expect(document.body.innerHTML).not.toContain("Bearer");
    expect(rowOf("Builder").textContent).not.toContain(SECRET);
  });

  it("a copy the window refuses says so, never a press that does nothing", async () => {
    vi.mocked(api.connectAgent).mockResolvedValue(CONNECT);
    await open([]);
    const form = await openConnect();
    fireEvent.change(nameField(form), { target: { value: "Builder" } });
    await act(async () => void fireEvent.click(connectButton(form)));
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(async () => Promise.reject(new Error("denied"))) }, configurable: true });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Copy" })));
    expect(screen.getByRole("alert").textContent).toBe("It could not be copied; select it and copy it by hand.");
  });

  it("Escape after the config closes it too, and it is gone", async () => {
    vi.mocked(api.connectAgent).mockResolvedValue(CONNECT);
    await open([]);
    const form = await openConnect();
    fireEvent.change(nameField(form), { target: { value: "Builder" } });
    await act(async () => void fireEvent.click(connectButton(form)));
    expect(document.body.innerHTML).toContain(SECRET);
    await act(async () => void fireEvent.keyDown(window, { key: "Escape" }));
    expect(screen.queryByRole("region", { name: "Let an agent use this project" })).toBeNull();
    expect(document.body.innerHTML).not.toContain(SECRET);
  });
});

describe("words the screen never uses", () => {
  const BANNED = ["lease", "token", "mcp", "ceiling", "record", "hands", "stdio"];
  /** All a person reads or a reader announces of the agents (their panel and the layers under it), except
   * the config block and its developer caption. The shell's own chips are not this screen's. */
  const readable = () =>
    [...document.querySelectorAll<HTMLElement>('section[aria-label="Agents"], .lm-l2')]
      .map((part) => {
        const copy = part.cloneNode(true) as HTMLElement;
        copy.querySelectorAll(".lm-pl-config").forEach((e) => e.remove());
        const attrs = [copy, ...copy.querySelectorAll("[aria-label],[title],[placeholder]")].map((e) =>
          ["aria-label", "title", "placeholder"].map((a) => e.getAttribute(a) ?? "").join(" "),
        );
        return `${copy.textContent ?? ""} ${attrs.join(" ")}`;
      })
      .join(" ")
      .toLowerCase();
  const banned = () => BANNED.filter((w) => readable().includes(w));

  it("nowhere in the list, the form, its refusals, the shown config's caption aside, or the notes", async () => {
    vi.mocked(api.connectAgent).mockResolvedValue(CONNECT);
    vi.mocked(api.listAgentNotes).mockResolvedValue([{ id: "nt_1", label: "Claude in the studio", text: "Rendered scene 4.", created: "2026-12-22T09:30:00Z" }]);
    await open([CONNECTED, WAITING, USED_UP, ENDED]);
    expect(readable()).toContain("claude in the studio");
    expect(banned(), "list").toEqual([]);
    await act(async () => void fireEvent.click(within(rowOf("Claude in the studio")).getByRole("button", { name: "2 notes" })));
    expect(readable()).toContain("rendered scene 4.");
    expect(banned(), "notes").toEqual([]);
    await act(async () => void fireEvent.keyDown(window, { key: "Escape" }));
    cleanup();
    await open([]);
    expect(banned(), "none").toEqual([]);
    const form = await openConnect();
    fireEvent.click(within(form).getByRole("checkbox", { name: /^Let it run some calls without asking/ }));
    fireEvent.change(nameField(form), { target: { value: "Builder" } });
    expect(notReady(form)).toBe("Tick the calls it may run without asking.");
    expect(banned(), "form").toEqual([]);
    fireEvent.click(within(form).getByRole("checkbox", { name: /^Let it run some calls without asking/ }));
    await act(async () => void fireEvent.click(connectButton(form)));
    expect(document.querySelector(".lm-l2 .lm-pl-config")).toBeTruthy();
    expect(banned(), "config").toEqual([]);
  });
});

describe("revoking", () => {
  it("acts at once, shows it ended, then reads the list again", async () => {
    await open([CONNECTED]);
    const reads = vi.mocked(api.listAgents).mock.calls.length;
    vi.mocked(api.revokeAgent).mockResolvedValue(undefined);
    vi.mocked(api.listAgents).mockResolvedValue([{ ...CONNECTED, state: "ended" }]);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Revoke Claude in the studio" })));
    expect(api.revokeAgent).toHaveBeenCalledWith("spc_a1", "lse_0001");
    expect(vi.mocked(api.listAgents).mock.calls.length).toBe(reads + 1);
    expect(vi.mocked(api.revokeAgent).mock.invocationCallOrder[0]!).toBeLessThan(vi.mocked(api.listAgents).mock.invocationCallOrder.at(-1)!);
    expect(standing(rowOf("Claude in the studio"))).toBe("Ended");
    expect(screen.queryByRole("button", { name: /^Revoke/ })).toBeNull();
  });

  it("a refused revoke stays on its row in the daemon's words", async () => {
    await open([CONNECTED]);
    vi.mocked(api.revokeAgent).mockRejectedValue(new DaemonError(503, "bad_request", "Athena's background service is not reachable"));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Revoke Claude in the studio" })));
    expect(within(rowOf("Claude in the studio")).getByRole("alert").textContent).toBe("Athena's background service is not reachable");
    expect(standing(rowOf("Claude in the studio"))).toMatch(/^Connected/);
  });
});

describe("an agent's notes", () => {
  it("are one layer down, its own only, and shown as text, never as markup", async () => {
    vi.mocked(api.listAgentNotes).mockResolvedValue([
      { id: "nt_1", label: "Claude in the studio", text: "<b>Rendered</b> scene 4; scene 5 waits on you.", created: "2026-12-22T09:30:00Z" },
      { id: "nt_2", label: "Someone else", text: "Not this agent's note.", created: "2026-12-22T09:40:00Z" },
    ]);
    await open([CONNECTED]);
    await act(async () => void fireEvent.click(within(rowOf("Claude in the studio")).getByRole("button", { name: "2 notes" })));
    expect(api.listAgentNotes).toHaveBeenCalledWith("spc_a1");
    const record = screen.getByRole("region", { name: "Claude in the studio" });
    expect(within(record).getByText("<b>Rendered</b> scene 4; scene 5 waits on you.")).toBeTruthy();
    expect(record.querySelector("li b")).toBeNull();
    expect(within(record).queryByText("Not this agent's note.")).toBeNull();
  });

  it("an agent with none says so one layer down", async () => {
    vi.mocked(api.listAgentNotes).mockResolvedValue([]);
    await open([lease({ notes: 0 })]);
    await act(async () => void fireEvent.click(within(rowOf("Claude in the studio")).getByRole("button", { name: "0 notes" })));
    expect(within(screen.getByRole("region", { name: "Claude in the studio" })).getByText("No notes yet.")).toBeTruthy();
  });
});

describe("long text", () => {
  // the places' sheet, read as written (run from apps/desktop, as the other places tests are)
  const sheet = readFileSync(resolve(process.cwd(), "src/lumen/places/places.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const ruleOf = (selector: string) =>
    [...sheet.matchAll(/([^{}]+)\{([^}]*)\}/g)]
      .filter(([, sel]) => sel!.split(",").some((s) => s.trim() === selector))
      .map(([, , body]) => body!)
      .join(";");

  it("stays inside its plane: the config wraps and scrolls in its block, notes keep their lines and wrap, an agent's lines wrap", () => {
    expect(ruleOf("[data-lumen] .lm-pl-config pre")).toMatch(/overflow-x:\s*auto/);
    expect(ruleOf("[data-lumen] .lm-pl-config pre")).toMatch(/overflow-wrap:\s*anywhere/);
    expect(ruleOf("[data-lumen] .lm-pl-pre")).toMatch(/white-space:\s*pre-wrap/);
    expect(ruleOf("[data-lumen] .lm-pl-pre")).toMatch(/overflow-wrap:\s*anywhere/);
    expect(ruleOf("[data-lumen] .lm-pl-agent small")).toMatch(/overflow-wrap:\s*anywhere/);
    expect(ruleOf("[data-lumen] .lm-pl-agent")).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  });
});
