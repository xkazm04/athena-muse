import { afterEach, describe, expect, it, vi } from "vitest";
import { fitWholeLines, wholeHeight, wholeLines } from "./lines";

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

describe("whole lines measured from the lines themselves", () => {
  // 14 px type at 1.36: each line's words 17 px tall inside a 19.04 px line
  const lines = (first: number, n: number, lh = 19.04) =>
    Array.from({ length: n }, (_, i) => {
      const top = i === 0 ? 0 : first + (i - 1) * lh;
      const bottom = i === 0 ? first : top + lh;
      return { top: top + 1, bottom: bottom - 1 };
    });

  it("ends the open island before the line it would cut, its smaller first line counted as it is (1280 x 720)", () => {
    // "You: ..." on a 16.8 px line, then her words: 95.2 px of room cut the fifth line of hers by 2 px
    const laid = lines(16.8, 7);
    const h = wholeHeight(95.2, laid);
    expect(h).toBeLessThanOrEqual(95.2);
    expect(laid.every((l) => l.bottom <= h || l.top >= h)).toBe(true);
    expect(laid.filter((l) => l.bottom <= h)).toHaveLength(5);
  });

  it("leaves the room as it is when no line is cut, and keeps the first line however small the room", () => {
    expect(wholeHeight(200, lines(18, 4, 18))).toBe(200);
    expect(wholeHeight(10, lines(18, 4, 18))).toBe(17);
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

  it("reads a long text only as far down as the room asks", () => {
    const p = document.createElement("p");
    for (let n = 0; n < 200; n++) p.append(`Line ${n}`, document.createElement("br"));
    let read = 0;
    const range = {
      node: null as Node | null,
      selectNodeContents(n: Node) {
        this.node = n;
      },
      getClientRects() {
        read += 1;
        const at = Number(this.node!.textContent!.slice(5)) * 18;
        return [{ top: at + 1, bottom: at + 17, height: 16 }];
      },
    };
    vi.spyOn(document, "createRange").mockReturnValue(range as unknown as Range);
    styled("68px", "18px");
    fitWholeLines(p);
    expect(p.style.getPropertyValue("max-block-size")).toMatch(/^5\dpx$/);
    expect(read).toBeLessThan(8);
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
