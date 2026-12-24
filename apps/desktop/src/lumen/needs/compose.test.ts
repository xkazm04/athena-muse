import { describe, expect, it } from "vitest";
import { compose, SPANS, spanFor, spanWidth, type Room, type Sized } from "./compose";

// the page at 1366 x 768 with the panel small: 1318 px across, 16 px gaps, about 560 px down
const room: Room = { width: 1318, height: 560, gap: 16 };
/** A part `width` across whose card is `tall` px at every span (or one height per span). */
const part = (id: string, width: number, tall: number | number[], more: Partial<Sized> = {}): Sized => ({
  id,
  width,
  heights: Array.isArray(tall) ? tall : SPANS.map(() => tall),
  floor: 80,
  ...more,
});
const places = (parts: Sized[], r: Room = room) => compose(parts, r).map(({ id, span, row, width }) => [id, span, row, width]);
const floor = Math.floor;

describe("the page's layout rule", () => {
  it("takes for each part the smallest span that holds its width", () => {
    expect(Math.round(spanWidth(4, room))).toBe(429);
    expect(spanFor(300, room)).toBe(3);
    expect(spanFor(429, room)).toBe(4);
    expect(spanFor(500, room)).toBe(6);
    expect(spanFor(2000, room)).toBe(12);
    expect(spanFor(0, room)).toBe(12); // not measured: the row
  });

  it("packs the rows in reading order, and no card is wider than its content (UI night, critic: the café's 1864 px card around 630 px of text)", () => {
    // her rule (a prose measure) and its table, side by side, each as wide as it reads
    expect(places([part("words", 650, 220), part("table", 470, 160)])).toEqual([
      ["words", 6, 0, 650],
      ["table", 6, 0, 470],
    ]);
    // the third does not fit beside the two: it starts the next row
    expect(places([part("a", 650, 100), part("b", 650, 100), part("c", 400, 100)])).toEqual([
      ["a", 6, 0, 650],
      ["b", 6, 0, 650],
      ["c", 4, 1, 400],
    ]);
  });

  it("gives a row's leftover to the part that hides rows there, never slack beside a cut", () => {
    // the figure ends early; the list beside it needs 900 px at its own width, 520 widened to nine columns
    const spots = compose([part("figure", 300, 120), part("list", 400, 900, { wide: [900, 900, 700, 520, 400] })], room);
    expect(spots.map((s) => [s.id, s.span, s.width])).toEqual([
      ["figure", 3, 300],
      ["list", 9, floor(spanWidth(9, room))],
    ]);
    expect(spots.find((s) => s.id === "list")!.hides).toBe(false); // widened, its lines fit
    // prose keeps its measure: wider, it is no shorter, so its card is not widened
    expect(places([part("words", 650, 900)])).toEqual([["words", 6, 0, 650]]);
    // with nothing cut, the leftover stays the page's ground
    expect(places([part("figure", 300, 120), part("list", 400, 200)])).toEqual([
      ["figure", 3, 0, 300],
      ["list", 4, 0, 400],
    ]);
  });

  it("widens a card only when that saves it a line or more", () => {
    // the seven dinners hide a step at eight columns; at twelve they are 4 px shorter: not widened
    const spots = compose([part("dinners", 600, 520, { wide: [520, 520, 520, 520, 516] })], { ...room, height: 400 });
    expect(spots.map((s) => [s.span, s.width])).toEqual([[6, 600]]);
  });

  it("gives a short card beside a tall one its own height, not the row's", () => {
    const spots = compose([part("table", 426, 214), part("list", 607, 410)], room);
    expect(spots.map((s) => [s.id, s.height, s.hides])).toEqual([
      ["table", 214, false],
      ["list", 410, false],
    ]);
  });

  it("lets a graphic that reflows take its row's leftover", () => {
    expect(places([part("board", 700, 200, { fills: true }), part("table", 300, 200)])[0]).toEqual(["board", 9, 0, floor(spanWidth(9, room))]);
  });

  it("packs the cards from the row's start: the row's last card says what is left of it, so the next row starts under it", () => {
    const spots = compose([part("words", 650, 220), part("table", 470, 160), part("list", 400, 100)], room);
    expect(spots.map((s) => [s.id, s.row, s.rest])).toEqual([
      ["words", 0, 0],
      ["table", 0, 1318 - (650 + 16 + 470) - 2],
      ["list", 1, 1318 - 400 - 2],
    ]);
  });

  it("beside the docked panel, stands the parts one under another at the width left, each as wide as it reads (UI night, critic: two 460 px cards)", () => {
    const docked: Room = { width: 934, height: 560, gap: 16, docked: true };
    expect(places([part("answer", 620, 150), part("table", 470, 150), part("list", 900, 150)], docked)).toEqual([
      ["answer", 12, 0, 620],
      ["table", 12, 1, 470],
      ["list", 12, 2, 900],
    ]);
  });

  it("shares the page's height by need: all of it when it fits, else each row its floor and the rest in reading order", () => {
    const fits = compose([part("a", 1318, 200), part("b", 1318, 300)], room);
    expect(fits.map((s) => [s.height, s.hides])).toEqual([
      [200, false],
      [300, false],
    ]);
    // 200 + 300 + 300 in 560: the floors (80 each) first, then the answer, first, keeps its lines
    const tight = compose([part("a", 1318, 200), part("b", 1318, 300), part("c", 1318, 300)], room);
    expect(tight.map((s) => [s.id, s.height, s.hides])).toEqual([
      ["a", 200, false],
      ["b", 248, true],
      ["c", 80, true],
    ]);
  });

  it("when the floors alone overflow the page, gives way from the last part, whole, down to its head and \"N more\" (UI night: the literature review's evidence table under the page's foot)", () => {
    const tight = compose([part("words", 1318, 237, { floor: 237 }), part("board", 1318, 400, { floor: 200, least: 100 }), part("table", 1318, 300, { floor: 152, least: 90 })], { ...room, height: 502, gap: 12 });
    expect(tight.map((s) => [s.id, s.height])).toEqual([
      ["words", 237],
      ["board", 151],
      ["table", 90],
    ]);
    // never between its least and its floor: the six months' steps across the page keep all 189 px, the
    // table under them goes to its head, and the board takes what is left
    const span = compose([part("board", 1318, 337, { floor: 160, least: 92 }), part("steps", 1318, 189, { floor: 189, least: 92 }), part("table", 1318, 240, { floor: 152, least: 92 })], { ...room, height: 502, gap: 12 });
    expect(span.map((s) => [s.id, s.height])).toEqual([
      ["board", 197],
      ["steps", 189],
      ["table", 92],
    ]);
  });

  it("answers nothing for nothing", () => {
    expect(compose([], room)).toEqual([]);
  });
});
