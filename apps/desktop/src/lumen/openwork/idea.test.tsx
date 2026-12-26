// An app that is asked for in a sentence (ADR 0104): she asks where it is built before she plans anything,
// makes nothing before the signature, and says plainly what it makes, who builds and what is not built yet.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AppEvent, BuildUp, BuildUpEvent, BuildUpSigned, EngineStatus, FolderAsk } from "../../lib/contract";
import { DaemonError, subscribe } from "../../lib/daemon";
import { Shell } from "../../main/App";
import { resetMain, useMain } from "../../main/store";
import { resetSession, useSession } from "../journey/session";
import { setLocale, t } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice, useVoice } from "../shell/words";
import { folderFor, ideaItem, ideaSaid, isPath } from "./idea";
import { wordedBuildUp } from "./words";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/daemon")>()),
  getConnection: vi.fn(),
  subscribe: vi.fn(() => () => undefined),
  streamRun: vi.fn(),
}));

// --- the wire (invented) ---

const engine: EngineStatus = { engine: "scripted", model: "scripted", key: "absent", simulated: true };
const WISH = "I want a small app. I put in an idea and it gives me six versions of it.";
const PLACE: FolderAsk = { name: "Small app", folder: "D:\\Athena\\small-app", new: true, git: true, agents: ["claude_code"] };

const base = { id: "bld_1", sentence: WISH, state: "reading", rev: 1, answers: [], blueprint: { parts: [], links: [] }, carry: [], engine: "scripted", simulated: true, created: "", updated: "" };
const asked = (place: Partial<FolderAsk> = {}): BuildUp => ({ ...base, place: { ...PLACE, ...place } }) as unknown as BuildUp;
const made = (name = "Small app", folder = PLACE.folder, rev = 2): BuildUp => ({ ...base, rev, makes: { name, folder, agents: ["claude_code"] } }) as unknown as BuildUp;

/** An idea with every question answered. */
const ready = (answers: [string, string, string][] = [["autonomy", "approves", "you"], ["consent", "not_yet", "athena"]], over: object = {}): BuildUp =>
  ({
    ...made("Six Ways", "D:\\Athena\\six-ways", 7),
    state: "ready",
    answers: answers.map(([question, value, source]) => ({ question, values: [value], source, at: "" })),
    plan: {
      title: "Six Ways",
      request: WISH,
      budget: { ceiling: 7, terms: [], raw: 7 },
      intake: "interview",
      archetype: "flow",
      profile: {},
      parts: [{ id: "tonight", role: "tile", label: "What is built tonight" }],
      gates: ["Nothing is ever published."],
      done: [],
      questions: [
        { id: "autonomy", module: "autonomy", kind: "choice", ask: "When may I build?", why: "w", suggest: ["approves"], because: "b", options: [{ value: "approves", label: "I say what I would build tonight and wait for your yes" }, { value: "picks", label: "On my own: at night I take the next piece and build it" }, { value: "written", label: "Only the pieces you tell me to build" }] },
        { id: "consent", module: "autonomy", kind: "choice", ask: "May it run?", why: "w", suggest: ["not_yet"], because: "I never say yes to this for you.", options: [{ value: "agree", label: "Yes, it may run" }, { value: "not_yet", label: "Not yet: build nothing" }] },
      ],
    },
    blueprint: { parts: [{ id: "tonight", role: "tile", label: "What is built tonight", state: "set" }], links: [] },
    signature: {
      grants: [],
      checks: [],
      assumptions: [],
      gates: [],
      rev: 7,
      work: [
        { title: "A first version you can try", why: "You see early whether it is what you meant.", goals: [{ title: "The smallest version that starts", done_when: "It starts." }] },
        { title: "Six versions of an idea", why: "You asked for it", goals: [{ title: "Build: six versions", done_when: "You try it." }] },
      ],
    },
    ...over,
  }) as unknown as BuildUp;

/** She reads: her words, then the build-up as she left it. */
const reads = (b: BuildUp, words = "Here is what I ask.") =>
  vi.mocked(api.buildUpSay).mockImplementation(async (_id, _body, onEvent) => {
    const events = [{ type: "start", turn_id: "t1", simulated: true }, { type: "text", delta: words }, { type: "buildup", buildup: b }, { type: "done", waiting: false }];
    events.forEach((e, i) => onEvent({ ...e, seq: i + 1 } as unknown as BuildUpEvent));
  });

async function open(b: BuildUp) {
  vi.mocked(api.buildUp).mockResolvedValue(b);
  window.location.hash = `#build/${b.id}`;
  resetMain();
  useMain.setState({ spaces: [], spacesLoad: "ready", engine, active: "", waiting: [] });
  await act(async () => {
    render(<Shell />);
  });
}

const field = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name });
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const click = (name: string) => act(async () => void fireEvent.click(button(name)));
const type = (name: string, value: string) => act(async () => void fireEvent.change(field(name), { target: { value } }));
const heading = () => screen.getByRole("heading", { level: 3 }).textContent;
const refuse = (reason: string) => new DaemonError(400, "bad_request", reason);

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetSession();
  document.documentElement.setAttribute("data-motion", "calm");
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.conversation).mockResolvedValue([]);
  vi.mocked(api.isNotBuilt).mockReturnValue(false);
  vi.mocked(api.placeBuildUp).mockImplementation(async (_id, body) => (body.how === "make" ? made(body.name, body.folder) : ({ ...base, rev: 2 } as unknown as BuildUp)));
  reads(ready());
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.mocked(subscribe).mockImplementation(() => () => undefined);
  setLocale("en");
  document.documentElement.removeAttribute("data-motion");
});

describe("where an idea is built", () => {
  it("is asked before any plan: she reads on only once it is said, and sends what stands in the fields", async () => {
    await open(asked());
    expect(heading()).toBe("Where shall I build it?");
    expect(api.buildUpSay).not.toHaveBeenCalled(); // opened again, she still waits
    expect(screen.getByText(/I make it when you sign, not before/)).toBeTruthy();
    expect([field("Name").value, field("Folder").value]).toEqual(["Small app", PLACE.folder]);
    await type("Name", "Six Ways!");
    expect(field("Folder").value).toBe("D:\\Athena\\six-ways");
    await click("Make a folder for it");
    expect(api.placeBuildUp).toHaveBeenCalledWith("bld_1", { how: "make", name: "Six Ways!", folder: "D:\\Athena\\six-ways" });
    expect(api.buildUpSay).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.buildUpSay).mock.calls[0]!.slice(0, 2)).toEqual(["bld_1", {}]);
    expect(heading()).toBe("2 pieces to build, one after another");
    expect(useVoice.getState().full).toBe(t("openwork.say.ready")); // no panels and no access: there are none
  });

  it("leaves a folder the person wrote as it is, and shows a refusal above the card", async () => {
    vi.mocked(api.placeBuildUp).mockRejectedValueOnce(refuse("There is something at that place already."));
    await open(asked());
    await type("Folder", "D:\\apps\\six");
    await type("Name", "Six Ways");
    expect(field("Folder").value).toBe("D:\\apps\\six");
    await click("Make a folder for it");
    expect(screen.getByRole("alert").textContent).toContain("There is something at that place already.");
    expect([field("Name").value, field("Folder").value]).toEqual(["Six Ways", "D:\\apps\\six"]); // nothing typed is lost
    expect(api.buildUpSay).not.toHaveBeenCalled();
  });

  it("takes a folder that is there, on the card or typed at the dock, and a plan with no folder", async () => {
    await open(asked());
    await click("It has a folder already");
    expect(heading()).toBe("Which folder is it in?");
    expect(button("Work in this folder").disabled).toBe(true);
    await type("Folder", " C:\\code\\shop ");
    await click("Work in this folder");
    expect(api.placeBuildUp).toHaveBeenLastCalledWith("bld_1", { how: "have", folder: "C:\\code\\shop" });
    cleanup();
    resetSession();
    await open(asked());
    const dock = screen.getByPlaceholderText<HTMLInputElement>("Or type the full path of its folder");
    const ask = async (text: string) => {
      fireEvent.change(dock, { target: { value: text } });
      await act(async () => void fireEvent.submit(dock.form!));
    };
    vi.mocked(api.placeBuildUp).mockClear();
    vi.mocked(api.buildUpSay).mockClear();
    await ask("make it blue");
    expect(useVoice.getState().full).toBe(t("openwork.place.first")); // words do not answer this one
    expect([api.placeBuildUp, api.buildUpSay].map((f) => vi.mocked(f).mock.calls.length)).toEqual([0, 0]);
    await ask("C:\\code\\shop");
    expect(api.placeBuildUp).toHaveBeenLastCalledWith("bld_1", { how: "have", folder: "C:\\code\\shop" });
    cleanup();
    resetSession();
    await open(asked());
    await click("Only plan it here");
    expect(api.placeBuildUp).toHaveBeenLastCalledWith("bld_1", { how: "none" });
  });

  it("asks for the folder first when the software is there already, and still makes one", async () => {
    await open(asked({ new: false }));
    expect(heading()).toBe("Which folder is it in?");
    await click("It has none yet");
    expect(heading()).toBe("Where shall I build it?");
  });

  it("says what is missing on this computer: without git no folder, without an agent nothing built yet", async () => {
    await open(asked({ git: false, agents: [] }));
    expect(button("Make a folder for it").disabled).toBe(true);
    expect(screen.getByText(/git is not on this computer/)).toBeTruthy();
    expect(screen.getByText(/Claude Code or Codex does the building, and neither is on this computer/)).toBeTruthy();
    vi.mocked(api.buildUp).mockResolvedValue(asked({ agents: [] }));
    await click("Look again");
    expect(button("Make a folder for it").disabled).toBe(false);
    expect(screen.queryByText(/git is not on this computer/)).toBeNull();
    expect(screen.getByText(/neither is on this computer/)).toBeTruthy(); // it is said, and stops nothing
  });

  it("names a folder by the daemon's rule, and tells a path from words", () => {
    expect(folderFor("C:\\a\\old", "Café Übersicht: 2!")).toBe("C:\\a\\cafe-ubersicht-2");
    expect(folderFor("/srv/apps/project-3", "فكرة")).toBe("/srv/apps/project-3"); // the free one she offered
    expect(folderFor("/x/old", `${"ab ".repeat(20)}`)).toBe(`/x/${"ab-".repeat(13)}a`);
    expect(["C:\\code\\shop", ' "d:/code/my shop"', "\\\\nas\\code", "/srv/code/shop"].every(isPath)).toBe(true);
    expect(["make it blue", "/help", "a/b", "c: is full", ""].some(isPath)).toBe(false);
  });
});

describe("an idea that has its answers", () => {
  it("shows the folder she will make, which can change until it is signed", async () => {
    vi.mocked(api.placeBuildUp).mockImplementation(async (_id, body) => ready(undefined, { rev: 8, makes: { name: body.name, folder: body.folder, agents: [] } }));
    await open(ready());
    expect(screen.getByText("D:\\Athena\\six-ways")).toBeTruthy();
    await click("Change");
    await type("Name", "Six");
    await click("Use this");
    expect(api.placeBuildUp).toHaveBeenCalledWith("bld_1", { how: "make", name: "Six", folder: "D:\\Athena\\six" });
    expect(api.buildUpSay).not.toHaveBeenCalled(); // only its place moved: the questions stand
    expect(screen.getByText("D:\\Athena\\six")).toBeTruthy();
    expect(button("Review and sign").disabled).toBe(false);
  });

  it("waits while the pieces are worked out, and reads itself again when they are there", async () => {
    const heard: ((e: AppEvent) => void)[] = [];
    vi.mocked(subscribe).mockImplementation((on) => {
      heard.push(on as (e: AppEvent) => void);
      return () => undefined;
    });
    await open(ready(undefined, { drafting: true, signature: undefined }));
    expect(heading()).toBe("Working out what to build first");
    expect(button("Drafting the goals from your answers…").disabled).toBe(true);
    vi.mocked(api.buildUp).mockResolvedValue(ready(undefined, { rev: 8 }));
    await act(async () => heard.forEach((on) => on({ type: "buildup_changed", buildup_id: "bld_other" })));
    expect(heading()).toBe("Working out what to build first");
    await act(async () => heard.forEach((on) => on({ type: "buildup_changed", buildup_id: "bld_1" })));
    expect(heading()).toBe("2 pieces to build, one after another");
  });

  it("puts the person's words, the folder and who builds on the signature, and the pieces in order", () => {
    const item = ideaItem(ready(), vi.fn(), vi.fn())!;
    const rows = Object.fromEntries(item.fields!);
    expect(item.fields![0]).toEqual(["Your idea", WISH]);
    expect(rows["Folder"]).toBe("D:\\Athena\\six-ways");
    expect(rows["Priority 1"]).toContain("Goal: The smallest version that starts\nDone when: It starts.");
    expect([rows["When I build"], rows["Built by"]]).toEqual(["I say what I would build tonight and wait for your yes", "Claude Code, on your plan"]);
    expect(rows["How it is checked"]).toContain("Its own tests run after each piece");
    const said = (b: BuildUp) => ideaItem(b, vi.fn(), vi.fn())!.checks!.map((c) => c.text);
    expect(said(ready())).toContain(t("openwork.idea.sign.mayNot"));
    expect(said(ready([["consent", "agree", "athena"]]))).toContain(t("openwork.idea.sign.mayNot")); // only their own yes counts
    expect(said(ready([["consent", "agree", "you"]]))).toContain(t("openwork.idea.sign.mayRun"));
    const alone = ready(undefined, { makes: { name: "Six Ways", folder: "C:\\x", agents: [] }, simulated: false, goals: "by_rule" });
    expect(said(alone)).toEqual(expect.arrayContaining([t("openwork.place.noAgent"), t("openwork.idea.sign.sent"), t("openwork.sign.goalsByRule")]));
    expect(ideaItem({ ...ready(), state: "signed" }, vi.fn(), vi.fn())).toBeNull();
  });

  it("says after the signature that nothing is built yet, and what starts the work", async () => {
    const yes: [string, string, string] = ["consent", "agree", "you"];
    const next = (b: BuildUp) => ideaSaid(b).replace(t("openwork.idea.signed"), "").trim();
    expect(next(ready())).toBe(t("openwork.idea.next.consent"));
    expect(next(ready([["autonomy", "approves", "you"], yes]))).toBe(t("openwork.idea.next.approves"));
    expect(next(ready([["autonomy", "picks", "you"], yes]))).toBe(t("openwork.idea.next.picks"));
    expect(next(ready([["autonomy", "written", "you"], yes]))).toBe(t("openwork.idea.next.written"));
    expect(next(ready([yes], { makes: { name: "x", folder: "y", agents: [] } }))).toBe(t("openwork.idea.next.agent"));
    const signed = { space: { id: "spc_new" }, buildup: { ...ready(), state: "signed" } } as unknown as BuildUpSigned;
    vi.mocked(api.signBuildUp).mockResolvedValue(signed);
    const onSigned = vi.fn();
    const words = await ideaItem(ready(), onSigned, vi.fn())!.onSign({} as never);
    expect(api.signBuildUp).toHaveBeenCalledWith("bld_1", 7);
    expect(onSigned).toHaveBeenCalledWith(signed);
    expect(words).toBe(ideaSaid(ready()));
  });

  it("reads itself again when it moved while it was read, and signs nothing", async () => {
    vi.mocked(api.signBuildUp).mockRejectedValue(new DaemonError(409, "review_stale", "The build-up changed"));
    const [onSigned, onStale] = [vi.fn(), vi.fn()];
    await expect(ideaItem(ready(), onSigned, onStale)!.onSign({} as never)).rejects.toMatchObject({ reason: t("openwork.sign.stale") });
    expect([onSigned.mock.calls.length, onStale.mock.calls.length]).toEqual([0, 1]);
  });

  it("keeps what it was once it is signed, with nothing left to change", async () => {
    await open(ready(undefined, { state: "signed", signature: undefined }));
    const card = screen.getByRole("heading", { level: 3 }).closest<HTMLElement>(".jr-qcard")!;
    expect(within(card).getByText("Signed")).toBeTruthy();
    expect(within(card).queryAllByRole("button")).toHaveLength(0);
    expect(useSession.getState().buildup?.state).toBe("signed");
  });

  it("says the fixed lines in the reader's language", () => {
    setLocale("ar");
    const worded = wordedBuildUp(ready());
    expect(worded.plan!.questions[0]!.ask).toBe("متى يمكنني أن أبني؟");
    expect(worded.plan!.gates).toEqual(["لا يُنشر شيء أبدًا."]);
  });
});
