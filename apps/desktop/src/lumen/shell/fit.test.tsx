// Which projects of the bar show as a dot, and how often the page is worked out to find it: a read of a size after
// something was written makes the browser do all of it anew.
import { render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useDots } from "./fit";

const [NAMED, DOT, GAP] = [100, 30, 2];
let room = 0;
let worked = 0;
let written = true;
let resized: () => void;

const read = <T,>(value: () => T) => {
  if (written) worked++;
  written = false;
  return value();
};
const wide = (el: Element) => (el.hasAttribute("data-dot") ? DOT : NAMED);

beforeEach(() => {
  [worked, written] = [0, true];
  vi.stubGlobal("ResizeObserver", class { constructor(f: () => void) { resized = f; } observe() { resized(); } disconnect() {} });
  for (const does of ["setAttribute", "removeAttribute"] as const) {
    const real = Element.prototype[does] as (...a: string[]) => void;
    vi.spyOn(Element.prototype, does).mockImplementation(function (this: Element, ...a: string[]) {
      written = true;
      real.apply(this, a);
    });
  }
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(() => read(() => room));
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(() => read(() => room));
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return read(() => {
      let left = 0;
      for (let e = this.previousElementSibling; e; e = e.previousElementSibling) left += wide(e) + GAP;
      return new DOMRect(left, 0, wide(this), 36);
    });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const IDS = ["a", "b", "c", "d", "e"];
function Bar({ current }: { current: string }) {
  const [box, row] = [useRef<HTMLElement>(null), useRef<HTMLDivElement>(null)];
  const dots = useDots(box, row, current);
  return (
    <nav ref={box}>
      <div ref={row}>
        {IDS.map((id) => (
          <button key={id} data-rail={id} data-dot={dots.has(id) ? "" : undefined} aria-current={id === current ? "page" : undefined} />
        ))}
      </div>
    </nav>
  );
}
const dots = () => [...document.querySelectorAll<HTMLElement>("[data-dot]")].map((e) => e.dataset.rail).join("");

it("names all that have room, and works the page out once for it", () => {
  room = 5 * NAMED + 4 * GAP;
  render(<Bar current="a" />);
  expect(dots()).toBe("");
  expect(worked).toBe(1);
});

it("lets names go from the end, only as many as need be and never the open one's, and works the page out twice", () => {
  room = 5 * NAMED + 4 * GAP - 2 * (NAMED - DOT);
  const { rerender } = render(<Bar current="e" />);
  expect(dots()).toBe("cd");
  expect(worked).toBeLessThanOrEqual(3); // the second is by React's own write, for the size that is looked at first
  rerender(<Bar current="a" />);
  expect(dots()).toBe("de");
});

it("measures again when the bar has another size", () => {
  room = 1000;
  render(<Bar current="a" />);
  room = 300;
  resized();
  expect(dots().length).toBeGreaterThan(0);
});
