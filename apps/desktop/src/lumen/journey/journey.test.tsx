import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { BuildUp, SpaceSummary } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { parseHash, toHash } from "../../main/route";
import { useMain } from "../../main/store";
import { setLocale, t } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell, useLayers, useSheet } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice, useVoice } from "../shell/words";
import { Ready } from "./Ask";
import { refreshBuildUp, resetSession, useSession } from "./session";
import { accessItem } from "./sign";
import { FakeEngine } from "./testing/engine";
import { SENTENCES } from "./testing/golden";
import { wireEngine } from "./testing/wire";
import { aProject } from "../../testing/made";
import { openShell } from "../../testing/shell";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
// the stage asks where a folder is set up; here it asks a golden plan's questions, which are else a talk
vi.mock("../interview/steps", async (real) => ({ ...(await real<typeof import("../interview/steps")>()), talks: () => false }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const RELAY = SENTENCES[0]!;

const space = (over: Partial<SpaceSummary> = {}) => aProject(over);

async function open(hash: string) {
  await openShell(hash, { spaces: [space()], active: "spc_a" });
}

/** The relay sentence said: the build-up is read, and its first question stands on the stage. */
async function started(fake = wireEngine()) {
  await open(`#build/${fake.start({ sentence: RELAY }).id}`);
  await screen.findByRole("heading", { level: 3 });
}

const card = () => screen.getByRole("heading", { level: 3 }).closest<HTMLElement>(".jr-qcard")!;
const press = (key: string) => act(() => void fireEvent.keyDown(window, { key }));

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetSession();
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
  window.location.hash = "";
});

describe("the build-up's addresses", () => {
  it("reads and writes #start and #build/<id>", () => {
    expect(parseHash("#start")).toEqual({ view: "buildup", id: null });
    expect(parseHash("#build/bld_1")).toEqual({ view: "buildup", id: "bld_1" });
    expect(toHash({ view: "buildup", id: null })).toBe("#start");
    expect(toHash({ view: "buildup", id: "bld_1" })).toBe("#build/bld_1");
  });
});

describe("the build-up", () => {
  it("reads what was said: the first question asks, the first sketch shows question marks", async () => {
    await started();
    expect(api.buildUpSay).toHaveBeenCalledWith("bld_fake1", {}, expect.any(Function), expect.anything());
    expect(within(card()).getByText("Question 1 of 7")).toBeTruthy();
    expect(screen.getByText("✓ 0 of 7")).toBeTruthy();
    expect(within(card()).getByText(/Why I ask/)).toBeTruthy();
    expect(within(card()).getByText("Suggested")).toBeTruthy();
    // the first sketch: the outcome's suggestion drawn as a guess
    const bp = screen.getByRole("region", { name: "Blueprint" });
    expect(bp.querySelector('[data-state="ghost"]')).toBeTruthy();
    expect(within(bp).getByText("First sketch")).toBeTruthy();
    // the stepper stands on the Build-up
    const steps = screen.getByRole("navigation", { name: "Project phases" });
    expect(within(steps).getByRole("button", { name: /Build-up/ }).getAttribute("aria-current")).toBe("step");
  });

  it("previews an option on hover, answers on click, and lists the answer to change", async () => {
    await started();
    const status = within(card()).getByRole("button", { name: /A status summary/ });
    act(() => void fireEvent.mouseEnter(status));
    const bp = screen.getByRole("region", { name: "Blueprint" });
    expect(bp.getAttribute("data-previewing")).toBe("");
    expect(within(bp).getByText("Preview, not chosen")).toBeTruthy();
    expect(bp.querySelector('[data-pv="del"]')).toBeTruthy();
    act(() => void fireEvent.mouseLeave(status));
    expect(bp.getAttribute("data-previewing")).toBeNull();

    await act(async () => {
      fireEvent.click(within(card()).getByRole("button", { name: /The odds for 18 March/ }));
    });
    expect(api.answerBuildUp).toHaveBeenCalledWith("bld_fake1", "goal", { values: ["hit"] });
    expect(await screen.findByText("✓ 1 of 7")).toBeTruthy();
    expect(within(card()).getByText("Question 2 of 7")).toBeTruthy();
    // what the answer landed in the blueprint, with Show
    expect(screen.getByRole("button", { name: "Show" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Change the answer to Answer/ }).length).toBeGreaterThan(0);
    expect(useSession.getState().buildup?.answers).toHaveLength(1);
  });

  it("keeps the needed option in a multi and confirms with Use these", async () => {
    await started();
    await act(async () => {
      fireEvent.click(within(card()).getByRole("button", { name: /The odds for 18 March/ }));
    });
    const tracker = within(card()).getByRole("button", { name: /Tracker/ });
    expect(tracker.getAttribute("aria-pressed")).toBe("true");
    expect(within(tracker).getByText("Needed")).toBeTruthy();
    fireEvent.click(tracker);
    expect(tracker.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(card()).getByRole("button", { name: /^CI/ }));
    await act(async () => {
      fireEvent.click(within(card()).getByRole("button", { name: /Use these 4/ }));
    });
    expect(api.answerBuildUp).toHaveBeenLastCalledWith("bld_fake1", "sources", { values: expect.not.arrayContaining(["ci"]) });
  });

  it("decides for me, assumes when not sure, and decides the rest; then holds one signature", async () => {
    await started();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Decide for me" }));
    });
    expect(api.decideForMe).toHaveBeenCalledWith("bld_fake1", "goal");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Not sure yet" }));
    });
    expect(api.notSureYet).toHaveBeenCalledWith("bld_fake1", "sources");
    expect(screen.getAllByText("Assumed").length).toBeGreaterThan(0);

    const rest = screen.getByRole("button", { name: "Decide the rest for me" });
    await act(async () => {
      fireEvent.click(rest);
    });
    expect(api.decideTheRest).toHaveBeenCalledWith("bld_fake1");
    expect(await screen.findByText("Ready to build")).toBeTruthy();
    const items = useSheet.getState().local;
    expect(items).toHaveLength(1);
    expect(items[0]!.title).toMatch(/^Read-only access to \d sources$/);
    expect(items[0]!.checks?.some((c) => c.warn && /^Assumed:/.test(c.text))).toBe(true);
    expect(items[0]!.simulated).toBe(true);

    // signing builds the project and the address moves to its Use phase
    await act(async () => {
      await items[0]!.onSign(items[0]!);
    });
    const b = useSession.getState().buildup!;
    expect(api.signBuildUp).toHaveBeenCalledWith("bld_fake1", b.rev - 1);
    expect(useMain.getState().spaces.some((s) => s.id === "sp_fake1")).toBe(true);
    await waitFor(() => expect(window.location.hash).toBe("#p/sp_fake1/use"), { timeout: 2000 });
    // the line that asked for the signature does not follow to the project
    expect(useVoice.getState().full).toBe(t("journey.sign.done"));
  });

  it("says of a signed one that it is set up and its panels are empty until something goes in, never that it is built", async () => {
    await started();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Decide the rest for me" })));
    const b = useSession.getState().buildup!;
    cleanup();
    render(<Ready b={{ ...b, state: "signed" }} wide={false} />);
    const words = document.body.textContent!;
    expect(words).toMatch(/^Set up.*Set up\d panels: .*\. Each is empty until something goes in\./);
    expect(words).not.toMatch(/Built|I build/);
  });

  it("reopens an answer to change it, and keeps the answer if asked", async () => {
    await started();
    await act(async () => {
      fireEvent.click(within(card()).getByRole("button", { name: /The odds for 18 March/ }));
    });
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: /Change the answer to Answer/ })[0]!);
    });
    expect(within(card()).getByText("Changing an answer")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep my answer" }));
    expect(within(card()).getByText("Question 2 of 7")).toBeTruthy();
  });

  it("opens the blueprint whole with B beside her full picture, and Escape brings the question back", async () => {
    await started();
    press("b");
    expect(useLayers.getState().focused).toBe("jr-bp");
    expect(screen.getByRole("complementary", { name: "Athena's picture" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Back to the question: What should the answer/ })).toBeTruthy();
    expect(screen.getByText("How I read your request")).toBeTruthy();
    press("Escape");
    expect(useLayers.getState().focused).toBeNull();
    expect(screen.getByRole("heading", { level: 3 })).toBeTruthy();
    press("B");
    press("Enter");
    expect(useLayers.getState().focused).toBeNull();
  });

  it("previews with the daemon's own preview of an option when it sends one", async () => {
    const fake = wireEngine();
    // the daemon says this option only changes the forecast: no rule of the plan's is consulted
    const serve = fake.get.bind(fake);
    vi.spyOn(fake, "get").mockImplementation((id) => ({ ...serve(id), previews: { goal: { hit: { question: "goal", added: [], dropped: [], changed: ["forecast"], pruned: [] } } } }) as never);
    await started(fake);
    await act(async () => {
      await refreshBuildUp();
    });
    act(() => void fireEvent.mouseEnter(within(card()).getByRole("button", { name: /The odds for 18 March/ })));
    const bp = screen.getByRole("region", { name: "Blueprint" });
    expect(bp.querySelector(`[data-pv="chg"]`)?.getAttribute("data-part")).toBe("forecast");
    expect(bp.querySelector('[data-pv="add"], [data-pv="del"]')).toBeNull();
  });

  it("corrects how she read the request: the profile goes to the daemon, which plans again", async () => {
    await started();
    press("b");
    act(() => void fireEvent.click(screen.getByRole("button", { name: "Correct Stakes" })));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("radiogroup", { name: "Stakes" })).getByRole("radio", { name: "regulated" }));
    });
    const sent = vi.mocked(api.buildUpSay).mock.calls.at(-1)![1] as { profile?: { stakes: number } };
    expect(sent.profile?.stakes).toBe(3);
    expect(useSession.getState().buildup?.plan?.profile.stakes).toBe(3);
    expect(screen.queryByRole("radiogroup", { name: "Stakes" })).toBeNull();
  });

  it("answers by digit keys", async () => {
    await started();
    await act(async () => {
      fireEvent.keyDown(window, { key: "3" });
    });
    expect(api.answerBuildUp).toHaveBeenCalledWith("bld_fake1", "goal", { values: ["status"] });
  });
});

describe("the build-up's states", () => {
  describe("left while she was reading", () => {
    const reading = async (fake: FakeEngine) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const { id } = fake.start({ sentence: RELAY });
      vi.mocked(api.buildUpSay).mockRejectedValueOnce(new DaemonError(409, "space_busy", "Athena is still reading this; try again when she is done"));
      await open(`#build/${id}`);
      expect(screen.queryByRole("alert")).toBeNull(); // nothing went wrong
      expect(useSession.getState().reading).toBe(true);
      return id;
    };
    const later = () => act(async () => void (await vi.advanceTimersByTimeAsync(2100)));
    afterEach(() => void vi.useRealTimers());

    it("shows her questions once they are there, and does not ask her again", async () => {
      const fake = wireEngine();
      const id = await reading(fake);
      fake.say(id, {}); // she is done, with nobody listening
      await later();
      expect(await screen.findByRole("heading", { level: 3 })).toBeTruthy();
      expect(api.buildUpSay).toHaveBeenCalledTimes(1);
      expect(useSession.getState().reading).toBe(false);
    });

    it("has her read it when nobody does after all", async () => {
      await reading(wireEngine());
      await later();
      expect(await screen.findByRole("heading", { level: 3 })).toBeTruthy();
      expect(api.buildUpSay).toHaveBeenCalledTimes(2);
    });
  });

  it("shows an unreachable daemon with a way to try again", async () => {
    wireEngine();
    vi.mocked(api.buildUp).mockRejectedValueOnce(new DaemonError(0, "unreachable" as never, "The daemon is not running."));
    await open("#build/bld_missing");
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("says where a refused answer went wrong, beside its question", async () => {
    await started();
    vi.mocked(api.answerBuildUp).mockRejectedValueOnce(new DaemonError(409, "conflict" as never, "That option is locked."));
    await act(async () => {
      fireEvent.click(within(card()).getByRole("button", { name: /A date I can promise/ }));
    });
    expect(screen.getByRole("alert").textContent).toContain("That option is locked.");
  });

  it("a stale signature reads the build-up again and says so", async () => {
    const fake = new FakeEngine();
    await started(wireEngine(fake));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Decide the rest for me" }));
    });
    const item = useSheet.getState().local[0]!;
    vi.mocked(api.signBuildUp).mockRejectedValueOnce(new DaemonError(409, "review_stale", "stale"));
    await expect(item.onSign(item)).rejects.toThrow("The plan changed since you read it. Read it again, then sign.");
    expect(api.buildUp).toHaveBeenCalled();
  });
});

describe("the access signature", () => {
  it("names the project a build-up grows, not the plan it replayed", () => {
    const b = {
      id: "bld_x",
      state: "ready",
      rev: 3,
      simulated: true,
      sentence: "Can we ship 1.0 on 18 March?",
      plan: { title: "Can we ship on the target date?" },
      blueprint: { parts: [], links: [] },
      signature: { rev: 3, grants: [], checks: [], gates: [], assumptions: [] },
    } as unknown as BuildUp;
    expect(accessItem(b, vi.fn(), vi.fn())!.fields![0]).toEqual(["Project", "Can we ship on the target date?"]);
    expect(accessItem(b, vi.fn(), vi.fn(), "Relay")!.fields![0]).toEqual(["Project", "Relay"]);
  });

  it("shows the twin its plan calls for, and once signed leads to that twin's setup", async () => {
    const twin = { why: "It would write to artists as you.", channels: [] };
    const signature = { rev: 3, grants: [], checks: [], gates: [], assumptions: [] };
    const b = { id: "bld_x", state: "ready", rev: 3, simulated: true, sentence: "Book artists", plan: { title: "Artists", twin }, blueprint: { parts: [], links: [] }, signature } as unknown as BuildUp;
    const space = { id: "spc_new", name: "Artists" };
    vi.mocked(api.signBuildUp).mockResolvedValue({ buildup: b, space, twin: "twn_1" } as never);
    const [onSigned, item] = [vi.fn(), () => accessItem(b, onSigned, vi.fn())!];
    render(<>{item().fields!.map(([, v]) => v)}</>);
    expect(screen.getByText(twin.why)).toBeTruthy();
    vi.useFakeTimers();
    await item().onSign(item());
    expect(api.signBuildUp).toHaveBeenLastCalledWith("bld_x", 3);
    expect(onSigned).toHaveBeenCalledOnce();
    act(() => void vi.advanceTimersByTime(1000));
    vi.useRealTimers();
    expect(useMain.getState().route).toEqual({ view: "twin", space: "spc_new" });
    fireEvent.click(screen.getByRole("button", { name: "Leave it out" }));
    expect(screen.queryByText(twin.why)).toBeNull();
    await item().onSign(item());
    expect(api.signBuildUp).toHaveBeenLastCalledWith("bld_x", 3, false);
  });

  it("says in one line that a brief the person changed stays as they wrote it", () => {
    const signature = { rev: 3, grants: [], checks: [], gates: [], assumptions: [] };
    const b = { id: "bld_x", state: "ready", rev: 3, simulated: true, sentence: "Grow it", blueprint: { parts: [], links: [] }, signature } as unknown as BuildUp;
    const kept = "Your brief stays as you wrote it; what this adds goes under it";
    expect(accessItem(b, vi.fn(), vi.fn())!.checks!.map((c) => c.text)).not.toContain(kept);
    const changed = { ...b, signature: { ...signature, brief_kept: true } };
    expect(accessItem(changed, vi.fn(), vi.fn())!.checks!.map((c) => c.text)).toContain(kept);
  });
});
