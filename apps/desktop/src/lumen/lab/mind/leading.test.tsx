// She leads: over the real shell, a simulated daemon and a map that writes down what it was asked for. Her voice is played by the
// test, one sentence after the other.
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { AppEvent, Lab, LabMoved, LabRound, LabStep, SpaceSummary, VoiceStatus } from "../../../lib/contract";
import * as daemon from "../../../lib/daemon";
import { DaemonError } from "../../../lib/daemon";
import { openShell } from "../../../testing/shell";
import { setLocale } from "../../locale/t";
import { resetShell } from "../../shell/state";
import { resetTurn } from "../../shell/turn";
import { resetVoice } from "../../shell/words";
import { playBlob } from "../../voice/player";
import { resetReading, useReading, wholeSentences } from "../../voice/readout";
import { useVoiceStatus } from "../../voice/status";
import { resetLab, say, useLab } from "../store";
import { FakeLab } from "../testing/fake";
import { show } from "../views/Switch";
import { useLead } from "./lead";
import { DRAWN } from "./leading";
import { DESIGNS } from "./testing/designs";
import { standIn, type StandIn } from "./testing/standin";

vi.mock("../../../lib/api");
// the map stands in for itself by its lead alone (`standIn`)
vi.mock("../views/CanvasView", () => ({ CanvasView: () => null }));
vi.mock("../../../lib/windows");
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));
vi.mock("../../voice/player", async (real) => ({ ...(await real<typeof import("../../voice/player")>()), playBlob: vi.fn() }));

const lab: Lab = { ...DESIGNS.bakery!, asks: [], doing: [], last: undefined };
const space: SpaceSummary = { id: lab.space_id, name: lab.name, brief: lab.sentence, apps: [], hue: 205, created: "2026-12-26T09:00:00Z", updated: "2026-12-26T09:00:00Z", counts: { episodes: 0, facts: 0 }, lab: true };
const REPLY = "It begins with the money. Then the basin. This is all of it.";
const STEPS: LabStep[] = [
  { ids: ["a_money"], near: "area" },
  { ids: ["p_hand_basin"], near: "near" },
  { ids: [], near: "whole" },
];
let map: StandIn;
/** Ends the sentence that is heard. */
let next: () => Promise<void>;

const speaking = () =>
  act(() => useVoiceStatus.setState({ loaded: true, status: { hear: { engine: "on_device", state: "ready" }, speak: { engine: "on_device", state: "ready" }, voices: [] } as unknown as VoiceStatus }));
const calm = (on: boolean) => (on ? (document.documentElement.dataset.motion = "calm") : delete document.documentElement.dataset.motion);
const line = () => document.querySelector("[data-leads] > [role=status]")?.textContent;
let n = 0;
/** Her answer to words of the person's. */
const answers = async (steps: LabStep[] | undefined, reply = REPLY, changed: LabRound["changed"] = [], drawn = DRAWN) => {
  await act(async () => {
    const before = useLab.getState().lab!;
    const round = { id: `r_${++n}`, n: (before.last?.n ?? 0) + 1, at: "2026-12-28T10:00:00Z", source: "words" as const, changed, said: "Show me.", reply, ...(steps ? { steps } : {}) };
    vi.mocked(api.sayInLab).mockResolvedValueOnce({ lab: { ...before, rev: before.rev + 1, last: round }, round } as LabMoved);
    await say("Show me.");
  });
  await act(async () => void (await vi.advanceTimersByTimeAsync(drawn)));
};
const type = (words: string) =>
  act(async () => {
    fireEvent.change(document.querySelector(".lm-field input")!, { target: { value: words } });
    fireEvent.submit(document.querySelector("[data-lm-ask]")!);
  });

beforeEach(async () => {
  show("canvas");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  localStorage.clear();
  resetShell();
  resetVoice();
  resetTurn();
  resetLab();
  resetReading();
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.say).mockImplementation(async (text) => new Blob([text]));
  let ends: ((how: "ended" | "stopped") => void) | null = null;
  vi.mocked(playBlob).mockImplementation((_, signal) => new Promise((r) => ((ends = r), signal?.addEventListener("abort", () => r("stopped")))));
  next = () => act(async () => (ends?.("ended"), void (await vi.advanceTimersByTimeAsync(0))));
  const d = new FakeLab(lab);
  vi.mocked(daemon.subscribe).mockImplementation((fn: (e: AppEvent) => void) => d.subscribe(fn));
  await openShell(`#p/${space.id}/use`, { spaces: [space] });
  await act(async () => undefined);
  map = standIn();
  useLead.setState({ lead: map });
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
  calm(false);
  useLead.setState({ lead: null });
  useVoiceStatus.setState({ status: null, loaded: false });
  setLocale("en");
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("read out", () => {
  beforeEach(speaking);

  it("the map goes where each sentence is about, as it begins", async () => {
    await answers(STEPS);
    expect(vi.mocked(api.say).mock.calls.map((c) => c[0])).toEqual(["It begins with the money.", "Then the basin."]);
    expect(map.taken()).toEqual(["begin hers", "show area a_money"]);
    expect(line()).toBe("Here: The money.");
    await next();
    expect(map.taken()).toEqual(["show near p_hand_basin"]);
    expect(line()).toBe("Here: No place without a hand basin.");
    await next();
    expect(map.taken()).toEqual(["show whole"]);
    expect(line()).toBe("The whole map.");
    await next();
    expect(useReading.getState().phase).toBe("done");
    expect(map.taken()).toEqual([]);
  });

  it("a hand on the map ends it for this answer, and she speaks on", async () => {
    await answers(STEPS);
    map.taken();
    map.hand();
    await act(async () => (fireEvent.pointerDown(document.body), await vi.advanceTimersByTimeAsync(0)));
    expect(line()).toBeUndefined();
    await next();
    await next();
    expect(map.taken()).toEqual([]);
    expect(api.say).toHaveBeenCalledTimes(3);
    await next();
    await answers(STEPS);
    expect(map.taken()).toEqual(["begin hers", "show area a_money"]);
  });

  it("back, said or typed, goes back, and she leads no more", async () => {
    await answers(STEPS);
    map.taken();
    await type("back");
    expect(map.taken()).toEqual(["begin theirs", "back"]);
    await next();
    expect(map.taken()).toEqual([]);
    expect(useReading.getState().phase).toBe("reading");
    expect(document.querySelector("[data-wished] .lm-read__btn")).not.toBeNull(); // her voice can still be stopped
  });

  it("a sentence that begins before the map has drawn her answer is led to then", async () => {
    await answers(STEPS, REPLY, [], 0);
    expect(map.taken()).toEqual(["begin hers"]);
    await next();
    await act(async () => void (await vi.advanceTimersByTimeAsync(DRAWN)));
    expect(map.taken()).toEqual(["show near p_hand_basin"]);
  });

  it("Stop ends her voice and her leading, and Read again begins anew", async () => {
    await answers(STEPS);
    map.taken();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Stop reading" })));
    await next();
    expect(map.taken()).toEqual([]);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Read again" })));
    await act(async () => void (await vi.advanceTimersByTimeAsync(DRAWN)));
    expect(map.taken()).toEqual(["begin hers", "show area a_money"]);
  });

  it("the next words of the person's end both", async () => {
    await answers(STEPS);
    map.taken();
    vi.mocked(api.sayInLab).mockReturnValueOnce(new Promise(() => undefined));
    await act(async () => void say("No."));
    expect(useReading.getState().phase).toBe("idle");
    expect(line()).toBeUndefined();
    expect(map.taken()).toEqual([]);
  });

  it("an answer without steps is read out, and can be stopped", async () => {
    await answers(undefined);
    expect(map.taken()).toEqual([]);
    // "short" is what the person hears elsewhere too: two sentences, in one piece
    expect(vi.mocked(api.say).mock.calls.map((c) => c[0])).toEqual(["It begins with the money. Then the basin."]);
    expect(document.querySelector("[data-leads]")?.textContent).toContain("Reading aloud");
    expect(screen.getByRole("button", { name: "Stop reading" })).toBeTruthy();
  });

  it("a sentence about nothing on the map puts the light out, and what is gone is passed over", async () => {
    await answers([{ ids: [], near: "near" }, { ids: ["p_gone"], near: "near" }, STEPS[0]!]);
    expect(map.taken()).toEqual(["begin hers", "show near"]);
    await next();
    expect(map.taken()).toEqual(["show near"]);
    await next();
    expect(map.taken()).toEqual(["show area a_money"]);
  });

  it("a voice that cannot read them leaves the first and the last step", async () => {
    vi.mocked(api.say).mockRejectedValue(new DaemonError(400, "bad_request", "another alphabet"));
    await answers(STEPS.slice(0, 1));
    await next();
    expect(map.taken()).toEqual(["begin hers", "show area a_money"]);
  });

  it("with little movement the map jumps once in an answer", async () => {
    calm(true);
    await answers(STEPS);
    await next();
    await next();
    expect(map.taken()).toEqual(["begin hers", "show area a_money"]);
    expect(api.say).toHaveBeenCalledTimes(3);
  });
});

describe("in silence", () => {
  const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));

  it("only the first and the last step are taken, the last when it can have been read that far", async () => {
    await answers(STEPS);
    expect(map.taken()).toEqual(["begin hers", "show area a_money"]);
    expect(document.querySelector("[data-leads] .lm-read__btn")).toBeNull();
    await wait(1000);
    expect(map.taken()).toEqual([]);
    await wait(5000);
    expect(map.taken()).toEqual(["show whole"]);
    expect(line()).toBe("The whole map.");
  });
  it("the hand wins here too", async () => {
    await answers(STEPS);
    map.taken();
    map.hand();
    await wait(9000);
    expect(map.taken()).toEqual([]);
    expect(line()).toBeUndefined();
  });
  it("with little movement only the first", async () => {
    calm(true);
    await answers(STEPS);
    await wait(9000);
    expect(map.taken()).toEqual(["begin hers", "show area a_money"]);
  });
  it("after a change the line under the map is free again for taking it back", async () => {
    await answers(STEPS.slice(0, 1), REPLY, [{ id: "p_reserve", what: "changed" }]);
    expect(map.taken()).toEqual(["begin hers", "show area a_money"]);
    await wait(3000);
    expect(line()).toBeUndefined();
  });
  it("her answer stands in writing while the panel is small, and can be closed", async () => {
    await answers(undefined);
    const her = document.querySelector(".lm-lab-her");
    if (document.querySelector(".lm-lab-panel")) return expect(her).toBeNull();
    expect(her?.textContent).toContain(REPLY);
    await act(async () => void fireEvent.click(her!.querySelector("button")!));
    expect(document.querySelector(".lm-lab-her")).toBeNull();
  });
  it("without a map nothing is led", async () => {
    act(() => useLead.setState({ lead: null }));
    await answers(STEPS);
    expect(document.querySelector("[data-leads]")).toBeNull();
  });
});

it("a wish of the person's ends her leading", async () => {
  speaking();
  await answers(STEPS);
  map.taken();
  await type("show me the station");
  expect(map.taken()[0]).toBe("begin theirs");
  await next();
  expect(map.taken()).toEqual([]);
});

it("in Arabic", async () => {
  speaking();
  await act(async () => setLocale("ar"));
  await answers(STEPS, "نبدأ بالمال. أين الحوض؟ وهذا كل شيء.");
  await next();
  expect(map.taken()).toEqual(["begin hers", "show area a_money", "show near p_hand_basin"]);
  expect(line()).toContain("هنا:");
});

it("sentences are counted as the daemon counts them", () => {
  expect(wholeSentences("It is free now, e.g. on 24. December. It opens at 7.30 for all! Really?")).toEqual(["It is free now, e.g. on 24. December.", "It opens at 7.30 for all!", "Really?"]);
  expect(wholeSentences("هل هذا جيد؟ نعم.")).toHaveLength(2);
  expect(wholeSentences("No end")).toEqual(["No end"]);
  expect(wholeSentences("Two desks share Dr. Hallam's times. Is Mrs. Ito told, e.g. by Prof. Lind? No. We ask.")).toEqual(["Two desks share Dr. Hallam's times.", "Is Mrs. Ito told, e.g. by Prof. Lind?", "No.", "We ask."]);
});
