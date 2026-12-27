// @vitest-environment node
import { describe, expect, it } from "vitest";
import { between, busiestOf, type Chain, crestsOf, cutOf, dayAt, type Field, heightsOf, mostIn, rowsIn, spanOf, TALL } from "./ridge";

const field: Field = { left: 60, right: 760, top: 310, bottom: 640 };
const points = (path: string) => [...path.matchAll(/([ML])([\d.-]+) ([\d.-]+)/g)].map(([, move, x, y]) => ({ move, x: +x!, y: +y! }));

describe("the rows of the landscape", () => {
  it("stand from the back to the front, those in front with more room, all of them in the field", () => {
    const rows = rowsIn(9, field);
    expect(rows).toHaveLength(9);
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i]!.y).toBeGreaterThan(rows[i - 1]!.y);
      expect(rows[i]!.room).toBeGreaterThan(rows[i - 1]!.room);
    }
    expect(rows[0]!.y - rows[0]!.room).toBeGreaterThanOrEqual(field.top - 1e-6);
    expect(rows[8]!.y).toBeLessThanOrEqual(field.bottom + 1e-6);
    expect(rowsIn(0, field)).toEqual([]);
  });

  it("does not grow without end when there are few", () => {
    expect(rowsIn(1, field)[0]!.room).toBeLessThanOrEqual(84);
    expect(rowsIn(2, field)[1]!.room).toBeLessThanOrEqual(84);
  });

  it("are only as many as can be told apart", () => {
    expect(mostIn(field)).toBeGreaterThanOrEqual(8);
    expect(mostIn({ ...field, bottom: field.top + 90 })).toBeLessThanOrEqual(4);
    expect(mostIn({ ...field, bottom: field.top + 10 })).toBe(1);
    for (const bottom of [420, 520, 640, 900]) for (const { room } of rowsIn(mostIn({ ...field, bottom }), { ...field, bottom })) expect(room).toBeGreaterThan(15);
  });
});

describe("the days of a project", () => {
  it("shows at least two weeks, at most what is told, and else as much as there was", () => {
    expect([0, 5, 11, 40, 900].map((ago) => spanOf(ago, 84))).toEqual([14, 14, 14, 43, 84]);
  });

  it("stands highest on its busiest day, today last, and a day beside it is touched", () => {
    const high = heightsOf([[0, 6], [5, 20], [30, 9]], 14, 20);
    expect(high).toHaveLength(14);
    expect(high.indexOf(Math.max(...high))).toBe(14 - 1 - 5);
    expect(high[13]).toBeGreaterThan(0.15);
    expect(high[7]).toBeGreaterThan(0);
    expect(high[2]).toBe(0);
    expect(Math.max(...high)).toBeLessThanOrEqual(1);
  });

  it("makes no mountain of one thing on one day", () => {
    expect(busiestOf([[[0, 1]], []])).toBe(6);
    expect(busiestOf([[[0, 1], [3, 44]], [[2, 7]]])).toBe(44);
    expect(Math.max(...heightsOf([[0, 1]], 14, busiestOf([[[0, 1]]])))).toBeLessThan(0.2);
  });

  it("goes smoothly from day to day and never under the ground", () => {
    const high = [0, 0, 1, 0, 0, 0.4, 0];
    for (let i = 0; i < high.length; i++) expect(between(high, i)).toBeCloseTo(high[i]!);
    for (let t = 0; t <= 6; t += 0.05) expect(between(high, t)).toBeGreaterThanOrEqual(0);
    expect(dayAt(field, 0, 14)).toBe(60);
    expect(dayAt(field, 13, 14)).toBe(760);
  });
});

describe("what is seen of the hills", () => {
  const [back, front] = rowsIn(2, field) as [{ y: number; room: number }, { y: number; room: number }];
  const hill = (peak: number, at: { y: number; room: number }, more: Partial<Chain> = {}): Chain => ({ high: Array.from({ length: 15 }, (_, i) => peak * Math.exp(-(((i - 7) / 2) ** 2))), began: 0, ...at, ...more });

  it("draws a crest where something was done and the ground where nothing was, without a gap between them", () => {
    const [one] = crestsOf([hill(0.8, front)], field);
    const [crest, ground] = [points(one!.crest), points(one!.ground)];
    expect(crest.filter((p) => p.move === "M")).toHaveLength(1);
    expect(ground.filter((p) => p.move === "M")).toHaveLength(2);
    const top = Math.min(...crest.map((p) => p.y));
    expect(front.y - top).toBeCloseTo(0.8 * front.room * TALL, 0);
    // the ground goes on where the crest ends
    expect(ground.some((p) => p.x === crest[0]!.x && p.y === crest[0]!.y)).toBe(true);
    expect(crest[crest.length - 1]!.y).toBeCloseTo(ground.find((p) => p.x === crest[crest.length - 1]!.x)!.y, 0);
  });

  it("leaves out what a hill in front hides, and the time before a project began", () => {
    const tall = { ...front, room: front.room * 2.4 };
    const behind = (inFront: Chain) => points(Object.values(crestsOf([hill(0.2, back), inFront], field)[0]!).join("")).length;
    expect(behind(hill(1, tall))).toBeLessThan(behind(hill(0.05, front)));
    const [late] = crestsOf([hill(0, front, { began: 0.5 })], field);
    expect(late!.crest).toBe("");
    expect(Math.min(...points(late!.ground).map((p) => p.x))).toBeGreaterThanOrEqual(60 + 0.5 * 700 - 2);
  });

  it("lets no hill begin before its project did, and has the work of the first day whole", () => {
    const day = 700 / 14;
    const [born] = crestsOf([{ high: new Array(15).fill(0.6), began: 0.5, ...front }], field);
    const crest = points(born!.crest);
    expect(crest[0]!.x).toBeGreaterThan(60 + (7 - 1) * day);
    expect(front.y - crest.find((p) => p.x >= 60 + 7 * day)!.y).toBeCloseTo(0.6 * front.room * TALL, 0);
    const today: Chain = { high: [...new Array(14).fill(0.1), 0.5], began: 1, ...front };
    expect(cutOf(today, 12, 660)).toBeNull();
    expect(cutOf(today, 14, 760)!.high(front.y)).toBeCloseTo(0.5 * front.room * TALL);
  });

  it("cuts a hill open: as high as its day on its own line, nothing at its foot, no hill without work", () => {
    const chain = hill(0.8, front);
    const cut = cutOf(chain, 7, 400)!;
    expect(cut.high(front.y)).toBeCloseTo(0.8 * front.room * TALL);
    expect(cut.from).toBeLessThan(front.y);
    expect(cut.to).toBeGreaterThan(front.y);
    expect(cut.high(cut.from)).toBeCloseTo(0);
    expect(cut.high(cut.to)).toBeCloseTo(0);
    expect(cutOf(hill(0, front), 7, 400)).toBeNull();
  });
});
