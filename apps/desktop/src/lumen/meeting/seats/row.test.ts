// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fitting, gapOf, heightOf, lettersOf, nearWidth, type Place, placesOf, type Room, restWidth, type Special, widthsFor } from "./row";

/** From the line to the strip at the foot, in the windows the meeting is made for. */
const ROOMS: readonly Room[] = [
  { width: 1280, height: 245 },
  { width: 1366, height: 262 },
  { width: 1920, height: 368 },
  { width: 2560, height: 500 },
  { width: 3840, height: 800 },
];
/** More than there are now, and fewer: forms come and go. */
const COUNTS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const NOBODY: Special = { near: -1, called: -1, away: -1 };

const rowOf = (count: number, room: Room, special: Partial<Special> = {}): Place[] => placesOf(widthsFor(count, room, { ...NOBODY, ...special }), room);
const startOf = (p: Place) => p.x - p.width / 2;
const endOf = (p: Place) => p.x + p.width / 2;

function everyRow(check: (count: number, room: Room, near: number) => void) {
  for (const room of ROOMS) for (const count of COUNTS) for (let near = -1; near < count; near++) check(count, room, near);
}

describe("the row of her forms", () => {
  it("shows eleven side by side, about as wide as the window", () => {
    const room = { width: 1280, height: 245 };
    const row = rowOf(11, room);
    expect(row[0]!.width).toBeCloseTo(104, 0);
    expect(gapOf(11, room)).toBeCloseTo(6, 0);
    expect(endOf(row[10]!) - startOf(row[0]!)).toBeCloseTo(1280 * 0.94, 0);
  });

  it("never leaves the window, whoever is under the hand", () => {
    everyRow((count, room, near) => {
      const row = rowOf(count, room, { near });
      expect(startOf(row[0]!)).toBeGreaterThanOrEqual(16);
      expect(endOf(row[count - 1]!)).toBeLessThanOrEqual(room.width - 16);
    });
  });

  it("keeps every name above the strip at the foot", () => {
    everyRow((count, room, near) => {
      const widest = Math.max(...rowOf(count, room, { near }).map((p) => p.width));
      expect(heightOf(widest, lettersOf(room))).toBeLessThanOrEqual(room.height + 0.001);
    });
  });

  it("lets the one under the hand grow, her neighbours a little, and the others make room", () => {
    const [rest, row] = [rowOf(11, ROOMS[2]!), rowOf(11, ROOMS[2]!, { near: 4 })];
    const share = row.map((p, i) => p.width / rest[i]!.width);
    expect(share[4]).toBeGreaterThan(1.4);
    expect(share[3]).toBeCloseTo(share[5]!, 5);
    expect(share[3]).toBeGreaterThan(share[2]!);
    expect(share[2]).toBeGreaterThan(0.85);
    expect(share[2]).toBeLessThan(1);
  });

  it("grows her by at least four tenths and never to twice her size", () => {
    for (const room of ROOMS)
      for (const count of COUNTS) {
        const rest = restWidth(count, room);
        expect(nearWidth(rest, room) / rest).toBeGreaterThanOrEqual(1.399);
        expect(nearWidth(rest, room) / rest).toBeLessThanOrEqual(1.9);
      }
  });

  it("does not jump: from five forms on its ends stay where they are, give or take a dozen px", () => {
    everyRow((count, room, near) => {
      if (count < 5) return;
      const [rest, row] = [rowOf(count, room), rowOf(count, room, { near })];
      expect(Math.abs(startOf(row[0]!) - startOf(rest[0]!))).toBeLessThan(13);
    });
  });

  it("stays under the hand it grows for, so that two seats never take turns", () => {
    everyRow((count, room, near) => {
      if (near < 0) return;
      const gap = gapOf(count, room);
      const [was, is] = [rowOf(count, room)[near]!, rowOf(count, room, { near })[near]!];
      expect(startOf(is) - gap / 2).toBeLessThanOrEqual(startOf(was) - gap / 2);
      expect(endOf(is) + gap / 2).toBeGreaterThanOrEqual(endOf(was) + gap / 2);
    });
  });

  it("does not move for a hand on the empty seat", () => {
    expect(rowOf(11, ROOMS[0]!, { near: 3, away: 3 })).toEqual(rowOf(11, ROOMS[0]!, { away: 3 }));
  });

  it("makes the one who was called a little wider than the rest", () => {
    const row = rowOf(11, ROOMS[0]!, { called: 6, away: 0 });
    expect(row[6]!.width / row[5]!.width).toBeCloseTo(1.14, 5);
    expect(startOf(row[0]!)).toBeGreaterThanOrEqual(16);
  });

  it("runs from right to left where the words do", () => {
    const room = ROOMS[0]!;
    const widths = widthsFor(11, room, { ...NOBODY, near: 1 });
    const [there, back] = [placesOf(widths, room), placesOf(widths, room, true)];
    expect(back[0]!.x).toBeGreaterThan(back[10]!.x);
    back.forEach((p, i) => expect(p.x).toBeCloseTo(room.width - there[i]!.x, 6));
  });

  it("asks for just the height it needs where the room has none of its own", () => {
    for (const count of [5, 11, 12])
      for (const width of [520, 580, 740, 1000]) {
        const [, share, px] = /^calc\(([\d.]+)cqi \+ (\d+)px\)$/.exec(fitting(count))!;
        const room = { width, height: (Number(share) * width) / 100 + Number(px) };
        const across = (width * 0.94) / (count + (count - 1) * 0.055);
        const rest = restWidth(count, room);
        // the seats go across the whole width, the one under the hand grows by the least, and then the room is full
        expect(rest / across).toBeCloseTo(1, 3);
        expect(nearWidth(rest, room) / rest).toBeCloseTo(1.4, 3);
        expect(heightOf(nearWidth(rest, room), lettersOf(room))).toBeCloseTo(room.height, 1);
      }
  });

  it("is still a row in a window that is far too low", () => {
    const row = rowOf(11, { width: 900, height: 20 });
    expect(row.every((p) => p.width >= 24 && Number.isFinite(p.x))).toBe(true);
  });
});
