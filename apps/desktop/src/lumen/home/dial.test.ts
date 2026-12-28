// @vitest-environment node
import { describe, expect, it } from "vitest";
import { arc, BESIDE, HOUR, hourOf, onDial, type Oval, place, roomForClock, wire } from "./dial";
import { at, NOW } from "./testing/homes";

const oval: Oval = { x: 640, y: 260, rx: 130, ry: 190 };
const near = ([x, y]: readonly number[], [a, b]: readonly number[]) => {
  expect(x).toBeCloseTo(a!);
  expect(y).toBeCloseTo(b!);
};

describe("the day as a dial", () => {
  it("has noon above and midnight below, morning on the left and evening on the right", () => {
    near(onDial(oval, 0), [640, 450]);
    near(onDial(oval, 6), [510, 260]);
    near(onDial(oval, 12), [640, 70]);
    near(onDial(oval, 18), [770, 260]);
    near(onDial(oval, 24), onDial(oval, 0));
    near(onDial(oval, 12, 20), [640, 50]);
  });

  it("knows the hour by this computer's clock", () => {
    expect(hourOf(NOW)).toBeCloseTo(19 + 40 / 60);
    expect(hourOf(Date.parse(at(6.5)))).toBeCloseTo(6.5);
  });

  it("goes the long way round when more than half of it is meant, and past midnight as if nothing was", () => {
    const large = (from: number, to: number) => arc(oval, from, to).split(" ")[4];
    expect(large(7, 18.9)).toBe("0");
    expect(large(7, 19.5)).toBe("1");
    expect(large(22, 25)).toBe("0");
    expect(arc(oval, 22, 25)).toBe(arc(oval, 22, 1));
  });
});

describe("the words beside the dial", () => {
  const room = { top: 70, bottom: 420, high: 42, most: 5 };
  const things = (hours: number[], rank = () => 0) => hours.map((hour, i) => ({ of: `${hour}#${i}`, hour, rank: rank() }));
  const side = (placed: ReturnType<typeof place<string>>["placed"], which: "left" | "right") => placed.filter((p) => p.side === which);

  it("stand on the side of their hour, in the order of their dots, with room for each", () => {
    const { placed, left } = place(oval, things([8, 8.2, 8.4, 11.9, 12.1, 16, 23]), room);
    expect(left).toEqual([]);
    expect(side(placed, "left").map((p) => p.of)).toEqual(["11.9#3", "8.4#2", "8.2#1", "8#0"]);
    expect(side(placed, "right").map((p) => p.of)).toEqual(["12.1#4", "16#5", "23#6"]);
    for (const which of ["left", "right"] as const) {
      const all = side(placed, which);
      expect(all[0]!.y - room.high).toBeGreaterThanOrEqual(room.top);
      expect(all[all.length - 1]!.y).toBeLessThanOrEqual(room.bottom);
      for (let i = 1; i < all.length; i++) {
        expect(all[i]!.y - all[i - 1]!.y).toBeGreaterThanOrEqual(room.high);
        expect(all[i]!.dot[1]).toBeGreaterThan(all[i - 1]!.dot[1]); // so no wire crosses another
      }
    }
  });

  it("leaves out what matters least where there is no room, and says what it left out", () => {
    const all = [8, 8.5, 9, 9.5, 10].map((hour) => ({ of: hour, hour, rank: hour === 9 ? 5 : 1 }));
    const { placed, left } = place(oval, all, { ...room, most: 4 });
    expect(left).toEqual([9]);
    expect(placed.map((p) => p.of)).toEqual([10, 9.5, 8.5, 8]);
    // three labels of 42 px and the air between them need 146 px
    expect(place(oval, all, { ...room, top: 100, bottom: 250 }).placed).toHaveLength(3);
    expect(place(oval, all, { ...room, top: 100, bottom: 110 }).placed).toHaveLength(1);
  });

  it("is wired straight to a dot at its height, and bends only once to another", () => {
    expect(wire({ side: "left", dot: [510, 260], y: 261 }, 80)).toBe("M80.0 261.0L510.0 261.0");
    const [begin, bend, end] = wire({ side: "right", dot: [700, 100], y: 150 }, 1200).slice(1).split("L").map((p) => p.split(" ").map(Number));
    expect(begin).toEqual([1200, 150]);
    expect(bend![1]).toBe(150);
    expect(bend![0]).toBeGreaterThan(700);
    expect(end).toEqual([700, 100]);
  });

  it("leaves room for the clock beside now, or there is none: no words behind it, no wire through it", () => {
    const now = 19;
    const y = onDial(oval, now, BESIDE)[1];
    const one = (dot: number, at: number, which: "left" | "right" = "right") => [{ of: "", side: which, dot: [770, dot] as [number, number], y: at }];
    expect(roomForClock(oval, now, [], 42)).toBe(true);
    expect(roomForClock(oval, now, one(y, y), 42)).toBe(false); // it goes on now
    expect(roomForClock(oval, now, one(y - 60, y + 40), 42)).toBe(false); // its wire comes down past it
    expect(roomForClock(oval, now, one(y - 60, y + 40, "left"), 42)).toBe(true);
    expect(roomForClock(oval, now, one(y + 60, y + 30), 42)).toBe(false); // its words stand there
    expect(roomForClock(oval, now, one(y - 60, y - 30), 42)).toBe(true);
    expect(roomForClock(oval, now, one(y + 40, y + 70), 42)).toBe(true);
  });

  it("counts an hour in milliseconds", () => expect(HOUR).toBe(3_600_000));
});
