// Think lab's stage on simulated labs (LabStage.tsx, ADR 0101): the pages over the map, the steps in and out by mouse, wheel
// and Escape, the marks the map is given, the line under it, and one line heard after a round. The map is a stand-in here
// (testing/plain.tsx); its own tests are in views/ and mind/.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Lab } from "../../lib/contract";
import { setLocale } from "../locale/t";
import { back, unfocus, useLayers } from "../shell/state";
import { halves } from "./AreaPage";
import { AREA_STEPS } from "./Page";
import { LabStage, type LabStageProps } from "./LabStage";
import { show } from "./views/Switch";
import { LABS, extra } from "./testing/variants";

vi.mock("./views/CanvasView", () => import("./testing/plain"));

const { empty, first, whole } = LABS;
async function stage(lab: Lab, over: Partial<LabStageProps> = {}) {
  const props = {
    panel: (fold: () => void) => (
      <button type="button" onClick={fold}>
        the question
      </button>
    ),
    pill: (open: () => void) => (
      <button type="button" onClick={open}>
        the pill
      </button>
    ),
    onKeep: vi.fn(),
    onIdea: vi.fn(),
    onAbout: vi.fn(),
    ...over,
  };
  const { rerender, container } = render(<LabStage lab={lab} {...props} />);
  // the map is read when it is first shown
  if (lab.areas.length) await waitFor(() => expect(view()).not.toBeNull());
  return { ...props, container, next: (to: Lab, more: Partial<LabStageProps> = {}) => rerender(<LabStage lab={to} {...props} {...more} />) };
}
const rove = (id: string, within: ParentNode = document) => within.querySelector<HTMLElement>(`[data-rove="${id}"]`)!;
const view = () => document.querySelector("[data-plain-view]");
const page = () => document.querySelector<HTMLElement>(".lm-lab-page");
beforeEach(() => {
  show("canvas");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  act(() => unfocus());
  vi.restoreAllMocks();
  setLocale("en");
});

describe("nothing drawn yet", () => {
  it("begins with the person's own sentence and what she is on, said once", async () => {
    await stage(empty, { panel: undefined });
    expect(screen.getByRole("heading").textContent).toBe(empty.sentence);
    expect(screen.getAllByText("Athena is preparing your first question")).toHaveLength(1);
    expect(view()).toBeNull();
  });
});

describe("a step in", () => {
  it("opens an area's page, then a point's, and Escape goes back the same way", async () => {
    await stage(whole);
    fireEvent.click(rove("a_fights"));
    expect(page()!.getAttribute("aria-label")).toBe("Fights at sea");
    fireEvent.click(rove("p_shout", page()!));
    expect(page()!.getAttribute("aria-label")).toBe("Three shouts in a watched fight");
    expect(useLayers.getState().focused).toBe("lab");
    act(() => void back());
    expect(page()!.getAttribute("aria-label")).toBe("Fights at sea");
    expect(document.activeElement).toBe(rove("p_shout", page()!));
    act(() => void back());
    expect(page()).toBeNull();
    expect(useLayers.getState().focused).toBeNull();
  });

  it("says on a point's page what it rests on, what rests on it, its clash and where it comes from", async () => {
    await stage(whole);
    fireEvent.click(rove("p_shout"));
    const on = within(page()!);
    expect(on.getByRole("heading", { name: "It rests on" }).parentElement!.textContent).toContain("A new order takes hold at the start of the next beat.");
    expect(on.getByRole("heading", { name: "Rests on it" }).parentElement!.textContent).toContain("A great beast guards each water");
    expect(on.getByRole("button", { name: "Clashes with Twenty new readings a day per keeper" })).toBeTruthy();
    expect(on.getByText("You decided this.")).toBeTruthy();
    // every name leads on to that point
    fireEvent.click(on.getByRole("button", { name: "Fights run in beats of two seconds" }));
    expect(page()!.getAttribute("aria-label")).toBe("Fights run in beats of two seconds");
  });

  it("says the usual way and links the sources by their titles", async () => {
    const lab = extra(first);
    await stage(lab);
    const id = lab.points[0]!.id;
    fireEvent.click(rove(id));
    const on = within(page()!);
    expect(on.getByText("The usual way: The usual way is shorter.")).toBeTruthy();
    expect(on.getByText("From a page.")).toBeTruthy();
    expect(on.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["A page about keepers", "https://example.org/a"], ["Another page", "https://example.org/b"]]);
  });

  it("goes by the wheel too, once a page is open: in over a point, out again, one step a turn, and leaves zooming alone", async () => {
    await stage(whole);
    const wheel = (el: Element, deltaY: number, timeStamp: number, more = {}) => {
      const e = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true, ...more });
      Object.defineProperty(e, "timeStamp", { value: timeStamp });
      act(() => void el.dispatchEvent(e));
    };
    // over the map the wheel is the map's own
    wheel(rove("p_shout"), -100, 1000);
    expect(page()).toBeNull();
    fireEvent.click(rove("a_fights"));
    wheel(rove("p_shout", page()!), -100, 2000, { ctrlKey: true });
    expect(page()!.getAttribute("aria-label")).toBe("Fights at sea");
    wheel(rove("p_shout", page()!), -100, 3000);
    expect(page()!.getAttribute("aria-label")).toBe("Three shouts in a watched fight");
    wheel(page()!, 100, 3100); // the same turn of the wheel
    expect(page()!.getAttribute("aria-label")).toBe("Three shouts in a watched fight");
    wheel(page()!, 100, 4000);
    wheel(page()!, 100, 5000);
    expect(page()).toBeNull();
  });

  it("closes with a click beside it, and leaves the canvas out of reach while it is open", async () => {
    await stage(whole);
    fireEvent.click(rove("a_fights"));
    expect(view()!.hasAttribute("inert")).toBe(true);
    fireEvent.click(document.querySelector(".lm-lab-over")!);
    expect(page()).toBeNull();
    expect(view()!.hasAttribute("inert")).toBe(false);
  });

  it("takes Escape before the question's panel does, unless the key is pressed in the panel", async () => {
    let fold = () => undefined as void;
    // the panel listens on the window, as Decision.tsx does, and may be there before the shell
    const hears = () => fold();
    window.addEventListener("keydown", hears);
    await stage(whole, {
      start: true,
      panel: (own) => {
        fold = own;
        return <button type="button">the question</button>;
      },
    });
    vi.useFakeTimers();
    fireEvent.click(rove("a_fights"));
    fireEvent.keyDown(page()!, { key: "Escape" });
    expect(screen.queryByRole("button", { name: "the question" })).toBeTruthy();
    act(() => void vi.runAllTimers());
    fireEvent.keyDown(screen.getByRole("button", { name: "the question" }), { key: "Escape" });
    expect(screen.queryByRole("button", { name: "the question" })).toBeNull();
    window.removeEventListener("keydown", hears);
    vi.useRealTimers();
  });

  it("closes by itself when what it shows is taken out", async () => {
    const { next } = await stage(whole);
    fireEvent.click(rove("p_shout"));
    next({ ...whole, rev: whole.rev + 1, points: whole.points.filter((p) => p.id !== "p_shout"), clashes: [] });
    expect(page()).toBeNull();
    expect(useLayers.getState().focused).toBeNull();
  });

  it("hands every act to its callback: drafts kept or left out, an idea taken or refused, words about a point", async () => {
    const { onKeep, onIdea, onAbout } = await stage(whole);
    fireEvent.click(rove("a_fights"));
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(onKeep).toHaveBeenLastCalledWith(["p_retry_same"], true);
    fireEvent.click(rove("p_retry_same", page()!));
    fireEvent.click(screen.getByRole("button", { name: "Leave it out" }));
    expect(onKeep).toHaveBeenLastCalledWith(["p_retry_same"], false);
    fireEvent.click(screen.getByRole("button", { name: "Say something about it" }));
    expect(onAbout).toHaveBeenLastCalledWith("p_retry_same");
    act(() => void back());
    fireEvent.click(rove("i_1", page()!));
    expect(page()!.textContent).toContain("A short log says why fights were lost would read differently.");
    fireEvent.click(screen.getByRole("button", { name: "Take it in" }));
    fireEvent.click(screen.getByRole("button", { name: "No, thank you" }));
    expect(vi.mocked(onIdea!).mock.calls).toEqual([["i_1", true], ["i_1", false]]);
  });

  it("shortens a text to its first sentence, not to a part of one", () => {
    expect(halves("One. Two more.")).toEqual(["One.", " Two more."]);
    expect(halves("Costs 3.5 a day")).toEqual(["Costs 3.5 a day", ""]);
    expect(halves("The desk types in Dr. Hallam's week. Then it locks.")).toEqual(["The desk types in Dr. Hallam's week.", " Then it locks."]);
    expect(halves("Late cases, e.g. a cut, wait. Nobody is sent home.")).toEqual(["Late cases, e.g. a cut, wait.", " Nobody is sent home."]);
    expect(halves("واحد؟ اثنان.")).toEqual(["واحد؟", " اثنان."]);
  });
});

describe("the marks", () => {
  it("underline what the option pointed at would change, in place of the whole question", async () => {
    const { next } = await stage(whole);
    next(whole, { offer: ["p_shout_fast"] });
    expect([...document.querySelectorAll<HTMLElement>("[data-asked]")].map((e) => e.dataset.rove)).toEqual(["p_shout_fast"]);
    });

  it("say what the question can change while it is small too: the map has it in sight", async () => {
    await stage(whole);
    expect(screen.queryByRole("button", { name: "the question" })).toBeNull();
    expect(document.querySelectorAll("[data-asked]").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "the pill" }));
    expect(screen.getByRole("button", { name: "the question" })).toBeTruthy();
    expect(document.querySelectorAll("[data-asked]").length).toBeGreaterThan(0);
  });

  it("light the last round until the person does the next thing, and the next round again", async () => {
    const { next } = await stage(first);
    const lit = () => [...document.querySelectorAll<HTMLElement>("[data-plain-view] [data-new]")].map((e) => e.dataset.rove);
    expect(lit()).toEqual(["p_free", "p_set"]);
    fireEvent.click(rove("a_words"));
    act(() => void back());
    expect(lit()).toEqual([]);
    next({ ...first, rev: first.rev + 1, last: { ...first.last!, id: "r_5", n: 5, changed: [{ id: "p_crew", what: "changed" }] } });
    expect(lit()).toEqual(["p_crew"]);
  });

  it("light every draft from the line that counts them", async () => {
    await stage(whole);
    const drafts = screen.getByRole("button", { name: "2 drafts wait for you" });
    fireEvent.pointerEnter(drafts);
    expect([...document.querySelectorAll<HTMLElement>("[data-on]")].map((e) => e.dataset.rove)).toEqual(["p_retry_same", "p_example"]);
    fireEvent.pointerLeave(drafts);
    expect(document.querySelectorAll("[data-on]")).toHaveLength(0);
  });
});

describe("by ear", () => {
  it("says one line after a round, with names, and nothing when it opens", async () => {
    const { next } = await stage(first);
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("");
    next({ ...first, rev: first.rev + 1, last: { ...first.last!, id: "r_5", n: 5, changed: [{ id: "p_crew", what: "changed" }, { id: "p_free", what: "new" }] } });
    expect(status.textContent).toBe("New: The player writes in everyday words. Changed: A crew is four creatures.");
  });
});

describe("an area's page", () => {
  it("gives up air before any point loses its sentence, drafts or none", () => {
    const ways = AREA_STEPS.map((s) => `${s.said}${s.close ? " close" : ""}`).filter((w, i, all) => w !== all[i - 1]);
    expect(ways).toEqual(["all", "first", "first close", "names", "names close"]);
  });
});
