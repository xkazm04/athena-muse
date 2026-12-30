import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { tidy } from "../../../../../testing/tidy";
import type { AbovePlace, AboveProps, Impact } from "../../design";
import { Above } from "./Above";
import { w } from "./words";

tidy();
beforeEach(() => {
  document.documentElement.dataset.motion = "calm";
  vi.stubGlobal("ResizeObserver", class { observe() { } disconnect() { } });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1280);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(414);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const place = (id: string, up: string | null): AbovePlace => ({ id, up, name: id, text: "", state: "kept" });
const leaves = ["Dock", "Barge", "Pier", "Crane"];
const proposal: Impact = {
  id: "proposal", said: "Raise the tide.", says: "The port would flood.", ask: "Raise the quay?",
  hits: leaves.map(id => ({ id, how: "clash", why: id + " would be submerged." })),
  added: [place("Sluice", "Port"), place("Gate", "Sluice")],
};
function setup(impact: Impact | null = proposal) {
  const props: AboveProps = {
    design: { id: "simulated", places: [place("Town", null), place("Port", "Town"), ...leaves.map(k => place(k, "Port"))], hues: {}, ties: [] },
    at: "Town", lit: [], impact, insets: { top: 6, right: 0, bottom: 46, left: 0 },
    onGo: vi.fn(), onAbout: vi.fn(), onAnswer: vi.fn(), onTake: vi.fn(), onLeave: vi.fn(),
  };
  render(<Above {...props} />);
  return props;
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it("keeps the same next button for four clashes and sends only the exclusions", () => {
  const actions = setup();
  const next = screen.getByRole("button", { name: w.review("clash") });
  for (const id of leaves) {
    fireEvent.click(next);
    expect(screen.getByRole("heading").textContent).toBe(id);
    if (id === leaves[1]) click(w.omit);
  }
  fireEvent.click(next);
  click(w.answer);
  expect(actions.onAnswer).toHaveBeenCalledOnce();
  click(w.take(1));
  expect(actions.onTake).toHaveBeenCalledWith([leaves[1]]);
  expect(actions.onGo).not.toHaveBeenCalled();
});

it("reaches the new branch and returns to the decision with keys", () => {
  const actions = setup();
  const key = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
  key("ArrowUp");
  expect(screen.getByRole("heading").textContent).toBe("Sluice");
  click(w.omit);
  click(w.ask);
  expect(actions.onAbout).toHaveBeenCalledWith(["Sluice"]);
  click(w.decide);
  expect(screen.getByRole("button", { name: w.take(2) })).toBeTruthy();
  key("Escape");
  expect(screen.getByRole("heading").textContent).toBe("Sluice");
  click(w.decide);
  click(w.leave);
  expect(actions.onLeave).toHaveBeenCalledOnce();
  expect(actions.onTake).not.toHaveBeenCalled();
});

it("pressing an area stays in the tree and Escape comes back", () => {
  const actions = setup(null);
  click("Port");
  expect(document.activeElement).toBe(screen.getByRole("application"));
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(screen.getByRole("button", { name: "Port" })).toBeTruthy();
  expect(actions.onGo).not.toHaveBeenCalled();
});
