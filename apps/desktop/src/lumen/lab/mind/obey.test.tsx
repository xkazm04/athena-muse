// A wish typed into the question box or said aloud, over the real shell and a simulated daemon: the map is asked at once and her
// reading is not; a thought goes to her as it always did.
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { AppEvent, Lab, SpaceSummary, VoiceStatus } from "../../../lib/contract";
import * as daemon from "../../../lib/daemon";
import { openShell } from "../../../testing/shell";
import { setLocale } from "../../locale/t";
import { resetShell } from "../../shell/state";
import { resetTurn } from "../../shell/turn";
import { resetVoice } from "../../shell/words";
import { GOES_MS } from "../../voice/goes";
import { useHear } from "../../voice/hold";
import { useVoiceStatus } from "../../voice/status";
import { move, useGround } from "../ground";
import { keep, panels, resetLab, useLab } from "../store";
import { askFor, FakeLab } from "../testing/fake";
import { show } from "../views/Switch";
import { useLead } from "./lead";
import { DESIGNS } from "./testing/designs";
import { standIn, type StandIn } from "./testing/standin";

vi.mock("../../../lib/api");
// the map stands in for itself by its lead alone (`standIn`)
vi.mock("../views/CanvasView", () => ({ CanvasView: () => null }));
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

const lab: Lab = { ...DESIGNS.bakery!, asks: [askFor("one", "a_money", "p_reserve")], doing: [], last: undefined };
const space: SpaceSummary = { id: lab.space_id, name: lab.name, brief: lab.sentence, apps: [], hue: 205, created: "2026-12-26T09:00:00Z", updated: "2026-12-26T09:00:00Z", counts: { episodes: 0, facts: 0 }, lab: true };
let map: StandIn;
const speaking = () =>
  useVoiceStatus.setState({ loaded: true, status: { hear: { engine: "on_device", state: "ready" }, speak: { engine: "on_device", state: "ready" }, voices: [] } as unknown as VoiceStatus });

beforeEach(async () => {
  show("canvas");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  localStorage.clear();
  resetShell();
  resetVoice();
  resetTurn();
  resetLab();
  panels.set(space.id, true); // the question stands open
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  const d = new FakeLab(lab);
  vi.mocked(daemon.subscribe).mockImplementation((fn: (e: AppEvent) => void) => d.subscribe(fn));
  await openShell(`#p/${space.id}/use`, { spaces: [space] });
  await act(async () => undefined);
  map = standIn();
  useLead.setState({ lead: map });
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  useVoiceStatus.setState({ status: null, loaded: false });
  useLead.setState({ lead: null });
  setLocale("en");
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const box = () => document.querySelector<HTMLInputElement>(".lm-field input")!;
const type = (words: string) =>
  act(async () => {
    fireEvent.change(box(), { target: { value: words } });
    fireEvent.submit(document.querySelector("[data-lm-ask]")!);
  });
const hear = (text: string) => act(async () => useHear.setState((s) => ({ heard: { text, seq: s.heard.seq + 1 } })));
const line = () => document.querySelector("[data-wished] [role=status]")?.textContent;

describe("a wish typed", () => {
  it("moves the map, says where it went, and calls nobody", async () => {
    await type("Show me the money");
    expect(map.taken()).toEqual(["begin theirs", "show area a_money"]);
    expect(line()).toBe("Here: The money.");
    expect(box().value).toBe("");
    expect(api.sayInLab).not.toHaveBeenCalled();
  });
  it.each([
    ["further out", ["begin theirs", "zoom -1"], "Further away."],
    ["the whole map", ["begin theirs", "show whole"], "The whole map."],
    ["back", ["begin theirs", "back"], "Back where you were."],
    ["main decisions", ["begin theirs", "depth 2"], "Shown now: Main decisions."],
    ["open the hand basin", ["begin theirs", "read p_hand_basin"], "Open: No place without a hand basin."],
    ["close it", ["begin theirs", "read nothing"], "Closed."],
  ])("%s", async (words, calls, said) => {
    await type(words);
    expect(map.taken()).toEqual(calls);
    expect(line()).toBe(said);
  });
  it("two that fit are both shown and asked about, and a name alone answers", async () => {
    await type("show the fit-out");
    expect(map.taken()[1]).toBe("show whole p_fitout_limit p_fitout_after_lease");
    expect(line()).toMatch(/^Which one: The fit-out must fit into the 42,000 and Fit-out is ordered after the lease\?$/);
    await type("after the lease");
    expect(map.taken()).toEqual(["begin theirs", "show near p_fitout_after_lease"]);
    await type("read it");
    expect(map.taken()).toEqual(["begin theirs", "read p_fitout_after_lease"]);
    expect(api.sayInLab).not.toHaveBeenCalled();
  });
  it("undo says when there is nothing to take back", async () => {
    await type("undo");
    expect(line()).toBe("There is nothing to take back.");
    expect(map.taken()).toEqual([]);
  });
  it("undo takes back a move on the map, and a step of the design as its button does", async () => {
    const n = useLab.getState().lab!.last?.n ?? 0;
    act(() => move(new Map([["a_money", { x: 40, y: 0 }]]), n));
    await type("undo that");
    expect(line()).toBe("The last move on the map is taken back.");
    expect(useGround.getState().offs.size).toBe(0);
    expect(api.undoInLab).not.toHaveBeenCalled();
    await act(async () => void (await keep(["p_reserve"], true)));
    await type("take it back");
    expect(api.undoInLab).toHaveBeenCalledTimes(1);
    expect(line()).toBeUndefined();
    expect(document.querySelector(".lm-lab-told")?.textContent).toMatch(/^.*Taken back/);
  });
  it("without a map it says so, and the words can still go to her", async () => {
    act(() => useLead.setState({ lead: null }));
    await type("show me the money");
    expect(line()).toBe("The map is not on the screen right now.");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Say it to Athena" })));
    expect(vi.mocked(api.sayInLab).mock.calls[0]?.[1]).toEqual({ text: "show me the money" });
    expect(line()).toBeUndefined();
  });
});

it("a thought goes to her whole and moves nothing", async () => {
  await type("show the money, I think it is too tight");
  expect(vi.mocked(api.sayInLab).mock.calls[0]?.[1]).toEqual({ text: "show the money, I think it is too tight" });
  expect(map.taken()).toEqual([]);
});

describe("heard", () => {
  it("a wish to look is done and does not stand in the box", async () => {
    await hear("Show me the money.");
    expect(map.taken()).toEqual(["begin theirs", "show area a_money"]);
    expect(box().value).toBe("");
  });
  it("undo is done at once and says what it took back", async () => {
    await act(async () => void (await keep(["p_reserve"], true)));
    await hear("Undo that.");
    expect(api.undoInLab).toHaveBeenCalledTimes(1);
    expect(box().value).toBe("");
    expect(document.querySelector(".lm-lab-told")?.textContent).toMatch(/^.*Taken back/);
    await hear("Undo that.");
    expect(line()).toBe("There is nothing to take back.");
  });
  it("a thought waits in the box while her voice is off", async () => {
    vi.useFakeTimers();
    await hear("The money is too tight.");
    await act(async () => void vi.advanceTimersByTime(GOES_MS * 3));
    expect(box().value).toBe("The money is too tight.");
    expect(document.querySelector('[data-phase="goes"]')).toBeNull();
    expect(api.sayInLab).not.toHaveBeenCalled();
  });
  describe("while her voice is on", () => {
    beforeEach(() => {
      act(() => speaking());
      vi.useFakeTimers();
    });
    const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
    it("a thought stands in the box for two seconds and goes", async () => {
      await hear("The money is too tight.");
      expect(box().value).toBe("The money is too tight.");
      expect(document.querySelector('[data-phase="goes"]')?.textContent).toContain("Esc keeps it here");
      await wait(GOES_MS - 1);
      expect(api.sayInLab).not.toHaveBeenCalled();
      await wait(1);
      expect(vi.mocked(api.sayInLab).mock.calls.map((c) => c[1])).toEqual([{ text: "The money is too tight." }]);
      expect(box().value).toBe("");
    });
    it.each<[string, () => void]>([
      ["Escape", () => fireEvent.keyDown(box(), { key: "Escape", code: "Escape" })],
      ["a key", () => fireEvent.keyDown(box(), { key: "a", code: "KeyA" })],
      ["words put in", () => fireEvent.change(box(), { target: { value: "The money is too tight. Or not." } })],
      ["a press on the box", () => fireEvent.pointerDown(box())],
      ["its button", () => fireEvent.click(screen.getByRole("button", { name: "Keep it here" }))],
    ])("%s keeps it there", async (_, does) => {
      await hear("The money is too tight.");
      await act(async () => does());
      await wait(GOES_MS * 3);
      expect(api.sayInLab).not.toHaveBeenCalled();
      expect(box().value).toMatch(/^The money is too tight\./);
      expect(document.querySelector('[data-phase="goes"]')).toBeNull();
    });
    it("talking on waits for the rest, and both go together", async () => {
      await hear("The money is too tight.");
      await act(async () => useHear.setState({ phase: "listening" }));
      await wait(GOES_MS * 2);
      expect(api.sayInLab).not.toHaveBeenCalled();
      await act(async () => useHear.setState((s) => ({ phase: "idle", heard: { text: "I would rent.", seq: s.heard.seq + 1 } })));
      await wait(GOES_MS);
      expect(vi.mocked(api.sayInLab).mock.calls[0]?.[1]).toEqual({ text: "The money is too tight. I would rent." });
    });
    it("a hold that brought nothing leaves it there", async () => {
      await hear("The money is too tight.");
      await act(async () => useHear.setState({ phase: "listening" }));
      await act(async () => useHear.setState({ phase: "idle" }));
      await wait(GOES_MS * 2);
      expect(api.sayInLab).not.toHaveBeenCalled();
    });
    it("what follows typed words waits with them", async () => {
      fireEvent.change(box(), { target: { value: "I wonder:" } });
      await hear("is the money too tight?");
      await wait(GOES_MS * 2);
      expect(box().value).toBe("I wonder: is the money too tight?");
      expect(api.sayInLab).not.toHaveBeenCalled();
    });
  });
  it("what follows words in the box belongs to them", async () => {
    fireEvent.change(box(), { target: { value: "I wonder:" } });
    await hear("show me the money");
    expect(box().value).toBe("I wonder: show me the money");
    expect(map.taken()).toEqual([]);
  });
});

it("in Arabic", async () => {
  await act(async () => setLocale("ar"));
  await type("أبعد قليلاً");
  expect(map.taken()).toEqual(["begin theirs", "zoom -1"]);
  expect(line()).toBe("أبعد.");
});
