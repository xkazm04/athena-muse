// Think lab's stage on simulated labs (LabStage.tsx, ADR 0101): the three amounts, the steps in and out by
// mouse, keys and wheel, the marks and the line that says them, one Tab stop, the order it is read in, both
// directions, what gives way first, and one line heard after a round. How it stands on a real screen is held
// by scripts/lab_fit.mjs: here nothing has a size unless a test gives it one.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Lab } from "../../lib/contract";
import { setLocale, t } from "../locale/t";
import { back, unfocus, useLayers } from "../shell/state";
import { halves } from "./AreaPage";
import { AREA_STEPS } from "./Page";
import { LabStage, type LabStageProps } from "./LabStage";
import { show } from "./views/Switch";
import { LABS, drafty, drawn, extra, full } from "./testing/variants";

const { empty, first, proposal, ordered, whole } = LABS;
type Size = { width: number; height: number };

/** Gives the stage a size, as a window would; nothing else on the page has one. */
function sized({ width, height }: Size) {
  const own = (el: Element) => el.classList.contains("lm-lab");
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) {
    return own(this) ? width : 0;
  });
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
    return own(this) ? height : 0;
  });
}

function stage(lab: Lab, over: Partial<LabStageProps> = {}) {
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
  return { ...props, container, next: (to: Lab, more: Partial<LabStageProps> = {}) => rerender(<LabStage lab={to} {...props} {...more} />) };
}
const rove = (id: string, within: ParentNode = document) => within.querySelector<HTMLElement>(`[data-rove="${id}"]`)!;
const page = () => document.querySelector<HTMLElement>(".lm-lab-page");
const line = () => [...document.querySelectorAll(".lm-lab-line__try:not([hidden]) .lm-lab-line__said")].map((s) => s.textContent);
const heads = () => [...document.querySelectorAll(".lm-lab-card__name")].map((h) => h.firstChild!.textContent);

beforeEach(() => {
  // the list of cards; the canvas is tested in views/canvasView.test.tsx and map/
  show("cards");
  // jsdom draws nothing, so a name is measured as half an em a letter
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  act(() => unfocus());
  vi.restoreAllMocks();
  setLocale("en");
});

describe("the three amounts", () => {
  it("begins with the person's own sentence and what she is on, said once", () => {
    stage(empty, { panel: undefined });
    expect(screen.getByRole("heading").textContent).toBe(empty.sentence);
    expect(screen.getAllByText("Athena is preparing your first question")).toHaveLength(1);
    expect(document.querySelector(".lm-lab-canvas")).toBeNull();
  });

  it("shows the first hours as cards in the order they came, under the sentence", () => {
    stage(first);
    expect(heads()).toEqual(first.areas.map((a) => a.name));
    expect(document.querySelector(".lm-lab-lead__said")!.textContent).toBe(first.sentence);
  });

  it("puts the same cards under the parts of the sentence, each still itself", () => {
    const { next } = stage(proposal);
    const cards = new Map([...document.querySelectorAll<HTMLElement>("[data-card]")].map((c) => [c.dataset.card, c]));
    next({ ...proposal, rev: proposal.rev + 1, order: ordered.order });
    expect([...document.querySelectorAll(".lm-lab-part")].map((p) => p.textContent)).toEqual(ordered.order!.sentence.map((p) => p.words));
    // moved, not made again, and in its own colour
    for (const c of document.querySelectorAll<HTMLElement>("[data-card]")) expect(c).toBe(cards.get(c.dataset.card));
    expect(rove("a_fights").closest<HTMLElement>("[data-card]")!.style.getPropertyValue("--lm-hue")).toBe(String(proposal.areas.find((a) => a.id === "a_fights")!.hue));
  });

  it("puts what runs through everything last, across the page", () => {
    stage(whole);
    expect([...document.querySelectorAll<HTMLElement>("[data-across]")].map((c) => c.dataset.card)).toEqual(whole.order!.under);
    expect(heads().slice(-2)).toEqual(["The language model", "Look and sound"]);
  });
});

describe("a step in", () => {
  it("opens the card a point stands on, then the point's page, and Escape goes back the same way", () => {
    stage(whole);
    fireEvent.click(rove("p_shout"));
    expect(page()!.getAttribute("aria-label")).toBe("Fights at sea");
    expect(document.activeElement).toBe(rove("p_shout", page()!));
    fireEvent.click(rove("p_shout", page()!));
    expect(page()!.getAttribute("aria-label")).toBe("Three shouts in a watched fight");
    expect(useLayers.getState().focused).toBe("lab");
    act(() => void back());
    expect(page()!.getAttribute("aria-label")).toBe("Fights at sea");
    act(() => void back());
    expect(page()).toBeNull();
    expect(useLayers.getState().focused).toBeNull();
    expect(document.activeElement).toBe(rove("p_shout"));
  });

  it("says on a point's page what it rests on, what rests on it, its clash and where it comes from", () => {
    stage(whole);
    fireEvent.click(rove("p_shout"));
    fireEvent.click(rove("p_shout", page()!));
    const on = within(page()!);
    expect(on.getByRole("heading", { name: "It rests on" }).parentElement!.textContent).toContain("A new order takes hold at the start of the next beat.");
    expect(on.getByRole("heading", { name: "Rests on it" }).parentElement!.textContent).toContain("A great beast guards each water");
    expect(on.getByRole("button", { name: "Clashes with Twenty new readings a day per keeper" })).toBeTruthy();
    expect(on.getByText("You decided this.")).toBeTruthy();
    // every name leads on to that point
    fireEvent.click(on.getByRole("button", { name: "Fights run in beats of two seconds" }));
    expect(page()!.getAttribute("aria-label")).toBe("Fights run in beats of two seconds");
  });

  it("says the usual way and links the sources by their titles", () => {
    const lab = extra(first);
    stage(lab);
    const id = lab.points[0]!.id;
    fireEvent.click(rove(id));
    fireEvent.click(rove(id, page()!));
    const on = within(page()!);
    expect(on.getByText("The usual way: The usual way is shorter.")).toBeTruthy();
    expect(on.getByText("From a page.")).toBeTruthy();
    expect(on.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["A page about keepers", "https://example.org/a"], ["Another page", "https://example.org/b"]]);
  });

  it("goes by the wheel too: in over a card, out again, one step a turn, and leaves zooming alone", () => {
    stage(whole);
    const wheel = (el: Element, deltaY: number, timeStamp: number, more = {}) => {
      const e = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true, ...more });
      Object.defineProperty(e, "timeStamp", { value: timeStamp });
      act(() => void el.dispatchEvent(e));
    };
    wheel(rove("p_shout"), -100, 1000, { ctrlKey: true });
    expect(page()).toBeNull();
    wheel(rove("p_shout"), -100, 2000);
    expect(page()!.getAttribute("aria-label")).toBe("Fights at sea");
    wheel(rove("p_shout", page()!), -100, 2100); // the same turn of the wheel
    expect(page()!.getAttribute("aria-label")).toBe("Fights at sea");
    wheel(rove("p_shout", page()!), -100, 3000);
    expect(page()!.getAttribute("aria-label")).toBe("Three shouts in a watched fight");
    wheel(page()!, 100, 4000);
    wheel(page()!, 100, 5000);
    expect(page()).toBeNull();
  });

  it("closes with a click beside it, and leaves the canvas out of reach while it is open", () => {
    stage(whole);
    fireEvent.click(rove("a_fights"));
    expect(document.querySelector(".lm-lab-canvas")!.hasAttribute("inert")).toBe(true);
    fireEvent.click(document.querySelector(".lm-lab-over")!);
    expect(page()).toBeNull();
    expect(document.querySelector(".lm-lab-canvas")!.hasAttribute("inert")).toBe(false);
  });

  it("takes Escape before the question's panel does, unless the key is pressed in the panel", () => {
    vi.useFakeTimers();
    let fold = () => undefined as void;
    // the panel listens on the window, as Decision.tsx does, and may be there before the shell
    const hears = () => fold();
    window.addEventListener("keydown", hears);
    stage(whole, {
      panel: (own) => {
        fold = own;
        return <button type="button">the question</button>;
      },
    });
    fireEvent.click(rove("a_fights"));
    fireEvent.keyDown(page()!, { key: "Escape" });
    expect(screen.queryByRole("button", { name: "the question" })).toBeTruthy();
    act(() => void vi.runAllTimers());
    fireEvent.keyDown(screen.getByRole("button", { name: "the question" }), { key: "Escape" });
    expect(screen.queryByRole("button", { name: "the question" })).toBeNull();
    window.removeEventListener("keydown", hears);
    vi.useRealTimers();
  });

  it("closes by itself when what it shows is taken out", () => {
    const { next } = stage(whole);
    fireEvent.click(rove("p_shout"));
    fireEvent.click(rove("p_shout", page()!));
    next({ ...whole, rev: whole.rev + 1, points: whole.points.filter((p) => p.id !== "p_shout"), clashes: [] });
    expect(page()).toBeNull();
    expect(useLayers.getState().focused).toBeNull();
  });

  it("hands every act to its callback: drafts kept or left out, an idea taken or refused, words about a point", () => {
    const { onKeep, onIdea, onAbout } = stage(whole);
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
  it("are on the names and said in one line, and only those that are there", () => {
    stage(whole);
    expect(rove("p_shout").matches("[data-clash][data-asked][data-new]")).toBe(true);
    expect(rove("p_retry_same").matches("[data-draft]")).toBe(true);
    expect(rove("p_crew").matches("[data-clash], [data-asked], [data-new], [data-draft]")).toBe(false);
    expect(line()).toEqual(["Underlined: this question can change it", "!Two points clash", "Lit: just changed", "Faint: a draft", "Hollow dot: an idea"]);
  });

  it("say nothing when nothing is marked", () => {
    stage(proposal);
    expect(line()).toEqual([]);
  });

  it("underline what the option pointed at would change, in place of the whole question", () => {
    const { next } = stage(whole);
    next(whole, { offer: ["p_shout_fast"] });
    expect([...document.querySelectorAll<HTMLElement>("[data-asked]")].map((e) => e.dataset.rove)).toEqual(["p_shout_fast"]);
    expect(line()[0]).toBe("Underlined: this answer would change it");
  });

  it("underline nothing while the question is small", () => {
    stage(whole);
    fireEvent.click(screen.getByRole("button", { name: "the question" }));
    expect(document.querySelectorAll("[data-asked]")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "the pill" }));
    expect(document.querySelectorAll("[data-asked]").length).toBeGreaterThan(0);
  });

  it("light the last round until the person does the next thing, and the next round again", () => {
    const { next } = stage(first);
    const lit = () => [...document.querySelectorAll<HTMLElement>(".lm-lab-canvas [data-new]")].map((e) => e.dataset.rove);
    expect(lit()).toEqual(["p_free", "p_set"]);
    fireEvent.click(rove("a_words"));
    act(() => void back());
    expect(lit()).toEqual([]);
    next({ ...first, rev: first.rev + 1, last: { ...first.last!, id: "r_5", n: 5, changed: [{ id: "p_crew", what: "changed" }] } });
    expect(lit()).toEqual(["p_crew"]);
  });

  it("light what belongs to the point pointed at and say it, with no line drawn", () => {
    stage(whole);
    fireEvent.pointerOver(rove("p_shout"));
    expect([...document.querySelectorAll<HTMLElement>(".lm-lab-canvas [data-on]")].map((e) => e.dataset.rove).sort()).toEqual(["p_beats", "p_boss", "p_free", "p_readings", "p_shout", "p_shout_fast"]);
    expect(line()).toEqual([
      "It clashes with Twenty new readings a day per keeper.",
      "It rests on Fights run in beats of two seconds and The player writes in everyday words.",
      "A great beast guards each water and A shout is read within one beat rest on it.",
    ]);
    fireEvent.pointerLeave(document.querySelector(".lm-lab-canvas")!);
    expect(document.querySelectorAll("[data-on]")).toHaveLength(0);
  });

  it("touch only the cards they are on: every other one stands as it was drawn", () => {
    // a card reads its area's hue each time it is drawn, and nothing else does
    const drawnNow: string[] = [];
    const areas = whole.areas.map((a) => Object.defineProperty({ ...a }, "hue", { enumerable: true, get: () => (drawnNow.push(a.id), a.hue) }));
    stage({ ...whole, areas });
    drawnNow.length = 0;
    const on = whole.points.find((p) => p.id === "p_retry_same")!;
    fireEvent.pointerOver(rove(on.id));
    expect(rove(on.id).hasAttribute("data-on")).toBe(true);
    // the others go back once, and no more as the pointer goes on
    drawnNow.length = 0;
    fireEvent.pointerOver(rove("p_example"));
    expect(drawnNow.length).toBeLessThan(whole.areas.length);
  });

  it("light every draft from the line that counts them", () => {
    stage(whole);
    const drafts = screen.getByRole("button", { name: "2 drafts wait for you" });
    fireEvent.pointerEnter(drafts);
    expect([...document.querySelectorAll<HTMLElement>("[data-on]")].map((e) => e.dataset.rove)).toEqual(["p_retry_same", "p_example"]);
    fireEvent.pointerLeave(drafts);
    expect(document.querySelectorAll("[data-on]")).toHaveLength(0);
  });
});

describe("by keys and by ear", () => {
  /** Two cards beside each other, their members under one another, in the page's direction. */
  function placed(rtl: boolean) {
    const place = new Map<string, DOMRect>();
    first.areas.forEach((a, x) => {
      const left = rtl ? 600 - x * 200 : x * 200;
      [a.id, ...first.points.filter((p) => p.area === a.id).map((p) => p.id)].forEach((id, y) => place.set(id, new DOMRect(left, y * 20, 180, 18)));
    });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return place.get(this.dataset.rove ?? "") ?? new DOMRect();
    });
  }
  const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
  const here = () => (document.activeElement as HTMLElement).dataset.rove;

  it("is one Tab stop, and the arrows go as the points stand on screen", () => {
    placed(false);
    stage(first);
    expect(document.querySelectorAll(".lm-lab-canvas [tabindex='0']")).toHaveLength(1);
    act(() => rove("a_creatures").focus());
    press("ArrowDown");
    expect(here()).toBe("p_kinds");
    press("ArrowRight");
    expect(here()).toBe("p_crew");
    expect(rove("p_crew").tabIndex).toBe(0);
    expect(document.querySelectorAll(".lm-lab-canvas [tabindex='0']")).toHaveLength(1);
    press("ArrowLeft");
    expect(here()).toBe("p_kinds");
    press("End");
    expect(here()).toBe("i_1");
    press("Home");
    expect(here()).toBe("a_creatures");
  });

  it("goes the other way round under Arabic, where the next card stands to the left", () => {
    act(() => setLocale("ar"));
    placed(true);
    stage(first);
    act(() => rove("p_kinds").focus());
    press("ArrowLeft");
    expect(here()).toBe("p_crew");
    press("ArrowRight");
    expect(here()).toBe("p_kinds");
  });

  it("leaves letters and Escape to the shell", () => {
    stage(first);
    act(() => rove("a_creatures").focus());
    for (const key of ["a", "/", "Escape", " "]) expect(press(key)).toBe(true); // not prevented
    expect(here()).toBe("a_creatures");
  });

  it("keeps its place when a round takes the point away", () => {
    const { next } = stage(first);
    act(() => rove("p_roles").focus());
    next({ ...first, rev: first.rev + 1, points: first.points.filter((p) => p.id !== "p_roles") });
    expect(rove("p_skills").tabIndex).toBe(0);
  });

  it("reads each area as a group with its points in the order of the canvas, the state in words", () => {
    stage(whole);
    const canvas = screen.getByRole("group", { name: `Lighthouse keepers: 12 areas, ${whole.points.length} points` });
    const fights = within(canvas).getByRole("group", { name: /^Fights at sea/ });
    const said = within(fights).getAllByRole("button").map((b) => b.textContent!.replace(/\u00a0!/, ""));
    expect(said[0]).toBe("Fights at sea");
    expect(said).toContain("Three shouts in a watched fight, clashes with Twenty new readings a day per keeper, just changed, this question can change it");
    expect(said).toContain("The same storm can be tried twice, draft");
    expect(said.at(-1)).toBe("The log is told by a creature, idea");
    // the order it is heard in is the order it stands in
    const members = [...canvas.querySelectorAll<HTMLElement>("[data-rove]")].map((e) => e.dataset.rove).filter((id) => id!.startsWith("a_"));
    expect(members).toEqual([...whole.order!.sentence.flatMap((p) => p.areas), ...whole.order!.under]);
  });

  it("says one line after a round, with names, and nothing when it opens", () => {
    const { next } = stage(first);
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("");
    next({ ...first, rev: first.rev + 1, last: { ...first.last!, id: "r_5", n: 5, changed: [{ id: "p_crew", what: "changed" }, { id: "p_free", what: "new" }] } });
    expect(status.textContent).toBe("New: The player writes in everyday words. Changed: A crew is four creatures.");
  });
});

describe("what gives way", () => {
  const large = { width: 1864, height: 860 };
  const small = { width: 1232, height: 500 };

  it("is counted in the faces the sheet sets: no length is unset when a heading's face is read", () => {
    const title: string[] = [];
    const read = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
      if (el.classList.contains("lm-lab-card__head")) title.push(el.closest<HTMLElement>(".lm-lab-canvas")!.style.getPropertyValue("--lm-lab-title"));
      return read(el, pseudo);
    });
    sized(large);
    stage(whole);
    expect(title.length).toBeGreaterThan(0);
    expect(title).not.toContain("");
  });

  it("is nothing on a large window: the question stays beside the canvas", () => {
    sized(large);
    stage(whole);
    expect(document.querySelector(".lm-lab[data-docked]")).toBeTruthy();
    expect(document.querySelectorAll("[data-cut][hidden]")).toHaveLength(0);
  });

  it("is not the panel while the person answers what she would change, part by part", () => {
    sized(small);
    stage(whole, { stays: true });
    expect(screen.getByRole("button", { name: "the question" })).toBeTruthy();
  });

  it("is the question's panel first, by itself, until the person opens it again", () => {
    sized(small);
    stage(whole);
    expect(screen.queryByRole("button", { name: "the question" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "the pill" }));
    expect(screen.getByRole("button", { name: "the question" })).toBeTruthy();
    // now a card shows what fits, and says how many more it holds
    const cards = [...document.querySelectorAll<HTMLElement>(".lm-lab-card")];
    expect(document.querySelectorAll("[data-cut][hidden]").length).toBeGreaterThan(0);
    for (const c of cards) {
      const gone = c.querySelectorAll("[data-cut][hidden]").length;
      const more = c.querySelector<HTMLElement>(".lm-lab-more")!;
      expect(more.hidden).toBe(gone === 0);
      if (gone) expect(more.textContent).toBe(`and ${gone} more`);
      expect(gone).not.toBe(1);
    }
    // what clashes, what just changed and what the question is about stays
    for (const id of whole.asks[0]!.touches) expect(rove(id).closest<HTMLElement>("[data-cut]")!.hidden).toBe(false);
  });

  it("is never a name of an area, with as much as a lab may hold", () => {
    sized(small);
    stage(full(whole), { panel: undefined });
    expect(heads()).toHaveLength(full(whole).areas.length);
    // the arrows pass over what is not shown
    act(() => rove("a_0").focus());
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement!.closest("[hidden]")).toBeNull();
  });
});

describe("drafts, where the room is short", () => {
  const short = { width: 1232, height: 420 };
  const lab: Lab = { ...drafty(whole), clashes: [], asks: [], last: undefined, ideas: [] };
  const state = new Map(lab.points.map((p) => [p.id, p.state]));
  const gone = () => [...document.querySelectorAll<HTMLElement>("[data-cut][hidden]")].map((e) => e.dataset.cut!);
  const more = () => [...document.querySelectorAll<HTMLElement>(".lm-lab-more:not([hidden])")];
  const line = () => screen.getByRole("button", { name: /drafts wait for you/ });

  it("give way before anything the person decided, the oldest first, and each card says how many", () => {
    sized(short);
    stage(lab, { panel: undefined });
    expect(gone().length).toBeGreaterThan(0);
    expect(new Set(gone().map((id) => state.get(id)))).toEqual(new Set(["draft"]));
    for (const card of document.querySelectorAll<HTMLElement>("[data-card]")) {
      const drafts = [...card.querySelectorAll<HTMLElement>("[data-cut]")].filter((e) => state.get(e.dataset.cut!) === "draft");
      const hidden = drafts.filter((e) => e.hidden).length;
      // what is left out is the oldest of them, in the order they were drafted
      const order = lab.points.filter((p) => p.area === card.dataset.card && p.state === "draft").map((p) => p.id);
      expect(order.slice(0, hidden).every((id) => card.querySelector<HTMLElement>(`[data-cut="${id}"]`)!.hidden)).toBe(true);
      const words = card.querySelector<HTMLElement>(".lm-lab-more")!;
      expect(words.hidden).toBe(!hidden);
      if (hidden) expect(words.textContent).toBe(`and ${hidden} drafts`);
    }
    // the groups keep their names for it
    expect(document.querySelector(".lm-lab-canvas[data-bare]")).toBeNull();
  });

  it("stay where the question can change them, where they clash and when they just came", () => {
    sized(short);
    const old = lab.points.filter((p) => p.state === "draft" && p.area === lab.areas[0]!.id).map((p) => p.id);
    stage({ ...lab, asks: [{ ...whole.asks[0]!, touches: [old[0]!] }], last: { ...first.last!, changed: [{ id: old[1]!, what: "new" }] } }, { panel: undefined });
    expect(gone().length).toBeGreaterThan(0);
    expect(gone()).not.toContain(old[0]);
    expect(gone()).not.toContain(old[1]);
  });

  it("all stand again while the line that counts them is pointed at, and for as long as it is pressed", () => {
    vi.useFakeTimers();
    sized(short);
    stage(lab, { panel: undefined });
    const before = gone();
    const drafts = () => gone().filter((id) => state.get(id) === "draft").length;
    const rest = () => act(() => void vi.advanceTimersByTime(250));
    fireEvent.pointerEnter(line());
    expect(gone()).toEqual(before); // passing over it moves nothing
    rest();
    expect(drafts()).toBe(0);
    fireEvent.pointerLeave(line());
    rest();
    expect(gone()).toEqual(before);
    fireEvent.pointerEnter(line());
    fireEvent.click(line());
    expect(line().getAttribute("aria-pressed")).toBe("true");
    fireEvent.pointerLeave(line());
    rest();
    expect(drafts()).toBe(0);
    // pressed again they go at once, with the pointer still on the line
    fireEvent.pointerEnter(line());
    rest();
    fireEvent.click(line());
    rest();
    expect(line().getAttribute("aria-pressed")).toBe("false");
    expect(gone()).toEqual(before);
    vi.useRealTimers();
  });

  it("asked for, stand before what the person decided, also before what the question can change", () => {
    sized(short);
    const kept = lab.points.filter((p) => p.state === "kept").map((p) => p.id);
    stage({ ...lab, asks: [{ ...whole.asks[0]!, touches: kept }] }, { panel: undefined });
    const waits = () => gone().filter((id) => state.get(id) === "draft").length;
    expect(waits()).toBeGreaterThan(0);
    fireEvent.click(line());
    expect(gone().length).toBeGreaterThan(0);
    expect(waits()).toBe(0);
  });

  it("lit and pressed, leave nothing lit when the last of them is decided", () => {
    const { next } = stage(whole);
    fireEvent.click(screen.getByRole("button", { name: "2 drafts wait for you" }));
    expect(document.querySelector(".lm-lab-canvas[data-lit]")).toBeTruthy();
    next({ ...whole, rev: whole.rev + 1, points: whole.points.map((p) => ({ ...p, state: "kept" })) });
    expect(document.querySelector(".lm-lab-canvas[data-lit]")).toBeNull();
  });

  it("are counted in Arabic in the form its numbers ask for", () => {
    act(() => setLocale("ar"));
    const forms = [2, 3, 10, 11].map((n) => t("lab.more.drafts", { n }));
    expect(new Set([t("lab.more.drafts", { n: 1 }), ...forms]).size).toBe(5);
    expect(forms).toEqual(["ومسودتان", "و3 مسودات", "و10 مسودات", "و11 مسودة"]);
  });

  it("only when the rest alone is too much is a point of the person's counted, with them", () => {
    sized({ width: 900, height: 300 });
    stage(lab, { panel: undefined });
    const kept = gone().filter((id) => state.get(id) === "kept");
    expect(kept.length).toBeGreaterThan(0);
    for (const id of kept) {
      const card = document.querySelector<HTMLElement>(`[data-cut="${id}"]`)!.closest<HTMLElement>("[data-card]")!;
      const shown = [...card.querySelectorAll<HTMLElement>("[data-cut]:not([hidden])")].map((e) => state.get(e.dataset.cut!));
      expect(shown).not.toContain("draft");
    }
    expect(more().some((m) => /^and \d+ more$|^\d+ points$/.test(m.textContent!))).toBe(true);
  });
});

describe("a card's page", () => {
  it("gives up air before any point loses its sentence, drafts or none", () => {
    const ways = AREA_STEPS.map((s) => `${s.said}${s.close ? " close" : ""}`).filter((w, i, all) => w !== all[i - 1]);
    expect(ways).toEqual(["all", "first", "first close", "names", "names close"]);
  });
});

describe("pictures", () => {
  it("are read through the loader and stand without words; one that cannot be read is not shown", async () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => "blob:one"), revokeObjectURL: vi.fn() });
    const picture = vi.fn((ref: { src: string }) => (ref.src.endsWith(String(first.areas[0]!.hue)) ? Promise.resolve(new Blob(["x"])) : Promise.reject(new Error("gone"))));
    await act(async () => void stage(drawn(first), { picture }));
    expect(picture).toHaveBeenCalledTimes(first.areas.length);
    const shown = [...document.querySelectorAll("img")];
    expect(shown.map((i) => [i.alt, i.closest<HTMLElement>("[data-card]")!.dataset.card])).toEqual([["", "a_creatures"]]);
  });
});
