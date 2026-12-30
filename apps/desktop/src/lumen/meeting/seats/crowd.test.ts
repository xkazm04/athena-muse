// @vitest-environment node
// Thirty of them and two seats at the end, in every window the app is made for: nobody leaves the row, nobody runs away
// from the hand, and the hand finds every one of them.
import { describe, expect, it } from "vitest";
import { beyond, type Crowd, glideOf, glideTo, isCrowd, placesInCrowd, seatUnder, widthsAtRest, widthsInCrowd } from "./crowd";
import { lettersOf, type Room } from "./row";

/** Her page and the meeting, and the row in Settings, in small and large windows. */
const ROOMS: readonly Room[] = [
  { width: 1280, height: 249 },
  { width: 1920, height: 369 },
  { width: 2560, height: 500 },
  { width: 739, height: 209 },
  { width: 860, height: 209 },
];
/** From one more than always hang side by side to thirty of them and two seats more. */
const COUNTS = [12, 13, 15, 18, 22, 27, 32];
const crowds: [Room, Crowd][] = ROOMS.flatMap((room) =>
  COUNTS.flatMap((count) => [0, 2].flatMap((more) => [-1, 0, 7].map((away): [Room, Crowd] => [room, { count, near: -1, away, more }]))),
).filter(([room, { count }]) => isCrowd(count, room));

const every = (check: (crowd: Crowd, room: Room, mirrored: boolean) => void) => {
  for (const [room, crowd] of crowds) for (const mirrored of [false, true]) check(crowd, room, mirrored);
};
const sum = (all: readonly number[]) => all.reduce((a, b) => a + b, 0);
const seatsOf = ({ count, more, away }: Crowd) => Array.from({ length: count - more }, (_, i) => i).filter((i) => i !== away);

describe("a row of more than eleven", () => {
  it("is ordinary for eleven, and for more of them where there is room for their names", () => {
    expect(ROOMS.some((room) => isCrowd(11, room))).toBe(false);
    expect(isCrowd(14, ROOMS[0]!)).toBe(false);
    // letters are larger in a large window, so names need more there
    expect(isCrowd(20, ROOMS[2]!)).toBe(false);
    expect(isCrowd(30, ROOMS[2]!)).toBe(true);
    expect(isCrowd(30, ROOMS[0]!)).toBe(true);
    expect(isCrowd(13, ROOMS[3]!)).toBe(true);
    expect(crowds.length).toBeGreaterThan(100);
  });

  it("has everybody in the window at 1280 by 720, thirty and the two seats at the end", () => {
    const crowd: Crowd = { count: 32, near: -1, away: 0, more: 2 };
    const widths = widthsAtRest(crowd, ROOMS[0]!);
    expect(beyond(widths, ROOMS[0]!)).toBe(0);
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(30);
  });

  it("is as wide whoever is looked at, and nobody gives more than two fifths of herself", () => {
    let [wider, least] = [0, 1];
    every((crowd, room) => {
      const rest = widthsAtRest(crowd, room);
      for (const near of seatsOf(crowd)) {
        const widths = widthsInCrowd({ ...crowd, near }, room);
        wider = Math.max(wider, Math.abs(sum(widths) - sum(rest)));
        least = Math.min(least, ...widths.map((w, i) => w / rest[i]!));
      }
    });
    expect(wider).toBeLessThan(1e-6);
    expect(least).toBeGreaterThanOrEqual(0.6 - 1e-9);
  });

  it("looks closely enough: she is twice as large at least, her neighbours are larger than the rest, and all are lower than their room", () => {
    let [least, most, beside] = [Infinity, 0, Infinity];
    every((crowd, room) => {
      const [rest] = widthsAtRest({ ...crowd, away: -1, more: 0 }, room);
      for (const near of seatsOf(crowd)) {
        const widths = widthsInCrowd({ ...crowd, near }, room);
        least = Math.min(least, widths[near]! / Math.max(rest!, 1));
        most = Math.max(most, widths[near]! / lettersOf(room));
        if (near > 9 && near < 10 + crowd.count - crowd.more - 13) beside = Math.min(beside, widths[near + 1]! - widths[near + 3]!);
      }
    });
    expect(least).toBeGreaterThan(2);
    expect(most).toBeLessThanOrEqual(150);
    expect(beside).toBeGreaterThan(4);
  });

  it("keeps the one it grows for under the hand, wherever the hand is", () => {
    let off = 0;
    every((crowd, room, mirrored) => {
      for (let x = 1; x < room.width; x += 3) {
        const near = seatUnder(x, crowd, room, mirrored);
        if (near < 0) continue;
        const seat = placesInCrowd(widthsInCrowd({ ...crowd, near }, room), room, glideOf(x, room, mirrored), mirrored)[near]!;
        off = Math.max(off, Math.abs(seat.x - x) - seat.width / 2);
      }
    });
    // half of the two px between two seats
    expect(off).toBeLessThanOrEqual(1.01);
  });

  it("lets a hand that goes across meet every one of them once, in their order", () => {
    const wrong: string[] = [];
    every((crowd, room, mirrored) => {
      const met: number[] = [];
      for (let x = 0; x <= room.width; x += 2) {
        const near = seatUnder(x, crowd, room, mirrored);
        if (near >= 0 && near !== met.at(-1)) met.push(near);
      }
      const order = Array.from({ length: crowd.count }, (_, i) => i);
      if (met.join() !== (mirrored ? order.reverse() : order).join()) wrong.push(`${crowd.count} in ${room.width}: ${met.join()}`);
    });
    expect(wrong).toEqual([]);
  });

  it("glides to whoever is meant by a key or a word, so that she is wholly in the window", () => {
    let [start, end] = [Infinity, 0];
    every((crowd, room, mirrored) => {
      for (const near of seatsOf(crowd)) {
        const seat = placesInCrowd(widthsInCrowd({ ...crowd, near }, room), room, glideTo(near, crowd, room), mirrored)[near]!;
        start = Math.min(start, seat.x - seat.width / 2);
        end = Math.max(end, seat.x + seat.width / 2 - room.width);
      }
    });
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeLessThanOrEqual(0);
  });
});
