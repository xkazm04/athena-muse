// What the page moves glides there; the lines go while cards are on their way, and stay when only a name moves.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { tidy } from "../../../testing/tidy";
import { useGlide } from "./glide";
import type { Arrangement } from "./look";
import { render } from "@testing-library/react";
import { useRef } from "react";

tidy();
const animate = vi.fn<(name: string, ...how: unknown[]) => { cancel: () => void }>(() => ({ cancel: () => undefined }));
beforeEach(() => void Object.assign(HTMLElement.prototype, { animate: function (this: HTMLElement, ...a: unknown[]) { return animate(this.className, ...a); } }));
afterEach(() => {
  animate.mockClear();
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
});

const standing = (card: number, name: number) =>
  ({ boxes: new Map([["x", { x: card, y: 0, w: 10, h: 10 }]]), areas: new Map([["a", { head: { x: name, y: 0 }, box: { x: 0, y: 0, w: 99, h: 99 }, side: 1 }]]), heart: { x: 0, y: 0, w: 1, h: 1 }, bounds: { x: 0, y: 0, w: 99, h: 99 } }) as unknown as Arrangement;
function Page({ at }: { at: Arrangement }) {
  const root = useRef<HTMLDivElement>(null);
  useGlide(root as never, { current: null }, at, "branches", false);
  return (
    <div ref={root}>
      <div className="lm-cv__world">
        <div className="lines" />
        <div className="card" data-thing="x" />
      </div>
      <div className="name" data-area="a" />
    </div>
  );
}
const went = () => animate.mock.calls.map(([name]) => name);

it("lines stay when only an area's name moves, and go while a card is on its way", () => {
  const page = render(<Page at={standing(0, 0)} />);
  page.rerender(<Page at={standing(0, 40)} />);
  expect(went()).toEqual(["name"]);
  page.rerender(<Page at={standing(40, 40)} />);
  expect(went()).toEqual(["name", "card", "lines"]);
});
