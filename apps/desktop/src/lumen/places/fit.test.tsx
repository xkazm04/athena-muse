// The list that shows what fits its panel: the count at its foot is of everything not shown, the items it
// was never given included. jsdom lays nothing out, so each row's place is given here.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Fit, useDrawn } from "./parts";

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

it("draws of a long list what its panel may hold, and counts all the rest", () => {
  list(3000);
  expect(screen.getAllByText("row").length).toBeLessThan(40);
  expect(screen.getByText("and 2,997 more")).toBeTruthy();
});

it("draws more of them while all that are drawn fit", () => {
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(ROW * 70);
  list(100);
  expect(screen.getAllByText("row").filter((el) => !el.hidden)).toHaveLength(69); // the count takes a line
  expect(screen.getByText("and 31 more")).toBeTruthy();
});

describe("a long list drawn part by part", () => {
  function Long({ n, of = "all" }: { n: number; of?: string }) {
    const [drawn, foot] = useDrawn(n, of, 10);
    return (
      <div className="lm-canvas">
        {Array.from({ length: drawn }, (_, i) => (
          <p key={i}>row</p>
        ))}
        {foot}
      </div>
    );
  }
  let near: () => void = () => undefined;
  beforeEach(() => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(seen: (e: { isIntersecting: boolean }[]) => void) {
          near = () => seen([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect() {}
      },
    );
  });

  it("draws the next part as its end comes near, and on the button, until all are drawn", () => {
    render(<Long n={25} />);
    expect(screen.getAllByText("row")).toHaveLength(10);
    act(() => near());
    expect(screen.getAllByText("row")).toHaveLength(20);
    fireEvent.click(screen.getByRole("button", { name: "and 5 more" }));
    expect(screen.getAllByText("row")).toHaveLength(25);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("starts again from the first part for another list", () => {
    const { rerender } = render(<Long n={25} />);
    act(() => near());
    rerender(<Long n={25} of="found:tax" />);
    expect(screen.getAllByText("row")).toHaveLength(10);
  });
});
