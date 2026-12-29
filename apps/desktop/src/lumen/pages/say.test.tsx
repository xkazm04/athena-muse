// Under a page: the two buttons beside the box, her answer, what waits for a yes, and what an entry changes elsewhere.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api";
import type { PageCarried, PageProposal, PageSaid, PageView } from "../../lib/contract";
import { DaemonError } from "../../lib/daemon";
import { setLocale } from "../locale/t";
import { useDrafts } from "../shell/drafts";
import { useStageHooks } from "../shell/state";
import { Say, type SayProps } from "./Say";

const view: PageView = { space_id: "sp_1", state: "in_use", own: { rev: 1, language: "en", kinds: [], values: [], figures: [], lists: [] }, figures: [], lists: [], passed: [] };
const onView = vi.fn(), onChanged = vi.fn(), onTake = vi.fn(async () => undefined), onUndo = vi.fn();
const Box = () => <>{useStageHooks((s) => s.beside)}</>;
const draw = (more: Partial<SayProps> = {}) => (
  <>
    <Say space="sp_1" view={view} onView={onView} onChanged={onChanged} onTake={onTake} onUndo={onUndo} {...more} />
    <Box />
  </>
);

const said = (more: Partial<PageSaid> = {}): PageSaid => ({ what: "told", say: "Ben has paid.", rows: [], figures: [], lists: [], touched: [], removed: [], stands: [], offers: [], ...more });
/** The box sends the words; answers what the box does then. */
const type = async (words: string) => {
  let took: unknown;
  await act(async () => void (took = await useStageHooks.getState().ask!(words, [])));
  return took;
};

beforeEach(() => {
  setLocale("en");
  localStorage.clear();
  for (const f of [onView, onChanged, onTake, onUndo]) f.mockClear();
});
afterEach(() => (cleanup(), vi.restoreAllMocks()));

describe("asking first or changing directly", () => {
  it("is two buttons at the box, one of them pressed, and is kept for this page", async () => {
    const asks = { ...view, change_mode: "ask" as const };
    vi.spyOn(api, "changePageMode").mockResolvedValue(asks);
    const { rerender } = render(draw());
    expect(screen.getByRole("button", { name: "Change it directly" }).getAttribute("aria-pressed")).toBe("true");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Ask me first" })));
    expect(api.changePageMode).toHaveBeenCalledWith("sp_1", "ask");
    expect(onView).toHaveBeenLastCalledWith(asks);
    rerender(draw({ view: asks }));
    expect(screen.getByRole("button", { name: "Ask me first" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/Nothing changes until you take it/)).toBeTruthy();
  });
});

describe("a sentence under the page", () => {
  const own: PageView["own"] = { ...view.own, values: [{ key: "price", label: "price", type: "money", unit: "EUR" }], figures: [{ key: "left", label: "left", says: "What is left.", unit: "EUR", rule: { value: "price" } }] };
  it("is told, stands on the page and has one Undo", async () => {
    vi.spyOn(api, "sayOnPage").mockResolvedValue(said({ say: "{left} is left at {value:price}.", change: 9, values: { price: 40 }, figures: [{ id: "left", key: "left", value: 1200.5, missing: 0, assumed: 0, records: [] }] }));
    render(draw({ view: { ...view, own }, about: ["exam:law"] }));
    expect(await type("Ben has paid")).toBe(true);
    expect(api.sayOnPage).toHaveBeenCalledWith("sp_1", "Ben has paid", ["exam:law"]);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("status").some((s) => s.textContent === "€1,200.50 is left at €40.")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledWith(9);
  });
  it("puts its answer right when the page does not show what it said", async () => {
    vi.spyOn(api, "sayOnPage").mockResolvedValue(said({ what: "wished", say: "Every wage stands at the top.", page: 2 }));
    const { rerender } = render(draw({ view: { ...view, own } }));
    await type("The wages, please");
    const there = { ...view, own, version: { n: 2 }, run: { id: "r", step: "done", absent: ["Still owed: Hana"] } } as unknown as PageView;
    rerender(draw({ view: there }));
    expect(screen.getAllByRole("status").some((s) => s.textContent === "Every wage stands at the top. I said this stands on the page, and it does not: Still owed: Hana.")).toBe(true);
  });
  it("lays out the letter that was asked for, with a gap that says what is missing", async () => {
    vi.spyOn(api, "sayOnPage").mockResolvedValue(said({ what: "asked", say: "The day is missing.", letter: { to: "Dana", words: "Dear Dana,\ncome on [[the day of the fitting]], please." } }));
    render(draw({ view: { ...view, own } }));
    await type("Write to Dana");
    const letter = screen.getByRole("group", { name: "A letter to Dana" });
    expect(letter.querySelector("mark")?.textContent).toBe("____ (the day of the fitting)");
    expect(letter.textContent).toContain("Still missing in it: the day of the fitting.");
    const copied = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText: copied } }));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Copy the letter" })));
    expect(copied).toHaveBeenCalledWith("Dear Dana,\ncome on ____, please.");
    vi.unstubAllGlobals();
  });
  it("says a sum in the currency it has from now on", async () => {
    vi.spyOn(api, "sayOnPage").mockResolvedValue(said({ say: "At most {value:price}.", change: 9, stands: ["price"], values: { price: 40 } }));
    vi.spyOn(api, "spacePage").mockResolvedValue({ ...view, own: { ...own, values: [{ key: "price", label: "price", type: "money", unit: "GBP" }] } });
    render(draw({ view: { ...view, own } }));
    await type("In pounds");
    expect(screen.getAllByRole("status").some((s) => s.textContent === "At most £40.")).toBe(true);
  });
  it("goes to her conversation with the same words when it belongs there, and back into the box when it cannot be done", async () => {
    const answers = vi.spyOn(api, "sayOnPage").mockResolvedValueOnce(said({ what: "elsewhere", say: "That is for our conversation." }));
    render(draw());
    expect(await type("Remind me at seven")).toBe(false);
    answers.mockResolvedValueOnce(said({ what: "not_done", say: "Nothing rings while the window is closed." }));
    expect(await type("Ring at seven")).toBe("back");
    expect(screen.getByText("Nothing rings while the window is closed.")).toBeTruthy();
    answers.mockRejectedValueOnce(new DaemonError(503, "engine_unavailable", "The plan's limit is reached until 14:00."));
    expect(await type("Ben has paid")).toBe("back");
    expect(screen.getByText("The plan's limit is reached until 14:00.")).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
  });
  it("one at a time: the next waits in the box", async () => {
    let end: (said: PageSaid) => void = () => undefined;
    vi.spyOn(api, "sayOnPage").mockReturnValue(new Promise((done) => (end = done)));
    render(draw());
    const ask = useStageHooks.getState().ask!;
    let first: unknown;
    act(() => void (first = ask("one", [])));
    expect(await ask("two", [])).toBe("back");
    await act(async () => (end(said()), void (await first)));
    expect(api.sayOnPage).toHaveBeenCalledTimes(1);
  });
  it("has what she advises ready to press, and asks once more where it keeps somebody safe", async () => {
    const offer = { label: "Ben, must not eat: nothing", rows: [{ kind: "person", key: "ben", fields: { nuts: "nothing" } }] };
    vi.spyOn(api, "sayOnPage").mockResolvedValue(said({ what: "asked", say: "That is for you.", offers: [offer] }));
    onTake.mockRejectedValueOnce(new DaemonError(409, "bad_request", "It keeps somebody safe.", { code: "own.act.sure", values: { name: "must not eat" } }));
    render(draw());
    await type("Ben may eat nuts");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: offer.label })));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Yes, change it" })));
    expect(onTake.mock.calls).toEqual([[offer, false], [offer, true]]);
  });
});

describe("what she would change", () => {
  const proposal: PageProposal = {
    id: "prp_1", day: "2027-01-11", words: "Clara fetches the chairs", say: "I would note two things.",
    parts: [
      { id: "p1", does: "new", of: "person:clara", name: "Clara", fields: [{ label: "name", type: "words", after: "Clara" }] },
      { id: "p2", does: "change", of: "step:chairs", name: "Borrow chairs", needs: ["p1"], fields: [{ label: "day", type: "day", before: "2027-02-18", after: "2027-02-19", draft: true }] },
    ],
  };
  it("stands in parts, each taken or left, and nothing is on the page before", async () => {
    vi.spyOn(api, "answerPageProposal").mockResolvedValueOnce(said({ change: 4, proposal: { ...proposal, parts: [proposal.parts[0]!] } })).mockResolvedValueOnce(said({ what: "asked" }));
    const { rerender } = render(draw({ view: { ...view, proposal } }));
    expect(screen.getByText("Brings Clara with it")).toBeTruthy();
    expect(screen.getByText(/18/).tagName).toBe("DEL");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Take Borrow chairs" })));
    expect(api.answerPageProposal).toHaveBeenLastCalledWith("sp_1", { id: "prp_1", take: ["p2"], leave: [] });
    expect(onChanged).toHaveBeenCalledTimes(1);
    rerender(draw({ view: { ...view, proposal } }));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Leave all" })));
    expect(api.answerPageProposal).toHaveBeenLastCalledWith("sp_1", { id: "prp_1", take: [], leave: ["p1", "p2"] });
    expect(onView).toHaveBeenLastCalledWith(expect.not.objectContaining({ proposal: expect.anything() }));
  });
});

describe("an entry", () => {
  const carried = (more: Partial<PageCarried> = {}): PageCarried => ({ rows: [], removed: [], figures: [], lists: [], passed: [], ...more });
  const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("is carried on once they have stopped, with the ones before it, and one line says so with its Undo", async () => {
    const carry = vi.spyOn(api, "carryOnPage").mockResolvedValue(carried({ change: 6, say: "I also moved the advice day." }));
    const at = { view: { ...view, carry_ms: 2500 } };
    const { rerender } = render(draw(at));
    rerender(draw({ ...at, entered: 4 }));
    await later(2000);
    rerender(draw({ ...at, entered: 5 }));
    await later(2000);
    fireEvent.keyDown(window, { key: "a" }); // somebody types
    await later(2000);
    expect(carry).not.toHaveBeenCalled();
    await later(600);
    expect(carry).toHaveBeenCalledExactlyOnceWith("sp_1", [4, 5]);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(screen.getByText("I also moved the advice day.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledWith(6);
  });
  it("carried on while she reads the next words is no answer to them: it stands beside", async () => {
    let carries: (c: PageCarried) => void = () => {}, answers: (s: PageSaid) => void = () => {};
    vi.spyOn(api, "carryOnPage").mockReturnValue(new Promise((done) => void (carries = done)));
    vi.spyOn(api, "sayOnPage").mockReturnValue(new Promise((done) => void (answers = done)));
    const at = { view: { ...view, carry_ms: 2500 } };
    const { rerender } = render(draw(at));
    rerender(draw({ ...at, entered: 4 }));
    await later(2600);
    const asks = useStageHooks.getState().ask!("What is left before Friday?", []);
    await later(10);
    const more = carried({ change: 6, say: "I also moved the advice day." });
    await act(async () => carries(more));
    expect(onChanged).toHaveBeenLastCalledWith(more, "I also moved the advice day.");
    expect(screen.queryByText("I also moved the advice day.")).toBeNull();
    await act(async () => (answers(said({ what: "asked", say: "The form is left." })), void (await asks)));
    expect(screen.getByText("The form is left.")).toBeTruthy();
  });
  it("that was taken back, or switched off, is not carried on, and what fails says nothing", async () => {
    const carry = vi.spyOn(api, "carryOnPage").mockRejectedValue(new DaemonError(503, "engine_unavailable", "No internet."));
    const at = { view: { ...view, carry_ms: 2500 } };
    const { rerender } = render(draw(at));
    rerender(draw({ ...at, entered: 4 }));
    rerender(draw({ ...at, entered: 4, undone: 4 }));
    await later(5000);
    rerender(draw({ entered: 7 }));
    await later(5000);
    expect(carry).not.toHaveBeenCalled();
    rerender(draw({ ...at, entered: 8 }));
    await later(5000);
    expect(carry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("No internet.")).toBeNull();
  });
});

describe("a wish about the page itself", () => {
  it("is tried first, and its Undo comes with the page", async () => {
    vi.spyOn(api, "sayOnPage").mockResolvedValue(said({ what: "wished", say: "The week stands on top.", page: 2 }));
    const { rerender } = render(draw());
    await type("The week on top");
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(screen.getByText("The week stands on top. The page itself changes in a moment.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    // while something looks half done it does not come up by itself, and one press brings it
    const use = vi.spyOn(api, "usePageVersion").mockResolvedValue(view);
    rerender(draw({ view: { ...view, run: { id: "r", step: "trying", ready: 2 } } }));
    expect(screen.getByText("The week stands on top. The changed page is ready.")).toBeTruthy();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Show it" })));
    expect(use).toHaveBeenCalledWith("sp_1", 2);
    rerender(draw({ view: { ...view, version: { n: 2 } as PageView["version"], run: { id: "r", step: "trying", line: 11 } } }));
    expect(screen.getByText("The week stands on top.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledWith(11);
  });
  it("that did not open says so and gives the words back to the box", () => {
    const back = { id: "run_1", words: "The week on top", why: "The changed page did not open as it should, so the page stays as it was." };
    render(draw({ view: { ...view, back } }));
    expect(screen.getByText(back.why)).toBeTruthy();
    expect(useDrafts.getState().texts["sp_1"]).toBe("The week on top");
  });
});
