import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CutText } from "./parts";

/** Heights as a two-line clamp lays them out: the box `box` px tall, its words `words` px. */
function heights(words: number, box: number) {
  const was = {
    scroll: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight"),
    client: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight"),
  };
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => words });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => box });
  return () => {
    if (was.scroll) Object.defineProperty(HTMLElement.prototype, "scrollHeight", was.scroll);
    if (was.client) Object.defineProperty(HTMLElement.prototype, "clientHeight", was.client);
  };
}

afterEach(cleanup);

describe("a text cut short by its box", () => {
  it("keeps its whole as the tooltip (a twin's purpose in a two-line clamp, the twins' overview at 1366 x 768)", () => {
    const restore = heights(60, 40);
    try {
      const { container } = render(<CutText className="lm-tw-card__p" dir="auto" text="I want a twin that writes to Suno creators whose tracks I'd like to license" />);
      const el = container.querySelector(".lm-tw-card__p");
      expect(el?.getAttribute("title")).toBe("I want a twin that writes to Suno creators whose tracks I'd like to license");
      expect(el?.getAttribute("dir")).toBe("auto");
    } finally {
      restore();
    }
  });

  it("read whole, has no tooltip", () => {
    const restore = heights(40, 40);
    try {
      const { container } = render(<CutText className="jr-place__you" text="Your flat" />);
      expect(container.querySelector(".jr-place__you")?.hasAttribute("title")).toBe(false);
    } finally {
      restore();
    }
  });
});
