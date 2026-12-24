// The list that shows what fits its panel: the count at its foot is of everything not shown, the items it
// was never given included. jsdom lays nothing out, so each row's place is given here.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Fit } from "./parts";

const ROW = 60;
const size = (of: "clientHeight" | "offsetTop" | "offsetHeight", get: (el: HTMLElement) => number) =>
  vi.spyOn(HTMLElement.prototype, of, "get").mockImplementation(function (this: HTMLElement) {
    return get(this);
  });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  size("clientHeight", () => 200);
  size("offsetTop", (el) => [...(el.parentElement?.children ?? [])].indexOf(el) * ROW);
  size("offsetHeight", () => ROW);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const list = (n: number, over?: number) =>
  render(
    <Fit className="x" over={over}>
      {Array.from({ length: n }, (_, i) => (
        <p key={i}>row</p>
      ))}
    </Fit>,
  );

it("counts what does not fit with what it was not given", () => {
  list(6, 2);
  expect(screen.getAllByText("row").filter((el) => !el.hidden)).toHaveLength(3);
  expect(screen.getByText("and 5 more")).toBeTruthy();
});

it("counts what it was not given when every row fits, and nothing when nothing is left out", () => {
  list(2, 4);
  expect(screen.getByText("and 4 more")).toBeTruthy();
  cleanup();
  list(3);
  expect(screen.queryByText(/more/)).toBeNull();
});
