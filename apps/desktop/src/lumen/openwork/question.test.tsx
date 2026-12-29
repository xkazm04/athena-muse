// A question for a swarm in a project without a folder: asked, its plan read and signed, and what stood in
// the end shown with the pages it stands on. In both work views such a project can have.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { RecordItem, Roadmap, SpaceSummary, Swarm } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { hold, panel } from "../../testing/hands";
import { openShell } from "../../testing/shell";
import { tidy } from "../../testing/tidy";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { useStanding } from "../standing/state";
import { RESEARCH as OVER } from "./swarm.fixtures";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const project: SpaceSummary = {
  id: "spc_till",
  name: "till",
  brief: "Which till to buy",
  apps: [],
  hue: 210,
  created: "2026-12-01T10:00:00Z",
  updated: "2026-12-20T10:00:00Z",
  counts: { episodes: 0, facts: 0 },
  life: "open",
};
const KEPT = { ...project, kept_turn: "trn_1" };
const ROAD: Roadmap = {
  priorities: [{ id: "pri_a", title: "Choose a till" }],
  goals: [],
  autonomy: "approves",
  containment: "none",
  agents: [],
  checks: [],
  setup: [],
  unsandboxed_agreed: false,
};
const QUESTION = "Which tills print a slip without a driver?";
const RESEARCH: Swarm = { ...OVER, space_id: project.id };
const TO_SIGN: Swarm = {
  ...RESEARCH,
  status: "to_sign",
  signed: undefined,
  ended: undefined,
  used: { tokens: 900, held: 0, minutes: 0, tries: 0 },
  pieces: RESEARCH.pieces.map((p) => ({ ...p, status: "waiting", tries: [] })),
  chapters: RESEARCH.chapters.map((c) => ({ ...c, findings: undefined })),
};
const finding = (id: string, claim: string, source: string): RecordItem => ({
  id,
  space_id: project.id,
  kind: "finding",
  key: `${source}@${claim}`,
  rev: 1,
  body: { claim, source, holds: "shown", quote: `${claim} It says so.` },
  by: "athena",
  created: "2026-12-20T10:00:00Z",
  origin: { kind: "site", ref: "https://tills.example" },
});

let held: Swarm[];

async function open(swarms: Swarm[] = [], space: SpaceSummary = KEPT) {
  held = swarms;
  await openShell("#p/spc_till/use", { spaces: [space], active: space.id });
  await screen.findByText("Choose a till");
}
const press = (button: HTMLElement) => act(async () => void fireEvent.click(button));
const asking = () => within(panel("Look something up"));

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  useStanding.setState({ view: null });
  document.documentElement.setAttribute("data-motion", "calm");
  held = [];
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.isNotBuilt).mockImplementation((e): e is DaemonError => e instanceof DaemonError && e.error === "not_built");
  vi.mocked(api.roadmap).mockResolvedValue(ROAD);
  vi.mocked(api.agentRuns).mockResolvedValue({ runs: [], tonight: { runs: [], proposes: [] } });
  vi.mocked(api.versions).mockResolvedValue({ versions: [], left_out: [] });
  vi.mocked(api.usage).mockResolvedValue({ plans: [], keys: [], holding: [] });
  vi.mocked(api.usageSettings).mockResolvedValue([]);
  vi.mocked(api.swarms).mockImplementation(async () => ({ swarms: held, able: true }));
  vi.mocked(api.draftSwarm).mockImplementation(async () => {
    held = [TO_SIGN, ...held];
    return { swarm: TO_SIGN };
  });
  vi.mocked(api.signSwarm).mockResolvedValue({ swarm: { ...TO_SIGN, status: "working" } });
  vi.mocked(api.spaceRecords).mockResolvedValue([
    finding("rec_1", "The first till prints.", "https://tills.example/first?a=1"),
    finding("rec_2", "The second till prints.", "javascript:alert(1)"),
  ]);
});

tidy();

describe("asking", () => {
  it("drafts a plan for a question, and shows it to be signed", async () => {
    await open();
    const button = asking().getByRole<HTMLButtonElement>("button", { name: "Draft a plan" });
    expect(button.disabled).toBe(true); // nothing is asked yet
    fireEvent.change(asking().getByRole("textbox", { name: "Your question" }), { target: { value: `  ${QUESTION} ` } });
    await press(button);
    expect(api.draftSwarm).toHaveBeenCalledWith("spc_till", { question: QUESTION });
    const swarm = within(panel("Swarm"));
    expect(swarm.getByRole("status").textContent).toBe("The plan is ready. Nothing starts until you sign it.");
    // it names no tests to run, no files and no computer that cannot help
    expect(swarm.queryByText("How a test file is run")).toBeNull();
    expect(swarm.queryByText("Computers that may help")).toBeNull();
    expect(swarm.queryByText("May change")).toBeNull();
  });

  it("signs what a question needs signed, and says nothing of versions and tests", async () => {
    await open([TO_SIGN]);
    await press(await asking().findByRole("button", { name: "Open the swarm" }));
    await press(within(panel("Swarm")).getByRole("button", { name: "Review and sign" }));
    const sheet = screen.getByRole("dialog");
    const said = sheet.textContent!;
    expect(said).toContain("Looks it up: Tills with a printer of their own");
    expect(said).toContain("Athena opens each page herself.");
    expect(said).toContain("its web search");
    expect(said).not.toMatch(/version|tests/i);
    await hold(within(sheet).getByRole("button", { name: "Hold to sign" }));
    await waitFor(() => expect(api.signSwarm).toHaveBeenCalledWith(TO_SIGN.id, { rev: TO_SIGN.rev }));
  });

  it("says why nothing can be looked up, with no button that cannot work", async () => {
    vi.mocked(api.swarms).mockResolvedValue({ swarms: [], able: false, reason: "Reading public pages is off in Settings, so nothing is looked up.", reason_code: { code: "search.reading_off", values: {} } });
    await open();
    expect(asking().getByText("Nothing can be looked up now: Reading public pages is off in Settings, so nothing is looked up.")).toBeTruthy();
    expect(asking().queryByRole("textbox")).toBeNull();
    expect(asking().queryByRole("button", { name: "Draft a plan" })).toBeNull();
  });

  it("keeps the question when it was refused", async () => {
    vi.mocked(api.draftSwarm).mockRejectedValue(new DaemonError(400, "bad_request", "This project has a swarm already."));
    await open();
    fireEvent.change(asking().getByRole("textbox"), { target: { value: QUESTION } });
    await press(asking().getByRole("button", { name: "Draft a plan" }));
    expect(asking().getByRole("alert").textContent).toBe("This project has a swarm already.");
    expect(asking().getByRole<HTMLTextAreaElement>("textbox").value).toBe(QUESTION);
  });

  it("takes no second question while one is open", async () => {
    await open([TO_SIGN]);
    expect(await asking().findByRole("button", { name: "Open the swarm" })).toBeTruthy();
    expect(asking().queryByRole("textbox")).toBeNull();
  });

  it("asks nothing in a closed project", async () => {
    await open([], { ...KEPT, phase: "closed" });
    expect(await asking().findByText("Nothing was looked up yet.")).toBeTruthy();
    expect(asking().queryByRole("textbox")).toBeNull();
  });

  it("is there too in a project that was not kept from a need", async () => {
    await open([], project);
    expect(await within(panel("Runs")).findByRole("textbox", { name: "Your question" })).toBeTruthy();
  });

  it("is not there where there is a folder", async () => {
    vi.mocked(api.roadmap).mockResolvedValue({ ...ROAD, folder: "C:/code/till" });
    await open([], project);
    await waitFor(() => expect(api.swarms).toHaveBeenCalled());
    await screen.findByText("No swarm yet. Open a queued goal in the roadmap to give it to one.");
    expect(screen.queryByRole("textbox", { name: "Your question" })).toBeNull();
  });

  it("asks in Arabic", async () => {
    await open();
    act(() => setLocale("ar"));
    expect(await screen.findByRole("textbox", { name: "سؤالك" })).toBeTruthy();
    act(() => setLocale("en"));
  });
});

describe("what was found", () => {
  const over = async () => {
    await open([RESEARCH]);
    await press(await asking().findByRole("button", { name: `Show the swarm ${RESEARCH.title}` }));
    return within(panel("Swarm"));
  };

  it("shows each finding with its words and the page they stand on", async () => {
    const swarm = await over();
    expect(swarm.getByText("3 findings are kept, marked as from the web.")).toBeTruthy();
    expect(await swarm.findByText("The first till prints.")).toBeTruthy();
    expect(swarm.getByText("The first till prints. It says so.").tagName).toBe("Q");
    expect(swarm.getByRole("link", { name: "tills.example" }).getAttribute("href")).toBe("https://tills.example/first?a=1");
    expect(api.spaceRecords).toHaveBeenCalledWith("spc_till", "finding");
    // an address that is none of the web is words and no link
    expect(swarm.getByText("javascript:alert(1)").closest("a")).toBeNull();
    expect(swarm.getByText("1 of them is not shown. It was taken out, or this project has too many newer ones.")).toBeTruthy();
  });

  it("names on a try that passed what of it was not kept", async () => {
    const swarm = await over();
    const left = swarm.getByText(/Not kept, because the words it quotes/);
    expect(left.className).toBe("ow-meta");
    expect(swarm.getByText("The reviewer's words, from another reading of the claims:")).toBeTruthy();
  });

  it("says when the findings could not be read, and reads them again", async () => {
    vi.mocked(api.spaceRecords).mockRejectedValueOnce(new DaemonError(500, "engine_unavailable", "The list is damaged."));
    const swarm = await over();
    expect((await swarm.findByRole("alert")).textContent).toContain("The list is damaged.");
    expect(swarm.queryByText(/not shown/)).toBeNull();
    await press(swarm.getByRole("button", { name: "Try again" }));
    expect(await swarm.findByText("The first till prints.")).toBeTruthy();
  });
});
