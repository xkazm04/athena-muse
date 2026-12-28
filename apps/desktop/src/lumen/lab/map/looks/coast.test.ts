// The shores while a card is carried: they are the same whichever lands were surveyed before.
import { expect, it } from "vitest";
import { coastOf } from "./islands/coast";

const lands = (by: number, ids = "") =>
  [0, 1, 2].map((i) => ({ id: `${ids}${i}`, hue: i, boxes: [0, 1, 2, 3].map((k) => ({ x: i * 1500 + (k % 2) * 330 + (i || k ? 0 : by), y: Math.floor(k / 2) * 300, w: 300, h: 180 })) }));
const paths = (c: ReturnType<typeof coastOf>) => [...c.lands.map((l) => l.d), ...c.depths];

it("a carried card changes its own land and the sea, and back where it was all is as before", () => {
  const was = coastOf(lands(0));
  const now = coastOf(lands(-200));
  expect(now.lands[0]!.d).not.toBe(was.lands[0]!.d);
  expect(now.lands.slice(1)).toEqual(was.lands.slice(1));
  expect(now.depths).not.toEqual(was.depths);
  expect(paths(coastOf(lands(0)))).toEqual(paths(was));
  expect(coastOf([])).toEqual({ lands: [], depths: [] });
});
