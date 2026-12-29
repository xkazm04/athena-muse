// The picture of how an account was used: what is said under the pointer, and that nothing but that is drawn for it.
import { fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Chart } from "./Chart";
import { hillOf } from "./hill";
import { DAY, type Span } from "./model";

vi.mock("./hill", async (real) => {
  const hill = await real<typeof import("./hill")>();
  return { ...hill, hillOf: vi.fn(hill.hillOf) };
});

const NOW = Date.UTC(2026, 11, 27, 18);
const span = (from: number, now: boolean): Span => ({ from, to: from + 7 * DAY, read: [{ at: from + 3 * DAY, used: 0.3 }, { at: from + 6 * DAY, used: 0.6 }], ahead: [], full: null, now });
const SPANS = [span(NOW - 13 * DAY, false), span(NOW - 6 * DAY, true)];

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(700);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, right: 700, bottom: 300, width: 700, height: 300, x: 0, y: 0, toJSON: () => "" });
});
afterEach(() => void vi.restoreAllMocks());

it.each([false, true])("says what stands under the pointer and works no hill out again for it (read from the right: %s)", (mirror) => {
  const { container } = render(<Chart spans={SPANS} now={NOW} mirror={mirror} half="plan" whole={1} label="Use" top="All" out={false} />);
  const plot = container.querySelector(".lm-monitoring__plot")!;
  const drawn = vi.mocked(hillOf).mock.calls.length;
  expect(plot.querySelectorAll(".lm-monitoring__crest")).toHaveLength(2);
  // fourteen days over 700 px: ten days in is the third day of the second window
  const x = mirror ? 200 : 500;
  // jsdom has no pointer events with a place
  for (const px of [10, 300, x]) fireEvent(plot, new MouseEvent("pointermove", { clientX: px, bubbles: true }));
  expect(plot.querySelector(".lm-monitoring__tip")!.textContent).toContain("70%");
  expect(plot.querySelector(".lm-monitoring__hair")!.getAttribute("x1")).toBe(String(x));
  expect(vi.mocked(hillOf).mock.calls.length).toBe(drawn);
  fireEvent.pointerLeave(plot);
  expect(plot.querySelector(".lm-monitoring__tip, .lm-monitoring__hair")).toBeNull();
});
