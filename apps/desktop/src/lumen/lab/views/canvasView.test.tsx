// The design as a map, in the real window over a simulated daemon: what opens, unfolding and reading, the hand and the keys,
// and that every one of them is a step that can be taken back.

import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../../lib/api";
import type { AppEvent, Lab, SpaceSummary } from "../../../lib/contract";
import * as daemon from "../../../lib/daemon";
import { openShell } from "../../../testing/shell";
import { useLocalPrefs } from "../../prefs";
import { resetShell } from "../../shell/state";
import { resetTurn } from "../../shell/turn";
import { resetVoice } from "../../shell/words";
import { flush, useGround } from "../ground";
import { onAPage } from "../mind/testing/page";
import { useLead } from "../mind/lead";
import { useWalking } from "../mind/walk";
import { HEART, askTwig } from "../mind/tree";
import { atDepth } from "../mind/folds";
import { hand, resetLab } from "../store";
import { askFor, FakeLab } from "../testing/fake";
import { LABS } from "../testing/variants";
import { useAttention } from "./attention";
import { show, useView } from "./Switch";

vi.mock("../../../lib/api");
vi.mock("../../../lib/windows");
vi.mock("../../../theme/Backdrop", () => ({ Backdrop: () => null }));
vi.mock("../../../lib/daemon", async (real) => (await import("../../../testing/quiet")).quietDaemon(await real()));

onAPage();
const design: Lab = { ...LABS.first, asks: [askFor("one", "a_creatures")], doing: [], last: undefined };
const space: SpaceSummary = { id: design.space_id, name: "Lighthouse keepers (simulated)", brief: design.sentence, apps: [], hue: 205, created: "2026-12-26T09:00:00Z", updated: "2026-12-26T09:00:00Z", counts: { episodes: 0, facts: 0 }, lab: true };
const one = design.points[0]!.id;

let d: FakeLab;
const begins = useView.getState().view;
const twig = (id: string) => document.querySelector<HTMLElement>(`[data-twig="${id}"]`)!;
const name = (id: string) => twig(id).querySelector<HTMLElement>('[role="treeitem"]')!;
const there = (id: string) => !!twig(id) && !twig(id).hasAttribute("data-gone");
const standing = () => [...document.querySelectorAll("[data-twig]:not([data-gone])")].length;
const spot = (id: string) => /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\)/.exec(twig(id).style.transform)!.slice(1).map(Number) as [number, number];
/** Where the ground stands and how near, in whole hundredths. */
const plane = () => document.querySelector<HTMLElement>(".lm-cv__world")!.style.transform.match(/-?[\d.]+(e-\d+)?/g)!.map((n) => Math.round(Number(n) * 100) / 100);
const press = (name: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const quiet = (ms = 30) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
/** As the wait for what is said and drawn, and for the 460 ms in which room is made. */
const settled = () => quiet(560);
const click = async (el: Element) => {
  await act(async () => void fireEvent.click(el));
  await settled();
};
const key = async (key: string, more: object = {}) => {
  await act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key, ...more }));
  await settled();
};
const drag = async (el: Element, dx: number, dy: number, more: object = {}) => {
  const cv = document.querySelector(".lm-cv")!;
  const hand = (type: "pointerDown" | "pointerMove" | "pointerUp", to: Element, x: number, y: number) => fireEvent[type](to, { clientX: x, clientY: y, pointerId: 1, button: 0, ...more });
  hand("pointerDown", el, 300, 300);
  hand("pointerMove", cv, 300 + dx, 300 + dy);
  hand("pointerUp", cv, 300 + dx, 300 + dy);
  await settled();
};
const opened = async () => {
  await openShell(`#p/${space.id}/use`, { spaces: [space] });
  // the view comes in a file of its own, which the first one waits for
  await waitFor(() => expect(twig(HEART)).toBeTruthy(), { timeout: 15_000 });
  await quiet();
};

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
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const area = design.points[0]!.area;
const other = design.areas.find((a) => a.id !== area)!.id;

describe("the map in the lab", () => {
  it("is what opens, and the list is a press away", { timeout: 20_000 }, async () => {
    expect(begins).toBe("canvas");
    await opened();
    for (const a of design.areas) expect(there(a.id), a.name).toBe(true);
    await press("List");
    expect(document.querySelector(".lm-cv")).toBeNull();
    expect(document.querySelectorAll(".lm-lab-card").length).toBeGreaterThan(0);
    await press("Canvas");
    await quiet();
    expect(there(HEART)).toBe(true);
  });

  it("opens at a size that can be read with her panel folded, and stays so when it is opened and closed", async () => {
    await opened();
    const was = plane();
    expect(was[2]).toBeGreaterThanOrEqual(0.8);
    expect(document.querySelector(".lm-lab-dock")).toBeNull();
    await press("A question for you");
    await settled();
    expect(plane()[2]).toBeGreaterThanOrEqual(0.8);
    await click(document.querySelector(".lm-lab-dock button")!);
    expect(document.querySelector(".lm-lab-dock")).toBeNull();
    // nobody had done anything: it takes the room there is now, at a size that can be read all the same
    expect(plane()[2]).toBeGreaterThanOrEqual(0.8);
  });

  it("unfolds everything and folds it again, and what is folded cannot be reached", async () => {
    await opened();
    await press("Everything");
    await settled();
    expect(standing()).toBe(1 + design.areas.length + design.points.length + design.ideas.filter((i) => i.state === "open").length + 1);
    await press("What carries it");
    await settled();
    expect(document.querySelectorAll("[data-twig][data-gone]:not([inert])")).toHaveLength(0);
    act(() => useGround.setState({ folds: { depth: 1, own: new Map([[area, 0]]) } }));
    await settled();
    expect(design.points.filter((p) => p.area === area && there(p.id))).toHaveLength(0);
    expect(name(area).getAttribute("aria-expanded")).toBe("false");
    await click(name(area));
    expect(design.points.some((p) => p.area === area && there(p.id))).toBe(true);
    expect(name(area).getAttribute("aria-expanded")).toBe("true");
    // how it was left goes to the daemon, and is no step
    await act(async () => flush());
    expect(d.places.own.length).toBeGreaterThan(0);
    expect(useGround.getState().back).toBeNull();
  });

  const all = async () => {
    await opened();
    act(() => useGround.setState({ folds: atDepth(3) }));
    await settled();
  };

  it("reads one where it stands, and Escape leaves it with the keyboard on its name", async () => {
    await all();
    await click(name(one));
    const note = twig(one).querySelector(".lm-mind-note")!;
    expect(note.textContent).toContain(design.points[0]!.text);
    expect(document.querySelectorAll(".lm-mind-note")).toHaveLength(1);
    act(() => name(one).focus());
    await key("Escape");
    expect(document.querySelector(".lm-mind-note")).toBeNull();
    expect(document.activeElement).toBe(name(one));
  });

  it("writes other words into it, and Undo has the old ones", async () => {
    await all();
    await click(name(one));
    await click(screen.getByText("Change its words"));
    // the caret is in its name, and what else it says has a field of its own
    const fields = () => [...twig(one).querySelectorAll("textarea")];
    expect(document.activeElement).toBe(fields()[0]);
    expect(fields().map((f) => f.value)).toEqual([design.points[0]!.name, design.points[0]!.text]);
    fireEvent.change(fields()[0]!, { target: { value: "Something else (simulated)" } });
    fireEvent.keyDown(fields()[0]!, { key: "Enter" });
    await settled();
    expect(name(one).textContent).toContain("Something else (simulated)");
    const now = d.lab.points.find((p) => p.id === one)!;
    // a new name takes nothing away of what else it says
    expect([now.name, now.text]).toEqual(["Something else (simulated)", design.points[0]!.text]);
    expect(document.activeElement).toBe(name(one));
    await press("Take the last step back");
    await settled();
    expect(name(one).textContent).toContain(design.points[0]!.name);
  });

  it("the keyboard stays with the thought: after its button, after Undo took away what it stood on, after a move and a closed list", async () => {
    await all();
    act(() => name(one).focus());
    await key("Enter");
    const button = (word: string) => screen.getByRole("button", { name: word });
    act(() => button("Change its words").focus());
    await click(button("Change its words"));
    expect(document.activeElement!.tagName).toBe("TEXTAREA");
    await key("Escape");
    expect(document.activeElement).toBe(name(one));
    await key("Insert");
    fireEvent.change(document.activeElement!, { target: { value: "One more (simulated)" } });
    await key("Enter");
    await settled();
    await key("Enter");
    const made = d.lab.points.find((p) => p.name === "One more (simulated)")!.id;
    expect(document.activeElement).toBe(name(made));
    await key("z", { ctrlKey: true });
    expect(twig(made)).toBeNull();
    expect(document.activeElement!.closest("[data-twig]")).toBeTruthy();
    act(() => name(one).focus());
    if (!twig(one).hasAttribute("data-open")) await key("Enter");
    await click(button("Move to another area"));
    act(() => button(design.areas.find((a) => a.id === other)!.name).focus());
    await click(button(design.areas.find((a) => a.id === other)!.name));
    await settled();
    expect(d.lab.points.find((p) => p.id === one)!.area).toBe(other);
    expect([twig(one).hasAttribute("data-open"), document.activeElement]).toEqual([true, name(one)]);
    act(() => useWalking.getState().list!("drafts"));
    await settled();
    expect(document.querySelector(".lm-names")).toBeTruthy();
    await key("Escape");
    expect(document.querySelector(".lm-names")).toBeNull();
    expect(document.activeElement).toBe(name(one));
  });

  const tied = design.links.find((l) => l.point !== l.on && l.point !== design.points.at(-1)!.id)!.point;
  it.each<[string, () => Promise<void>]>([
    ["reading another", async () => click(name(design.points.at(-1)!.id))],
    ["a name in a card", async () => click(twig(tied).querySelector(".lm-mind-note li > button")!)],
    ["all of the map", async () => press("Whole map")],
    ["a counter", async () => void (await act(async () => useWalking.getState().list && document.querySelector<HTMLElement>(".lm-lab-foot__drafts")!.click()))],
    ["the way to her question", async () => void (await act(async () => useAttention.getState().where!()))],
    ["what Find brought", async () => {
      await press("Find");
      fireEvent.change(document.activeElement!, { target: { value: design.points.at(-1)!.name } });
      await key("Enter");
      await press("Stay here");
    }],
  ])("one Back leads from %s to where one was: the same view, the same card", { timeout: 20_000 }, async (_what, goes) => {
    await all();
    await click(name(tied));
    await settled();
    const at = (id: string) => {
      const [x, y, z] = plane() as [number, number, number];
      return [z, ...spot(id).map((v, i) => Math.round(v * z + (i ? y : x)))];
    };
    const was = at(tied);
    for (const by of ["button", "key", "Escape"]) {
      await goes();
      await settled();
      if (by === "button") await press("Back");
      else if (by === "key") await key("ArrowLeft", { altKey: true });
      else {
        // it closes what is open first, and that moves nothing
        for (let i = 0; i < 3 && (!i || !twig(tied).hasAttribute("data-open")); i++) await key("Escape");
      }
      await settled();
      expect([twig(tied).hasAttribute("data-open"), at(tied)], by).toEqual([true, was]);
    }
  });

  it("the title shows all of the map, and Back is the view one had, with the keyboard on the title", async () => {
    await all();
    const was = plane();
    act(() => name(HEART).focus());
    await click(name(HEART));
    expect(plane()[2]).toBeLessThan(was[2]!);
    await press("Back");
    await settled();
    expect([plane(), document.activeElement]).toEqual([was, name(HEART)]);
  });

  it("after a hand moved the map away the keyboard comes to where one looks, and does nothing there unseen", async () => {
    await all();
    await click(name(tied));
    act(() => twig(tied).querySelector<HTMLElement>(".lm-mind-note li > button")!.focus());
    await drag(document.querySelector(".lm-cv")!, 0, -6000);
    await settled();
    // the ground, and no button nobody sees
    await key("Escape");
    expect(document.querySelector(".lm-mind-note")).toBeNull();
    await drag(document.querySelector(".lm-cv")!, 0, 6000);
    const was = plane();
    act(() => name(one).focus());
    await drag(document.querySelector(".lm-cv")!, 0, -6000);
    await key("Enter");
    expect(document.querySelector(".lm-mind-note")).toBeNull();
    expect(plane()[2]).toBe(was[2]);
  });

  it("adds a thought to a branch, which stands there while the next one is written", async () => {
    await all();
    act(() => name(area).focus());
    await key("Insert");
    const field = twig(area).querySelector("textarea")!;
    fireEvent.change(field, { target: { value: "A new thought (simulated)" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await settled();
    await settled();
    const made = d.lab.points.find((p) => p.name === "A new thought (simulated)")!;
    expect(made.area).toBe(area);
    expect(there(made.id)).toBe(true);
    expect([document.activeElement!.tagName, twig(area).contains(document.activeElement)]).toEqual(["TEXTAREA", true]);
    // with nothing written Enter ends it, and the keyboard is on the last one
    await key("Enter");
    expect([document.querySelector(".lm-mind-note"), document.activeElement]).toEqual([null, name(made.id)]);
  });

  it("a branch that was dragged takes with it what hangs on it, is kept beside the design, and Ctrl+Z and Ctrl+Shift+Z take it back and put it there", async () => {
    await all();
    const kid = design.points.find((p) => p.area === area)!.id;
    const was = [spot(area), spot(kid), spot(other)];
    await drag(name(area), 80, 40);
    const now = [spot(area), spot(kid), spot(other)];
    const by = 1 / plane()[2]!;
    expect(now[0]![0] - was[0]![0]).toBeCloseTo(80 * by, 0);
    expect(now[1]![0] - was[1]![0]).toBeCloseTo(80 * by, 0);
    expect(now[2]).toEqual(was[2]);
    await act(async () => flush());
    expect(d.places.offs.map((o) => o.id)).toEqual([area]);
    await key("z", { ctrlKey: true });
    expect([spot(area), spot(kid), spot(other)]).toEqual(was);
    await key("Z", { ctrlKey: true, shiftKey: true });
    expect([spot(area), spot(kid), spot(other)]).toEqual(now);
    // no step of the design was asked for
    expect(d.asked).not.toContain("undo");
    await press("Tidy up");
    await settled();
    expect(spot(area)).toEqual(was[0]);
    await press("Take the last step back");
    await settled();
    expect(spot(area)).toEqual(now[0]);
  });

  /** From the hand's place on one name onto the name of another. */
  const onto = async (id: string, to: string, more: object = {}) => {
    const z = plane()[2]!;
    const [tx, ty] = plane() as [number, number];
    const [x, y] = spot(to);
    await drag(name(id), (x + 8) * z + tx - 300, (y + 8) * z + ty - 300, more);
  };

  it("let go on the name of another area it belongs there, and one Undo takes it back", async () => {
    await all();
    await onto(one, other);
    expect(d.lab.points.find((p) => p.id === one)!.area).toBe(other);
    // it is followed: lit where it stands now, with the keyboard on it
    expect([twig(one).hasAttribute("data-spoken"), document.activeElement]).toEqual([true, name(one)]);
    await key("z", { ctrlKey: true });
    expect(d.lab.points.find((p) => p.id === one)!.area).toBe(area);
  });

  it("refused, it is back where it was, and why is said", async () => {
    await all();
    const was = spot(one);
    d.refuse.hand = { status: 409, error: "space_busy", reason: "Something else changes the design now." };
    await onto(one, other);
    expect(spot(one)).toEqual(was);
    expect(screen.getAllByText("Something else changes the design now.").length).toBeGreaterThan(0);
  });

  it("with Alt let go on another decision it rests on that one", async () => {
    await all();
    const to = design.points.find((p) => p.area === other && !design.links.some((l) => l.point === one && l.on === p.id))!.id;
    await onto(one, to, { altKey: true });
    expect(d.lab.links.some((l) => l.point === one && l.on === to)).toBe(true);
    expect(d.lab.points.find((p) => p.id === one)!.area).toBe(area);
  });

  const notTied = () => design.points.find((p) => p.area === other && !d.lab.links.some((l) => (l.point === one && l.on === p.id) || (l.point === p.id && l.on === one)))!;
  const isOn = (id: string, on: string) => d.lab.links.some((l) => l.point === id && l.on === on);
  const note = () => document.querySelector(".lm-mind-note")!;

  it("let go on another decision without a key it is asked there whether it rests on that one", async () => {
    await all();
    const to = notTied().id;
    const was = spot(one);
    await onto(one, to);
    // it went back: no name lies on another
    expect(spot(one)).toEqual(was);
    expect([isOn(one, to), twig(to).contains(note())]).toEqual([false, true]);
    expect(note().textContent).toContain(design.points[0]!.name);
    await click(screen.getByRole("button", { name: "No" }));
    expect([isOn(one, to), document.querySelector(".lm-mind-note"), document.activeElement]).toEqual([false, null, name(one)]);
    await onto(one, to);
    expect(document.activeElement!.textContent).toBe("Yes");
    await click(document.activeElement!);
    expect(isOn(one, to)).toBe(true);
    expect(twig(one).contains(note())).toBe(true);
  });

  it("what it rests on is chosen by typing its name, or on the map", async () => {
    await all();
    const to = notTied();
    act(() => name(one).focus());
    await key("Enter");
    await click(screen.getByRole("button", { name: "Rests on ..." }));
    const field = document.activeElement as HTMLInputElement;
    expect(field.getAttribute("role")).toBe("combobox");
    fireEvent.change(field, { target: { value: to.name } });
    await key("Enter");
    await settled();
    expect(isOn(one, to.id)).toBe(true);
    expect(document.activeElement).toBe(name(one));
    const second = notTied();
    await click(screen.getByRole("button", { name: "Rests on ..." }));
    await click(name(second.id));
    await settled();
    expect(isOn(one, second.id)).toBe(true);
    // left with Escape, nothing is tied and one is where one was
    const n = d.lab.links.length;
    await click(screen.getByRole("button", { name: "Rests on ..." }));
    await key("Escape");
    expect([d.lab.links.length, document.activeElement]).toEqual([n, name(one)]);
  });

  it("the card says why it rests on what it rests on, and names what it does not fit", async () => {
    const [on, foe] = [design.points.find((p) => p.id !== one)!, design.points.at(-1)!];
    d = new FakeLab({ ...design, links: [{ point: one, on: on.id, why: "Because of the tide (simulated)." }], clashes: [{ id: "c_1", a: one, b: foe.id, why: "Not both (simulated)." }] });
    await all();
    await click(name(one));
    expect(note().textContent).toContain(`It rests on${on.name}Because of the tide (simulated).`);
    expect(note().textContent).toContain(`It does not fit${foe.name}`);
    await click([...note().querySelectorAll("li > button")].find((b) => b.textContent === foe.name)!);
    expect(twig(foe.id).contains(note())).toBe(true);
  });

  it("the keys go along the branches, unfold, move one and go back to the middle; one name at a time is in the row of Tab", async () => {
    await opened();
    act(() => useGround.setState({ folds: { depth: 1, own: new Map(design.areas.map((a) => [a.id, 0])) } }));
    await settled();
    act(() => name(HEART).focus());
    await key("ArrowRight");
    const first = document.activeElement!.closest<HTMLElement>("[data-twig]")!.dataset.twig!;
    expect(design.areas.map((a) => a.id)).toContain(first);
    expect(document.querySelectorAll('[role="treeitem"][tabindex="0"]')).toHaveLength(1);
    await key("ArrowRight");
    const kid = document.activeElement!.closest<HTMLElement>("[data-twig]")!.dataset.twig!;
    expect(design.points.find((p) => p.id === kid)?.area).toBe(first);
    expect(name(kid).getAttribute("aria-level")).toBe("3");
    await key("ArrowLeft");
    expect(document.activeElement).toBe(name(first));
    const was = spot(first);
    await key("ArrowDown", { shiftKey: true });
    await act(async () => void fireEvent.keyUp(document.activeElement!, { key: "Shift" }));
    await settled();
    expect(spot(first)[1] - was[1]).toBeCloseTo(16, 0);
    expect(useGround.getState().offs.has(first)).toBe(true);
    await key("Home");
    expect(document.activeElement).toBe(name(HEART));
  });
});

describe("what is tied to nothing", () => {
  const foot = () => [...document.querySelectorAll(".lm-lab-foot button")].map((b) => b.textContent);
  const loose = (id: string) => ({ ...design.points[0]!, id, name: `Alone ${id} (simulated)`, text: "" });
  it("is said in the line under the map, and gone through there one after the other", async () => {
    d = new FakeLab({ ...design, points: [...design.points, loose("p_l1"), loose("p_l2")] });
    await opened();
    const n = d.lab.points.filter((p) => !d.lab.links.some((l) => l.point === p.id || l.on === p.id)).length;
    await press(`${n} tied to nothing`);
    await settled();
    const seen = new Set<string>();
    for (let i = 0; i < n; i++) {
      const at = document.querySelector<HTMLElement>("[data-twig][data-open]")!;
      seen.add(at.dataset.twig!);
      expect(at.querySelector(".lm-mind-note")!.textContent).toContain("It rests on nothing, and nothing rests on it.");
      await press("Next");
      await settled();
    }
    expect(seen.size).toBe(n);
    expect([...seen]).toEqual(expect.arrayContaining(["p_l1", "p_l2"]));
  });
  it("one card has the reason and \"It still holds\", pressed on the map or in the list", { timeout: 20_000 }, async () => {
    const link = design.links.find((l) => l.point !== l.on && !design.clashes.some((c) => c.a === l.point || c.b === l.point))!;
    await opened();
    await press("Everything");
    await act(async () => void (await hand([{ do: "point_change", id: link.on, text: "Quite other words." }])));
    await settled();
    const card = () => twig(link.point).querySelector(".lm-mind-note")!;
    await click(name(link.point));
    const says = card().textContent;
    expect(says).toContain("Look at this again");
    expect(says).toContain("which says something else now");
    expect(within(card() as HTMLElement).getByRole("button", { name: "It still holds" })).toBeTruthy();
    // the page the list view opens has the same, and changes it
    await press("List");
    const page = () => document.querySelector<HTMLElement>(".lm-lab-page")!;
    await click(document.querySelector(`.lm-lab-canvas [data-rove="${link.point}"]`)!);
    if (page().dataset.kind !== "point") await click(page().querySelector(`[data-rove="${link.point}"]`)!);
    await waitFor(() => expect(page().textContent).toContain("Look at this again"));
    for (const act of ["It still holds", "Change its words", /^Take out/]) expect(within(page()).getByRole("button", { name: act })).toBeTruthy();
    for (let i = 0; i < 3 && page(); i++) await key("Escape");
    await press("Canvas");
    await settled();
    await click(document.querySelectorAll(".lm-lab-foot__drafts")[[...document.querySelectorAll(".lm-lab-foot__drafts")].findIndex((b) => /to look at again/.test(b.textContent!))]!);
    await press("All of them");
    await click(document.querySelector(`.lm-names [data-rove="${link.point}"]`)!);
    expect(document.querySelector(".lm-names")).toBeNull();
    expect(card().textContent).toContain("Look at this again");
    await click(within(card() as HTMLElement).getByRole("button", { name: "It still holds" }));
    expect(vi.mocked(api.handInLab).mock.calls.at(-1)![1].changes).toEqual([{ do: "hold", id: link.point }]);
  });

  it("five thoughts are written, one tied, one changed and one moved in 21 acts of the keyboard", { timeout: 40_000 }, async () => {
    await opened();
    act(() => name(HEART).focus());
    let acts = 0;
    const k = async (of: string, code = "") => (acts++, await key(of, { code }));
    const types = async (words: string) => {
      acts++;
      await act(async () => void fireEvent.change(document.activeElement!, { target: { value: words } }));
    };
    const made = () => d.lab.points.filter((p) => /^Thought/.test(p.name));
    await k("w", "KeyW");
    for (const n of [1, 2, 3, 4, 5]) {
      await types(`Thought ${n}`);
      await k("Enter");
    }
    await k("Enter");
    expect(made().map((p) => p.name)).toEqual([1, 2, 3, 4, 5].map((n) => `Thought ${n}`));
    const last = made().at(-1)!.id;
    // one who has written it all is taken there, and can go back
    await waitFor(() => expect(document.activeElement).toBe(name(last)));
    expect(document.querySelector("[data-back]")!.getAttribute("aria-disabled")).toBeNull();
    expect(screen.getByRole("button", { name: /Not sorted yet, 5/, hidden: false })).toBeTruthy();
    await k("F2");
    await types("Thought 5, changed");
    await k("Enter");
    await k("r", "KeyR");
    await types(design.points[0]!.name);
    await k("Enter");
    await waitFor(() => expect(d.lab.links).toContainEqual(expect.objectContaining({ point: last, on: one })));
    await settled();
    await k("m", "KeyM");
    await types(design.areas[1]!.name.slice(0, 5));
    await k("Enter");
    await waitFor(() => expect(d.lab.points.find((p) => p.id === last)).toMatchObject({ name: "Thought 5, changed", area: design.areas[1]!.id }));
    expect(acts).toBe(21);
  });

  it.each([["F2", ""], ["Insert", ""], ["r", "KeyR"], ["m", "KeyM"]])("what %s opens leaves behind where one stood", async (of, code) => {
    await opened();
    act(() => name(one).focus());
    await key(of, { code });
    await settled();
    expect(twig(one).hasAttribute("data-open")).toBe(true);
    expect(document.querySelector("[data-back]")!.getAttribute("aria-disabled")).toBeNull();
  });

  it("the only one that fits is read with one more Enter, and the way back leads out of the search", async () => {
    await opened();
    act(() => name(HEART).focus());
    await key("f", { ctrlKey: true });
    const field = () => document.querySelector<HTMLInputElement>(".lm-mind-find input");
    const finds = () => act(async () => void fireEvent.change(field()!, { target: { value: design.points[0]!.name } }));
    await finds();
    await key("Enter");
    await key("Enter");
    await settled();
    expect([field(), twig(one).hasAttribute("data-open")]).toEqual([null, true]);
    await key("ArrowLeft", { altKey: true });
    await settled();
    expect(twig(one).hasAttribute("data-open")).toBe(false);
    await key("f", { ctrlKey: true });
    await finds();
    await key("Enter");
    await key("ArrowLeft", { altKey: true });
    await settled();
    expect([field(), twig(one).hasAttribute("data-open")]).toEqual([null, false]);
  });

  it("the ideas are counted with what waits and gone through, and a name that carries nothing says so when it is pointed at", async () => {
    const idea = { id: "i_boat", name: "A second boat", text: "For storms.", state: "open" as const, changes: [], touches: [one] };
    d = new FakeLab({ ...design, ideas: [idea] });
    await opened();
    await press("1 idea");
    await settled();
    expect(twig(idea.id).textContent).toContain("An idea, not part of the design");
    await click(within(twig(idea.id)).getByRole("button", { name: "No, thank you" }));
    expect(d.asked).toContain("idea");
    await press("Everything");
    const bare = design.points.find((p) => !design.links.some((l) => l.on === p.id && l.point !== p.id))!.id;
    const has = design.links.find((l) => l.on !== l.point)!.on;
    expect([twig(bare), twig(has)].map((e) => !!e.querySelector(".lm-mind-none"))).toEqual([true, false]);
  });

  it("is not said where everything is tied", async () => {
    const ids = design.points.map((p) => p.id);
    d = new FakeLab({ ...design, links: ids.slice(1).map((point) => ({ point, on: ids[0]!, why: "" })) });
    await opened();
    expect(foot().some((w) => w?.includes("tied to nothing"))).toBe(false);
    expect(foot().length).toBeGreaterThan(0);
  });
});

describe("the map, led without a hand on it", () => {
  const lead = () => useLead.getState().lead!;
  /** One that is folded away as the map opens, and what holds it. */
  const far = () => design.points.map((p) => p.id).find((id) => !there(id))!;
  const does = async (what: () => void) => {
    act(what);
    await settled();
  };
  const kept = () => [...useGround.getState().folds.own.keys()];

  it("unfolds the way she needs and lights it, keeps none of it, and goes back to where the person was", async () => {
    await opened();
    const [id, was, stood] = [far(), plane(), standing()];
    await does(() => (lead().begin("hers"), lead().show([id, "gone"], "near")));
    expect(there(id)).toBe(true);
    expect(document.querySelectorAll("[data-spoken]")).toHaveLength(1);
    expect(kept()).toEqual([]);
    expect(lead().held()).toBe(false);
    await does(() => lead().back());
    expect([plane(), standing(), document.querySelectorAll("[data-spoken]").length]).toEqual([was, stood, 0]);
  });

  it("keeps what she unfolded once the person does something there", async () => {
    await opened();
    const id = far();
    await does(() => (lead().begin("hers"), lead().show([id], "near")));
    await click(name(id));
    expect(lead().held()).toBe(true);
    expect(kept().length).toBeGreaterThan(0);
    await does(() => lead().begin("hers"));
    expect(lead().held()).toBe(false);
    expect(there(id)).toBe(true);
  });

  it("keeps what the person wished for, and back takes it back", async () => {
    await opened();
    const id = far();
    await does(() => (lead().begin("theirs"), lead().read(id)));
    expect(twig(id).querySelector(".lm-mind-note")).toBeTruthy();
    expect(kept().length).toBeGreaterThan(0);
    await does(() => lead().back());
    expect(kept()).toEqual([]);
  });

  it("only lights what is in sight, and never moves away from words nobody kept yet", async () => {
    await opened();
    const was = plane();
    await does(() => (lead().begin("hers"), lead().show([HEART], "near")));
    expect(plane()).toEqual(was);
    act(() => name(area).focus());
    await key("Insert");
    fireEvent.change(twig(area).querySelector("textarea")!, { target: { value: "Half a thought (simulated)" } });
    const [at, id] = [plane(), far()];
    await does(() => (lead().begin("hers"), lead().show([id], "near"), lead().read(id), lead().back()));
    expect(lead().held()).toBe(true);
    expect([plane(), there(id)]).toEqual([at, false]);
    expect(twig(area).querySelector("textarea")!.value).toBe("Half a thought (simulated)");
  });
});

describe("the light put out", () => {
  it("shows all of it from afar with \"whole\", and moves nothing otherwise", async () => {
    await opened();
    const lead = () => useLead.getState().lead!;
    const was = plane();
    act(() => (lead().begin("theirs"), lead().show([area], "area")));
    await settled();
    act(() => lead().show([], "near"));
    await settled();
    expect(document.querySelectorAll("[data-spoken]")).toHaveLength(0);
    act(() => useGround.setState({ folds: atDepth(3) }));
    await settled();
    act(() => lead().show([], "whole"));
    await settled();
    await settled();
    expect(plane()[2]).toBeLessThan(was[2]!);
  });
});

describe("her side of the map", () => {
  it("is answered with the keyboard alone", async () => {
    await opened();
    const ask = design.asks[0]!;
    act(() => name(askTwig(ask)).focus());
    await key("Enter");
    const options = [...twig(askTwig(ask)).querySelectorAll<HTMLElement>(".lm-mind-option")];
    expect(options.map((o) => o.querySelector("b")!.textContent)).toEqual(ask.options.map((o) => o.label));
    expect(options.every((o) => o.tagName === "BUTTON")).toBe(true);
    const answered = vi.spyOn(d, "answer" as never);
    await click(options[0]!);
    expect(answered).toHaveBeenCalled();
  });

  const row = () => document.querySelector<HTMLElement>(".lm-mind-said")!;
  it("an answer that was given is told where it is, and her next question waits for the person's word", async () => {
    d = new FakeLab({ ...design, asks: [askFor("one", design.areas[0]!.id), askFor("two", design.areas[1]!.id)] });
    await opened();
    const [first, next] = d.lab.asks.map((a) => askTwig(a));
    act(() => name(first!).focus());
    await key("Enter");
    await click(twig(first!).querySelector(".lm-mind-option")!);
    await settled();
    expect(row().textContent).toContain("New: Point of one.");
    expect([there("p_one"), twig("p_one").hasAttribute("data-spoken"), document.querySelector(".lm-mind-note")]).toEqual([true, true, null]);
    // the name in it is a way there
    await click(within(row()).getByRole("button", { name: "Point of one" }));
    expect(row().textContent).toContain("New: Point of one.");
    await click(within(row()).getByRole("button", { name: "Her next question" }));
    expect(twig(next!).hasAttribute("data-open")).toBe(true);
    expect(row().textContent).not.toContain("New: Point of one.");
  });

  it("old and new words stand beside each other while an answer is meant, and stay when the mouse goes to them; her question stands once", async () => {
    const ask = askFor("one", area);
    ask.options[0]!.changes = [{ do: "point_change", id: one, text: "Quite other words about it." }];
    d = new FakeLab({ ...design, asks: [ask] });
    await opened();
    const mine = () => screen.queryAllByText("(Simulated) one?", { ignore: "[role=status]" });
    await press("A question for you");
    await settled();
    expect(mine()).toHaveLength(1);
    expect(name(askTwig(ask)).textContent).toContain("Her question belongs here");
    // pressed there, the keyboard goes to where it is asked
    await click(name(askTwig(ask)));
    expect([document.querySelector(".lm-mind-note"), document.activeElement]).toEqual([null, document.querySelector(".lm-lab-panel .lm-dc-q__ask")]);
    const answer = document.querySelector(".lm-lab-opt")!;
    fireEvent.pointerEnter(answer);
    await quiet(300);
    const turns = () => document.querySelector(".lm-mind-turns")?.textContent;
    expect(turns()).toContain(design.points[0]!.text.split(/[.!?]/)[0]);
    expect(turns()).toContain("Quite other words about it.");
    expect(twig(one).dataset.sign).toBe("changes");
    fireEvent.pointerLeave(answer);
    fireEvent.pointerEnter(row());
    await quiet(2700);
    expect(turns()).toContain("Quite other words about it.");
    fireEvent.pointerLeave(row());
    await quiet(2700);
    expect(turns()).toBeUndefined();
  });

  it("what she offers in several areas is gone through as the places of an answer are", { timeout: 20_000 }, async () => {
    const ends = [design.areas[0]!.id, design.areas.at(-1)!.id];
    const parts = ends.map((a, i) => ({ id: `t${i}`, name: `Part ${i}`, says: "Why.", touches: [a], changes: Array.from({ length: 9 }, (_, k) => ({ do: "point_add" as const, id: `n_${i}_${k}`, area: a, name: `New ${i} ${k}`, text: "So." })) }));
    await opened();
    await act(async () => d.move((l) => void (l.offer = { id: "o", why: "own", parts, reply: "" } as unknown as Lab["offer"])));
    await quiet(1800);
    expect(row().textContent).toMatch(/Place 1 of \d/);
    await click(within(row()).getByRole("button", { name: "Next place" }));
    expect(row().textContent).toMatch(/Place 2 of \d/);
    expect(plane()[2]).toBeGreaterThanOrEqual(0.73);
  });

  it("what an answer brought in several places is gone through one after the other, never from further away than its names can be read", { timeout: 30_000 }, async () => {
    const ask = askFor("one", design.areas[0]!.id);
    const last = design.areas.at(-1)!.id;
    // in the first and the last area, and more in each than fits beside the others
    const adds = [design.areas[0]!.id, last].flatMap((area) => Array.from({ length: 9 }, (_, i) => ({ do: "point_add" as const, id: `p_${area}_${i}`, area, name: `Point ${i} of ${area}`, text: "Simulated." })));
    ask.options[0]!.changes = adds;
    d = new FakeLab({ ...design, asks: [ask, askFor("two", design.areas[1]!.id)] });
    await opened();
    // from the smallest view there is, where all of it would be in sight
    await press("Everything");
    await settled();
    await press("Whole map");
    await quiet(1500);
    act(() => name(askTwig(ask)).focus());
    await key("Enter");
    await click(twig(askTwig(ask)).querySelector(".lm-mind-option")!);
    await quiet(2600);
    const nth = () => /Place (\d) of (\d)/.exec(row().textContent!)?.slice(1).map(Number);
    const [, n] = nth()!;
    expect(n).toBeGreaterThan(1);
    const seen = new Set<string>();
    const look = () => {
      const [x, y, z] = [/translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(document.querySelector<HTMLElement>(".lm-cv__world")!.style.transform)!.slice(1).map(Number), plane()[2]!].flat() as [number, number, number];
      expect(z).toBeGreaterThanOrEqual(0.73);
      for (const { id } of adds) {
        const [a, b] = spot(id);
        const [left, top] = [x + a * z, y + b * z];
        if (left >= 0 && left < 1000 && top >= 0 && top < 800) seen.add(id);
      }
    };
    look();
    expect(within(row()).queryByRole("button", { name: "Her next question" })).toBeNull();
    for (let i = 2; i <= n!; i++) {
      // the mouse and one key do the same
      if (i % 2) await click(within(row()).getByRole("button", { name: "Next place" }));
      else {
        act(() => name(HEART).focus());
        await key("n", { code: "KeyN" });
      }
      await quiet(1500);
      expect(nth()).toEqual([i, n]);
      look();
    }
    expect([...seen].sort()).toEqual(adds.map((a) => a.id).sort());
    // all of it was seen: the same key goes on to what she asks next
    act(() => name(HEART).focus());
    await key("n", { code: "KeyN" });
    expect(twig(askTwig(d.lab.asks[0]!)).hasAttribute("data-open")).toBe(true);
    expect(nth()).toBeUndefined();
  });

  it("a button whose doing has a key on the map names it in its hint", async () => {
    await opened();
    act(() => useLead.getState().lead!.read(one));
    await settled();
    const hint = (name: string) => within(twig(one)).getByRole("button", { name }).title.replace(/[\u2066-\u2069]/g, "");
    expect([hint("Change its words"), hint("Add to it")]).toEqual(["Change its words (F2)", "Add to it (Insert)"]);
  });

  it("what happened stands over the map in whole words, and the line under it only counts what waits", async () => {
    await opened();
    const id = design.points[0]!.id;
    act(() => useLead.getState().lead!.read(id));
    await settled();
    await click(within(twig(id)).getByRole("button", { name: /^Take out/ }));
    await settled();
    const foot = document.querySelector<HTMLElement>(".lm-lab-foot")!;
    expect(row().textContent).toContain(`You took out “${design.points[0]!.name}”.`);
    expect(foot.textContent).not.toContain("You took out");
    expect(foot.querySelector(".lm-lab-foot__cut")).toBeNull();
    await click(within(row()).getAllByRole("button")[0]!);
    expect(d.lab.points.some((p) => p.id === id)).toBe(true);
    expect(row().textContent).toContain("Taken back");
  });

  it("Take out says beforehand how many rest on it, right on it and in the end", async () => {
    const [a, b, c] = design.points.map((p) => p.id) as [string, string, string];
    d = new FakeLab({ ...design, links: [{ point: b, on: a, why: "" }, { point: c, on: b, why: "" }] });
    await opened();
    const button = async (id: string) => {
      act(() => useLead.getState().lead!.read(id));
      await settled();
      return within(twig(id)).getByRole("button", { name: /^Take out/ }).textContent;
    };
    expect([await button(a), await button(b), await button(c)]).toEqual(["Take out (1 rests on it, 2 in the end)", "Take out (1 rests on it)", "Take out"]);
  });

  it("a search ends once one is taken elsewhere, and what was found can be stood on", async () => {
    await opened();
    const point = design.points.at(-1)!;
    const look = async () => {
      act(() => name(HEART).focus());
      await key("f", { ctrlKey: true });
      fireEvent.change(document.querySelector(".lm-mind-find input")!, { target: { value: point.name } });
      await key("Enter");
    };
    await look();
    await click(screen.getByRole("button", { name: "Stay here" }));
    expect([document.querySelector(".lm-mind-find"), document.activeElement]).toEqual([null, name(point.id)]);
    await look();
    act(() => useLead.getState().lead!.read(design.points[0]!.id));
    await settled();
    expect(document.querySelector(".lm-mind-find")).toBeNull();
    expect(twig(design.points[0]!.id).hasAttribute("data-dim")).toBe(false);
  });

  it("finds one that is folded away, and Escape gives the view back", async () => {
    await opened();
    const was = plane();
    const id = design.points.map((p) => p.id).find((k) => !there(k))!;
    act(() => name(HEART).focus());
    await key("f", { ctrlKey: true });
    const field = document.querySelector<HTMLInputElement>(".lm-mind-find input")!;
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: design.points.find((p) => p.id === id)!.name } });
    await key("Enter");
    expect(there(id)).toBe(true);
    await key("Escape");
    expect(document.querySelector(".lm-mind-find")).toBeNull();
    expect(plane()).toEqual(was);
  });

  it("takes a new area from the middle", async () => {
    await opened();
    act(() => name(HEART).focus());
    await key("Insert");
    const field = twig(HEART).querySelector("textarea")!;
    fireEvent.change(field, { target: { value: "A new area (simulated)" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await settled();
    await settled();
    const made = d.lab.areas.find((a) => a.name === "A new area (simulated)")!;
    expect(there(made.id)).toBe(true);
  });
});
