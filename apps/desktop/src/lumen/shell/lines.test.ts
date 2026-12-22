import { afterEach, describe, expect, it, vi } from "vitest";
import { fitWholeLines, wholeLines } from "./lines";

describe("whole lines in a box that scrolls", () => {
  it("floors the room to whole lines: the reply at rest at 1366 x 768 shows three, not three and three quarters", () => {
    // the dock above the question box's foot, less the bubble's padding: 68 px for 18 px lines (the parity walk)
    expect(wholeLines(68, 18)).toBe(54);
    expect(wholeLines(72, 18)).toBe(72);
    // the open header island: the bar and the head less 34 px, 14 px type at 1.36
    expect(wholeLines(108, 19.04)).toBeCloseTo(95.2);
  });

  it("keeps one line at least, and a room a hair under a whole line still holds it", () => {
    expect(wholeLines(10, 18)).toBe(18);
    expect(wholeLines(71.6, 18)).toBe(72);
  });

  it("leaves a room it cannot measure as it is", () => {
    expect(wholeLines(68, 0)).toBe(68);
    expect(wholeLines(0, 18)).toBe(0);
    expect(wholeLines(Number.NaN, 18)).toBeNaN();
  });
});

describe("fitting a text to whole lines", () => {
  afterEach(() => vi.restoreAllMocks());

  const styled = (maxBlock: string, lineHeight: string) =>
    vi.spyOn(window, "getComputedStyle").mockReturnValue({
      getPropertyValue: (p: string) => (p === "max-block-size" ? maxBlock : ""),
      maxHeight: maxBlock,
      lineHeight,
    } as unknown as CSSStyleDeclaration);

  it("sets the height its sheet allows, floored to its lines, the same in either reading direction", () => {
    for (const dir of ["ltr", "rtl"]) {
      const p = document.createElement("p");
      p.dir = dir;
      styled("68px", "18px");
      fitWholeLines(p);
      expect(p.style.getPropertyValue("max-block-size")).toBe("54px");
      vi.restoreAllMocks();
    }
  });

  it("measures again from the sheet, not from its own last fit", () => {
    const p = document.createElement("p");
    p.style.setProperty("max-block-size", "54px");
    const seen: string[] = [];
    vi.spyOn(window, "getComputedStyle").mockImplementation((el) => {
      seen.push((el as HTMLElement).style.getPropertyValue("max-block-size"));
      return {
        getPropertyValue: () => "100px",
        maxHeight: "100px",
        lineHeight: "18px",
      } as unknown as CSSStyleDeclaration;
    });
    fitWholeLines(p);
    expect(seen).toEqual([""]);
    expect(p.style.getPropertyValue("max-block-size")).toBe("90px");
  });

  it("leaves a text whose sheet sets no height (or a line height of normal) unbounded", () => {
    const p = document.createElement("p");
    p.style.setProperty("max-block-size", "54px");
    styled("none", "18px");
    fitWholeLines(p);
    expect(p.style.getPropertyValue("max-block-size")).toBe("");
    styled("68px", "normal");
    fitWholeLines(p);
    expect(p.style.getPropertyValue("max-block-size")).toBe("");
  });
});
