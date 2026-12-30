// Her turn in the panel (ADR 0190), over a simulated daemon that answers first and puts what was said on the map after it:
// her words and what she needs to know, the one box to tell all of it in, and the line that says what goes on behind.
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { AppEvent, Lab, LabSheet, SpaceSummary } from "../../lib/contract";
import * as daemon from "../../lib/daemon";
import { openShell } from "../../testing/shell";
import { setLocale } from "../locale/t";
import { useLocalPrefs } from "../prefs";
import { resetShell } from "../shell/state";
import { resetTurn } from "../shell/turn";
import { resetVoice } from "../shell/words";
import { panels, resetLab, useLab } from "./store";
import { askFor, FakeLab } from "./testing/fake";
import { LABS } from "./testing/variants";
import { show } from "./views/Switch";

vi.mock("../../lib/api");
vi.mock("./views/CanvasView", () => import("./testing/plain"));
vi.mock("../../lib/windows");
vi.mock("../../lib/daemon", async (real) => (await import("../../testing/quiet")).quietDaemon(await real()));

const WANTS = ["What may it cost?", "Until when?"];
const first: Lab = {
  ...LABS.first,
  tools: { ...LABS.first.tools, search: { on: false } },
  asks: [],
  doing: [],
  last: undefined,
  rounds: 1,
  turn: { id: "r_1", n: 1, at: "2026-12-29T10:00:00Z", source: "words", changed: [], reply: ["Both cannot hold.", ...WANTS].join("\n"), wants: WANTS },
};
const space: SpaceSummary = { id: first.space_id, name: "Lighthouse keepers (simulated)", brief: first.sentence, apps: [], hue: 205, created: "2026-12-26T09:00:00Z", updated: "2026-12-26T09:00:00Z", counts: { episodes: 0, facts: 0 }, lab: true };

let d: FakeLab;
async function open(lab: Lab = first) {
  d = new FakeLab(lab);
  vi.mocked(daemon.subscribe).mockImplementation((fn: (e: AppEvent) => void) => d.subscribe(fn));
  await openShell(`#p/${space.id}/use`, { spaces: [space] });
  await act(async () => undefined);
}
const panel = () => screen.getByRole("region", { name: "Athena" });
const hers = () => within(panel()).queryByRole("region", { name: "What Athena says" });
const wants = () => within(panel()).getByRole("list", { name: "What I need to know" });
const box = () => within(panel()).getByRole<HTMLTextAreaElement>("textbox", { name: "Your answer to Athena" });
const behind = () => panel().querySelector(".lm-lab-behind")!.textContent;
const press = (name: string | RegExp) => act(async () => void fireEvent.click(within(panel()).getByRole("button", { name })));
const type = (value: string) => fireEvent.change(box(), { target: { value } });
const enter = (more = {}) => act(async () => void fireEvent.keyDown(box(), { key: "Enter", ...more }));
const does = (what: () => void) => act(async () => what());
/** How often her words stand in the panel. */
const times = (words: string) => panel().textContent!.split(words).length - 1;

beforeEach(() => {
  show("canvas");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  localStorage.clear();
  useLocalPrefs.getState().reread();
  resetShell();
  resetVoice();
  resetTurn();
  resetLab();
  panels.set(space.id, true); // the question stands open
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.labs).mockResolvedValue([]);
  vi.mocked(api.usageSettings).mockResolvedValue([]);
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
  setLocale("en");
});

describe("her turn", () => {
  it("is her words and under them what she needs to know, each once, with one box to tell all of it", async () => {
    await open();
    expect(hers()!.querySelector("p")!.textContent).toBe("Both cannot hold.");
    expect([...wants().children].map((e) => e.textContent)).toEqual(WANTS);
    expect(WANTS.map(times)).toEqual([1, 1]);
    // nothing asks for a next question while she waits for words
    expect(within(panel()).queryByRole("button", { name: "Prepare the next question" })).toBeNull();
    type("At most 300 euros.");
    await enter({ shiftKey: true });
    expect(d.asked).not.toContain("say");
    await enter();
    expect(api.sayInLab).toHaveBeenCalledWith(space.id, { text: "At most 300 euros." });
    // it says that she writes, and what was sent stands there until she has it
    expect(within(panel()).getByText("Athena is writing her answer")).not.toBeNull();
    expect([box().value, box().readOnly]).toEqual(["At most 300 euros.", true]);
    expect(hers()!.textContent).toContain("Both cannot hold.");
  });

  it("gives way to her answer, and the person tells her more while the map is still being drawn", async () => {
    await open();
    type("At most 300 euros.");
    await enter();
    await does(() => d.reading!.tell("Then it holds until May.", ["Who does the work?"]));
    expect(hers()!.querySelector("p")!.textContent).toBe("Then it holds until May.");
    expect(times("Then it holds until May.")).toBe(1);
    expect([box().value, box().readOnly]).toEqual(["", false]);
    expect(behind()).toBe("Athena is putting what you said on the map");
    type("I do");
    // what it brought is told by that step, and moves nothing the person reads or writes
    await does(() => d.put([{ do: "point_add", id: "p_cost", area: first.areas[0]!.id, name: "At most 300 euros", text: "Told." }]));
    expect(behind()).toBe("Now on the map. New: At most 300 euros.");
    expect([box().value, hers()!.querySelector("p")!.textContent]).toEqual(["I do", "Then it holds until May."]);
    // one step back takes the words and that step
    await press("Take it back");
    expect(d.lab.points.some((p) => p.id === "p_cost")).toBe(false);
    expect(hers()!.querySelector("p")!.textContent).toBe("Both cannot hold.");
    expect(behind()).toBe("");
    expect(box().value).toBe("I do");
  });

  it("keeps what she needs to know in sight while they answer it, and moves it only when the box grew", async () => {
    let tall = 40;
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(() => tall);
    const seen = vi.fn();
    Element.prototype.scrollIntoView = seen;
    await open();
    seen.mockClear();
    type("At");
    expect(seen.mock.contexts).toEqual([wants()]);
    type("At most 300");
    expect(seen).toHaveBeenCalledTimes(1);
    tall = 60;
    type("At most 300 euros, and until May.");
    expect(seen).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it("keeps words that were not taken, with the reason", async () => {
    await open();
    type("At most 300 euros.");
    await enter();
    await does(() => d.reading!.fail(503, "Her words could not be read."));
    expect([box().value, box().readOnly, screen.getByRole("alert").textContent]).toEqual(["At most 300 euros.", false, "Her words could not be read."]);
  });

  it("stays while something is changed by hand, and is over with a pick, until she speaks by herself", async () => {
    await open({ ...first, asks: [askFor("one", first.areas[0]!.id)] });
    type("Half a sentence");
    await act(async () => void (await import("./store")).hand([{ do: "area_change", id: first.areas[0]!.id, name: "Renamed" }]));
    expect(hers()).not.toBeNull();
    // a question with options stands beside her words as it does today
    await act(async () => void (await import("./store")).answer(useLab.getState().lab!.asks[0]!, useLab.getState().lab!.asks[0]!.options[0]!));
    expect(hers()).toBeNull();
    await does(() => d.move((lab) => (lab.doing = [{ id: "d_a", what: "asks", since: "2026-12-29T10:00:00Z" }])));
    expect(within(panel()).getByText("Athena is writing her answer")).not.toBeNull();
    await does(() => d.speak("Then the price decides.", ["What does it cost now?"]));
    expect(hers()!.querySelector("p")!.textContent).toBe("Then the price decides.");
    // what was written and not sent is there still
    expect(box().value).toBe("Half a sentence");
  });

  it("says what did not reach the map, and tries it again", async () => {
    await open();
    await does(() => d.move((lab) => (lab.trouble = { what: "map", reason: "Athena could not put what you said on the map yet. Nothing you said is lost." })));
    expect(within(panel()).getByRole("alert").textContent).toContain("Nothing you said is lost.");
    d.asked = [];
    await press("Try again");
    expect(d.asked).toEqual(["think"]);
  });

  it("stands again with what was written when the person comes back to the design", async () => {
    await open();
    type("Until");
    const { closeLab, openLab } = await import("./store");
    await act(async () => (closeLab(), await openLab(space.id)));
    expect(box().value).toBe("Until");
  });

  it("is said in Arabic too", async () => {
    await open();
    await act(async () => void setLocale("ar"));
    expect(document.querySelector(".lm-lab-turn__head")!.textContent).toBe("ما أحتاج إلى معرفته");
  });
});

describe("the page", () => {
  const sheet = (first: string, at: string): LabSheet => ({ at, first, behind: false, parts: [{ kind: "steps", name: "What happens next", lines: ["4 January 2027: You ask the office."] }, { kind: "wrong", name: "When to stop", lines: ["Nobody has signed by then."] }] });
  const page = () => screen.getByRole("region", { name: "The design on one page" });
  const at = (name: string) => act(async () => void fireEvent.click(within(page()).getByRole("button", { name })));

  it("is asked for once, says that it is being written, and is read again without asking", async () => {
    await open();
    d.asked = [];
    await press("Write it on one page");
    expect(within(page()).getByText("Athena is writing the page")).not.toBeNull();
    expect(within(page()).queryByRole("button", { name: "Copy" })).toBeNull();
    await does(() => d.written(sheet("You begin in May.", "2026-12-29T10:00:00Z")));
    expect(within(page()).getByText("You begin in May.")).not.toBeNull();
    expect(within(page()).getByText("4 January 2027").tagName).toBe("B");
    expect(within(page()).getByRole("region", { name: "When to stop" })).not.toBeNull();
    fireEvent.keyDown(document.body, { key: "Escape" });
    await act(async () => undefined);
    await press("Read the page");
    expect(within(page()).getByText("You begin in May.")).not.toBeNull();
    expect(d.asked.filter((a) => a !== "read")).toEqual(["sheet"]);
  });

  it("says when the design has moved on, and stays until it is written again", async () => {
    await open({ ...first, sheet: { ...sheet("Old.", "2026-12-29T10:00:00Z"), behind: true } });
    await press("Read the page");
    expect(within(page()).getByText("The design has moved on since this was written.")).not.toBeNull();
    await at("Write it again");
    expect(within(page()).getByText("Athena is writing the page again")).not.toBeNull();
    expect(within(page()).getByText("Old.")).not.toBeNull();
    await does(() => d.written(sheet("New.", "2026-12-29T10:05:00Z")));
    expect([within(page()).queryByText("Old."), within(page()).getByText("New.").tagName]).toEqual([null, "P"]);
    expect(within(page()).queryByRole("button", { name: "Write it again" })).toBeNull();
  });

  it("says when it could not be written, there and in the panel, and tries it again", async () => {
    await open();
    await press("Write it on one page");
    await does(() => d.move((lab) => ((lab.doing = []), (lab.trouble = { what: "sheet", reason: "Athena could not write the page." }))));
    expect([within(page()).getByRole("alert").textContent, within(panel()).getByRole("alert").textContent]).toEqual(["Athena could not write the page.Try again", "Athena could not write the page."]);
    d.asked = [];
    await at("Try again");
    expect([d.asked, within(page()).queryByRole("alert")]).toEqual([["sheet"], null]);
  });

  it("goes to the clipboard as Markdown, and says so, or that it could not", async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("no"));
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText } }));
    await open({ ...first, sheet: sheet("You begin.", "2026-12-29T10:00:00Z") });
    await press("Read the page");
    await at("Copy");
    expect(writeText.mock.calls[0]![0]).toContain("## What happens next\n\n1. 4 January 2027: You ask the office.");
    expect(within(page()).getByText("Copied")).not.toBeNull();
    await at("Copy");
    expect(within(page()).getByText("It could not be copied")).not.toBeNull();
    vi.unstubAllGlobals();
  });
});

describe("the way that keeps questions ready", () => {
  it("has no box of its own and no line under it", async () => {
    await open({ ...first, turn: undefined, asks: [askFor("one", first.areas[0]!.id)] });
    expect([panel().querySelector(".lm-lab-tell"), panel().querySelector(".lm-lab-behind")]).toEqual([null, null]);
  });
});
