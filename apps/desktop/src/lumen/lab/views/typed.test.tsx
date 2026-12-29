// Nothing a person types is lost: every place where one can write a thought is written into, left with Escape and opened
// again, refused and kept, and every word is found where it belongs.

import { act, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import { LAB_LOOSE, LAB_OWN_TEXT_MAX, type AppEvent, type Lab, type SpaceSummary } from "../../../lib/contract";
import * as daemon from "../../../lib/daemon";
import { openShell } from "../../../testing/shell";
import { useLocalPrefs } from "../../prefs";
import { resetShell } from "../../shell/state";
import { resetTurn } from "../../shell/turn";
import { resetVoice } from "../../shell/words";
import { useGround } from "../ground";
import { atDepth } from "../mind/folds";
import { onAPage } from "../mind/testing/page";
import { HEART } from "../mind/tree";
import { hand, resetLab } from "../store";
import { askFor, FakeLab } from "../testing/fake";
import { LABS } from "../testing/variants";
import { AREA_NAME, NAME, areaWords, kept, rewordArea } from "./hand";
import { show } from "./Switch";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

onAPage();
const design: Lab = { ...LABS.first, asks: [askFor("one", "a_creatures")], doing: [], last: undefined };
const space: SpaceSummary = { id: design.space_id, name: "Lighthouse keepers (simulated)", brief: design.sentence, apps: [], hue: 205, created: "2026-12-26T09:00:00Z", updated: "2026-12-26T09:00:00Z", counts: { episodes: 0, facts: 0 }, lab: true };
const one = design.points.find((p) => p.text && p.text !== p.name)!;
const area = one.area;

let d: FakeLab;
const twig = (id: string) => document.querySelector<HTMLElement>(`[data-twig="${id}"]`)!;
const name = (id: string) => twig(id).querySelector<HTMLElement>('[role="treeitem"]')!;
const settled = () => act(async () => void (await new Promise((r) => setTimeout(r, 560))));
const key = async (key: string, more: object = {}) => {
  await act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key, ...more }));
  await settled();
};
const field = () => document.activeElement as HTMLTextAreaElement;
const type = (words: string) => act(() => void fireEvent.change(field(), { target: { value: words } }));
const point = (id: string) => d.lab.points.find((p) => p.id === id)!;

beforeEach(async () => {
  localStorage.clear();
  useLocalPrefs.getState().reread();
  for (const reset of [resetShell, resetVoice, resetTurn, resetLab]) reset();
  show("canvas");
  vi.mocked(api.setActiveSpace).mockImplementation(async (id) => ({ space_id: id }));
  vi.mocked(api.cards).mockResolvedValue([]);
  vi.mocked(api.labs).mockResolvedValue([]);
  vi.mocked(api.usageSettings).mockResolvedValue([]);
  d = new FakeLab(design);
  vi.mocked(daemon.subscribe).mockImplementation((fn: (e: AppEvent) => void) => d.subscribe(fn));
  await openShell(`#p/${space.id}/use`, { spaces: [space] });
  await waitFor(() => expect(twig(HEART)).toBeTruthy(), { timeout: 15_000 });
  act(() => useGround.setState({ folds: atDepth(3) }));
  await settled();
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

/** Every place on the map where words are written: how it is opened, and where they are found when they were kept. */
const PLACES: [string, string, () => string, string, (words: string) => boolean][] = [
  ["a new area", "Insert", () => HEART, "", (w) => d.lab.areas.some((a) => a.about === w)],
  ["a new thought in an area", "Insert", () => area, "", (w) => d.lab.points.some((p) => p.area === area && p.text === w)],
  ["a new thought on another", "Insert", () => one.id, "", (w) => d.lab.points.some((p) => p.text === w && d.lab.links.some((l) => l.point === p.id && l.on === one.id))],
  ["the name of a decision", "F2", () => one.id, one.name, (w) => point(one.id).text.startsWith(w) && point(one.id).text.endsWith(one.text)],
  ["the name of an area", "F2", () => area, "", (w) => d.lab.areas.find((a) => a.id === area)!.about.startsWith(w)],
];
const LONG = "Nobody leaves the lamp alone in a storm, and whoever is on watch wakes the next one before going to bed (simulated)";

describe("what is typed on the map", () => {
  it.each(PLACES)("%s: waits after Escape, waits when it is refused, and is there whole when it is kept", { timeout: 20_000 }, async (_what, by, at, _was, found) => {
    act(() => name(at()).focus());
    await key(by);
    type(LONG);
    await key("Escape");
    expect(document.querySelector("textarea[data-caret]")).toBeNull();
    // something else was looked at meanwhile
    act(() => name(one.id).focus());
    await key("Enter");
    await key("Escape");
    act(() => name(at()).focus());
    await key(by);
    expect(field().value).toBe(LONG);
    d.refuse.hand = { status: 409, error: "space_busy", reason: "Something else changes the design now." };
    await key("Enter");
    // the reason stands in the note itself, with the words
    expect([twig(at()).querySelector(".lm-mind-note [role=alert]")!.textContent, field().value]).toEqual(["Something else changes the design now.", LONG]);
    await key("Enter");
    await settled();
    expect(found(LONG)).toBe(true);
    // it was kept: the same place is empty, or as it is
    act(() => name(at()).focus());
    await key(by);
    expect(field().value).not.toBe(LONG);
  });

  it("an area keeps the sentence written below its name", async () => {
    act(() => name(HEART).focus());
    await key("Insert");
    type("Night watch\nWho is awake when, and who may sleep.");
    await key("Enter");
    const made = d.lab.areas.at(-1)!;
    expect([made.name, made.about]).toEqual(["Night watch", "Who is awake when, and who may sleep."]);
    expect(twig(made.id).textContent).toContain("Who is awake when, and who may sleep.");
  });

  it("more than is kept is said beside the field, and nothing of it is cut", async () => {
    act(() => name(area).focus());
    await key("Insert");
    const words = "a".repeat(LAB_OWN_TEXT_MAX + 5);
    type(words);
    expect(twig(area).querySelector("[role=alert]")!.textContent).toBe(`5 letters too many: 2,000 fit here. Nothing was cut.`);
    await key("Enter");
    expect([field().value.length, d.asked.includes("hand")]).toEqual([words.length, false]);
  });

  it("three thoughts kept faster than the daemon answers are three thoughts", async () => {
    const make = (n: number) => hand([{ do: "point_add", id: `p_fast${n}`, area, name: `Fast ${n}`, text: `Fast ${n}` }]);
    let done: unknown[] = [];
    await act(async () => void (done = await Promise.all([make(1), make(2), make(3)])));
    expect(done.every(Boolean)).toBe(true);
    expect(d.lab.points.filter((p) => p.name.startsWith("Fast"))).toHaveLength(3);
  });
});

describe("writing on and on", () => {
  const points = () => d.lab.points.filter((p) => !design.points.some((x) => x.id === p.id));
  /** Without waiting for the daemon, as somebody who writes fast. */
  const line = (words: string, by: string, more: object = {}) =>
    act(async () => {
      fireEvent.change(field(), { target: { value: words } });
      fireEvent.keyDown(field(), { key: by, ...more });
    });
  const rests = (a: string, b: string) => d.lab.links.some((l) => l.point === points().find((p) => p.name === a)?.id && l.on === points().find((p) => p.name === b)?.id);

  it("Enter goes on beside it, Tab under it, Shift and Tab one level out, faster than the daemon answers", async () => {
    act(() => name(area).focus());
    await key("Insert");
    await line("First", "Enter");
    await line("Second", "Tab");
    await line("Under the second", "Enter");
    await line("Also under it", "Tab");
    await line("Two under", "Enter");
    await settled();
    await line("Two under again", "Tab", { shiftKey: true });
    await settled();
    await line("Under the second again", "Enter");
    await settled();
    expect(points().map((p) => p.name)).toEqual(["First", "Second", "Under the second", "Also under it", "Two under", "Two under again", "Under the second again"]);
    expect(points().every((p) => p.area === area)).toBe(true);
    expect([rests("Under the second", "Second"), rests("Also under it", "Second"), rests("Two under", "Also under it"), rests("Two under again", "Also under it"), rests("Under the second again", "Second")]).toEqual([true, true, true, true, true]);
    await key("Enter");
    expect(document.querySelector("textarea")).toBeNull();
    expect(document.activeElement).toBe(name(points().at(-1)!.id));
    // the arrows walk from there
    await key("ArrowLeft");
    expect(document.activeElement).not.toBe(name(points().at(-1)!.id));
  });

  it("Tab after a new area writes into that area", async () => {
    act(() => name(HEART).focus());
    await key("Insert");
    await line("Night watch", "Tab");
    await line("Two are awake", "Enter");
    await settled();
    expect(points().map((p) => [p.name, d.lab.areas.find((a) => a.id === p.area)!.name])).toEqual([["Two are awake", "Night watch"]]);
  });

  it("the third of five that is refused comes back into the field, and the others are kept", async () => {
    act(() => name(area).focus());
    await key("Insert");
    for (const n of [1, 2]) await line(`Thought ${n}`, "Enter");
    await settled();
    d.refuse.hand = { status: 409, error: "space_busy", reason: "Something else changes the design now." };
    await act(async () => {
      for (const n of [3, 4, 5]) {
        fireEvent.change(field(), { target: { value: `Thought ${n}` } });
        fireEvent.keyDown(field(), { key: "Enter" });
      }
    });
    await settled();
    expect(points().map((p) => p.name).sort()).toEqual(["Thought 1", "Thought 2", "Thought 4", "Thought 5"]);
    expect(field().value).toBe("Thought 3");
  });

  it("a thought that belongs nowhere yet has a place of its own, says how many, and is dragged or offered a place", async () => {
    await key("w", { code: "KeyW" });
    expect(document.querySelector(".lm-mind-jot")).toBeTruthy();
    /** Where her question stands in the window: what one looks at stays where it is. */
    const seen = () => {
      const [x, y, z] = document.querySelector<HTMLElement>(".lm-cv__world")!.style.transform.match(/-?[\d.]+/g)!.map(Number) as [number, number, number];
      const at = twig("ask:one").style.transform.match(/-?[\d.]+/g)!.map(Number) as [number, number];
      return [x + at[0] * z, y + at[1] * z].map(Math.round);
    };
    const was = seen();
    for (const n of [1, 2, 3]) await line(`Loose ${n}`, "Enter");
    await settled();
    // the map stays as it is while one writes
    expect(seen()).toEqual(was);
    await key("Enter");
    expect(document.querySelector(".lm-mind-jot")).toBeNull();
    expect(points().map((p) => p.area)).toEqual([LAB_LOOSE, LAB_LOOSE, LAB_LOOSE]);
    expect(d.lab.areas.filter((a) => a.id === LAB_LOOSE)).toHaveLength(1);
    expect(name(LAB_LOOSE).textContent).toBe("Not sorted yet, 3");
    await act(async () => void fireEvent.click(within(twig(LAB_LOOSE)).getByRole("button", { name: "Ask Athena for places" })));
    expect(vi.mocked(api.sayInLab).mock.lastCall![1]).toMatchObject({ about: points().map((p) => p.id), first: true });
  });

  it("written on empty ground it stands where it was written, whatever comes after it", async () => {
    const ground = document.querySelector(".lm-cv")!;
    await act(async () => void fireEvent.doubleClick(ground, { clientX: 700, clientY: 120 }));
    await line("Here", "Enter");
    await settled();
    await key("Escape");
    const [here] = points();
    const at = twig(here!.id).style.transform;
    await key("w", { code: "KeyW" });
    await line("Elsewhere", "Enter");
    await settled();
    expect(twig(here!.id).style.transform).toBe(at);
    expect(useGround.getState().offs.has(here!.id)).toBe(true);
    // one Undo each: where it stands is no step of its own
    expect(useGround.getState().back).toBeNull();
  });
});

describe("what is typed in a list", () => {
  it("waits after Escape and stands there again when it is refused", async () => {
    const page = () => document.querySelector<HTMLElement>(".lm-lab-page, .lm-names")!;
    const { useWalking } = await import("../mind/walk");
    // what rests on this one is to be looked at again
    const below = design.links.find((l) => l.point !== l.on)!.on;
    await act(async () => void (await hand([{ do: "point_change", id: below, name: "Said anew", text: "Said anew." }])));
    await settled();
    await act(async () => useWalking.getState().list!("again"));
    await settled();
    const change = () => act(async () => void fireEvent.click(within(page()).getAllByRole("button", { name: /^Reword/ })[0]!));
    await change();
    type(LONG);
    await key("Escape");
    await change();
    expect(field().value).toBe(LONG);
    d.refuse.hand = { status: 409, error: "space_busy", reason: "Something else changes the design now." };
    await key("Enter");
    await change();
    expect(field().value).toBe(LONG);
    await key("Enter");
    expect(d.lab.points.some((p) => p.text.startsWith(LONG))).toBe(true);
  });
});

describe("a name that is too long", () => {
  it("is made from the beginning, and all of it stands as the text", () => {
    expect(kept(LONG).name.length).toBeLessThanOrEqual(NAME);
    expect(kept(LONG).text).toBe(LONG);
    const made = kept(`${LONG}\nAnd a second line.`, AREA_NAME);
    expect(made.name.length).toBeLessThanOrEqual(AREA_NAME);
    expect(made.text).toBe(`${LONG} And a second line.`);
  });
  it("new words for an area change what is new and leave the rest", () => {
    const a = { id: "a", name: "Watch", about: "Who is awake." };
    expect([rewordArea(a, areaWords(a)), rewordArea(a, "Night watch\nWho is awake."), rewordArea(a, "Watch\nWho sleeps.")]).toEqual([null, { do: "area_change", id: "a", name: "Night watch" }, { do: "area_change", id: "a", about: "Who sleeps." }]);
  });
});
