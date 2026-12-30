// The others asked about a question of the lab (docs/features/consult.md), in the real window over a simulated daemon: the
// button on the map and in the list, what came back beside the question, what Escape does first, and that nothing is sent,
// answered or moved by it.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AppEvent, Consult, Consults, ConsultSeat, KeyProvider, Lab, SpaceSummary } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { openShell } from "../../testing/shell";
import { besides } from "../consult/place";
import { resetConsult, useConsult } from "../consult/store";
import { setLocale, t } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { onAPage } from "./mind/testing/page";
import { useWished } from "./mind/obey";
import { askTwig } from "./mind/tree";
import { panels, resetLab, useLab } from "./store";
import { askFor, FakeLab } from "./testing/fake";
import { LABS } from "./testing/variants";
import { show } from "./views/Switch";

vi.mock("../../lib/api");
vi.mock("../../lib/windows");
vi.mock("../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

onAPage();
const design: Lab = { ...LABS.first, asks: [askFor("one", "a_creatures"), askFor("two", "a_fights")], doing: [], last: undefined };
const space: SpaceSummary = { id: design.space_id, name: "Lighthouse keepers (simulated)", brief: design.sentence, apps: [], hue: 205, created: "2026-12-26T09:00:00Z", updated: "2026-12-26T09:00:00Z", counts: { episodes: 0, facts: 0 }, lab: true };
const ABOUT = `${design.space_id}:one`;
const seat = (maker: KeyProvider): ConsultSeat => ({ engine: maker === "openai" ? "codex" : "claude_code", model: "a-model", can: true, on: true, maker });
const answered = (over: Partial<Consult> = {}): Consult => ({
  id: "con_1",
  space_id: design.space_id,
  surface: "lab",
  ref: ABOUT,
  question: "(Simulated) one?",
  state: "done",
  sent: "Every word that left.",
  said: [
    { seat: seat("openai"), state: "said", picks: "one_no", because: "It is cheaper." },
    { seat: seat("anthropic"), state: "said", picks: "one_yes", because: "It is better.", new_option: "Try it for a week" },
  ],
  agree: {},
  started: "2026-12-26T09:00:00Z",
  simulated: true,
  options: design.asks[0]!.options.map(({ id, label }) => ({ id, label })),
  ...over,
});

let d: FakeLab;
let there: Consults;
const quiet = (ms = 30) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const settled = () => quiet(560);
const click = async (el: Element) => {
  await act(async () => void fireEvent.click(el));
  await settled();
};
const key = async (k: string) => {
  await act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key: k }));
  await quiet();
};
const twig = () => document.querySelector<HTMLElement>(`[data-twig="${askTwig({ id: "one" })}"]`)!;
const note = () => document.querySelector<HTMLElement>(".lm-mind-note[data-asks]");
const button = (inside: Element) => inside.querySelector<HTMLButtonElement>(".lm-cs-btn")!;
const line = () => document.querySelector<HTMLElement>(".lm-cs-float[data-line]");
const reasons = () => screen.queryByRole("dialog", { name: "What they said" });
const plane = () => document.querySelector<HTMLElement>(".lm-cv__world")!.style.transform;
const panel = () => document.querySelector<HTMLElement>(".lm-lab-panel");

/** The map with her question open, and nobody asked yet. */
const onTheMap = async () => {
  await openShell(`#p/${space.id}/use`, { spaces: [space] });
  await waitFor(() => expect(twig()).toBeTruthy(), { timeout: 15_000 });
  await quiet();
  await click(twig().querySelector('[role="treeitem"]')!);
  await waitFor(() => expect(useConsult.getState().view).toBeTruthy());
};
const inThePanel = async () => {
  panels.set(space.id, true);
  await openShell(`#p/${space.id}/use`, { spaces: [space] });
  await waitFor(() => expect(useConsult.getState().view).toBeTruthy());
};

beforeEach(() => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  for (const reset of [resetShell, resetVoice, resetTurn, resetLab, resetConsult]) reset();
  useWished.setState({ line: null, which: null });
  show("canvas");
  there = { seats: [seat("openai"), seat("anthropic")], consults: [], would_send: "What would leave." };
  vi.mocked(api.consults).mockImplementation(async (_, ref) => (ref === ABOUT ? there : { seats: there.seats, consults: [] }));
  vi.mocked(api.askConsult).mockImplementation(async () => ((there = { ...there, consults: [answered()] }), answered()));
  vi.mocked(api.takeConsult).mockImplementation(async () => answered());
  vi.mocked(api.stopConsult).mockImplementation(async () => answered({ state: "stopped" }));
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.labs).mockResolvedValue([]);
  vi.mocked(api.usageSettings).mockResolvedValue([]);
  d = new FakeLab(design);
  vi.mocked(daemon.subscribe).mockImplementation((fn: (e: AppEvent) => void) => d.subscribe(fn));
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setLocale("en");
});

describe("on the map", () => {
  it("one press asks, the rings stand on the answers and the line beside the question, and nothing is answered", async () => {
    await onTheMap();
    expect(button(note()!).getAttribute("aria-label")).toBe("Ask GPT and Claude");
    const before = [...d.asked];
    await click(button(note()!));
    expect(api.askConsult).toHaveBeenCalledWith("lab", ABOUT);
    const rings = [...note()!.querySelectorAll(".lm-mind-option")].map((o) => o.querySelector(".lm-cs-picks")?.getAttribute("aria-label"));
    expect(rings).toEqual(["Chosen by Claude", "Chosen by GPT"]);
    expect(line()!.textContent).toContain("They differ");
    // outside of the map, so no press there is one of the map's
    expect(line()!.closest(".lm-mind")).toBeNull();
    expect(d.asked).toEqual(before);
    expect(d.lab.asks[0]!.id).toBe("one");
  });

  it("C opens what they said with the keyboard in it; Escape closes that, then the line, then the question", async () => {
    await onTheMap();
    // a page in a test has no places of its own: the question stands in the middle
    const all = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return this === note() ? ({ left: 400, right: 750, top: 200, bottom: 600 } as DOMRect) : all.call(this);
    });
    await click(button(note()!));
    await key("c");
    expect(reasons()!.contains(document.activeElement)).toBe(true);
    await key("Escape");
    expect(reasons()).toBeNull();
    expect(line()).not.toBeNull();
    await key("Escape");
    expect(line()).toBeNull();
    expect(note()).not.toBeNull();
    act(() => twig().querySelector<HTMLElement>('[role="treeitem"]')!.focus());
    await key("Escape");
    expect(note()).toBeNull();
    vi.restoreAllMocks();
  });

  it("an answer of theirs goes into the person's own words in her panel, says whose it is, and is not sent", async () => {
    await onTheMap();
    await click(button(note()!));
    await key("c");
    await click(within(reasons()!).getByRole("button", { name: "Put it in my own words" }));
    const field = panel()!.querySelector<HTMLTextAreaElement>(".lm-lab-own textarea")!;
    expect(field.value).toBe("Try it for a week");
    expect(document.activeElement).toBe(field);
    expect(panel()!.textContent).toContain("Claude proposed this.");
    expect(api.takeConsult).toHaveBeenCalledWith("con_1", { seat: "claude_code", took: true });
    expect(api.sayInLab).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "Try it for two weeks" } });
    expect(panel()!.textContent).not.toContain("proposed this");
    // the button stands in both places now, and what they said opens once
    expect(document.querySelectorAll(".lm-cs-btn")).toHaveLength(2);
    await click(button(panel()!));
    expect(screen.getAllByRole("dialog", { name: "What they said" })).toHaveLength(1);
  });

  it("the button moves nothing while a wish has the map", async () => {
    await onTheMap();
    // the question nearer to the edge than their words are wide
    const ground = document.querySelector(".lm-cv")!;
    for (const [type, x] of [["pointerDown", 500], ["pointerMove", 400], ["pointerUp", 400]] as const) fireEvent[type](ground, { clientX: x, clientY: 700, pointerId: 1, button: 0 });
    await settled();
    act(() => useWished.setState({ line: { of: [] } as never, which: null }));
    const stood = plane();
    await click(button(note()!));
    await key("c");
    await settled();
    expect(plane()).toBe(stood);
    // else it makes room for them on the side away from what it hangs on
    await key("Escape");
    act(() => useWished.setState({ line: null, which: null }));
    await click(button(note()!));
    expect(plane()).not.toBe(stood);
  });

  it("answered, whoever still thinks about it is stopped, and their words go with the question", async () => {
    vi.mocked(api.askConsult).mockImplementation(async () => {
      const c = answered({ state: "asking", said: [{ seat: seat("openai"), state: "asked" }] });
      there = { ...there, consults: [c] };
      return c;
    });
    await onTheMap();
    await click(button(note()!));
    expect(line()!.textContent).toContain("GPT is thinking. You can answer in the meantime.");
    await click(note()!.querySelector(".lm-mind-option")!);
    await waitFor(() => expect(api.stopConsult).toHaveBeenCalledWith("con_1"));
    expect(line()).toBeNull();
  });
});

describe("in her panel", () => {
  it("stands after the answers in her panel, also while the person writes their own", async () => {
    await inThePanel();
    await click(button(panel()!));
    expect(api.askConsult).toHaveBeenCalledWith("lab", ABOUT);
    expect(panel()!.querySelector(".lm-cs-line")!.textContent).toContain("They differ");
    expect(line()).toBeNull();
    await click(within(panel()!).getByRole("button", { name: t("decision.say.open") }));
    expect(button(panel()!)).toBeTruthy();
  });

  it("what the person had written stays before what they take", async () => {
    await inThePanel();
    await click(button(panel()!));
    await click(within(panel()!).getByRole("button", { name: t("decision.say.open") }));
    fireEvent.change(panel()!.querySelector(".lm-lab-own textarea")!, { target: { value: "My own" } });
    await click(button(panel()!));
    await click(within(reasons()!).getByRole("button", { name: "Put it in my own words" }));
    expect(useLab.getState().own!.text).toBe("My own\nTry it for a week");
    expect(panel()!.textContent).not.toContain("proposed this");
  });

  it("Escape closes what they said before it makes the panel small", async () => {
    await inThePanel();
    await click(button(panel()!));
    await click(button(panel()!));
    expect(reasons()).not.toBeNull();
    await key("Escape");
    expect(reasons()).toBeNull();
    expect(panel()).not.toBeNull();
  });

  it("reads in Arabic", async () => {
    await inThePanel();
    act(() => setLocale("ar"));
    await waitFor(() => expect(panel()).not.toBeNull());
    expect(button(panel()!).getAttribute("aria-label")).toContain("اسأل");
    await click(button(panel()!));
    expect(panel()!.querySelector(".lm-cs-line")!.textContent).toContain("اختلفوا");
  });
});

describe("where they stand", () => {
  const box = (left: number, right: number) => ({ left, right, top: 200, bottom: 600 }) as DOMRect;
  it("is beside the question, narrower where it must be, and never over the other place that holds it", () => {
    vi.stubGlobal("innerWidth", 1280);
    vi.stubGlobal("innerHeight", 720);
    expect(besides(box(400, 750), 300, "right")).toEqual({ left: 758, inlineSize: 360, top: 200 });
    expect(besides(box(400, 750), 300, "left")).toEqual({ left: 32, inlineSize: 360, top: 200 });
    expect(besides(box(560, 910), 300, "right")?.inlineSize).toBe(350);
    expect(besides(box(300, 650), 300, "left")).toBeNull();
    expect(besides(box(400, 750), 300, "right", [box(884, 1256)])).toBeNull();
    // as high as the window lets them stand
    expect(besides(box(400, 750), 600, "right")?.top).toBe(108);
    vi.unstubAllGlobals();
  });
});
