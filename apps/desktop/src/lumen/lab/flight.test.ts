// A name under way is scaled, and measured then it is too small: what still glides is landed before the canvas
// is measured again (flight.ts, ADR NEXT-a).
import { describe, expect, it, vi } from "vitest";
import { land } from "./flight";

describe("what still glides", () => {
  it("is ended where it was going to, and nothing else on the page is", () => {
    const [own, other] = [{ id: "lm-lab", cancel: vi.fn() }, { id: "", cancel: vi.fn() }];
    const host = Object.assign(document.createElement("div"), { getAnimations: () => [own, other] });
    land(host as unknown as HTMLElement);
    expect(own.cancel).toHaveBeenCalledTimes(1);
    expect(other.cancel).not.toHaveBeenCalled();
  });
  it("is nothing where a page cannot say", () => {
    const host = Object.assign(document.createElement("div"), { getAnimations: undefined });
    expect(() => land(host as unknown as HTMLElement)).not.toThrow();
  });
});
