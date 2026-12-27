import { describe, expect, it } from "vitest";
import { compose, SPANS, spanFor, spanWidth, stranded, type Room, type Sized } from "./compose";

// the page at 1366 x 768 with the panel small: 1318 px across, 16 px gaps, about 560 px down
const room: Room = { width: 1318, height: 560, gap: 16 };
/** A part `width` across whose card is `tall` px at every span (or one height per span); never drawn
 *  narrower than its width unless the case gives its `min` (the cases of how height is shared keep the
 *  widths they are given). */
const part = (id: string, width: number, tall: number | number[], more: Partial<Sized> = {}): Sized => ({
  id,
  width,
  min: width,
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

  it("packs the rows in reading order, and each row reaches the stage's edge, prose kept at its measure (UI night, critic: the café's 1864 px card around 630 px of text; then z-: staircases and holes)", () => {
    // her rule (a prose measure) and its table, side by side: the prose as wide as it reads, the table to
    // the row's end
    expect(places([part("words", 650, 220, { measure: true }), part("table", 470, 160)])).toEqual([
      ["words", 6, 0, 650],
      ["table", 6, 0, floor(spanWidth(6, room))],
    ]);
    // the third does not fit beside the two: it starts the next row, and takes it
    expect(places([part("a", 650, 100), part("b", 650, 100), part("c", 400, 100)])).toEqual([
      ["a", 6, 0, floor(spanWidth(6, room))],
      ["b", 6, 0, floor(spanWidth(6, room))],
      ["c", 12, 1, 1318],
    ]);
  });

  it("gives a row's leftover to the part that hides rows there, never slack beside a cut", () => {
    // the figure ends early; the list beside it needs 900 px at its own width, 520 widened to nine columns
    const spots = compose([part("figure", 300, 120), part("list", 400, 900, { wide: [900, 900, 700, 520, 400] })], room);
    expect(spots.map((s) => [s.id, s.span, s.width])).toEqual([
      ["figure", 3, floor(spanWidth(3, room))],
      ["list", 9, floor(spanWidth(9, room))],
    ]);
    expect(spots.find((s) => s.id === "list")!.hides).toBe(false); // widened, its lines fit
    // prose keeps its measure: wider, it is no shorter, so its card is not widened
    expect(places([part("words", 650, 900, { measure: true })])).toEqual([["words", 6, 0, 650]]);
    // with nothing cut, the leftover goes to the row's last card, so the row reaches the stage's edge
    expect(places([part("figure", 300, 120), part("list", 400, 200)])).toEqual([
      ["figure", 3, 0, floor(spanWidth(3, room))],
      ["list", 9, 0, floor(spanWidth(9, room))],
    ]);
  });

  it("gives the leftover to the part it shortens by a line or more, else to the row's last card", () => {
    // the seven dinners hide a step at six columns; at nine they are 4 px shorter: the table beside them
    // takes the leftover instead
    const spots = compose([part("dinners", 600, 520, { wide: [520, 520, 520, 520, 516] }), part("table", 300, 120)], { ...room, height: 400 });
    expect(spots.map((s) => [s.id, s.span])).toEqual([
      ["dinners", 6],
      ["table", 6],
    ]);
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
    // two that read at a measure leave the rest of their row the page's ground; the list under them
    // takes its row
    const spots = compose([part("words", 650, 220, { measure: true }), part("note", 400, 160, { measure: true }), part("list", 400, 100)], room);
    expect(spots.map((s) => [s.id, s.row, s.rest])).toEqual([
      ["words", 0, 0],
      ["note", 0, 1318 - (650 + 16 + 400) - 2],
      ["list", 1, 0],
    ]);
  });

  it("beside the docked panel, stands the parts one under another across the width left, prose too, leaving no hole before the panel (UI night, critic: two 460 px cards; z-: the flat's words at 634 px, 300 px empty)", () => {
    const docked: Room = { width: 934, height: 560, gap: 16, docked: true };
    expect(places([part("answer", 620, 150, { measure: true }), part("table", 470, 150), part("list", 900, 150)], docked)).toEqual([
      ["answer", 12, 0, 934],
      ["table", 12, 1, 934],
      ["list", 12, 2, 934],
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

  // the director's look at the z- pass: narrow parts stacked in one column, then cut by height
  const stage: Room = { width: 1318, height: 502, gap: 12 };

  it("hands no height to a part that shows no more for it: the trip's inns leave it to what is to be booked", () => {
    const spots = compose(
      [part("route", 1318, 163, { floor: 163, least: 163 }), part("inns", 1318, 300, { floor: 300, least: 92 }), part("book", 1318, 330, { floor: 150, least: 92 })],
      { ...room, height: 454, gap: 13 },
    );
    expect(spots.map((s) => [s.id, s.height])).toEqual([
      ["route", 163],
      ["inns", 92],
      ["book", 173],
    ]);
  });

  it("puts parts whose widths fit side by side in one row: the flat's table beside her words, not under its estimate", () => {
    const words = part("words", 642, [400, 330, 250, 190, 180], { floor: 120, least: 90 });
    const estimate = part("estimate", 750, [260, 220, 180, 150, 150], { floor: 150, least: 90 });
    const table = part("table", 560, [520, 420, 330, 300, 300], { floor: 110, least: 90 });
    const spots = compose([words, estimate, table], stage);
    const row = (id: string) => spots.find((s) => s.id === id)!.row;
    expect(row("words")).toBe(row("table"));
    expect(spots.some((s) => s.hides)).toBe(false);
    expect(stranded(spots, stage)).toBe(false);
    // the page draws them row by row
    expect(spots.map((s) => s.row)).toEqual([...spots.map((s) => s.row)].sort((a, b) => a - b));
  });

  it("stands a short table beside a wide one rather than strand its rows: the literature review's sources, as measured", () => {
    // the z- pass at 1366 x 768: stacked, the sources showed 1 row and "6 more" with the right third empty
    const evidence = part("evidence", 1318, [1113, 1019, 628, 478, 383], { min: 403, floor: 152, least: 92 });
    const sources = part("sources", 972, [826, 599, 430, 392, 298], { min: 270, floor: 152, least: 92 });
    const spots = compose([evidence, sources], stage);
    expect(stranded(spots, stage)).toBe(false);
    expect(spots.map((s) => [s.id, s.row, s.hides])).toEqual([
      ["evidence", 0, false],
      ["sources", 0, true],
    ]);
    // the sources keep the page's height, not a head and one row
    expect(spots.find((s) => s.id === "sources")!.height).toBe(502);
  });

  it("narrows a part to share a row only when that hides less: nothing hidden, each keeps its own width", () => {
    const spots = compose([part("a", 1318, 200, { min: 300 }), part("b", 600, 200, { min: 300, measure: true })], stage);
    expect(spots.map((s) => [s.id, s.row, s.width])).toEqual([
      ["a", 0, 1318],
      ["b", 1, 600],
    ]);
  });

  it("beside the docked panel, widens a list that reads across into the width left, and the graphic over it gives way: the wedding's eleven steps", () => {
    const docked: Room = { width: 934, height: 502, gap: 12, docked: true };
    const collage = part("collage", 934, 300, { fills: true, floor: 150, least: 90 });
    const steps = part("steps", 560, 620, { wide: [620, 620, 620, 620, 260], floor: 90, least: 80 });
    const spots = compose([collage, steps], docked);
    const s = spots.find((x) => x.id === "steps")!;
    expect([s.width, s.hides]).toEqual([934, false]);
    expect(stranded(spots, docked)).toBe(false);
  });

  it("knows a stranded line: \"N more\" while a row leaves more than a quarter of the stage empty", () => {
    const at = (id: string, row: number, width: number, hides: boolean) => ({ id, span: 12, row, width, height: 100, hides, rest: 0 });
    expect(stranded([at("a", 0, 1318, false), at("b", 1, 900, true)], stage)).toBe(true);
    expect(stranded([at("a", 0, 1318, false), at("b", 1, 1100, true)], stage)).toBe(false);
    expect(stranded([at("a", 0, 600, false)], stage)).toBe(false); // nothing cut: the ground is the page's
  });

  it("answers nothing for nothing", () => {
    expect(compose([], room)).toEqual([]);
  });
  it("stands an upright timeline beside its neighbour, not alone across the stage, when that hides no more (UI night, zm2-mort-small: the dated steps under the board)", () => {
    // a board that reflows into any width, short across the stage and taller at half of it; six dated steps
    const board = part("board", 1318, [520, 420, 300, 200, 110], { fills: true, min: 0 });
    const steps = part("steps", 560, 190, { upright: true, min: 300 });
    const rows = compose([board, steps], stage).map((s) => s.row);
    expect(rows).toEqual([0, 0]);
  });
});
