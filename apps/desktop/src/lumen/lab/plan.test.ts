// The arithmetic of the canvas (plan.ts, text.ts): how many lines a name takes, how high a card stands, how
// cards share a page, and that a larger page never gives smaller letters. Words here are half an em a letter
// wide, so every figure can be counted by hand; scripts/lab_fit.mjs holds the same sums to a real browser.
import { describe, expect, it } from "vitest";
import { cardAt, cardHeight, deal, grouped, inColumns, leadAt, measuresOf, orderHeight, planGrid, planOrder, shares, stepsFor, type CardText } from "./plan";
import { linesOf, piecesOf } from "./text";

const half = (text: string) => text.length / 2;
const text = (words: string) => piecesOf(words, 500, half);
const card = (id: string, points: number, over: Partial<CardText> = {}): CardText => ({
  id,
  name: text(`Area ${id}`),
  groups: [{ name: null, points: Array.from({ length: points }, (_, i) => ({ id: `${id}${i}`, text: text("a name of some words") })) }],
  ideas: [],
  across: false,
  ...over,
});
const none: ReadonlySet<string> = new Set();

describe("the lines of a name", () => {
  it("fill as a browser fills them: a word that does not fit goes on to the next line", () => {
    expect(linesOf(text("one two three"), 10)).toBe(1);
    expect(linesOf(text("one two three"), 4)).toBe(2); // "one two" is 3.5, "three" 2.5
    expect(linesOf(text("one two three"), 2.6)).toBe(3);
  });
  it("break a word longer than a line, and one with a hyphen after it", () => {
    expect(linesOf(text("lighthouses"), 2)).toBe(3);
    expect(piecesOf("ready-made orders", 500, half).map((p) => p.width)).toEqual([3, 2, 3]);
  });
  it("space Latin letters as the sheet asks, and never the joined ones of Arabic", () => {
    expect(piecesOf("abcd", 500, half, 0.1)[0]!.width).toBeCloseTo(2.4);
    expect(piecesOf("نقطة", 500, half, 0.1)[0]!.width).toBe(2);
  });
});

describe("the steps", () => {
  it("give way in their order: letters first, then the air, then ideas are counted, then the groups lose their names", () => {
    const steps = stepsFor(900, 12);
    expect(steps.map((s) => s.k)).toEqual([...steps.map((s) => s.k)].sort((a, b) => b - a));
    expect(steps.slice(-4).map((s) => s.k)).toEqual([1, 1, 1, 1]);
    const [last, named] = [measuresOf(steps.at(-1)!, 12), measuresOf(steps[grouped(steps)]!, 12)];
    expect([named.counted, named.bare, last.counted, last.bare]).toEqual([true, false, true, true]);
  });
  it("begin with the largest letters and the most air, so few cards fill a large window", () => {
    const steps = stepsFor(860, 12);
    const airy = steps.filter((s) => s.air);
    expect(steps.slice(0, airy.length)).toEqual(airy);
    expect(new Set(airy.map((s) => s.k))).toEqual(new Set([2.5]));
    const [first, bare] = [measuresOf(steps[0]!, 12), measuresOf(steps[airy.length]!, 12)];
    expect([first.em, bare.em]).toEqual([30, 30]);
    expect(first.air).toBeGreaterThan(bare.air);
    expect(stepsFor(460, 12)[0]!.k).toBe(1.5); // a low window: 18 px, never 30
  });
  it("lose the air between two points a pixel at a time, never four at once", () => {
    for (const floor of [12, 14]) {
      const steps = stepsFor(860, floor);
      const tight = steps.filter((s) => s.k === 1 && !s.air).map((s) => measuresOf(s, floor)).filter((m) => !m.bare);
      const pitch = tight.map((m) => m.line + m.air);
      for (const [i, p] of pitch.entries()) if (i) expect(pitch[i - 1]! - p).toBeLessThanOrEqual(floor === 12 ? 1 : 2);
      expect(pitch[0]! - pitch.at(-1)!).toBeGreaterThanOrEqual(4);
      const air = tight.map((m) => m.air);
      for (const [i, a] of air.entries()) if (i) expect(air[i - 1]! - a).toBeLessThanOrEqual(1);
    }
  });
  it("leave more under a sentence in Arabic letters, which reach further below their line", () => {
    for (const step of stepsFor(860, 12)) {
      const [latin, arabic] = [measuresOf(step, 12), measuresOf(step, 12, true)];
      expect(arabic.partAfter).toBeGreaterThan(latin.partAfter);
      expect({ ...arabic, partAfter: 0 }).toEqual({ ...latin, partAfter: 0 });
    }
  });
  it("never set letters under the app's smallest, whatever its floor is", () => {
    for (const floor of [12, 14])
      for (const step of stepsFor(300, floor)) {
        const m = measuresOf(step, floor);
        expect(Math.min(m.em, m.title, m.group, m.part)).toBeGreaterThanOrEqual(floor);
      }
  });
});

describe("a card", () => {
  const m = measuresOf({ k: 1, dress: 0 }, 12);
  it("stands lower the wider it is, and lower with every point it does not show", () => {
    const one = card("a", 8);
    const heights = [130, 180, 260, 420].map((w) => cardHeight(one, w, m, none));
    expect(heights).toEqual([...heights].sort((a, b) => b - a));
    expect(cardHeight(one, 180, m, new Set(["a6", "a7"]))).toBeLessThan(cardHeight(one, 180, m, none));
  });
  it("sets its points in columns no lower than an even share of them", () => {
    const blocks = Array.from({ length: 8 }, () => ({ height: 18, before: 5 }));
    expect(inColumns(blocks, 1)).toBe(8 * 18 + 7 * 5);
    expect(inColumns(blocks, 2)).toBe(Math.ceil((8 * 18 + 7 * 5) / 2));
  });
  it("says what its names cost the eye: two lines are one look, a third is much more", () => {
    const of = (chars: number) => cardAt({ ...card("a", 0), name: text("A"), groups: [{ name: null, points: [{ id: "p", text: text(Array.from({ length: chars / 5 }, () => "word").join(" ")) }] }] }, 200, m, none).cost;
    const wide = Math.floor(((200 - 2 * m.padSide - m.dot) / m.em) * 2); // letters in a line
    const [one, two, three] = [1, 2, 3].map((n) => of(Math.floor((wide * n * 0.8) / 5) * 5));
    expect([one, two]).toEqual([0, 1]);
    expect(three!).toBeGreaterThan(3 * two!);
  });
  it("counts ideas where there is no room for them, but never those of no area", () => {
    const tight = measuresOf(stepsFor(300, 12).at(-1)!, 12);
    const ideas = [text("one idea"), text("another idea"), text("a third idea")];
    const own = cardHeight(card("a", 1, { ideas }), 300, tight, none) - cardHeight(card("a", 1), 300, tight, none);
    expect(own).toBe(tight.line + tight.air);
    const lone = card("ideas", 0, { groups: [], ideas, lone: true });
    expect(cardHeight(lone, 300, tight, none)).toBeGreaterThan(cardHeight({ ...lone, lone: false }, 300, tight, none));
  });
});

describe("cards on a page", () => {
  it("are dealt over tracks in their order, the tallest track as short as it can be", () => {
    expect(deal([10, 10, 10, 30], 2, 0)).toEqual([3, 1]);
    expect(deal([30, 10, 10, 10], 2, 0)).toEqual([1, 3]);
    expect(deal([10], 3, 0)).toEqual([1]);
    expect(deal([], 3, 0)).toEqual([]);
  });
  it("share a row by what they hold", () => {
    expect(shares([1, 9], 3)).toEqual([1, 2]);
    expect(shares([5, 5], 2)).toEqual([1, 1]);
  });

  const m = measuresOf({ k: 1, dress: 0 }, 12);
  it("leave no hole in the grid while a count without one fits", () => {
    const six = Array.from({ length: 6 }, (_, i) => card(`${i}`, 4));
    const plan = planGrid(six, 900, 2000, m, none)!;
    expect(6 % plan.tracks[0]!).toBe(0);
    // seven have a hole in any count but one: the last row is shared out by what its cards hold
    const seven = planGrid([...six, card("6", 4)], 900, 500, m, none)!;
    for (const row of seven.rows) expect(row.reduce((a, b) => a + b, 0) + m.gap * (row.length - 1)).toBeCloseTo(900, 0);
  });
  it("stand under the sentence over the whole width, and as many tracks as they had when they stay", () => {
    const page = { columns: [[card("a", 9), card("b", 3)], [card("c", 6)]], parts: [text("one part"), text("and another")], under: [card("u", 6, { across: true })] };
    const plan = planOrder(page, 900, m, none)!;
    expect(plan.widths.reduce((a, b) => a + b, 0) + m.gap).toBeCloseTo(900, 0);
    expect(orderHeight(page, plan, 900, m, (c, w) => cardHeight(c, w, m, none))).toBeLessThanOrEqual(plan.height);
    for (const keep of [[1, 1], [2, 1]]) expect(planOrder(page, 900, m, none, keep)!.tracks).toEqual(keep);
    // the way it chose is no higher than any other
    for (const keep of [[1, 1], [2, 1]]) expect(plan.height).toBeLessThanOrEqual(planOrder(page, 900, m, none, keep)!.height);
  });
  it("give width to the names that need it, once the page is known to stand in its height", () => {
    // three short cards that would stand side by side, and one card of long names at the far end
    const long = card("z", 0, { groups: [{ name: null, points: Array.from({ length: 6 }, (_, i) => ({ id: `z${i}`, text: text("a long name of many words for one point") })) }] });
    const page = { columns: [[card("a", 5), card("b", 5), card("c", 5)], [long]], parts: [text("one part"), text("another")], under: [] };
    const tight = measuresOf(stepsFor(500, 12).at(-1)!, 12);
    const cost = (plan: { widths: number[]; tracks: number[] }) =>
      page.columns.reduce((all, cards, i) => all + cards.reduce((a, c) => a + cardAt(c, (plan.widths[i]! - tight.gap * (plan.tracks[i]! - 1)) / plan.tracks[i]!, tight, none).cost, 0), 0);
    const lowest = planOrder(page, 520, tight, none)!;
    const room = lowest.height + 60;
    const read = planOrder(page, 520, tight, none, undefined, room)!;
    expect(read.height).toBeLessThanOrEqual(room);
    expect(cost(read)).toBeLessThan(cost(lowest));
    expect(read.widths.reduce((a, b) => a + b, 0) + tight.gap).toBeCloseTo(520, 0);
    // with no height to spare the lowest page stands
    expect(planOrder(page, 520, tight, none, undefined, lowest.height - 1)!.height).toBe(lowest.height);
  });
  it("need no more height on a wider page", () => {
    const page = { columns: [[card("a", 9), card("b", 3)], [card("c", 6)], [card("d", 7), card("e", 7)]], parts: [text("one part"), text("and another"), text("and the last")], under: [] };
    const heights = [500, 700, 900, 1200, 1800].map((w) => planOrder(page, w, m, none)!.height);
    expect(heights).toEqual([...heights].sort((a, b) => b - a));
  });
});

describe("the person's sentence over the first cards", () => {
  const m = measuresOf(stepsFor(860, 12)[0]!, 12);
  const said = text("I want to design a game about keepers of lighthouses who collect sea creatures");
  it("is as large as it reads in two lines, and never under its smallest", () => {
    const [wide, narrow] = [leadAt(said, text("Keepers"), 1400, m), leadAt(said, text("Keepers"), 700, m)];
    expect(wide.size).toBe(m.lead);
    expect(narrow.size).toBeLessThan(wide.size);
    expect(narrow.long).toBe(false);
    expect(linesOf(said, 700 / narrow.size)).toBe(2);
  });
  it("gives way to the design's name when it would take more", () => {
    const head = leadAt(said, text("Keepers"), 260, m);
    expect(head.long).toBe(true);
    expect(head.height).toBe(head.line);
  });
});
